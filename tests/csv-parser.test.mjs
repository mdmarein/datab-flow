import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCSV, tableFromGrid } from '../public/js/modules/parser.js';

test('CSV y grilla arman la tabla igual: sin filas vacías y desde la fila elegida', () => {
  const expected = { headers: ['email', 'nombre'], rows: [['a@x.com', 'Ana']] };
  assert.deepEqual(tableFromGrid([['Título', ''], ['', ''], ['email', 'nombre'], ['a@x.com', 'Ana']], 1), expected);
  assert.deepEqual(parseCSV('Título,\n\nemail,nombre\na@x.com,Ana', 1), { ...expected, sep: ',' });
});
