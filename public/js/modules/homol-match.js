// ============================================================
//  DataB Flow · modules/homol-match.js
//  Empareja valores contra los canónicos y variantes de una librería.
// ============================================================

// Hasta este largo (o si tiene números) la variante solo coincide como palabra completa
const WHOLE_WORD_MAX = 4;

// Sin mayúsculas, acentos ni puntuación; "12:30", "12:30hs.." y "12:30 Hs" quedan iguales
export function normalizeTerm(value) {
  return String(value ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/(?<!\d)(\d{1,2})\s*:\s*(\d{2})(\s*(hs|h|s)(?![a-z0-9]))?/g, ' $1h$2 ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function createMatcher(entries) {
  const terms = new Map(); // término normalizado → Set de canónicos
  for (const entry of entries || []) {
    const canonical = (entry.canonical || '').trim();
    if (!canonical) continue;
    for (const raw of [canonical, ...(entry.variants || [])]) {
      const term = normalizeTerm(raw);
      if (term.length < 2) continue;
      if (!terms.has(term)) terms.set(term, new Set());
      terms.get(term).add(canonical);
    }
  }

  const resolve = (hits, kind) => {
    const found = new Set(hits.flatMap(term => [...terms.get(term)]));
    if (!found.size) return null;
    return found.size === 1
      ? { canonical: [...found][0], kind, candidates: [...found] }
      : { canonical: null, kind: 'ambiguous', candidates: [...found] };
  };

  return function match(values) {
    const texts = (values || []).map(normalizeTerm).filter(Boolean);
    const exact = resolve(texts.filter(t => terms.has(t)), 'exact');
    if (exact) return exact;

    const hits = [...terms.keys()].filter(term => {
      const wholeWord = term.length <= WHOLE_WORD_MAX || /\d/.test(term);
      return texts.some(t => wholeWord ? ` ${t} `.includes(` ${term} `) : t.includes(term));
    });
    // "gerente de proyecto" como variante pesa más que "gerente" y "proyecto" sueltos
    const specific = hits.filter(a => !hits.some(b => b !== a && ` ${b} `.includes(` ${a} `)));
    return resolve(specific, 'partial');
  };
}
