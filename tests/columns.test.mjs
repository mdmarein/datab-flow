import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapColumns, remapColumnState } from '../public/js/modules/columns.js';

const csv = (headers, ...rows) => ({ headers, rows });
const base = csv(['id', 'email', 'borrar'], ['1', 'a@x.com', 'z']);

test('sigue columnas movidas, borradas y renombradas', () => {
  assert.deepEqual(mapColumns(base, csv(['email', 'borrar'], ['a@x.com', 'z'])), [-1, 0, 1]);
  assert.deepEqual(mapColumns(base, csv(['nueva', 'id', 'correo', 'borrar'], ['', '1', 'a@x.com', 'z'])), [1, 2, 3]);
});

test('conserva lo excluido y exporta lo nuevo o renombrado', () => {
  const state = { colIdx: 1, emailColName: 'email', selectedColumns: [0, 1], csvOriginal: base };
  const patch = remapColumnState(state, base, csv(['nueva', 'id', 'correo', 'borrar'], ['', '1', 'a@x.com', 'z']));
  assert.equal(patch.colIdx, 2);
  assert.equal(patch.emailColName, 'correo');
  assert.deepEqual(patch.selectedColumns, [0, 1, 2]);
  assert.deepEqual(patch.csvOriginal.headers, ['id', 'correo', 'borrar']);
});

test('descarta una corrección pendiente sobre una celda editada', () => {
  const state = { colIdx: 1, valItems: [{ rowIdx: 0 }] };
  assert.deepEqual(remapColumnState(state, base, csv(base.headers, ['1', 'b@x.com', 'z'])).valItems, []);
});
