function parseInventoryCsv(content) {
  const rows = [];
  let field = "";
  let currentRow = [];
  let inQuotes = false;

  const pushField = () => {
    currentRow.push(field.trim());
    field = "";
  };

  const pushRow = () => {
    const isBlank = currentRow.length === 0 || currentRow.every((value) => value === "");
    if (!isBlank) {
      if (currentRow.length < 3) {
        throw new Error(`Expected at least 3 columns, received ${currentRow.length}: ${JSON.stringify(currentRow)}`);
      }
      rows.push({
        sku: currentRow[0],
        name: currentRow[1],
        quantity: currentRow[2],
      });
    }
    currentRow = [];
  };

  for (let i = 0; i < content.length; i += 1) {
    const char = content[i];
    const next = content[i + 1];

    if (char === '"' && inQuotes && next === '"') {
      field += '"';
      i += 1;
      continue;
    }

    if (char === '"') {
      inQuotes = !inQuotes;
      continue;
    }

    if (char === "," && !inQuotes) {
      pushField();
      continue;
    }

    if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && next === "\n") {
        i += 1;
      }
      pushField();
      pushRow();
      continue;
    }

    field += char;
  }

  if (field.length > 0 || currentRow.length > 0) {
    pushField();
    pushRow();
  }

  return rows;
}

module.exports = { parseInventoryCsv };
