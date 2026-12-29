import { crc32, inflateRawSync } from "node:zlib";

/** A row with the text of its cells. Empty rows are left out, so the number is the one which Excel shows. */
export interface TableRow {
    sheet: string;
    number: number;
    /** By column, e.g. { A: "TC-1", C: "Create an account" } */
    cells: Record<string, string>;
}

/** Large enough for any list of use cases, small enough for a file which was made to fill the memory */
const MAX_UNPACKED = 100 * 1024 * 1024;

const BROKEN = "The file is no valid Excel workbook. Open it in Excel and save it as .xlsx or .csv.";

/** Reads the files of a zip archive, which is what .xlsx is */
const unzip = (data: Buffer): Map<string, () => string> => {
    // The directory is at the end, only followed by a comment
    const end = data.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));

    if (end < 0) {
        throw new Error(BROKEN);
    }

    const files = new Map<string, () => string>();
    let position = data.readUInt32LE(end + 16);

    for (let left = data.readUInt16LE(end + 10); left > 0; left--) {
        const method = data.readUInt16LE(position + 10);
        const size = data.readUInt32LE(position + 20);
        const nameLength = data.readUInt16LE(position + 28);
        const header = data.readUInt32LE(position + 42);
        const name = data.toString("utf8", position + 46, position + 46 + nameLength);

        files.set(name.replace(/^\//, ""), () => {
            const start = header + 30 + data.readUInt16LE(header + 26) + data.readUInt16LE(header + 28);
            const content = data.subarray(start, start + size);

            return (method === 0 ? content : inflateRawSync(content, { maxOutputLength: MAX_UNPACKED })).toString("utf8");
        });
        position += 46 + nameLength + data.readUInt16LE(position + 30) + data.readUInt16LE(position + 32);
    }

    return files;
};

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" };

const decode = (xml: string) => xml
    .replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex: string, decimal: string, name: string) => hex ? String.fromCodePoint(parseInt(hex, 16)) : decimal ? String.fromCodePoint(Number(decimal)) : ENTITIES[name] ?? all)
    // Excel writes characters which XML does not allow like this
    .replace(/_x([\da-f]{4})_/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\r\n?/g, "\n");

const attribute = (tag: string, name: string) => {
    const found = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag);

    return found ? decode(found[1] ?? found[2]) : undefined;
};

/** Prefixes of elements are optional, and Excel never uses them */
const elements = (xml: string, name: string) => Array.from(xml.matchAll(new RegExp(`<(?:\\w+:)?${name}(\\s[^>]*?)?(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${name}>)`, "g")), ([, attributes = "", content = ""]) => ({ attributes, content }));

/** The text of a cell can be in several parts with their own format. Pronunciation hints (rPh) are no part of it. */
const richText = (xml: string) => elements(xml.replace(/<(?:\w+:)?rPh[\s\S]*?<\/(?:\w+:)?rPh>/g, ""), "t").map(t => decode(t.content)).join("");

/** Excel stores dates as the number of days since 1900, only the format of the cell tells that it is one */
const dateStyles = (styles: string): Array<boolean> => {
    const custom = new Map(elements(styles, "numFmt").map(f => [attribute(f.attributes, "numFmtId"), attribute(f.attributes, "formatCode") ?? ""]));

    return elements(elements(styles, "cellXfs")[0]?.content ?? "", "xf").map(xf => {
        const id = attribute(xf.attributes, "numFmtId");
        const format = custom.get(id);

        // Text in quotes, colours and currencies are no part of the date
        return format === undefined ? /^(1[4-9]|2[0-2]|4[5-7])$/.test(id ?? "") : /[dmyhs]/i.test(format.replace(/"[^"]*"|\\.|\[[^\]]*\]/g, ""));
    });
};

const formatDate = (days: number, since1904: boolean): string => {
    const [date, time] = new Date(Math.round((days + (since1904 ? 1462 : 0) - 25569) * 86400) * 1000).toISOString().slice(0, 16).split("T");

    return days < 1 ? time : time === "00:00" ? date : `${date} ${time}`;
};

/**
 * Reads the text of all visible sheets of an Excel workbook (.xlsx, .xlsm)
 */
export const readWorkbook = (data: Buffer): Array<TableRow> => {
    if (data.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0]))) {
        throw new Error("This is an old Excel file (.xls) or one with a password. Open it in Excel and save it as .xlsx without a password.");
    }

    let files: Map<string, () => string>;

    try {
        files = unzip(data);
    }
    catch (e) {
        throw new Error(BROKEN, { cause: e });
    }

    const read = (name: string) => files.get(name)?.();
    const workbook = read("xl/workbook.xml");

    if (!workbook) {
        throw new Error(BROKEN);
    }

    const targets = new Map(elements(read("xl/_rels/workbook.xml.rels") ?? "", "Relationship").map(r => [attribute(r.attributes, "Id"), attribute(r.attributes, "Target") ?? ""]));
    const shared = elements(read("xl/sharedStrings.xml") ?? "", "si").map(si => richText(si.content));

    const dates = dateStyles(read("xl/styles.xml") ?? "");
    const since1904 = /date1904\s*=\s*["'](1|true)/.test(workbook);

    return elements(workbook, "sheet").filter(s => !/hidden/i.test(attribute(s.attributes, "state") ?? "")).flatMap(({ attributes }) => {
        const sheet = attribute(attributes, "name") ?? "";
        const target = targets.get(attribute(attributes, "r:id")) ?? "";
        const xml = read(target.startsWith("/") ? target.slice(1) : `xl/${target}`) ?? "";

        return elements(xml, "row").map(({ attributes: row, content }) => {
            const cells = elements(content, "c").flatMap(({ attributes: cell, content: inner }) => {
                const type = attribute(cell, "t");
                const value = elements(inner, "v")[0]?.content ?? "";
                const isDate = (!type || type === "n") && !!value && dates[Number(attribute(cell, "s"))];
                const text = isDate ? formatDate(Number(value), since1904) : type === "s" ? shared[Number(value)] ?? "" : type === "inlineStr" ? richText(inner) : type === "b" ? (value === "1" ? "TRUE" : "FALSE") : decode(value);

                return text.trim() ? [[(attribute(cell, "r") ?? "").replace(/\d+$/, ""), text.trim()]] : [];
            });

            return { sheet, number: Number(attribute(row, "r")), cells: Object.fromEntries(cells) };
        }).filter(r => Object.keys(r.cells).length);
    });
};

