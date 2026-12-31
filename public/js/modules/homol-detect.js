// ============================================================
//  DataB Flow · modules/homol-detect.js
//  Detecta qué columnas conviene homologar. No modifica datos.
// ============================================================

const CATEGORY_HEADER = /\b(tipo|cargo|puesto|profesion|ocupacion|reunion|turno|horario|rubro|actividad|industria|sector|especialidad|area|type|job|title|position|role|occupation|profession|meeting|shift|schedule|industry|activity)\b/;
const STOPWORDS = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'e', 'en', 'the', 'of', 'and']);
const MAX_KEYS_FUZZY = 1500;

const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const CONTENT_SKIP = [
  v => /@/.test(v),
  v => /^(https?:\/\/|www\.)/i.test(v),
  v => /^\d{4}-\d{2}-\d{2}([T\s].*)?$/.test(v) || /^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$/.test(v),
  v => /^[+()\-.\s\d]+$/.test(v),
];

function parseTime(v) {
  const m = v.toLowerCase().match(/^(\d{1,2})\s*[:h]\s*(\d{2})\s*(hs?|s)?\.*$/);
  return m && +m[1] < 24 && +m[2] < 60 ? `${m[1].padStart(2, '0')}:${m[2]}` : null;
}

function stemToken(t) {
  if (/\d/.test(t)) return t;
  if (t.length > 5 && /[^aeiou]es$/.test(t)) t = t.slice(0, -2);
  else if (t.length > 3 && t.endsWith('s')) t = t.slice(0, -1);
  // Género: Arquitecta → Arquitecto, Directora → Director
  if (t.length > 5 && t.endsWith('ora')) return t.slice(0, -1);
  if (t.length > 5 && t.endsWith('a')) return t.slice(0, -1) + 'o';
  return t;
}

function textKey(v) {
  const tokens = plain(v).split(/[^a-z0-9ñ]+/).filter(Boolean);
  const useful = tokens.filter(t => !STOPWORDS.has(t));
  return (useful.length ? useful : tokens).map(stemToken).sort().join(' ');
}

// Distancia de Damerau-Levenshtein acotada: corta apenas supera `max`
function withinDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return false;
  let prev2 = [], prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, prev2[j - 2] + 1);
      cur[j] = d;
    }
    if (Math.min(...cur) > max) return false;
    prev2 = prev; prev = cur;
  }
  return prev[b.length] <= max;
}

function isTypo(a, b) {
  const len = Math.min(a.length, b.length);
  if (len < 6) return false;
  if (a.replace(/\D/g, '') !== b.replace(/\D/g, '')) return false;
  return withinDistance(a, b, len >= 12 ? 2 : 1);
}

// Agrupa valores que parecen ser el mismo. Devuelve [[{value,count}], ...]
function clusterValues(counts) {
  const times = new Set([...counts.keys()].map(parseTime).filter(Boolean));
  const byKey = new Map();
  for (const [value, count] of counts) {
    let time = parseTime(value);
    if (!time) {
      // "12.3" es un 12:30 que perdió el cero; solo si ese horario existe en la columna
      const m = value.match(/^(\d{1,2})[.,](\d{1,2})$/);
      const guess = m && `${m[1].padStart(2, '0')}:${m[2].padEnd(2, '0')}`;
      if (guess && times.has(guess)) time = guess;
    }
    const key = time || textKey(value) || value;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push({ value, count });
  }

  const keys = [...byKey.keys()];
  const parent = keys.map((_, i) => i);
  const find = i => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  if (keys.length <= MAX_KEYS_FUZZY) {
    for (let i = 0; i < keys.length; i++) {
      for (let j = i + 1; j < keys.length; j++) {
        if (isTypo(keys[i], keys[j])) parent[find(i)] = find(j);
      }
    }
  }

  const clusters = new Map();
  keys.forEach((key, i) => {
    const root = find(i);
    if (!clusters.has(root)) clusters.set(root, []);
    clusters.get(root).push(...byKey.get(key));
  });
  return [...clusters.values()];
}

function analyzeColumn(header, values) {
  if (values.length < 2) return null;
  const mostly = test => values.filter(test).length > values.length * 0.6;
  if (CONTENT_SKIP.some(mostly)) return null;
  // Texto libre: valores largos o de muchas palabras
  if (values.reduce((a, v) => a + v.split(/\s+/).length, 0) / values.length > 6) return null;

  const counts = new Map();
  values.forEach(v => counts.set(v, (counts.get(v) || 0) + 1));
  if (counts.size < 2) return null;

  const clusters = clusterValues(counts);
  const variants = counts.size - clusters.length;
  const isCategory = CATEGORY_HEADER.test(plain(header).replace(/[_\-./]+/g, ' '));
  const repeats = clusters.length <= values.length / 2;

  let reason = null;
  if (variants > 0 && (isCategory || (values.length >= 4 && clusters.length <= values.length * 0.7))) reason = 'variants';
  else if (isCategory && repeats) reason = 'category';
  if (!reason) return null;

  const total = c => c.reduce((a, x) => a + x.count, 0);
  const sorted = [...clusters].sort((a, b) => total(b) - total(a));
  const examples = reason === 'variants'
    ? sorted.filter(c => c.length > 1).sort((a, b) => b.length - a.length)[0]
    : sorted.map(c => c[0]);

  return {
    reason,
    uniques: counts.size,
    groups:  clusters.length,
    examples: [...examples].sort((a, b) => b.count - a.count).slice(0, 3).map(x => x.value),
  };
}

export function detectHomologColumns(headers, rows, excludeIdxs = new Set()) {
  const found = [];
  headers.forEach((header, colIdx) => {
    if (excludeIdxs.has(colIdx)) return;
    const values = rows.map(r => String(r[colIdx] ?? '').trim()).filter(Boolean);
    const result = analyzeColumn(header || '', values);
    if (result) found.push({ colIdx, header, ...result });
  });
  return found;
}
