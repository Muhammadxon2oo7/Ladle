import { readFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { parseCsv } from "../engine/csv";
import { inferBreaks } from "../engine/features";
import { toIso } from "../engine/dates";
import { decodeText, guessMapping, mergeRows, readRows } from "../engine/import";
import { isZip, readXlsx } from "../engine/xlsx";

describe("importing a file", () => {
  it("recognises common and French column names, in any order", () => {
    expect(guessMapping(["Reel", "prevision", "site_nom", "Date"])).toEqual({ date: 3, kitchen: 2, planned: 1, served: 0 });
    expect(guessMapping(["when", "who"])).toEqual({});
  });
  it("reports lines it cannot read and keeps the rest", () => {
    const table = parseCsv("date,kitchen,planned,served\n2026-01-05,A,1 200,1150\nsoon,A,10,9\n2026-01-06,,10,9\n2026-01-07,A,-5,9\n2026-01-08,A,90,");
    const { rows, badLines } = readRows(table, guessMapping(table[0]));
    expect(badLines).toEqual([3, 4, 5]);
    expect(rows.map((row) => [row.planned, row.served])).toEqual([[1200, 1150], [90, null]]);
  });
  it("never reads twelve hundred as one", () => {
    const planned = (text: string) => readRows([["date", "kitchen", "planned", "served"], ["2026-01-05", "A", text, ""]], { date: 0, kitchen: 1, planned: 2, served: 3 }).rows[0]?.planned;
    expect(["1,200", "1.200", "1 200", "1\u202f200", "1'200", "1,200.0", "1.200,50"].map(planned)).toEqual(Array(7).fill(1200));
    expect(planned("1,234,567")).toBe(1234567);
    expect(["95", "95.0", "95,4"].map(planned)).toEqual([95, 95, 95]);
    expect(["1,20,0", "about 90", "-5"].map(planned)).toEqual([undefined, undefined, undefined]);
  });
  it("reads every line of the bundled sample", () => {
    const table = parseCsv(readFileSync("public/sample/nantes.csv", "utf8"));
    const { rows, badLines } = readRows(table, guessMapping(table[0]));
    expect(badLines).toEqual([]);
    expect(rows).toHaveLength(table.length - 1);
    expect(inferBreaks(rows).length).toBeGreaterThan(5);
  });
});

describe("file encodings", () => {
  it("keeps accents from UTF-8, Windows-1252 and UTF-16 files", () => {
    expect(decodeText(new TextEncoder().encode("École"))).toBe("École");
    expect(decodeText(new Uint8Array([0xc9, 0x63, 0x6f, 0x6c, 0x65]))).toBe("École");
    expect(decodeText(new Uint8Array([0xff, 0xfe, 0xc9, 0x00, 0x63, 0x00]))).toBe("Éc");
  });
  it("refuses a file that is not text", () => {
    expect(decodeText(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]))).toBeNull();
  });
});

describe("dates in a file", () => {
  const read = (...dates: string[]) => {
    const table = [["date", "kitchen", "planned", "served"], ...dates.map((date) => [date, "A", "10", "9"])];
    return readRows(table, guessMapping(table[0]));
  };
  it("lets one clear date settle the order for the whole column", () => {
    expect(read("03/04/2026", "12/25/2026").rows.map((r) => toIso(r.day))).toEqual(["2026-03-04", "2026-12-25"]);
    expect(read("03/04/2026", "25/12/2026").rows.map((r) => toIso(r.day))).toEqual(["2026-04-03", "2026-12-25"]);
  });
  it("says when the order cannot be known", () => {
    expect(read("03/04/2026").unclearDates).toBe(true);
    expect(read("2026-04-03").unclearDates).toBe(false);
  });
  it("remembers the order an earlier file settled", () => {
    const table = [["date", "kitchen", "planned", "served"], ["12/07/2026", "A", "10", ""]];
    const result = readRows(table, guessMapping(table[0]), true);
    expect(toIso(result.rows[0].day)).toBe("2026-12-07");
    expect(result.unclearDates).toBe(false);
  });
  it("never wipes a recorded count with an empty cell", () => {
    const row = { kitchen: "A", day: 1, planned: 10, served: 9 };
    expect(mergeRows([row], [{ ...row, planned: 12, served: null }])).toEqual([{ ...row, planned: 12 }]);
  });
  it("replaces a day that is imported twice", () => {
    const row = { kitchen: "A", day: 1, planned: 10, served: null };
    expect(mergeRows([row], [{ ...row, served: 9 }])).toEqual([{ ...row, served: 9 }]);
  });
});

/** Builds a small zip by hand, so the test needs no spreadsheet program. */
function zip(files: Record<string, string>): Uint8Array {
  const parts: Buffer[] = [];
  const list: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = deflateRawSync(Buffer.from(text));
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(Buffer.byteLength(text), 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    parts.push(local, Buffer.from(name), data);
    list.push(entry, Buffer.from(name));
    offset += 30 + name.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, ...list, end]));
}

describe("Excel workbooks", () => {
  const workbook = {
    "xl/workbook.xml": '<workbook><sheets><sheet name="Meals" sheetId="1" r:id="rId3"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels": '<Relationships><Relationship Id="rId3" Target="worksheets/sheet1.xml"/></Relationships>',
    "xl/sharedStrings.xml": "<sst><si><t>date</t></si><si><t>kitchen</t></si><si><r><t>pla</t></r><r><t>nned</t></r></si><si><t>served</t></si><si><t>École &amp; Co</t></si></sst>",
    "xl/worksheets/sheet1.xml":
      '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c></row>' +
      '<row r="2"><c r="A2" s="1"><v>46027</v></c><c r="B2" t="s"><v>4</v></c><c r="C2"><f>60*3</f><v>180</v></c><c r="D2" s="2"/></row>' +
      '<row r="3"/><row r="4"><c r="A4"><v>46028</v></c><c r="C4"><v>90</v></c></row></sheetData></worksheet>',
  };
  it("reads the first sheet, its dates and its gaps", async () => {
    const bytes = zip(workbook);
    expect(isZip(bytes)).toBe(true);
    const table = (await readXlsx(bytes))!;
    expect(table).toEqual([["date", "kitchen", "planned", "served"], ["46027", "École & Co", "180", ""], ["46028", "", "90"]]);
    const { rows, badLines } = readRows(table, guessMapping(table[0]));
    expect(rows).toEqual([expect.objectContaining({ kitchen: "École & Co", planned: 180, served: null })]);
    expect(toIso(rows[0].day)).toBe("2026-01-05");
    expect(badLines).toEqual([3]);
  });
  it("refuses other zips and broken files instead of guessing", async () => {
    expect(await readXlsx(zip({ "readme.txt": "hello" }))).toBeNull();
    expect(await readXlsx(zip(workbook).slice(0, 200))).toBeNull();
    expect(await readXlsx(zip({ ...workbook, "xl/workbook.xml": '<workbook><workbookPr date1904="1"/></workbook>' }))).toBeNull();
  });
});
