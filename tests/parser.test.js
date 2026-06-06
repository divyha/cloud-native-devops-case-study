const assert = require("node:assert/strict");
const test = require("node:test");

const { parseInventoryCsv } = require("../src/parser");

test("parseInventoryCsv ignores blank lines in SOH-style CSV", () => {
  const content = '"211627629","Purple Safi Kaftan","4900.0000"\n\n"211627628","Multi-coloured Gilet Abaya","12"\n';

  const rows = parseInventoryCsv(content);

  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], {
    sku: "211627629",
    name: "Purple Safi Kaftan",
    quantity: "4900.0000",
  });
});

test("parseInventoryCsv rejects rows with fewer than three columns", () => {
  assert.throws(() => parseInventoryCsv('"211627629","Purple Safi Kaftan"\n'), /Expected at least 3 columns/);
});
