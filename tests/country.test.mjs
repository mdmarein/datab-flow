import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCountryMaps, detectCountryFromEmail, detectCountryFromPhone, resolveFromColumn, formatPhone, phoneIssue } from '../public/js/modules/country.js';

const { countries } = JSON.parse(readFileSync(new URL('../data/country.json', import.meta.url)));
buildCountryMaps(countries);
const AR = resolveFromColumn('Argentina');

test('agrega el prefijo a un número local argentino', () => {
  assert.equal(formatPhone('11 3886-5717', AR), '+541138865717');
  assert.equal(formatPhone('011 3886-5717', AR), '+541138865717');
  assert.equal(formatPhone('+54 11 3886 5717', AR), '+541138865717');
});

test('detecta el país por el dominio del email', () => {
  assert.equal(detectCountryFromEmail('a@empresa.com.ar').iso2, 'AR');
});

// ── Fallas corregidas en la auditoría ──

test('no toma un número local como extranjero', () => {
  for (const phone of ['1138865717', '341 555-1234', '261 555-1234']) {
    assert.equal(detectCountryFromPhone(phone), null);
  }
});

test('respeta el prefijo de un número escrito con +', () => {
  assert.equal(formatPhone('+598 99 123 456', AR), '+59899123456');
});

test('pasa los celulares argentinos con 15 al formato internacional', () => {
  assert.equal(formatPhone('011 15-3886-5717', AR), '+5491138865717');
});

test('no junta dos números de una misma celda', () => {
  const value = '11 4444-5555 / 11 6666-7777';
  assert.equal(formatPhone(value, AR), value);
});

test('no mete el interno dentro del número', () => {
  const value = '4444-5555 int 12';
  assert.equal(formatPhone(value, AR), value);
});

test('detecta Colombia por su dominio', () => {
  assert.equal(detectCountryFromEmail('a@empresa.com.co')?.iso2, 'CO');
});

test('marca para revisar lo que no puede convertir', () => {
  assert.deepEqual(['11 4444-5555 / 11 6666-7777', '4444-5555 int 12', 'no tiene', '1234', '11 3886-5717'].map(phoneIssue),
    ['multiple', 'extension', 'text', 'short', null]);
});

test('arma celulares de otras áreas y deja el que no tiene área', () => {
  assert.equal(formatPhone('0341 15-555-1234', AR), '+5493415551234');
  assert.equal(formatPhone('02954 15-44-1234', AR), '+5492954441234');
  assert.equal(formatPhone('15-3886-5717', AR), '15-3886-5717');
});

test('reconoce el prefijo ya incluido según el país', () => {
  assert.equal(formatPhone('5491138865717', AR), '+5491138865717');
  assert.equal(formatPhone('55 99999-1234', resolveFromColumn('BR')), '+5555999991234');
  assert.equal(formatPhone('06 1234 5678', resolveFromColumn('IT')), '+390612345678');
  assert.equal(detectCountryFromPhone('+598 99 123 456').iso2, 'UY');
});
