import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatSample, splitColumn, addTextValue } from '../public/js/modules/prep.js';

test('formatea números en formato argentino', () => {
  assert.equal(formatSample('1234,5', 'number', '0.000,00'), '1.234,50');
});

test('inserta texto cada N caracteres', () => {
  assert.equal(addTextValue('ABCDEF', '-', 'between', false, 3), 'ABC-DEF');
});

// ── Fallas corregidas en la auditoría ──

test('no altera textos al formatear como número', () => {
  for (const value of ['12 cuotas', '12:30', '2026-12-29']) {
    assert.equal(formatSample(value, 'number', '0.000,00'), value);
  }
});

test('no multiplica un decimal escrito con punto', () => {
  assert.equal(formatSample('1234.56', 'number', '0.000,00'), '1.234,56');
});

test('no inventa fechas a partir de textos o números sueltos', () => {
  for (const value of ['5', 'Sala 2', '31/02/2027']) {
    assert.equal(formatSample(value, 'date', 'dd/mm/yyyy'), value);
  }
});

test('no repite nombres de columna al dividir', () => {
  const { csv } = splitColumn({ headers: ['n', 'n_2'], rows: [['a b', 'x']], sep: ',' }, 0, ' ');
  assert.equal(new Set(csv.headers).size, csv.headers.length);
});

test('sigue convirtiendo números, monedas y fechas válidas', () => {
  assert.equal(formatSample('$ 1.234,5', 'currency', '$0.000,00'), '$1.234,50');
  assert.equal(formatSample('-5', 'number', '0000'), '-0005');
  assert.equal(formatSample('2027-01-31', 'date', 'dd/mm/yyyy'), '31/01/2027');
  assert.equal(formatSample('1/2/27', 'date', 'dd/mm/yyyy'), '01/02/2027');
});
