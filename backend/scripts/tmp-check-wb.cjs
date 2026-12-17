const ExcelJS = require("exceljs");
(async () => {
  const p = process.argv[2];
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(p);
  const s1 = wb.getWorksheet("Sheet1"), s2 = wb.getWorksheet("Sheet2");
  console.log("identity", s1.getCell(6,7).value, s1.getCell(6,23).value, s1.getCell(6,50).value, s1.getCell(7,13).value, s1.getCell(7,34).value, s1.getCell(7,48).value);
  for (const r of [21, 22, 47, 48]) console.log("hdr row", r, [9,14,22,35].map(c => s1.getCell(r,c).value));
  for (const r of [25,26,27,28,29,30,31,32,33,34,35,36,37]) console.log("G7 row", r, "subj=", s1.getCell(r,2).value, "Q=", [21,25,29,33].map(c => s1.getCell(r,c).value), "F=", s1.getCell(r,36).value, "R=", s1.getCell(r,42).value);
  for (const r of [51,52,53,54,55,56,57,58,63]) console.log("G8 row", r, "subj=", s1.getCell(r,2).value, "Q=", [21,25,29,33].map(c => s1.getCell(r,c).value), "F=", s1.getCell(r,36).value, "R=", s1.getCell(r,42).value);
  for (const r of [20, 48]) console.log("S2 row", r, "F=", s2.getCell(r,36).value, "R=", s2.getCell(r,42).value);
  console.log("S2 subjects", [8,9,34,35].map(r => s2.getCell(r,2).value));
})();
