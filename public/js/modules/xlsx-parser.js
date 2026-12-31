/**
 * xlsx-parser.js — Parser de archivos XLSX sin dependencias externas
 * Usa DecompressionStream (API nativa del browser) para descomprimir el ZIP.
 * Requiere: Chrome 80+, Firefox 113+, Safari 16.4+
 * DataB Flow · Cleaning | Transformation | Governance · © 2026 mdmarein · GNU AGPLv3
 */

// ── Firmas ZIP (little-endian uint32) ──────────────────────────
const SIG_EOCD = 0x06054b50;
const SIG_CD   = 0x02014b50;
const SIG_LFH  = 0x04034b50;

// ── ZIP: End of Central Directory ─────────────────────────────
function _findEOCD(view) {
  // EOCD mínimo 22 bytes desde el final; comentario ZIP max 65535 bytes
  const start = Math.max(0, view.byteLength - 65557);
  for (let i = view.byteLength - 22; i >= start; i--) {
    if (view.getUint32(i, true) === SIG_EOCD) return i;
  }
  throw new Error('Archivo XLSX inválido — no se encontró EOCD en el ZIP');
}

// ── ZIP: Central Directory → Map<filename, {localOffset, compressedSize, method}> ──
function _parseCentralDirectory(buf) {
  const view = new DataView(buf);
  const eocd = _findEOCD(view);
  const cdOffset   = view.getUint32(eocd + 16, true);
  const numEntries = view.getUint16(eocd + 10, true);
  const td  = new TextDecoder();
  const map = new Map();

  let pos = cdOffset;
  for (let i = 0; i < numEntries; i++) {
    if (view.getUint32(pos, true) !== SIG_CD) break;
    const method         = view.getUint16(pos + 10, true);
    const compressedSize = view.getUint32(pos + 20, true);
    const filenameLen    = view.getUint16(pos + 28, true);
    const extraLen       = view.getUint16(pos + 30, true);
    const commentLen     = view.getUint16(pos + 32, true);
    const localOffset    = view.getUint32(pos + 42, true);
    const filename       = td.decode(new Uint8Array(buf, pos + 46, filenameLen));
    map.set(filename, { localOffset, compressedSize, method });
    pos += 46 + filenameLen + extraLen + commentLen;
  }
  return map;
}

// ── ZIP: extraer y descomprimir una entrada ─────────────────────
async function _extract(buf, { localOffset, compressedSize, method }) {
  const view = new DataView(buf);
  if (view.getUint32(localOffset, true) !== SIG_LFH)
    throw new Error('Encabezado de archivo local inválido en el ZIP');

  const fnLen = view.getUint16(localOffset + 26, true);
  const exLen = view.getUint16(localOffset + 28, true);
  const data  = new Uint8Array(buf, localOffset + 30 + fnLen + exLen, compressedSize);

  if (method === 0) return data; // stored — sin compresión

  // Deflate raw (method 8) — ZIP usa deflate sin wrapper zlib
  const ds     = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const reader = ds.readable.getReader();
  writer.write(data);
  writer.close();

  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.length; }
  return out;
}

const _td = new TextDecoder();

const _xml = text => new DOMParser().parseFromString(text, 'application/xml');

// ── XLSX: shared strings ────────────────────────────────────────
function _parseSharedStrings(xml) {
  return [..._xml(xml).querySelectorAll('si')].map(si => {
    const phonetic = new Set(si.querySelectorAll('rPh t')); // guía de lectura, no es parte del texto
    return [...si.querySelectorAll('t')].filter(t => !phonetic.has(t)).map(t => t.textContent).join('');
  });
}

// ── XLSX: formatos de fecha y hora ─────────────────────────────
function _formatKind(id, code = '') {
  if ((id >= 14 && id <= 17) || (id >= 27 && id <= 36) || (id >= 50 && id <= 58)) return 'date';
  if ((id >= 18 && id <= 21) || (id >= 45 && id <= 47)) return 'time';
  if (id === 22) return 'datetime';
  // Sin textos literales ni [colores]; [h], [m] y [s] son duraciones
  const bare = code.replace(/"[^"]*"|\\.|_.|\*.|\[(?![hms]+\])[^\]]*\]/gi, '').toLowerCase();
  if (bare.includes('general')) return null;
  const time = /[hs]/.test(bare);
  const date = /[yd]/.test(bare) || (!time && bare.includes('m'));
  if (date && time) return 'datetime';
  return date ? 'date' : time ? 'time' : null;
}

// Estilo de celda (índice en cellXfs) → 'date' | 'time' | 'datetime' | null
function _parseStyles(xml) {
  const doc = _xml(xml);
  const codes = new Map([...doc.querySelectorAll('numFmt')]
    .map(f => [+f.getAttribute('numFmtId'), f.getAttribute('formatCode') || '']));
  return [...doc.querySelectorAll('cellXfs xf')].map(xf => {
    const id = +xf.getAttribute('numFmtId');
    return _formatKind(id, codes.get(id));
  });
}

const _pad = n => String(n).padStart(2, '0');

