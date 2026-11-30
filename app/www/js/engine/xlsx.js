/* XLSX writer (stored zip, no compression library needed) and reader (DecompressionStream) for the device edition */
const enc = new TextEncoder();
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
const colName = (i) => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

export function zipStore(files) {
  const parts = []; const central = []; let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name); const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data; const crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true);
    parts.push(new Uint8Array(lh.buffer), name, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
    ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const cdLen = central.reduce((s, x) => s + x.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, cdLen, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
}

/* sheets: [{ name, title, rtl, columns:[{key,label,type,width}], rows, totals }] */
export function writeXlsx(sheets) {
  const sheetXml = sheets.map((sh) => {
    const rows = []; let r = 1;
    const cell = (c, v, type, style) => {
      const ref = colName(c) + r;
      if (v === null || v === undefined || v === '') return `<c r="${ref}" s="${style || 0}"/>`;
      if ((type === 'money' || type === 'number' || type === 'percent') && !isNaN(Number(v))) return `<c r="${ref}" s="${style || (type === 'money' ? 2 : type === 'percent' ? 4 : 3)}"><v>${Number(v)}</v></c>`;
      return `<c r="${ref}" t="inlineStr" s="${style || 0}"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
    };
    if (sh.title) { rows.push(`<row r="${r}">${cell(0, sh.title, 'text', 5)}</row>`); r += 2; }
    rows.push(`<row r="${r}">${sh.columns.map((c, i) => cell(i, c.label, 'text', 1)).join('')}</row>`); r++;
    for (const row of sh.rows) { rows.push(`<row r="${r}">${sh.columns.map((c, i) => cell(i, row[c.key], c.type)).join('')}</row>`); r++; }
    if (sh.totals) rows.push(`<row r="${r}">${sh.columns.map((c, i) => { const v = sh.totals[c.key]; return v === undefined ? cell(i, i === 0 ? 'الإجمالي | Total' : '', 'text', 6) : cell(i, v, c.type, c.type === 'money' ? 7 : 6); }).join('')}</row>`);
    const cols = sh.columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width || (c.type === 'money' ? 16 : 22)}" customWidth="1"/>`).join('');
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"${sh.rtl ? ' rightToLeft="1"' : ''}/></sheetViews><cols>${cols}</cols><sheetData>${rows.join('')}</sheetData></worksheet>`;
  });
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="0.0&quot;%&quot;"/></numFmts><fonts count="4"><font><sz val="10"/><name val="Tahoma"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Tahoma"/></font><font><b/><sz val="14"/><name val="Tahoma"/></font><font><b/><sz val="10"/><name val="Tahoma"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0F0F0F"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFDE7D4"/></patternFill></fill></fills><borders count="2"><border/><border><left style="thin"><color rgb="FFDDDDDD"/></left><right style="thin"><color rgb="FFDDDDDD"/></right><top style="thin"><color rgb="FFDDDDDD"/></top><bottom style="thin"><color rgb="FFDDDDDD"/></bottom></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="8"><xf fontId="0" borderId="1" applyBorder="1"/><xf fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/><xf fontId="0" numFmtId="164" borderId="1" applyNumberFormat="1" applyBorder="1"/><xf fontId="0" numFmtId="3" borderId="1" applyNumberFormat="1" applyBorder="1"/><xf fontId="0" numFmtId="165" borderId="1" applyNumberFormat="1" applyBorder="1"/><xf fontId="2" applyFont="1"/><xf fontId="3" fillId="3" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/><xf fontId="3" fillId="3" numFmtId="164" borderId="1" applyFont="1" applyFill="1" applyNumberFormat="1" applyBorder="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const blob = zipStore([
    { name: '[Content_Types].xml', data: `${X}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` },
    { name: '_rels/.rels', data: `${X}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: 'xl/workbook.xml', data: `${X}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${esc(String(s.name || 'Sheet' + (i + 1)).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `${X}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/styles.xml', data: styles },
    ...sheetXml.map((x, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: x })),
  ]);
  return new Blob([blob], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

/* ---------- reader ---------- */
async function inflate(raw) { const ds = new DecompressionStream('deflate-raw'); return new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(ds)).arrayBuffer()); }
async function unzip(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); const dec = new TextDecoder();
  let e = u8.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('not_a_zip');
  const count = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const out = {};
  for (let i = 0; i < count; i++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
    if (/^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/.test(name)) {
      const ds = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true); const raw = u8.subarray(ds, ds + csize);
      out[name] = dec.decode(method === 8 ? await inflate(raw) : raw);
    }
    p += 46 + nlen + xlen + clen;
  }
  return out;
}
const unxml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
export async function readXlsx(u8) {
  const files = await unzip(u8); const ss = [];
  if (files['xl/sharedStrings.xml']) for (const m of files['xl/sharedStrings.xml'].matchAll(/<si>([\s\S]*?)<\/si>/g)) ss.push(unxml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')));
  const sheet = Object.keys(files).filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort()[0]; if (!sheet) throw new Error('no_sheet');
  const rows = [];
  for (const rm of files[sheet].matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const row = [];
    for (const cm of rm[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1], body = cm[2] || ''; const ref = (attrs.match(/r="([A-Z]+)\d+"/) || [])[1];
      let ci = 0; if (ref) for (const ch of ref) ci = ci * 26 + (ch.charCodeAt(0) - 64); ci = ref ? ci - 1 : row.length;
      const t = (attrs.match(/t="(\w+)"/) || [])[1]; let v = (body.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
      if (t === 's') v = ss[Number(v)]; else if (t === 'inlineStr') v = unxml([...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((q) => q[1]).join(''));
      else if (v !== undefined) v = t === 'str' ? unxml(v) : (isNaN(Number(v)) ? unxml(v) : Number(v));
      row[ci] = v === undefined ? null : v;
    }
    rows.push(Array.from(row, (c) => (c === undefined ? null : c)));
  }
  return rows;
}
export async function parseSheet(u8, filename) {
  const name = String(filename || '').toLowerCase();
  if (name.endsWith('.csv') || !(u8[0] === 0x50 && u8[1] === 0x4b)) {
    const text = new TextDecoder().decode(u8).replace(/^﻿/, ''); const h = text.split('\n')[0];
    const delim = (h.match(/;/g) || []).length > (h.match(/,/g) || []).length ? ';' : ',';
    return text.split(/\r?\n/).filter((l) => l.trim()).map((l) => { const r = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === delim && !q) { r.push(cur); cur = ''; } else cur += ch; } r.push(cur); return r.map((c) => c.trim()); });
  }
  return readXlsx(u8);
}
export function mapBoq(rows) {
  const keys = { code: /^(code|item|no\.?|#|البند|رقم|م)$/i, description: /(desc|description|الوصف|البيان|item description)/i, unit: /^(unit|uom|الوحدة)$/i, qty: /(qty|quantity|الكمية)/i, rate: /(rate|unit price|price|السعر|سعر الوحدة|الفئة)/i };
  let hi = rows.findIndex((r) => r && r.some((c) => c && keys.description.test(String(c)))); const map = {};
  if (hi >= 0) rows[hi].forEach((c, i) => { for (const [k, re] of Object.entries(keys)) if (map[k] === undefined && c && re.test(String(c).trim())) map[k] = i; });
  else { hi = -1; Object.assign(map, { code: 0, description: 1, unit: 2, qty: 3, rate: 4 }); }
  const num = (v) => { if (v === null || v === undefined || v === '') return null; const n = Number(String(v).replace(/[, ]/g, '')); return Number.isFinite(n) ? n : null; };
  const out = []; let section = null;
  for (const r of rows.slice(hi + 1)) {
    if (!r) continue; const desc = r[map.description]; if (!desc || !String(desc).trim()) continue;
    const qty = num(r[map.qty]);
    if (qty === null && num(r[map.rate]) === null) { section = String(desc).trim().slice(0, 200); continue; }
    out.push({ code: map.code !== undefined && r[map.code] !== null && r[map.code] !== undefined ? String(r[map.code]).trim() : null, section, description: String(desc).trim(), unit: map.unit !== undefined ? (r[map.unit] || null) : null, qty: qty || 0, rate: map.rate !== undefined ? num(r[map.rate]) : null });
  }
  return out;
}
