// ============================================================
//  DataB Flow · modules/columns.js
//  Reubica lo que los pasos saben de cada columna cuando el Editor las cambia.
// ============================================================

const INDEX_KEYS = [
  'colIdx', 'empresaIdx', 'paisIdx', 'telIdx', 'nameaiIdx', 'apellaiIdx',
  'confirmedNombreIdx', 'confirmedApellidoIdx', 'confirmedEmpresaIdx', 'confirmedTelIdx', 'confirmedPaisIdx',
  'homoTargetColIdx', 'tagSrcCol', 'tagTargetColIdx',
];
const INDEX_LIST_KEYS = ['fieldSelectedCols', 'homoSrcCols', 'homoRecommended'];
const NAME_KEYS = [
  'emailColName', 'confirmedNombreColName', 'confirmedApellidoColName',
  'confirmedEmpresaColName', 'confirmedTelColName', 'confirmedPaisColName',
];

const column = (csv, i) => JSON.stringify(csv.rows.map(r => r[i] ?? ''));

// Para cada columna vieja, su posición nueva (-1 si se borró).
// Primero por nombre; una renombrada se reconoce porque conserva los mismos valores.
export function mapColumns(oldCsv, newCsv) {
  const map = oldCsv.headers.map(() => -1);
  const used = new Set();
  const assign = (i, matches) => {
    const free = newCsv.headers.map((_, j) => j).filter(j => !used.has(j) && matches(j));
    const j = free.includes(i) ? i : free[0];
    if (j !== undefined) { map[i] = j; used.add(j); }
  };
  oldCsv.headers.forEach((name, i) => assign(i, j => newCsv.headers[j] === name));
  if (oldCsv.rows.length === newCsv.rows.length) {
    map.forEach((found, i) => {
      if (found >= 0) return;
      const values = column(oldCsv, i);
      assign(i, j => column(newCsv, j) === values);
    });
  }
  return map;
}

// Devuelve solo las claves del estado que hay que actualizar
export function remapColumnState(state, oldCsv, newCsv) {
  const map = mapColumns(oldCsv, newCsv);
  const move = i => (typeof i === 'number' && i >= 0 ? map[i] ?? -1 : i);
  const moveList = list => list.map(move).filter(i => i >= 0);
  const patch = {};

  for (const key of INDEX_KEYS) if (typeof state[key] === 'number') patch[key] = move(state[key]);
  for (const key of INDEX_LIST_KEYS) if (state[key]) patch[key] = moveList(state[key]);
  for (const key of NAME_KEYS) {
    const i = oldCsv.headers.indexOf(state[key]);
    if (i >= 0 && map[i] >= 0) patch[key] = newCsv.headers[map[i]];
  }

  // Selección de exportación: se conserva lo excluido; lo nuevo o renombrado sale
  if (state.selectedColumns) {
    const excluded = new Set(oldCsv.headers.map((_, i) => i).filter(i => !state.selectedColumns.includes(i)).map(move));
    const selected = newCsv.headers.map((_, j) => j).filter(j => !excluded.has(j));
    const all = selected.length === newCsv.headers.length;
    patch.selectedColumns     = all ? null : selected;
    patch.selectedColumnNames = all ? null : selected.map(j => newCsv.headers[j]);
  }

  if (state.fieldNorms) {
    patch.fieldNorms = Object.fromEntries(Object.entries(state.fieldNorms)
      .map(([i, norms]) => [move(+i), norms]).filter(([i]) => i >= 0));
  }
  if (state.homoSessions) {
    patch.homoSessions = state.homoSessions.map(s => ({ ...s, srcCols: moveList(s.srcCols), targetColIdx: move(s.targetColIdx) }));
  }
  if (state.emptyItems) {
    patch.emptyItems = state.emptyItems.map(item => {
      const at = move(item.at ?? item.colIdx);
      return { ...item, at, header: at >= 0 ? newCsv.headers[at] : item.header };
    });
  }

  // El log busca el valor original por nombre: sigue los renombres
  if (state.csvOriginal) {
    const headers = [...state.csvOriginal.headers];
    oldCsv.headers.forEach((name, i) => {
      const at = state.csvOriginal.headers.indexOf(name);
      if (at >= 0 && map[i] >= 0) headers[at] = newCsv.headers[map[i]];
    });
    patch.csvOriginal = { ...state.csvOriginal, headers };
  }

  Object.assign(patch, _dropStaleCorrections(state, oldCsv, newCsv, map));
  return patch;
}

// Una corrección pendiente no debe pisar una celda que el usuario cambió en el Editor
function _dropStaleCorrections(state, oldCsv, newCsv, map) {
  if (oldCsv.rows.length !== newCsv.rows.length) return {};
  const changed = (...cols) => new Set(oldCsv.rows.map((_, r) => r).filter(r => cols.some(i =>
    i >= 0 && map[i] >= 0 && (oldCsv.rows[r][i] ?? '') !== (newCsv.rows[r][map[i]] ?? ''))));
  const email = changed(state.colIdx);
  const names = changed(state.nameaiIdx, state.apellaiIdx);
  const place = changed(state.telIdx, state.paisIdx);
  const company = changed(state.empresaIdx);
  const patch = {};
  const keep = (key, rows) => {
    if (rows.size && state[key]) patch[key] = state[key].filter(item => !rows.has(item.rowIdx));
  };
  keep('valItems', email);
  keep('domItems', email);
  keep('nameaiItems', names);
  keep('step8Items', place);
  if (company.size && state.companyNorms) {
    patch.companyNorms = state.companyNorms
      .map(n => ({ ...n, rowIdxs: n.rowIdxs.filter(r => !company.has(r)) }))
      .filter(n => n.rowIdxs.length);
  }
  return patch;
}
