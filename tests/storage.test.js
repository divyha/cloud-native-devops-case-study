const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { ProcessedFileStore, sha256 } = require("../src/storage");

test("sha256 returns a stable checksum for uploaded content", () => {
  assert.equal(
    sha256(Buffer.from("csv-content")),
    "fdededaa250a4867755efff0875140f1a5fee74979612f5a50c6ecb7c4187c7b",
  );
});

test("saveUpload sanitizes unsafe filename characters", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "csv-processor-"));
  const store = new ProcessedFileStore(tempDir);
  await store.initialize();

  const savedPath = await store.saveUpload("../unsafe file.csv", Buffer.from("a,b,c"));

  assert.match(path.basename(savedPath), /unsafe_file\.csv$/);
});
