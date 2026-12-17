const ExcelJS = require("exceljs");
(async () => {
  const p = process.argv[2];
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(p);
  console.log("SHEETS", wb.worksheets.map(w => w.name + ":" + w.rowCount + "x" + w.columnCount));
  for (const ws of wb.worksheets) {
    console.log("---", ws.name);
    ws.eachRow({ includeEmpty: false }, (row, r) => {
      const vals = [];
      row.eachCell({ includeEmpty: false }, (cell, c) => {
        const v = cell.value;
        if (v == null) return;
        const s = typeof v === "object" ? JSON.stringify(v) : String(v);
        if (s.trim() !== "") vals.push(c + "=" + s.slice(0,60));
      });
      if (vals.length) console.log(r + ": " + vals.join(" | "));
    });
  }
})();
