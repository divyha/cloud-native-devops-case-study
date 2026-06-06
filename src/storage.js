const crypto = require("crypto");
const fs = require("fs/promises");
const path = require("path");

class ProcessedFileStore {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.uploadDir = path.join(dataDir, "uploads");
    this.fallbackDir = path.join(dataDir, "s3-fallback");
    this.historyPath = path.join(dataDir, "processed-files.json");
  }

  async initialize() {
    await fs.mkdir(this.uploadDir, { recursive: true });
    await fs.mkdir(this.fallbackDir, { recursive: true });
  }

  async saveUpload(originalName, buffer) {
    const safeName = path.basename(originalName || "upload.csv").replace(/[^a-zA-Z0-9._-]/g, "_");
    const filePath = path.join(this.uploadDir, `${crypto.randomUUID()}-${safeName}`);
    await fs.writeFile(filePath, buffer);
    return filePath;
  }

  async listHistory() {
    try {
      const content = await fs.readFile(this.historyPath, "utf8");
      return JSON.parse(content);
    } catch (error) {
      if (error.code === "ENOENT") {
        return [];
      }
      throw error;
    }
  }

  async addHistory(filename, rowsCount, storageUri, checksum) {
    const entry = {
      filename,
      rowsCount,
      checksum,
      storageUri,
      processedAt: new Date().toISOString(),
    };
    const history = await this.listHistory();
    history.unshift(entry);
    await fs.writeFile(this.historyPath, JSON.stringify(history, null, 2));
    return entry;
  }

  async uploadToS3OrLocal(filePath) {
    const bucket = process.env.S3_BUCKET;
    if (!bucket) {
      return this.copyToFallback(filePath);
    }

    try {
      const { PutObjectCommand, S3Client } = require("@aws-sdk/client-s3");
      const client = new S3Client({ region: process.env.AWS_REGION || "us-east-1" });
      const keyPrefix = process.env.S3_KEY_PREFIX || "processed-csv";
      const key = `${keyPrefix}/${path.basename(filePath)}`;
      const body = await fs.readFile(filePath);
      const checksum = crypto.createHash("sha256").update(body).digest("hex");

      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: body,
          ServerSideEncryption: process.env.S3_KMS_KEY_ID ? "aws:kms" : "AES256",
          SSEKMSKeyId: process.env.S3_KMS_KEY_ID || undefined,
          Metadata: {
            sha256: checksum,
          },
        }),
      );
      return `s3://${bucket}/${key}`;
    } catch (error) {
      const fallbackPath = await this.copyToFallback(filePath);
      return `${fallbackPath} (S3 upload failed: ${error.message})`;
    }
  }

  async copyToFallback(filePath) {
    const target = path.join(this.fallbackDir, path.basename(filePath));
    await fs.copyFile(filePath, target);
    return target;
  }
}

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

module.exports = { ProcessedFileStore, sha256 };
