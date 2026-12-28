// Excel-Dateien, ZIP-Archive und als .xls getarnte Tabellen lesen. Alle Werte sind erfunden.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { readFileSync } from 'node:fs';
import './setup.mjs';
import { inflate, unzip, openBinary, markupTables, serialText, binaryKind } from '../../src/tabellen.js';
import { readFile } from '../../src/dateiimport.js';

const enc = (s) => new TextEncoder().encode(s);
const p2 = (n) => String(n).padStart(2, '0');

/** ZIP-Archiv aus {Name: Inhalt}, zum Teil gepackt, zum Teil roh */
function zip(files, { store = [], encrypted = false } = {}) {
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
function xlsx(sheets, { strings = [], date1904 = false, prefix = '' } = {}) {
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
const serial = (d) => (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()) - Date.UTC(1899, 11, 30)) / 86400000;
const start = new Date(2026, 10, 2);
const quarter = (i) => new Date(start.getTime() + i * 900000);

test('DEFLATE: gleiches Ergebnis wie zlib, für alle Blockarten', () => {
  const make = (n, kind) => Uint8Array.from({ length: n }, (_, i) => (kind === 0 ? (i * 7919 + (i >> 3) * 31) & 255 : kind === 1 ? 48 + (i % 10) : 65 + ((i * i) % 23)));
  for (const n of [0, 1, 3, 257, 40000, 90000]) for (const kind of [0, 1, 2]) for (const level of [0, 1, 9]) for (const strategy of [zlib.constants.Z_DEFAULT_STRATEGY, zlib.constants.Z_FIXED, zlib.constants.Z_HUFFMAN_ONLY]) {
    const src = make(n, kind);
    assert.deepEqual(Buffer.from(inflate(zlib.deflateRawSync(src, { level, strategy }), n)), Buffer.from(src));
  }
  // ohne Angabe der Größe, und kaputte Daten
  assert.equal(inflate(zlib.deflateRawSync(make(50000, 1))).length, 50000);
  assert.throws(() => inflate(Uint8Array.from([0xff, 0xff, 0xff])));
  assert.throws(() => inflate(zlib.deflateRawSync(make(5000, 2)).subarray(0, 40)));
});

test('Excel: Texte, Zahlen, Datum und Uhrzeit, leere Zellen', () => {
  const rows = '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="D1" t="inlineStr"><is><t>Status &amp; mehr</t></is></c></row>'
    + '<row r="3"><c r="A3" s="1"><v>46328.010416666664</v></c><c r="B3"><v>0.21199999999999999</v></c><c r="C3" s="1"/><c r="D3" t="str"><f>A1</f><v>ok</v></c></row>'
    + '<row r="4"><c r="A4" s="2"><v>46329</v></c><c r="B4" s="3"><v>7.1E-2</v></c><c r="D4" t="b"><v>1</v></c></row>'
    + '<row r="5"><c s="1"><v>0.5</v></c><c><v>12</v></c></row><row r="6"><c r="A6"/></row>';
  const strings = ['<t>Beginn</t>', '<r><t>Ver</t></r><r><rPr/><t xml:space="preserve">brauch </t></r><rPh><t>x</t></rPh>'];
  const want = [['Beginn', 'Verbrauch', '', 'Status & mehr'], ['2026-11-02 00:15', '0.212', '', 'ok'], ['2026-11-03', '0.071', '', '1'], ['12:00', '12']];
  for (const prefix of ['', 'x']) {
    const sheet = prefix ? rows.replace(/<(\/?)(\w)/g, `<$1${prefix}:$2`) : rows;
    const text = prefix ? strings.map((s) => s.replace(/<(\/?)(\w)/g, `<$1${prefix}:$2`)) : strings;
    const book = openBinary(xlsx({ 'Lastprofil & Co': sheet }, { strings: text, prefix }));
    assert.equal(book.kind, 'xlsx');
    assert.deepEqual(book.sheets, [{ name: 'Lastprofil & Co', rows: want }].map((s) => (prefix ? { ...s, name: 'Lastprofil & Co' } : s)));
  }
  assert.equal(serialText(46328.010416666664), '2026-11-02 00:15');
  assert.equal(serialText(44866.010416666664, true), '2026-11-02 00:15'); // Zählung ab 1904
});

test('Excel mit Datumszellen wird wie eine CSV ausgewertet, auch bei Datum als bloßer Zahl', () => {
  const head = '<row r="1"><c r="A1" t="inlineStr"><is><t>Beginn</t></is></c><c r="B1" t="inlineStr"><is><t>Verbrauch (kWh)</t></is></c></row>';
  for (const style of [' s="1"', '']) {
    const rows = head + Array.from({ length: 192 }, (_, i) => `<row r="${i + 2}"><c r="A${i + 2}"${style}><v>${serial(quarter(i))}</v></c><c r="B${i + 2}"><v>${0.1 + (i % 4) / 100}</v></c></row>`).join('');
    const [f] = readFile('Export.xlsx', xlsx({ Tabelle1: rows }));
    assert.equal(f.ok, true, f.reason);
    const { points, interval } = f.result.meters[0].flows.consumption;
    assert.equal(interval, 900);
    assert.equal(points.length, 192);
    assert.equal(points[0].t, start.getTime());
    assert.ok(Math.abs(points.reduce((a, p) => a + p.v, 0) - 192 * 0.115) < 1e-9);
    assert.match(f.text.split('\n')[0], /^Beginn;Verbrauch \(kWh\)$/); // für den Bericht über den Aufbau
  }
});

test('Excel mit mehreren Blättern: Bezug und Einspeisung, die Richtung steht im Blattnamen', () => {
  const sheet = (v) => '<row r="1"><c r="A1" t="inlineStr"><is><t>Datum</t></is></c><c r="B1" t="inlineStr"><is><t>kWh</t></is></c></row>' + Array.from({ length: 96 }, (_, i) => `<row><c s="1"><v>${serial(quarter(i))}</v></c><c><v>${v}</v></c></row>`).join('');
  const [f] = readFile('Export.xlsx', xlsx({ Info: '<row><c t="inlineStr"><is><t>Erstellt im Portal</t></is></c></row>', Netzbezug: sheet(0.2), Einspeisung: sheet(0.5) }));
  assert.equal(f.ok, true);
  assert.deepEqual(f.result.meters[0].flows.consumption.points[5].v, 0.2);
  assert.deepEqual(f.result.meters[0].flows.feedin.points[5].v, 0.5);
  assert.equal(f.result.info.count, 192);
});

test('Altes Excel-Format: Export von Netz OÖ', () => {
  const buf = new Uint8Array(readFileSync(new URL('../fixtures/netzooe.xls', import.meta.url)));
  assert.equal(binaryKind(buf), 'xls');
  const { kind, sheets } = openBinary(buf);
  assert.equal(kind, 'xls');
  assert.equal(sheets[0].name, 'Wirk');
  assert.deepEqual(sheets[0].rows[0], ['Datum', 'kWh', 'kW', 'Status']);
  assert.deepEqual(sheets[0].rows[2], ['02.11.2026 00:15', '0.06', '0.24', 'VALID']);
  const [f] = readFile('Lastprofil.xls', buf);
  assert.equal(f.ok, true);
  assert.deepEqual(f.result.info.columns, ['kWh']);
  const pts = f.result.meters[0].flows.consumption.points;
  assert.equal(pts.length, 96);
  assert.equal(pts[0].t, start.getTime());
  assert.ok(Math.abs(pts.reduce((a, p) => a + p.v, 0) - 15.84) < 1e-9);
});

test('Als .xls gespeicherte HTML- und XML-Tabellen', () => {
  const cells = Array.from({ length: 96 }, (_, i) => { const d = quarter(i); return [`${p2(d.getDate())}.11.2026 ${p2(d.getHours())}:${p2(d.getMinutes())}`, '0,25']; });
  const html = `<html><head><style>td{x:y}</style></head><body><table border=1><tr><th>Beginn</th><th>Einspeisung&nbsp;(kWh)</th></tr>${cells.map((r) => `<tr><td>${r[0]}</td><td align="right"><b>${r[1]}</b></td></tr>`).join('\n')}</table></body></html>`;
  assert.deepEqual(markupTables(html)[0].rows[0], ['Beginn', 'Einspeisung (kWh)']);
  let [f] = readFile('Export.xls', enc(html));
  assert.equal(f.result.meters[0].flows.feedin.points.length, 96);
  const xml = `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Werte"><Table><Row><Cell><Data ss:Type="String">Beginn</Data></Cell><Cell ss:Index="3"><Data ss:Type="String">Verbrauch (kWh)</Data></Cell></Row>${Array.from({ length: 96 }, (_, i) => { const d = quarter(i); return `<Row><Cell><Data ss:Type="DateTime">2026-11-02T${p2(d.getHours())}:${p2(d.getMinutes())}:00.000</Data></Cell><Cell ss:Index="3"><Data ss:Type="Number">0.25</Data></Cell></Row>`; }).join('')}</Table></Worksheet></Workbook>`;
  assert.deepEqual(markupTables(xml)[0].rows[0], ['Beginn', '', 'Verbrauch (kWh)']);
  [f] = readFile('Export.xls', enc(xml));
  assert.equal(f.result.meters[0].flows.consumption.points.length, 96);
  assert.equal(f.result.meters[0].flows.consumption.points[0].t, start.getTime());
  assert.equal(markupTables('Datum;kWh\n01.01.2026;5'), null);
});

test('ZIP mit mehreren Dateien, Zählpunkt und Richtung aus dem Dateinamen', () => {
  const csv = (v) => 'Beginn;kWh\n' + Array.from({ length: 96 }, (_, i) => { const d = quarter(i); return `02.11.2026 ${p2(d.getHours())}:${p2(d.getMinutes())};${v}`; }).join('\n');
  const id = 'AT0010000000000000001000000012345';
  const buf = zip({ [`Export/${id}_Verbrauch.csv`]: csv('0,1'), [`Export/${id}_Einspeisung.csv`]: csv('0,2'), 'Export/Lies mich.pdf': '%PDF', '__MACOSX/._x.csv': 'x' });
  const got = readFile('Export.zip', buf);
  assert.deepEqual(got.map((f) => [f.name, f.ok]), [[`${id}_Verbrauch.csv`, true], [`${id}_Einspeisung.csv`, true]]);
  assert.deepEqual(got.map((f) => [f.result.meters[0].id, Object.keys(f.result.meters[0].flows)[0]]), [[id, 'consumption'], [id, 'feedin']]);
  assert.equal([...unzip(buf).keys()].length, 4);
});

test('Was nicht geht, wird benannt: PDF, Kennwort, beschädigt, kein bekannter Inhalt', () => {
  const reason = (name, buf) => readFile(name, buf)[0].reason;
  assert.equal(reason('Rechnung.pdf', enc('%PDF-1.7 …')), 'pdf');
  assert.equal(reason('x.zip', zip({ 'a.csv': 'x' }, { encrypted: true })), 'locked');
  assert.equal(reason('x.xlsx', xlsx({ A: '<row/>' }).subarray(0, 300)), 'unreadable');
  assert.equal(reason('x.zip', zip({ 'bild.png': 'x' })), 'unreadable');
  assert.equal(reason('x.xls', Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, ...new Array(600).fill(0)])), 'unreadable');
  assert.equal(reason('leer.xlsx', xlsx({ A: '' })), 'empty');
  assert.equal(reason('notiz.xlsx', xlsx({ A: '<row><c t="inlineStr"><is><t>a</t></is></c></row>'.repeat(5) })), 'no-dates');
});
