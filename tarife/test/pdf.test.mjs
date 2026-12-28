import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pdfToText } from '../lib/text.mjs';

/** Kleinstes Preisblatt: eine Seite, jede Angabe an ihrer Stelle [x, y, Text] */
function sheet(items) {
  const text = items.map(([x, y, t]) => `BT /F1 10 Tf ${x} ${y} Td (${t}) Tj ET`).join('\n');
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'];
  let out = '%PDF-1.4\n';
  const at = objects.map((o, i) => { const p = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

test('Preisblatt als PDF: Zeilen von oben nach unten, Spalten von links nach rechts', async () => {
  process.env.OCR = '0';
  const text = await pdfToText(sheet([[50, 700, 'Arbeitspreis'], [300, 700, '12,34 Cent/kWh'], [50, 760, 'Strom Privat'], [300, 680, '3,50 Euro/Monat'], [50, 680, 'Grundpreis']]));
  assert.equal(text, 'Strom Privat\nArbeitspreis 12,34 Cent/kWh\nGrundpreis 3,50 Euro/Monat');
});

test('Zwei Preisblätter hintereinander, und eine kaputte Datei', async () => {
  process.env.OCR = '0';
  for (const t of ['Fix 2027', 'Flex 2027']) assert.equal(await pdfToText(sheet([[50, 700, t]])), t);
  await assert.rejects(pdfToText(Buffer.from('kein PDF')));
});
