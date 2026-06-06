const fs = require("fs/promises");
const http = require("http");
const path = require("path");
const crypto = require("crypto");
const { URL } = require("url");

const { parseInventoryCsv } = require("./parser");
const { ProcessedFileStore, sha256 } = require("./storage");

const maxUploadBytes = Number(process.env.MAX_UPLOAD_BYTES || 5 * 1024 * 1024);
const rateLimitWindowMs = Number(process.env.RATE_LIMIT_WINDOW_MS || 60_000);
const rateLimitMaxRequests = Number(process.env.RATE_LIMIT_MAX_REQUESTS || 60);
const rateLimitBuckets = new Map();

class ClientError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

function logEvent(event) {
  console.log(JSON.stringify({ timestamp: new Date().toISOString(), ...event }));
}

function applySecurityHeaders(response, requestId) {
  response.setHeader("X-Request-Id", requestId);
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("X-Frame-Options", "DENY");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader("Content-Security-Policy", "default-src 'self'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
}

function clientIp(request) {
  return (request.headers["x-forwarded-for"] || request.socket.remoteAddress || "unknown").split(",")[0].trim();
}

function enforceRateLimit(request) {
  const ip = clientIp(request);
  const now = Date.now();
  const bucket = rateLimitBuckets.get(ip) || { count: 0, resetAt: now + rateLimitWindowMs };

  if (now > bucket.resetAt) {
    bucket.count = 0;
    bucket.resetAt = now + rateLimitWindowMs;
  }

  bucket.count += 1;
  rateLimitBuckets.set(ip, bucket);

  if (bucket.count > rateLimitMaxRequests) {
    throw new ClientError("Too many requests. Please retry shortly.", 429);
  }
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function layout(title, body) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(title)}</title>
    <link rel="stylesheet" href="/static/style.css">
  </head>
  <body>
    <main class="page">${body}</main>
  </body>
</html>`;
}

function renderIndex(files, error = "") {
  const rows = files
    .map(
      (file) => `<tr>
        <td>${escapeHtml(file.filename)}</td>
        <td>${escapeHtml(file.rowsCount)}</td>
        <td class="storage">${escapeHtml(file.storageUri)}</td>
        <td>${escapeHtml(file.processedAt)}</td>
      </tr>`,
    )
    .join("");

  return layout(
    "CSV Processor",
    `<section class="panel">
      <p class="eyebrow">Cloud native assessment</p>
      <h1>CSV Processor</h1>
      <p class="summary">Upload SOH-style CSV files, parse the rows, keep processing history, and archive the file to S3 or local fallback storage.</p>
      ${error ? `<p class="error">${escapeHtml(error)}</p>` : ""}
      <form class="upload" action="/upload" method="post" enctype="multipart/form-data">
        <input type="file" name="csvFile" accept=".csv,text/csv" required>
        <button type="submit">Process CSV</button>
      </form>
    </section>
    <section class="panel">
      <h2>Previously processed files</h2>
      ${
        files.length
          ? `<table>
              <thead>
                <tr><th>File</th><th>Rows</th><th>Storage</th><th>Processed at</th></tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>`
          : '<p class="empty">No files processed yet.</p>'
      }
    </section>`,
  );
}

function renderResult(filename, parsedRows, storageUri) {
  const rows = parsedRows
    .map(
      (row) => `<tr>
        <td>${escapeHtml(row.sku)}</td>
        <td>${escapeHtml(row.name)}</td>
        <td>${escapeHtml(row.quantity)}</td>
      </tr>`,
    )
    .join("");

  return layout(
    "Processed CSV",
    `<section class="panel">
      <p class="eyebrow">Processed file</p>
      <h1>${escapeHtml(filename)}</h1>
      <p class="summary">${parsedRows.length} rows parsed. Stored at <span class="storage">${escapeHtml(storageUri)}</span></p>
      <a class="button-link" href="/">Back to uploads</a>
    </section>
    <section class="panel">
      <h2>Parsed content</h2>
      <table>
        <thead><tr><th>SKU</th><th>Product</th><th>Quantity</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </section>`,
  );
}

function sendHtml(response, statusCode, html) {
  response.writeHead(statusCode, { "Content-Type": "text/html; charset=utf-8" });
  response.end(html);
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload));
}

async function readRequestBody(request) {
  const chunks = [];
  let size = 0;

  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxUploadBytes) {
      throw new Error(`Upload exceeds ${maxUploadBytes} bytes`);
    }
    chunks.push(chunk);
  }

  return Buffer.concat(chunks);
}

function parseMultipartUpload(request, body) {
  const contentType = request.headers["content-type"] || "";
  const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/);
  if (!boundaryMatch) {
    throw new Error("Missing multipart boundary");
  }

  const boundary = boundaryMatch[1] || boundaryMatch[2];
  const bodyText = body.toString("binary");
  const parts = bodyText.split(`--${boundary}`);

  for (const part of parts) {
    if (!part.includes('name="csvFile"')) {
      continue;
    }

    const filenameMatch = part.match(/filename="([^"]*)"/);
    const partContentTypeMatch = part.match(/Content-Type:\s*([^\r\n]+)/i);
    const headerEnd = part.indexOf("\r\n\r\n");
    if (!filenameMatch || headerEnd === -1) {
      continue;
    }

    const filename = filenameMatch[1] || "upload.csv";
    const partContentType = (partContentTypeMatch?.[1] || "").trim().toLowerCase();
    validateUploadMetadata(filename, partContentType);

    let fileContent = part.slice(headerEnd + 4);
    if (fileContent.endsWith("\r\n")) {
      fileContent = fileContent.slice(0, -2);
    }

    return {
      filename,
      buffer: Buffer.from(fileContent, "binary"),
    };
  }

  throw new ClientError("Choose a CSV file before uploading.");
}

function validateUploadMetadata(filename, contentType) {
  const allowedContentTypes = new Set(["", "text/csv", "application/csv", "application/vnd.ms-excel"]);
  if (!filename.toLowerCase().endsWith(".csv")) {
    throw new ClientError("Only CSV files are accepted.");
  }
  if (!allowedContentTypes.has(contentType)) {
    throw new ClientError(`Unsupported upload content type: ${contentType}`);
  }
}

async function serveStatic(response, requestPath) {
  const staticRoot = path.join(__dirname, "static");
  const relativePath = requestPath.replace(/^\/static\//, "");
  const filePath = path.normalize(path.join(staticRoot, relativePath));

  if (!filePath.startsWith(staticRoot)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  const content = await fs.readFile(filePath);
  const contentType = filePath.endsWith(".css") ? "text/css; charset=utf-8" : "application/octet-stream";
  response.writeHead(200, { "Content-Type": contentType });
  response.end(content);
}

async function createServer() {
  const store = new ProcessedFileStore(process.env.APP_DATA_DIR || "/tmp/csv-processor");
  await store.initialize();

  return http.createServer(async (request, response) => {
    const requestId = crypto.randomUUID();
    applySecurityHeaders(response, requestId);
    const startedAt = Date.now();

    try {
      enforceRateLimit(request);
      const url = new URL(request.url, "http://localhost");

      if (request.method === "GET" && url.pathname === "/") {
        sendHtml(response, 200, renderIndex(await store.listHistory()));
        return;
      }

      if (request.method === "GET" && url.pathname.startsWith("/static/")) {
        await serveStatic(response, url.pathname);
        return;
      }

      if (request.method === "GET" && url.pathname === "/files") {
        sendJson(response, 200, { files: await store.listHistory() });
        return;
      }

      if (request.method === "GET" && url.pathname === "/healthz") {
        sendJson(response, 200, { status: "ok" });
        return;
      }

      if (request.method === "GET" && url.pathname === "/readyz") {
        sendJson(response, 200, { status: "ready" });
        return;
      }

      if (request.method === "POST" && url.pathname === "/upload") {
        const uploaded = parseMultipartUpload(request, await readRequestBody(request));
        const content = uploaded.buffer.toString("utf8").replace(/^\uFEFF/, "");
        const rows = parseInventoryCsv(content);
        const savedPath = await store.saveUpload(uploaded.filename, uploaded.buffer);
        const storageUri = await store.uploadToS3OrLocal(savedPath);
        const checksum = sha256(uploaded.buffer);
        await store.addHistory(uploaded.filename, rows.length, storageUri, checksum);
        logEvent({
          requestId,
          event: "csv_processed",
          filename: uploaded.filename,
          rowsCount: rows.length,
          checksum,
          durationMs: Date.now() - startedAt,
        });
        sendHtml(response, 200, renderResult(uploaded.filename, rows, storageUri));
        return;
      }

      response.writeHead(404);
      response.end("Not found");
    } catch (error) {
      const statusCode = error.statusCode || 500;
      logEvent({
        requestId,
        event: "request_failed",
        method: request.method,
        statusCode,
        message: error.message,
        durationMs: Date.now() - startedAt,
      });
      sendHtml(response, statusCode, renderIndex([], error.message));
    }
  });
}

if (require.main === module) {
  createServer()
    .then((server) => {
      const port = Number(process.env.PORT || 8000);
      server.listen(port, "0.0.0.0", () => {
        console.log(`CSV processor listening on port ${port}`);
      });
    })
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}

module.exports = { createServer };