const columnName = (index: number): string => (index >= 26 ? columnName(Math.floor(index / 26) - 1) : "") + String.fromCharCode(65 + index % 26);

/**
 * Reads a CSV file. The separator is the one which Excel used, which depends on the country.
 */
export const readCsv = (data: Buffer): Array<TableRow> => {
    let text: string;

    try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(data);
    }
    catch {
        // What Excel writes unless one asks for UTF-8
        text = new TextDecoder("windows-1252").decode(data);
    }

    const firstLine = text.replace(/"[^"]*"/g, "").split(/\r?\n/, 1)[0];
    const separator = [";", ",", "\t"].reduce((best, s) => firstLine.split(s).length > firstLine.split(best).length ? s : best);
    const rows: Array<Array<string>> = [[""]];
    let quoted = false;

    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        const row = rows.at(-1)!;

        if (quoted) {
            if (char === "\"" && text[i + 1] === "\"") {
                row[row.length - 1] += "\"";
                i++;
            }
            else if (char === "\"") {
                quoted = false;
            }
            else {
                row[row.length - 1] += char;
            }
        }
        else if (char === "\"" && !row.at(-1)) {
            quoted = true;
        }
        else if (char === separator) {
            row.push("");
        }
        else if (char === "\n") {
            rows.push([""]);
        }
        else if (char !== "\r") {
            row[row.length - 1] += char;
        }
    }

    return rows
        .map((row, i) => ({ sheet: "", number: i + 1, cells: Object.fromEntries(row.flatMap((cell, column) => cell.trim() ? [[columnName(column), cell.trim()]] : [])) }))
        .filter(r => Object.keys(r.cells).length);
};

/** Packs files into a zip archive, without making them smaller */
const zip = (files: Array<[name: string, content: string]>): Buffer => {
    const parts: Array<Buffer> = [];
    const directory: Array<Buffer> = [];
    let position = 0;

    for (const [name, text] of files) {
        const content = Buffer.from(text);
        // Version 2.0, names in UTF-8, stored, 1980-01-01
        const facts = Buffer.alloc(26);

        facts.writeUInt16LE(20, 0);
        facts.writeUInt16LE(0x800, 2);
        facts.writeUInt16LE(0x21, 8);
        facts.writeUInt32LE(crc32(content), 10);
        facts.writeUInt32LE(content.length, 14);
        facts.writeUInt32LE(content.length, 18);
        facts.writeUInt16LE(Buffer.byteLength(name), 22);

        const entry = Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), facts, Buffer.from(name), content]);
        const place = Buffer.alloc(14);

        place.writeUInt32LE(position, 10);
        directory.push(Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), facts, place, Buffer.from(name));
        parts.push(entry);
        position += entry.length;
    }

    const list = Buffer.concat(directory);
    const end = Buffer.alloc(22);

    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(files.length, 8);
    end.writeUInt16LE(files.length, 10);
    end.writeUInt32LE(list.length, 12);
    end.writeUInt32LE(position, 16);

    return Buffer.concat([...parts, list, end]);
};

// Control characters are not allowed in XML
// eslint-disable-next-line no-control-regex
const encode = (text: string) => text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Writes a table as Excel workbook (.xlsx). Texts stay texts, so nothing in them can become a formula, and accents are right in every country.
 *
 * @param rows The first one has the titles of the columns
 */
export const writeWorkbook = (sheet: string, rows: Array<Array<string | number | undefined>>): Buffer => {
    const HEAD = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n";
    const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    const OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
    const widths = rows[0].map((_, i) => Math.min(60, Math.max(...rows.map(r => String(r[i] ?? "").length)) + 3));
    // ponytail: up to 26 columns, which is enough for results
    const place = (row: number, column: number) => `r="${String.fromCharCode(65 + column)}${row + 1}"`;
    const cell = (value: string | number | undefined, row: number, column: number) => value === undefined || value === "" ? ""
        : typeof value === "number" ? `<c ${place(row, column)}><v>${value}</v></c>`
            // Longer texts are refused by Excel
            : `<c ${place(row, column)} t="inlineStr" s="${row ? 2 : 1}"><is><t xml:space="preserve">${encode(value.slice(0, 32_000))}</t></is></c>`;

    return zip([
        ["[Content_Types].xml", `${HEAD}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
        ["_rels/.rels", `${HEAD}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
        ["xl/workbook.xml", `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${OFFICE}"><sheets><sheet name="${encode(sheet)}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
        ["xl/_rels/workbook.xml.rels", `${HEAD}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${OFFICE}/styles" Target="styles.xml"/></Relationships>`],
        ["xl/styles.xml", `${HEAD}<styleSheet xmlns="${MAIN}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/><xf xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs></styleSheet>`],
        ["xl/worksheets/sheet1.xml", `${HEAD}<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((width, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`).join("")}</cols><sheetData>${rows.map((row, i) => `<row r="${i + 1}">${row.map((value, column) => cell(value, i, column)).join("")}</row>`).join("")}</sheetData></worksheet>`]
    ]);
};
