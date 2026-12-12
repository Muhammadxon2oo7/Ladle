/**
 * Reads the first sheet of an Excel workbook: a zip of small XML files. Browsers can already
 * unpack one, so this needs no library. Formatting and formulas are ignored; saved results are read.
 */
const MAX_UNPACKED = 200_000_000;

export const isZip = (bytes: Uint8Array) =>
  bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;

/** Returns null when the file is a zip but not a workbook this can read. */
export async function readXlsx(bytes: Uint8Array): Promise<string[][] | null> {
  try {
    const files = listFiles(bytes);
    const open = async (name: string) => {
      const file = files.get(name);
      return file ? new TextDecoder().decode(await unpack(bytes, file)) : null;
    };
    const workbook = await open("xl/workbook.xml");
    const links = await open("xl/_rels/workbook.xml.rels");
    // Old Mac workbooks count days from 1904. Reading them as 1900 would shift every date.
    if (!workbook || !links || /date1904="(1|true)"/.test(workbook)) return null;
    const sheetId = /<sheet\b[^>]*\br:id="([^"]+)"/.exec(workbook)?.[1];
    const link = [...links.matchAll(/<Relationship\b[^>]*>/g)].find(([tag]) => attribute(tag, "Id") === sheetId)?.[0];
    const target = link && attribute(link, "Target");
    if (!target) return null;
    const sheet = await open(target.startsWith("/") ? target.slice(1) : `xl/${target}`);
    if (!sheet) return null;
    const shared = [...((await open("xl/sharedStrings.xml")) ?? "").matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map(([, item]) => textOf(item));
    return readSheet(sheet, shared);
  } catch {
    return null;
  }
}

function readSheet(sheet: string, shared: string[]): string[][] {
  const table: string[][] = [];
  for (const [, row] of sheet.matchAll(/<row\b[^>]*?(?<!\/)>([\s\S]*?)<\/row>/g)) {
    const cells: string[] = [];
    for (const [, tag, body = ""] of row.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const reference = /\br="([A-Z]+)\d+"/.exec(tag)?.[1];
      const column = reference ? columnIndex(reference) : cells.length;
      while (cells.length < column) cells.push("");
      const type = attribute(tag, "t");
      const value = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? "";
      cells[column] = type === "s" ? (shared[Number(value)] ?? "") : type === "inlineStr" ? textOf(body) : decode(value);
    }
    if (cells.some((cell) => cell !== "")) table.push(cells);
  }
  return table;
}

const attribute = (tag: string, name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1];
const columnIndex = (letters: string) => [...letters].reduce((sum, c) => sum * 26 + c.charCodeAt(0) - 64, 0) - 1;
/** Joins the runs of a cell, leaving out phonetic hints. */
const textOf = (xml: string) =>
  [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(([, text]) => decode(text)).join("");

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (text: string) =>
  text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (whole, hex, decimal, name) =>
    hex ? String.fromCodePoint(parseInt(hex, 16)) : decimal ? String.fromCodePoint(Number(decimal)) : (ENTITIES[name] ?? whole));

interface Entry {
  method: number;
  offset: number;
  packed: number;
  unpacked: number;
}

/** Reads the list at the end of a zip, which is the only reliable one. */
function listFiles(bytes: Uint8Array): Map<string, Entry> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  const files = new Map<string, Entry>();
  let at = view.getUint32(end + 16, true);
  for (let i = view.getUint16(end + 10, true); i > 0; i--) {
    const nameLength = view.getUint16(at + 28, true);
    files.set(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength)), {
      method: view.getUint16(at + 10, true),
      packed: view.getUint32(at + 20, true),
      unpacked: view.getUint32(at + 24, true),
      offset: view.getUint32(at + 42, true),
    });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return files;
}

async function unpack(bytes: Uint8Array, { method, offset, packed, unpacked }: Entry): Promise<Uint8Array> {
  if (unpacked > MAX_UNPACKED) throw new Error("Too large");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const start = offset + 30 + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true);
  const data = bytes.slice(start, start + packed);
  if (method === 0) return data;
  if (method !== 8) throw new Error("Unknown compression");
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const result = new Uint8Array(unpacked);
  let length = 0;
  // The declared size is only a claim, so writing past it fails instead of growing without limit.
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    result.set(part.value, length);
    length += part.value.length;
  }
  return result.subarray(0, length);
}
