// Prueba de la mezcla de otras inversiones con GBM (web/js/extra.js + core.js). Corre con: node tests/js/merge.test.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const web = new URL('../../web/js/', import.meta.url);
function load(DATA, stored = {}) {
  const ctx = {
    DATA, console, Math, JSON, Object, Array, Number, String, Set, Map, isFinite, RegExp, Intl, Date,
    location: { search: '', hash: '' }, navigator: { language: 'es' },
    window: { addEventListener() {}, innerWidth: 1200 }, addEventListener() {},
    document: { documentElement: {}, addEventListener() {}, createElement: () => ({ getContext: () => ({ measureText: () => ({ width: 0 }) }) }) },
    localStorage: { getItem: key => stored[key] ?? null, setItem() {}, removeItem() {} },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
  };
  vm.createContext(ctx);
  const code = ['i18n.js', 'extra.js', 'core.js', 'helpers.js'].map(name => readFileSync(new URL(name, web), 'utf8')).join('\n');
  vm.runInContext(code + '\n;globalThis.__out = { P, MONTHS, YM, buildModel, state, parseCsv, toNum, extraFromText, validateExtra };', ctx);
  return ctx.__out;
}
const gbmMonth = (ym, val, cash = 0, extra = {}) => ({ ym, mode: 'text', cash, hold: { VOO: [1, val] }, flows: {}, ext: { dep: 0, wd: 0 }, fees: 0, trade_fees: 0, interest: 0, ...extra });
const gbm = months => ({ months, instruments: { VOO: { serie: '*', section: 'SIC' } }, events: [], returns: {}, issues: [], first: months[0].ym, last: months[months.length - 1].ym });
const extraJson = obj => [{ name: 'otros.json', text: JSON.stringify({ formato: 'otras-inversiones/v1', ...obj }) }];
const PPR = { nombre: 'PPR', tipo: 'PPR / ahorro para el retiro', clase: 'Renta variable', region: 'Global', riesgo: 'Moderado', moneda: 'MXN' };
const sum = arr => arr.reduce((a, b) => a + (b || 0), 0);
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('ok -', name); };

test('números en formatos comunes', () => {
  const { toNum } = load({ portfolio: gbm([gbmMonth('2024-01', 100)]), cls: {} });
  assert.equal(toNum('$1,234.56'), 1234.56); assert.equal(toNum('1.234,56'), 1234.56); assert.equal(toNum('12,5'), 12.5); assert.equal(toNum('262100'), 262100); assert.equal(toNum('abc'), null); assert.equal(toNum('0.105'), 0.105); assert.equal(toNum('0.095'), 0.095);
});

test('CSV con punto y coma, BOM y comillas', () => {
  const { extraFromText } = load({ portfolio: gbm([gbmMonth('2024-01', 100)]), cls: {} });
  const out = extraFromText('﻿mes;id;valor;nombre\n2024-01;"PPR";"1.000,50";"PPR; GNP"\n');
  assert.equal(out.cortes[0].valor, '1.000,50'); assert.equal(out.instrumentos.PPR.nombre, 'PPR; GNP');
});

test('la rejilla empieza antes de GBM: la apertura de GBM no cuenta como ganancia', () => {
  const { P, YM, buildModel } = load({ portfolio: gbm([gbmMonth('2024-01', 1000, 50), gbmMonth('2024-02', 1100, 50), gbmMonth('2024-03', 1210, 50)]), cls: {},
    extra: extraJson({ instrumentos: { PPR }, cortes: [{ mes: '2023-12', id: 'PPR', valor: 100 }, { mes: '2024-03', id: 'PPR', valor: 110, aportado: 5 }] }) });
  assert.equal(JSON.stringify(YM), JSON.stringify(['2023-12', '2024-01', '2024-02', '2024-03']));
  const model = buildModel();
  // Ganancias reales: GBM 100 + 110 = 210; PPR 110 − 100 − 5 = 5. El saldo inicial de GBM (1050) es aportación.
  assert.ok(Math.abs(sum(model.G) - 215) < 1e-6, `G = ${sum(model.G)}`);
  assert.ok(Math.abs(model.F[1] - 1050) < 1e-6, `F[ene] = ${model.F[1]}`);
  // Entre cortes se interpola: los meses de enero y febrero quedan marcados como estimados
  assert.ok(P.months[1].est.PPR && P.months[2].est.PPR && !P.months[3].est.PPR);
  const ppr = model.insts.find(it => it.tk === 'PPR');
  assert.ok(Math.abs(ppr.st.gain - 5) < 1e-6, `ganancia PPR = ${ppr.st.gain}`);
});

test('hueco en GBM: se repite el mes anterior, sin pérdida falsa', () => {
  const { P, buildModel } = load({ portfolio: gbm([gbmMonth('2024-01', 1000), gbmMonth('2024-03', 1000)]), cls: {},
    extra: extraJson({ instrumentos: { PPR }, cortes: [{ mes: '2024-01', id: 'PPR', valor: 100 }, { mes: '2024-03', id: 'PPR', valor: 100 }] }) });
  assert.equal(P.months[1].mode, 'hueco'); assert.equal(JSON.stringify(P.months[1].hold.VOO), JSON.stringify([1, 1000]));
  const model = buildModel();
  assert.ok(model.G.slice(1).every(gain => Math.abs(gain || 0) < 1e-6), `G = ${model.G}`);
  assert.ok(P.issues.some(issue => issue.ym === '2024-02'));
});

