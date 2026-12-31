/**
 * country.js — Detección de país y formateo de teléfono
 * DataB Flow · Cleaning | Transformation | Governance · © 2026 mdmarein · GNU AGPLv3
 */

// Mapas internos (se construyen con buildCountryMaps)
let _tldMap   = {};   // tld → country obj  (ej: "ar" → {iso2:"AR", nameEs:"Argentina",...})
let _phoneMap = [];   // [{ prefix, country }] ordenado por longitud DESC
let _iso2Map  = {};   // iso2 → country obj
let _nameMap  = {};   // nameEs normalizada → country obj

const GENERIC_TLDS = new Set(['com','net','org','edu','gov','int','mil','info','biz','io','app','co']);

function _norm(s) {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/**
 * Construir mapas internos desde el array de países.
 * Debe llamarse una vez con los datos de country.json antes de usar las demás funciones.
 */
export function buildCountryMaps(countries) {
  _tldMap = {}; _iso2Map = {}; _phoneMap = []; _nameMap = {};
  for (const c of countries) {
    _tldMap[c.tld]   = c;
    _iso2Map[c.iso2] = c;
    _nameMap[_norm(c.nameEs)] = c;
    _phoneMap.push({ prefix: c.callingCode, country: c });
  }
  // Ordenar por longitud DESC para evitar falsos positivos (ej: "1" vs "1809")
  _phoneMap.sort((a, b) => b.prefix.length - a.prefix.length);
}

/**
 * Resolver país desde un valor ya presente en la columna País del CSV.
 * Acepta: iso2 ("AR"), nombre completo ("Argentina"), nombre normalizado ("argentina").
 */
export function resolveFromColumn(val) {
  if (!val?.trim()) return null;
  const t = val.trim();
  return _iso2Map[t.toUpperCase()] || _nameMap[_norm(t)] || null;
}

/**
 * Detectar país desde el TLD del email.
 * "usuario@gmail.com.ar" → Argentina
 * "usuario@empresa.co.uk" → Reino Unido
 */
export function detectCountryFromEmail(email) {
  if (!email?.includes('@')) return null;
  const domain = email.split('@')[1]?.toLowerCase() || '';
  const parts  = domain.split('.');
  const last   = parts[parts.length - 1];

  // ".co" solo es genérico como dominio suelto; ".com.co" es Colombia
  if (parts.length >= 3 && last === 'co' && /^(com|net|org|edu|gov)$/.test(parts[parts.length - 2])) {
    return _tldMap.co || null;
  }
  // TLD no genérico de 1 segmento (ej: .ar, .br, .mx)
  if (parts.length >= 2 && !GENERIC_TLDS.has(last) && _tldMap[last]) {
    return _tldMap[last];
  }
  // TLD de 2 segmentos (ej: co.uk, com.ar → "ar" ya cubierto arriba)
  if (parts.length >= 3) {
    const twoSeg = parts.slice(-2).join('.');
    if (_tldMap[twoSeg]) return _tldMap[twoSeg];
  }
  return null;
}

/**
 * Detectar país desde el número de teléfono.
 * Busca el prefijo internacional más largo que coincida con los primeros dígitos.
 */
export function detectCountryFromPhone(rawPhone) {
  // Solo un número internacional dice de qué país es: "1138865717" no es de Estados Unidos
  if (!isInternational(rawPhone)) return null;
  let digits = rawPhone.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length < 6) return null;
  for (const { prefix, country } of _phoneMap) {
    if (digits.startsWith(prefix)) return country;
  }
  return null;
}

export const isInternational = rawPhone => /^\s*(\+|00)/.test(rawPhone || '');

/**
 * Motivo por el que un teléfono no se puede convertir solo, o null.
 * 'multiple' | 'extension' | 'text' | 'short' | 'long'
 */
export function phoneIssue(rawPhone) {
  const s = String(rawPhone || '').trim();
  if (!s) return null;
  const parts = s.split(/[\/;|,]|\s[yo]\s/i).filter(p => p.replace(/\D/g, '').length >= 6);
  if (parts.length > 1) return 'multiple';
  if (/(int|interno|ext|x)\.?\s*\d+\s*$/i.test(s)) return 'extension';
  if (/\p{L}/u.test(s)) return 'text';
  const digits = s.replace(/\D/g, '').length;
  if (digits <= 5) return 'short';
  return digits >= 16 ? 'long' : null;
}

// Desde este largo, un número que empieza con el código de país ya lo incluye
const PREFIXED_LENGTH = { AR: 12, BR: 12, MX: 12 };

// Celular argentino escrito "área 15 número": internacional es 9 + área + número
function _argentine(national) {
  if (national.startsWith('15') && national.length === 10) return null; // falta el área
  if (national.length !== 12) return national;
  const at = national.startsWith('11') ? [2] : [3, 4];
  const area = at.find(n => national.slice(n, n + 2) === '15');
  return area ? '9' + national.slice(0, area) + national.slice(area + 2) : national;
}

/**
 * Formatear en formato +[callingCode][número].
 * Devuelve el original cuando no puede hacerlo sin adivinar.
 */
export function formatPhone(rawPhone, country) {
  if (!rawPhone?.trim() || phoneIssue(rawPhone)) return rawPhone;
  let digits = rawPhone.replace(/\D/g, '');
  const international = isInternational(rawPhone);
  if (digits.startsWith('00')) digits = digits.slice(2);
  const code = country?.callingCode;
  // Un "+" escrito manda, aunque el email sea de otro país
  if (international && !(code && digits.startsWith(code))) return '+' + digits;
  if (!code) return rawPhone;

  const prefixed = international || (digits.startsWith(code) && digits.length >= (PREFIXED_LENGTH[country.iso2] || 11));
  let national = prefixed ? digits.slice(code.length) : digits;
  if (country.iso2 !== 'IT') national = national.replace(/^0/, ''); // Italia conserva el 0
  if (country.iso2 === 'AR') national = _argentine(national);
  return national === null ? rawPhone : '+' + code + national;
}

/** Encontrar el país más frecuente en un array de step8Items */
export function mostFrequentCountry(step8Items) {
  const counts = {};
  for (const item of step8Items) {
    if (item.country?.iso2) {
      counts[item.country.iso2] = (counts[item.country.iso2] || { n: 0, c: item.country });
      counts[item.country.iso2].n++;
    }
  }
  const top = Object.values(counts).sort((a, b) => b.n - a.n)[0];
  return top?.c || null;
}
