import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeXlsx, sheet, text, num, installDomParser } from './helpers/xlsx.mjs';
import { parseXLSX } from '../public/js/modules/xlsx-parser.js';

installDomParser();

const one = rows => parseXLSX(makeXlsx({ 'xl/worksheets/sheet1.xml': sheet(rows) }));
const header = `<row>${text('A1', 'dato')}</row>`;
const firstValue = async cell => (await one(`${header}<row>${cell}</row>`)).rows[0][0];

test('lee texto, números, booleanos y resultado de fórmulas', async () => {
  const out = await one(`<row>${text('A1', 'a')}${text('B1', 'b')}${text('C1', 'c')}</row>
    <row>${num('A2', 7)}<c r="B2" t="b"><v>1</v></c><c r="C2"><f>A2*2</f><v>14</v></c></row>`);
  assert.deepEqual(out.headers, ['a', 'b', 'c']);
  assert.deepEqual(out.rows, [['7', 'TRUE', '14']]);
});

test('lee strings compartidas y deja vacíos los huecos', async () => {
  const out = await parseXLSX(makeXlsx({
    'xl/sharedStrings.xml': '<sst><si><t>nombre</t></si><si><r><t>Juan </t></r><r><t>Pérez</t></r></si></sst>',
    'xl/worksheets/sheet1.xml': sheet(`<row><c r="A1" t="s"><v>0</v></c>${text('C1', 'x')}</row>
      <row><c r="A2" t="s"><v>1</v></c></row>`),
  }));
  assert.deepEqual(out.rows, [['Juan Pérez', '', '']]);
});

test('conserva los ceros a la izquierda de una celda de texto', async () => {
  assert.equal(await firstValue(text('A2', '00123')), '00123');
});

test('lee XML con prefijo de espacio de nombres', async () => {
  const out = await one(`<x:row>${'<x:c r="A1" t="inlineStr"><x:is><x:t>a</x:t></x:is></x:c>'}</x:row>`);
  assert.deepEqual(out.headers, ['a']);
});

// ── Fallas corregidas en la auditoría ──

test('usa la primera hoja según el orden del libro', async () => {
  const out = await parseXLSX(makeXlsx({
    'xl/workbook.xml': '<workbook><sheets><sheet name="Primera" r:id="rId2"/><sheet name="Segunda" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': sheet(`<row>${text('A1', 'de-la-segunda')}</row>`),
    'xl/worksheets/sheet2.xml': sheet(`<row>${text('A1', 'de-la-primera')}</row>`),
  }));
  assert.deepEqual([out.sheetName, out.headers[0]], ['Primera', 'de-la-primera']);
});

const styled = (style, value) => parseXLSX(makeXlsx({
  'xl/styles.xml': `<styleSheet><cellXfs><xf numFmtId="0"/><xf numFmtId="${style}"/></cellXfs></styleSheet>`,
  'xl/worksheets/sheet1.xml': sheet(`${header}<row><c r="A2" s="1"><v>${value}</v></c></row>`),
})).then(out => out.rows[0][0]);

test('muestra una fecha como fecha', async () => {
  assert.equal(await styled(14, 46388), '01/01/2027');
});

test('muestra una hora como hora', async () => {
  assert.equal(await styled(20, '0.52083333333333337'), '12:30');
});

test('no usa notación científica en números largos', async () => {
  assert.equal(await firstValue(num('A2', '5.491138865717E12')), '5491138865717');
});

test('no arrastra decimales de coma flotante', async () => {
  assert.equal(await firstValue(num('A2', '0.30000000000000004')), '0.3');
});

test('lee celdas sin referencia', async () => {
  const out = await one('<row><c t="inlineStr"><is><t>a</t></is></c></row><row><c><v>1</v></c></row>');
  assert.deepEqual(out.rows, [['1']]);
});

test('ignora celdas con formato pero sin valor', async () => {
  const out = await one(`${header}<row>${num('A2', 1)}</row><row><c r="D50" s="1"/></row>`);
  assert.deepEqual([out.headers.length, out.rows.length], [1, 1]);
});

test('no mezcla la guía fonética con el texto', async () => {
  const out = await parseXLSX(makeXlsx({
    'xl/sharedStrings.xml': '<sst><si><t>東京</t><rPh><t>トウキョウ</t></rPh></si></sst>',
    'xl/worksheets/sheet1.xml': sheet('<row><c r="A1" t="s"><v>0</v></c></row>'),
  }));
  assert.equal(out.headers[0], '東京');
});

test('reconoce formatos propios de fecha y duración, y no toca los numéricos', async () => {
  const custom = (code, value) => parseXLSX(makeXlsx({
    'xl/styles.xml': `<styleSheet><numFmts><numFmt numFmtId="164" formatCode="${code}"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/></cellXfs></styleSheet>`,
    'xl/worksheets/sheet1.xml': sheet(`${header}<row><c r="A2" s="1"><v>${value}</v></c></row>`),
  })).then(out => out.rows[0][0]);
  assert.equal(await custom('dd/mm/yyyy hh:mm', '46388.5'), '01/01/2027 12:00');
  assert.equal(await custom('[h]:mm', '1.5'), '36:00');
  assert.equal(await custom('#,##0.00 [$ARS]', '1500.5'), '1500.5');
  assert.equal(await custom('[Red]0', '42'), '42');
});

test('no altera un entero más largo que la precisión de un número', async () => {
  assert.equal(await firstValue(num('A2', '1234567890123456789')), '1234567890123456789');
});
