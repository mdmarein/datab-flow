import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseJSONReply, cleanTagReply, isRemoteProvider } from '../public/js/modules/ai.js';

test('lee el JSON aunque venga en un bloque de código o rodeado de texto', () => {
  assert.deepEqual(parseJSONReply('```json\n{"canonical":"A"}\n```'), { canonical: 'A' });
  assert.deepEqual(parseJSONReply('Claro: {"canonical":null} listo'), { canonical: null });
  assert.equal(parseJSONReply('no sé'), null);
});

test('limpia la sugerencia de tag y descarta las vacías o los párrafos', () => {
  assert.equal(cleanTagReply(' "VIP". '), 'VIP');
  for (const reply of ['(vacío)', 'vacío', 'ninguno', '', 'No encontré un tag\nporque…', 'x'.repeat(80)]) assert.equal(cleanTagReply(reply), '');
});

test('distingue un proveedor local de uno en la nube', () => {
  assert.equal(isRemoteProvider('http://localhost:11434/v1/chat/completions'), false);
  assert.equal(isRemoteProvider('http://127.0.0.1:11434/v1/chat/completions'), false);
  assert.equal(isRemoteProvider('https://api.openai.com/v1/chat/completions'), true);
});
