import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { correctDomain, correctSuffix, needsDomainFix } from '../public/js/modules/domains.js';
import { autoFixEmail } from '../public/js/modules/validator.js';

const json = name => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)));
const { rules } = json('domain-rules-default');
const suffix = json('suffix-rules-default');
const valid = json('domain-valid-default').domains;
const exact = new Set(valid.filter(d => !d.includes('*')));
const patterns = valid.filter(d => d.includes('*'))
  .map(d => new RegExp('^' + d.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.+') + '$'));

const domainOnly = email => correctDomain(email, exact, [], [], patterns, new Set(), rules);
const correct = email => {
  const fixed = correctSuffix(email, suffix.rules, new Set(suffix.validTlds)) || email;
  return domainOnly(fixed)?.corrected ?? fixed;
};

test('corrige errores comunes de tipeo', () => {
  for (const typo of ['gmial.com', 'gmail.con', 'gmail.comm']) assert.equal(correct('a@' + typo), 'a@gmail.com');
});

test('no toca dominios regionales válidos', () => {
  for (const domain of ['hotmail.com.ar', 'yahoo.com.ar', 'fibertel.com.ar', 'uol.com.br']) {
    assert.equal(correct('a@' + domain), 'a@' + domain);
  }
});

test('limpia espacios y mayúsculas', () => {
  assert.equal(autoFixEmail(' Juan.Perez@Gmail.com ').fixed, 'juan.perez@gmail.com');
});

// ── Fallas corregidas en la auditoría ──

test('conserva el país al corregir el proveedor', () => {
  assert.equal(correct('a@hotmial.com.ar'), 'a@hotmail.com.ar');
  assert.equal(correct('a@yaho.com.ar'), 'a@yahoo.com.ar');
});

test('no cambia un proveedor real parecido a otro', () => {
  assert.equal(correct('a@mai.com'), 'a@mai.com');
});

test('saca "mailto:" y el nombre que rodea al email', () => {
  assert.equal(autoFixEmail('mailto:a@x.com').fixed, 'a@x.com');
  assert.equal(autoFixEmail('Juan Perez <juan@x.com>').fixed, 'juan@x.com');
});

test('el análisis ve los errores de terminación que el paso corrige', () => {
  const args = [suffix, exact, [], [], patterns, new Set(), rules];
  assert.equal(needsDomainFix('a@fibertel.com.arr', ...args), true);
  assert.equal(needsDomainFix('a@fibertel.com.ar', ...args), false);
});

test('corrige puntos y errores de Gmail y Hotmail', () => {
  for (const typo of ['gnail.com', 'gmail.om']) assert.equal(correct('a@' + typo), 'a@gmail.com');
  assert.equal(correct(autoFixEmail('a@gmail,com').fixed), 'a@gmail.com');
  assert.equal(correct(autoFixEmail('a@gmailcom').fixed), 'a@gmail.com');
  assert.equal(correct('a@hotmail.comar'), 'a@hotmail.com.ar');
});

test('propone sin tildar cuando cambia la casilla', () => {
  assert.equal(autoFixEmail('juan=ventas@x.com').review, true);
  assert.equal(autoFixEmail('Juan@x.com').review, false);
});
