// Arma archivos XLSX mínimos (ZIP sin compresión) y suple DOMParser en Node.

export function makeXlsx(files) {
  const enc = new TextEncoder();
  const u16 = n => [n & 255, (n >> 8) & 255];
  const u32 = n => [...u16(n & 0xffff), ...u16(n >>> 16)];
  const local = [], central = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = enc.encode(name), d = enc.encode(text);
    const head = [...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(0), ...u32(0), ...u32(0),
      ...u32(d.length), ...u32(d.length), ...u16(n.length), ...u16(0), ...n];
    central.push(...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(0), ...u32(0), ...u32(0),
      ...u32(d.length), ...u32(d.length), ...u16(n.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0),
      ...u32(0), ...u32(offset), ...n);
    local.push(...head, ...d);
    offset += head.length + d.length;
  }
  const count = Object.keys(files).length;
  const end = [...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(count), ...u16(count),
    ...u32(central.length), ...u32(offset), ...u16(0)];
  return new Uint8Array([...local, ...central, ...end]).buffer;
}

export const sheet = rows => `<?xml version="1.0"?><worksheet><sheetData>${rows}</sheetData></worksheet>`;
export const text = (ref, value) => `<c r="${ref}" t="inlineStr"><is><t>${value}</t></is></c>`;
export const num = (ref, value) => `<c r="${ref}"><v>${value}</v></c>`;

// Sustituto mínimo de DOMParser: alcanza para el XML que lee xlsx-parser.js
class Node_ {
  constructor(name, attrs = {}) { this.name = name; this.attrs = attrs; this.children = []; }
  getAttribute(a) { return this.attrs[a] ?? null; }
  get textContent() { return this.children.map(c => (typeof c === 'string' ? c : c.textContent)).join(''); }
  _all() { return this.children.filter(c => typeof c !== 'string').flatMap(c => [c, ...c._all()]); }
  querySelectorAll(selector) {
    const [first, ...rest] = selector.split(' ');
    let found = this._all().filter(n => n.name === first);
    for (const part of rest) found = found.flatMap(n => n._all().filter(c => c.name === part));
    return found;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
}

const unescape = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

export function installDomParser() {
  globalThis.window = globalThis;
  globalThis.DOMParser = class {
    parseFromString(xml) {
      const root = new Node_('#doc');
      const stack = [root];
      for (const [token] of xml.matchAll(/<[^>]+>|[^<]+/g)) {
        if (token.startsWith('<?') || token.startsWith('<!')) continue;
        if (token.startsWith('</')) { stack.pop(); continue; }
        if (!token.startsWith('<')) { stack.at(-1).children.push(unescape(token)); continue; }
        const name = token.match(/^<([\w:]+)/)[1].split(':').pop();
        const attrs = Object.fromEntries([...token.matchAll(/([\w:]+)="([^"]*)"/g)].map(m => [m[1], unescape(m[2])]));
        const node = new Node_(name, attrs);
        stack.at(-1).children.push(node);
        if (!token.endsWith('/>')) stack.push(node);
      }
      return root;
    }
  };
}
