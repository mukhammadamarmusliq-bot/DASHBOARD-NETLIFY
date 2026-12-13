
function onEdit(e) {
  if (!e || !e.range) return;

  const sheet = e.range.getSheet();
  if (sheet.getName() !== "POIN USER") return;

  const startRow = e.range.getRow();
  const endRow = startRow + e.range.getNumRows() - 1;
  const startCol = e.range.getColumn();
  const endCol = startCol + e.range.getNumColumns() - 1;

  if (startCol > 1 || endCol < 1 || endRow < 2) return;

  const firstRow = Math.max(2, startRow);
  const numRows = endRow - firstRow + 1;

  const valuesA = sheet.getRange(firstRow, 1, numRows, 1).getValues();
  const rangeZ = sheet.getRange(firstRow, 26, numRows, 1);
  const valuesZ = rangeZ.getValues();

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  for (let i = 0; i < numRows; i++) {
    if (valuesA[i][0] !== "" && valuesZ[i][0] === "") {
      valuesZ[i][0] = new Date(today);
    } else if (valuesA[i][0] === "") {
      valuesZ[i][0] = "";
    }
  }

  rangeZ.setValues(valuesZ);
  rangeZ.setNumberFormat("dd/MM/yyyy");
}