test('cierre en 0 sin "retirado": se asume que sacaste el último valor', () => {
  const { P, buildModel } = load({ portfolio: gbm([gbmMonth('2024-01', 1000), gbmMonth('2024-02', 1000), gbmMonth('2024-03', 1000)]), cls: {},
    extra: extraJson({ instrumentos: { PPR }, cortes: [{ mes: '2024-01', id: 'PPR', valor: 100 }, { mes: '2024-02', id: 'PPR', valor: 104 }, { mes: '2024-03', id: 'PPR', valor: 0 }] }) });
  assert.equal(P.months[2].flows.PPR.sell, 104);
  const model = buildModel();
  assert.ok(Math.abs(sum(model.G) - 4) < 1e-6, `G = ${sum(model.G)}`);
});

test('intereses pagados fuera: cuentan como rendimiento sólo con dividendos', () => {
  const data = () => ({ portfolio: gbm([gbmMonth('2024-01', 1000), gbmMonth('2024-02', 1000)]), cls: {},
    extra: extraJson({ instrumentos: { PPR }, cortes: [{ mes: '2024-01', id: 'PPR', valor: 100 }, { mes: '2024-02', id: 'PPR', valor: 100, intereses_pagados: 1 }] }) });
  let out = load(data()); out.state.incDiv = true; assert.ok(Math.abs(out.buildModel().insts.find(it => it.tk === 'PPR').st.gain - 1) < 1e-6);
  out = load(data()); out.state.incDiv = false; assert.ok(Math.abs(out.buildModel().insts.find(it => it.tk === 'PPR').st.gain) < 1e-6);
});

test('lo importado en el navegador reemplaza al archivo por id', () => {
  const stored = { 'gbmdash.extra': JSON.stringify([{ name: 'pegado', text: JSON.stringify({ instrumentos: { PPR }, cortes: [{ mes: '2024-01', id: 'PPR', valor: 500 }] }) }]) };
  const { P } = load({ portfolio: gbm([gbmMonth('2024-01', 1000)]), cls: {}, extra: extraJson({ instrumentos: { PPR }, cortes: [{ mes: '2024-01', id: 'PPR', valor: 100 }] }) }, stored);
  assert.equal(JSON.stringify(P.months[0].hold.PPR), JSON.stringify([null, 500]));
});

test('sin GBM: sólo otras inversiones', () => {
  const { YM, buildModel } = load({ portfolio: null, cls: {}, extra: extraJson({ instrumentos: { PPR }, cortes: [{ mes: '2024-01', id: 'PPR', valor: 100 }, { mes: '2024-04', id: 'PPR', valor: 120, aportado: 10 }] }) });
  assert.equal(YM.length, 4);
  assert.ok(Math.abs(sum(buildModel().G) - 10) < 1e-6);
});

test('cierre trimestral en 0 sin "retirado": sin pérdida inventada', () => {
  const months = ['2024-03', '2024-04', '2024-05', '2024-06'].map(ym => gbmMonth(ym, 1000));
  const { P, buildModel } = load({ portfolio: gbm(months), cls: {},
    extra: extraJson({ instrumentos: { PPR }, cortes: [{ mes: '2024-03', id: 'PPR', valor: 100000 }, { mes: '2024-06', id: 'PPR', valor: 0 }] }) });
  assert.equal(P.months[3].flows.PPR.sell, 100000);
  assert.ok(Math.abs(sum(buildModel().G)) < 1e-6);
});

test('primer corte con "aportado": 0 se toma como apertura', () => {
  const { buildModel } = load({ portfolio: gbm([gbmMonth('2024-01', 1000), gbmMonth('2024-02', 1000)]), cls: {},
    extra: extraJson({ instrumentos: { PPR }, cortes: [{ mes: '2024-02', id: 'PPR', valor: 500, aportado: 0 }] }) });
  assert.ok(Math.abs(sum(buildModel().G)) < 1e-6);
});

test('si nada es válido, los errores llegan al dashboard', () => {
  const { P } = load({ portfolio: gbm([gbmMonth('2024-01', 1000)]), cls: {}, extra: [{ name: 'malo.json', text: '{ no es json' }] });
  assert.ok(P.issues.some(issue => issue.msg.includes('malo.json')));
});

test('el ejemplo de config/ es válido', () => {
  const { extraFromText, validateExtra } = load({ portfolio: gbm([gbmMonth('2024-01', 100)]), cls: {} });
  const result = validateExtra(extraFromText(readFileSync(new URL('../../config/otros.example.json', import.meta.url), 'utf8')));
  assert.equal(result.errors.length + result.warnings.length, 0, JSON.stringify([...result.errors, ...result.warnings]));
  assert.equal(result.cuts.length, 4);
});

console.log(`${passed} pruebas`);
