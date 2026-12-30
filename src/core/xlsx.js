// Schreibt Excel-Dateien (.xlsx): ein ZIP mit XML-Dateien. Nur Schreiben, ohne Formeln.
// Global: Xlsx. Benutzt kein anderes Modul.
'use strict';
const Xlsx = (() => {
  const TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'http://schemas.openxmlformats.org/';
  const MAX = 32767; // mehr Zeichen erlaubt Excel in einer Zelle nicht

  // Steuerzeichen und halbe Emojis sind in XML verboten; "_x0041_" würde Excel als Zeichen lesen.
  const escape = (text) => text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|\p{Surrogate}/gu, '')
    .replace(/\r\n?/g, '\n').replace(/_(?=x[0-9a-f]{4}_)/gi, '_x005F_').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // 0 -> A, 26 -> AA
  const letter = (n) => (n >= 26 ? letter(Math.floor(n / 26) - 1) : '') + String.fromCharCode(65 + n % 26);

  // "2026-12-30" -> Tageszahl von Excel; null, wenn es kein Datum ab 1901 ist
  function serial(text) {
    const [, y, m, d] = /^(\d{4})-(\d\d)-(\d\d)$/.exec(text) || [];
    const time = Date.UTC(y, m - 1, d), date = new Date(time);
    return y > 1900 && date.getUTCMonth() === m - 1 && date.getUTCDate() === Number(d) ? Math.round((time - Date.UTC(1899, 11, 30)) / 86400000) : null;
  }

  // Zellformate, Reihenfolge wie in STYLES
  const STYLE = { head: 1, text: 2, quoted: 3, date: 4, money: 5 };
  const STYLES = `${HEAD}<styleSheet xmlns="${NS}spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd\\.mm\\.yyyy"/></numFmts>`
    + '<fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>'
    + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEAE2D6"/><bgColor indexed="64"/></patternFill></fill></fills>'
    + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + '<cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>'
    + '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" quotePrefix="1"/>'
    + '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>'
    + '<cellStyles count="1"><cellStyle name="Standard" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  function cell(ref, value, type) {
    if (value === '' || value === null || value === undefined) return '';
    const text = String(value).trim();
    if (type === 'number' && /^-?\d+(\.\d+)?$/.test(text)) return `<c r="${ref}"><v>${Number(text)}</v></c>`;
    if (type === 'money' && /^\d+([.,]\d{1,2})?$/.test(text)) return `<c r="${ref}" s="${STYLE.money}"><v>${Number(text.replace(',', '.'))}</v></c>`;
    const day = type === 'date' && serial(text);
    if (day) return `<c r="${ref}" s="${STYLE.date}"><v>${day}</v></c>`;
    // Als Text gespeichert rechnet Excel nichts aus; quotePrefix hält das auch nach dem Bearbeiten der Zelle so.
    const style = type === 'head' ? STYLE.head : /^[=+\-@]/.test(text) ? STYLE.quoted : STYLE.text;
    return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escape(text.slice(0, MAX))}</t></is></c>`;
  }

  // columns: [{ title, width, type }], type: text (Vorgabe), number, date oder money. rows: Listen mit Werten.
  function sheetXml({ columns, rows }) {
    const last = letter(columns.length - 1), area = `A1:${last}${rows.length + 1}`;
    const line = (values, n, type) => `<row r="${n}">${values.map((v, i) => cell(letter(i) + n, v, type || columns[i].type)).join('')}</row>`;
    return `${HEAD}<worksheet xmlns="${NS}spreadsheetml/2006/main"><dimension ref="${area}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
      + `<sheetFormatPr defaultRowHeight="15"/><cols>${columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width || 14}" customWidth="1"/>`).join('')}</cols>`
      + `<sheetData>${line(columns.map((c) => c.title), 1, 'head')}${rows.map((r, i) => line(r, i + 2)).join('')}</sheetData><autoFilter ref="${area}"/>`
      + `<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape"/><ignoredErrors><ignoredError sqref="${area}" numberStoredAsText="1"/></ignoredErrors></worksheet>`;
  }

  // ---- ZIP
  const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc32 = (bytes) => { let c = 0xffffffff; for (const b of bytes) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  // Ältere Browser können nicht packen, dann bleibt die Datei nur größer.
  async function deflate(bytes) {
    try { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); } catch { return null; }
  }
  async function zip(files) {
    const now = new Date(), time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1, date = now.getFullYear() - 1980 << 9 | now.getMonth() + 1 << 5 | now.getDate();
    const parts = [], index = [];
    let offset = 0, indexSize = 0;
    // fields: [Bytes, Wert] nacheinander, kleinste Stelle zuerst
    const header = (fields) => { const out = new DataView(new ArrayBuffer(fields.reduce((sum, [size]) => sum + size, 0))); let at = 0; for (const [size, value] of fields) { if (size === 4) out.setUint32(at, value, true); else out.setUint16(at, value, true); at += size; } return new Uint8Array(out.buffer); };
    for (const [name, text] of files) {
      const label = new TextEncoder().encode(name), raw = new TextEncoder().encode(text), packed = await deflate(raw), body = packed || raw;
      const common = [[2, 20], [2, 0x800], [2, packed ? 8 : 0], [2, time], [2, date], [4, crc32(raw)], [4, body.length], [4, raw.length], [2, label.length], [2, 0]];
      const local = header([[4, 0x04034b50], ...common]), entry = header([[4, 0x02014b50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]);
      parts.push(local, label, body);
      index.push(entry, label);
      offset += local.length + label.length + body.length;
      indexSize += entry.length + label.length;
    }
    return new Blob([...parts, ...index, header([[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, indexSize], [4, offset], [2, 0]])], { type: TYPE });
  }

  // sheets: [{ name, columns, rows }]. Ergibt die Datei als Blob.
  function build(sheets) {
    const each = (make) => sheets.map((s, i) => make(s, i + 1)).join('');
    const REL = `${NS}officeDocument/2006/relationships`, PACKAGE = `${NS}package/2006`, MAIN = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
    // Der Filter braucht den verborgenen Namen, die Titelzeile wiederholt sich beim Drucken.
    const names = each((s, n) => `<definedName name="_xlnm._FilterDatabase" localSheetId="${n - 1}" hidden="1">'${escape(s.name)}'!$A$1:$${letter(s.columns.length - 1)}$${s.rows.length + 1}</definedName>`)
      + each((s, n) => `<definedName name="_xlnm.Print_Titles" localSheetId="${n - 1}">'${escape(s.name)}'!$1:$1</definedName>`);
    return zip([
      ['[Content_Types].xml', `${HEAD}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${MAIN}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${MAIN}.styles+xml"/>${each((s, n) => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="${MAIN}.worksheet+xml"/>`)}</Types>`],
      ['_rels/.rels', `${HEAD}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `${HEAD}<workbook xmlns="${NS}spreadsheetml/2006/main" xmlns:r="${REL}"><sheets>${each((s, n) => `<sheet name="${escape(s.name)}" sheetId="${n}" r:id="rId${n}"/>`)}</sheets><definedNames>${names}</definedNames></workbook>`],
      ['xl/_rels/workbook.xml.rels', `${HEAD}<Relationships xmlns="${PACKAGE}/relationships">${each((s, n) => `<Relationship Id="rId${n}" Type="${REL}/worksheet" Target="worksheets/sheet${n}.xml"/>`)}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', STYLES],
      ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)]),
    ]);
  }

  return { build, sheetXml, serial };
})();
