// ============================================================
//  DataB Flow · modules/empty-detect.js
//  Detecta columnas con celdas vacías que conviene completar.
// ============================================================

const CATEGORY_HEADER = /\b(fecha|date|reunion|turno|horario|tipo|cargo|puesto|profesion|ocupacion|rubro|actividad|industria|sector|especialidad|area|tarjeta|meeting|shift|schedule|type|job|title|position|role|occupation|profession|industry|activity)\b/;
const DOMINANT_SHARE = 0.8;

const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const cell  = (row, ci) => String(row[ci] ?? '').trim();

// Filas que cuentan: con algún dato y no descartadas por duplicado o palabra clave
const eligibleRows = (rows, skipRows) => rows
  .map((row, ri) => ({ row, ri }))
  .filter(({ row, ri }) => !skipRows.has(ri) && row.some(c => String(c ?? '').trim()));

// Lista toda columna con vacíos; `recommended` marca las que conviene completar
export function listEmptyColumns(headers, rows, { hidden = new Set(), noRecommend = new Set() } = {}, skipRows = new Set()) {
  const eligible = eligibleRows(rows, skipRows);
  const found = [];
  headers.forEach((header, colIdx) => {
    if (hidden.has(colIdx)) return;
    const counts = new Map();
    const emptyRows = [];
    for (const { row, ri } of eligible) {
      const v = cell(row, colIdx);
      if (v) counts.set(v, (counts.get(v) || 0) + 1);
      else emptyRows.push(ri);
    }
    if (!emptyRows.length) return;

    const filled = eligible.length - emptyRows.length;
    const values = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    const share = filled ? values[0][1] / filled : 0;
    const named = CATEGORY_HEADER.test(plain(header || '').replace(/[_\-./]+/g, ' '));
    const recommended = !noRecommend.has(colIdx) && filled >= 2 &&
      ((named && counts.size <= filled / 2) || (filled >= 3 && share >= DOMINANT_SHARE));

    found.push({
      colIdx, header, emptyRows, recommended,
      total:  eligible.length,
      share:  Math.round(share * 100),
      values: values.map(([v]) => v),
    });
  });
  return found;
}

// Escribe solo en celdas vacías de `targetRows`. mode 'prev' copia la fila de arriba;
// `overrides` (fila → texto escrito a mano) tiene prioridad sobre el valor general.
export function fillEmpty(rows, colIdx, targetRows, { mode, value, overrides = {} }, skipRows = new Set()) {
  const targets = new Set(targetRows);
  const out = rows.slice();
  const filled = new Map();
  let previous = '';
  for (const { row, ri } of eligibleRows(rows, skipRows)) {
    let current = cell(row, colIdx);
    if (!current && targets.has(ri)) {
      const fill = String(overrides[ri] || (mode === 'prev' ? previous : value) || '').trim();
      if (fill) {
        out[ri] = [...row];
        out[ri][colIdx] = current = fill;
        filled.set(ri, fill);
      }
    }
    if (current) previous = current;
  }
  return { rows: out, filled, count: filled.size };
}
