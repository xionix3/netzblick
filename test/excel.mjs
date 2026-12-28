// Baukasten für Excel-Dateien und ZIP-Archive in den Tests
import zlib from 'node:zlib';

/** ZIP-Archiv aus {Name: Inhalt}, zum Teil gepackt, zum Teil roh */
export function zip(files, { store = [], encrypted = false } = {}) {
  const parts = [], dir = [];
  let at = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = typeof content === 'string' ? Buffer.from(content) : Buffer.from(content), n = Buffer.from(name), raw = store.includes(name);
    const body = raw ? data : zlib.deflateRawSync(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(raw ? 0 : 8, 8); local.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(encrypted ? 1 : 0, 8); c.writeUInt16LE(raw ? 0 : 8, 10);
    c.writeUInt32LE(body.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    parts.push(local, n, body); dir.push(c, n);
    at += 30 + n.length + body.length;
  }
  const d = Buffer.concat(dir), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(d.length, 12); end.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...parts, d, end]));
}

/** Arbeitsmappe aus {Blattname: XML der Zeilen}; Format 1 ist Datum mit Uhrzeit, 2 nur Datum, 3 eine Zahl */
export function xlsx(sheets, { strings = [], date1904 = false, prefix = '' } = {}) {
  const x = prefix ? `${prefix}:` : '', names = Object.keys(sheets), ns = `xmlns${prefix ? `:${prefix}` : ''}="http://schemas.openxmlformats.org/spreadsheetml/2006/main"`;
  return zip({
    '[Content_Types].xml': '<Types/>',
    'xl/workbook.xml': `<${x}workbook ${ns} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><${x}workbookPr${date1904 ? ' date1904="1"' : ''}/><${x}sheets>${names.map((n, i) => `<${x}sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</${x}sheets></${x}workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships>${names.map((n, i) => `<Relationship Id="rId${i + 1}" Type="x" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`,
    'xl/styles.xml': `<${x}styleSheet ${ns}><${x}numFmts count="1"><${x}numFmt numFmtId="164" formatCode="dd\\.mm\\.yyyy\\ hh:mm"/></${x}numFmts><${x}cellXfs count="4"><${x}xf numFmtId="0"/><${x}xf numFmtId="164" applyNumberFormat="1"/><${x}xf numFmtId="14"/><${x}xf numFmtId="2"/></${x}cellXfs></${x}styleSheet>`,
    'xl/sharedStrings.xml': `<${x}sst ${ns}>${strings.map((s) => `<${x}si>${s}</${x}si>`).join('')}</${x}sst>`,
    ...Object.fromEntries(names.map((n, i) => [`xl/worksheets/sheet${i + 1}.xml`, `<${x}worksheet ${ns}><${x}cols><${x}col min="1" max="2"/></${x}cols><${x}sheetData>${sheets[n]}</${x}sheetData></${x}worksheet>`])),
  }, { store: ['xl/workbook.xml'] });
}