// Número de serie de Excel → dd/mm/aaaa, HH:MM(:SS) o ambos
function _formatSerial(serial, kind, date1904) {
  const total = Math.round(serial * 86400);
  const days = Math.floor(total / 86400), secs = total % 86400;
  const clock = hours => `${_pad(hours)}:${_pad(Math.floor(secs / 60) % 60)}${secs % 60 ? ':' + _pad(secs % 60) : ''}`;
  if (kind === 'time') return clock(Math.floor(total / 3600)); // conserva duraciones de más de 24 h
  // Excel cuenta un 29/02/1900 que no existió
  const offset = date1904 ? days + 1462 : days < 60 ? days + 1 : days;
  const d = new Date(Date.UTC(1899, 11, 30) + offset * 86400000);
  const date = `${_pad(d.getUTCDate())}/${_pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
  return kind === 'datetime' ? `${date} ${clock(Math.floor(secs / 3600))}` : date;
}

// Sin notación científica ni restos de coma flotante. Los enteros largos no se tocan.
function _formatNumber(raw) {
  if (!/[.eE]/.test(raw) || !Number.isFinite(Number(raw))) return raw;
  return Number(raw).toLocaleString('en-US', { useGrouping: false, maximumSignificantDigits: 15 });
}

// ── XLSX: columna letra → índice (A→0, Z→25, AA→26…) ──────────
function _colIdx(letters) {
  let n = 0;
  for (const ch of letters) n = n * 26 + ch.charCodeAt(0) - 64;
  return n - 1;
}

function _cellValue(c, { shared, styles, date1904 }) {
  const t = c.getAttribute('t') || '';
  if (t === 'inlineStr') return [...c.querySelectorAll('is t')].map(n => n.textContent).join('');
  const v = c.querySelector('v');
  if (!v) return '';
  const raw = v.textContent;
  if (t === 's') return shared[parseInt(raw, 10)] ?? '';
  if (t === 'b') return raw === '1' ? 'TRUE' : 'FALSE';
  if (t === 'str' || t === 'e') return raw;
  const kind = styles[+c.getAttribute('s')];
  return kind && Number(raw) >= 0 ? _formatSerial(Number(raw), kind, date1904) : _formatNumber(raw);
}

// ── XLSX: parsear sheet XML → grilla 2D ────────────────────────
function _parseSheet(xml, context) {
  // Primera pasada: celdas con valor. La referencia es opcional: sin ella, sigue a la anterior
  const cells = [];
  let row = -1, maxRow = 0, maxCol = 0;
  for (const r of _xml(xml).querySelectorAll('row')) {
    row = r.getAttribute('r') ? parseInt(r.getAttribute('r'), 10) - 1 : row + 1;
    let col = -1;
    for (const c of r.querySelectorAll('c')) {
      const ref = c.getAttribute('r')?.match(/^([A-Z]+)\d+$/);
      col = ref ? _colIdx(ref[1]) : col + 1;
      const value = _cellValue(c, context);
      if (value === '') continue; // celdas con formato y sin dato no agregan filas ni columnas
      if (row > maxRow) maxRow = row;
      if (col > maxCol) maxCol = col;
      cells.push({ row, col, value });
    }
  }

  if (cells.length === 0) return [];

  // Construir grilla
  const grid = Array.from({ length: maxRow + 1 }, () => new Array(maxCol + 1).fill(''));
  for (const { row, col, value } of cells) grid[row][col] = value;
  return grid;
}

// ── API pública ─────────────────────────────────────────────────
/**
 * parseXLSX(arrayBuffer) → Promise<{ headers, rows, sep, sheetName }>
 * Misma forma que parseCSV: headers = array de strings, rows = array de arrays.
 * sep siempre es ',' (la salida CSV usa coma por defecto).
 */
export async function parseXLSX(arrayBuffer) {
  if (!('DecompressionStream' in window)) {
    throw new Error('Tu navegador no soporta XLSX. Usá Chrome 80+, Firefox 113+ o Safari 16.4+.');
  }

  const entries = _parseCentralDirectory(arrayBuffer);
  const read = async pattern => {
    const key = [...entries.keys()].find(k => pattern.test(k));
    return key ? _td.decode(await _extract(arrayBuffer, entries.get(key))) : null;
  };

  const sharedXml = await read(/xl\/sharedStrings\.xml$/i);
  const stylesXml = await read(/xl\/styles\.xml$/i);
  const bookXml   = await read(/xl\/workbook\.xml$/i);
  const relsXml   = await read(/xl\/_rels\/workbook\.xml\.rels$/i);

  // Primera hoja visible según el orden del libro, no según el nombre del archivo
  const book   = bookXml ? _xml(bookXml) : null;
  const sheets = book ? [...book.querySelectorAll('sheet')] : [];
  const first  = sheets.find(s => !/hidden/i.test(s.getAttribute('state') || '')) || sheets[0];
  const rel    = relsXml && first && [..._xml(relsXml).querySelectorAll('Relationship')]
    .find(r => r.getAttribute('Id') === first.getAttribute('r:id'));
  const target = rel ? rel.getAttribute('Target').replace(/^\//, '').replace(/^(?!xl\/)/, 'xl/') : null;

  const sheetKey = (target && entries.has(target) && target)
    || [...entries.keys()].find(k => /xl\/worksheets\/sheet1\.xml$/i.test(k))
    || [...entries.keys()].find(k => /xl\/worksheets\/sheet\d+\.xml$/i.test(k));
  if (!sheetKey) throw new Error('No se encontró ninguna hoja de datos en el archivo XLSX');

  const grid = _parseSheet(_td.decode(await _extract(arrayBuffer, entries.get(sheetKey))), {
    shared:   sharedXml ? _parseSharedStrings(sharedXml) : [],
    styles:   stylesXml ? _parseStyles(stylesXml) : [],
    date1904: /^(1|true)$/.test(book?.querySelector('workbookPr')?.getAttribute('date1904') || ''),
  });
  if (grid.length === 0) throw new Error('La hoja XLSX está vacía o no tiene datos');

  const headers = grid[0].map(h => h.trim());
  const rows    = grid.slice(1);

  return { headers, rows, sep: ',', sheetName: first?.getAttribute('name') || 'Hoja1', grid };
}
