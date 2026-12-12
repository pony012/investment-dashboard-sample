/* ============================== Otras inversiones (fuera de GBM) ==============================
 * Cortes mensuales o trimestrales en JSON o CSV (formato "otras-inversiones/v1", ver docs/otras-inversiones.md).
 * Vienen de private/otros/ (los embebe `gbm build`, sin validar) o de lo que pegaste en el dashboard (localStorage).
 * Aquí se validan y se mezclan con los meses de GBM antes de que core.js calcule nada: todo es determinístico.
 */
const EXTRA_FORMAT = 'otras-inversiones/v1';
const EXTRA_LS_KEY = (DATA.demo ? 'gbmdemo.' : 'gbmdash.') + 'extra';
const EXTRA_TIPOS = ['ETF', 'Acción individual', 'FIBRA', 'Fondo de inversión', 'Deuda / bonos', 'SOFIPO / plazo fijo', 'PPR / ahorro para el retiro', 'Crowdfunding / crowdlending', 'Efectivo y reporto', 'Otro'];
const EXTRA_ALLOWED = {
  tipo: EXTRA_TIPOS.filter(value => value !== 'Efectivo y reporto'),
  clase: ['Renta variable', 'Renta fija', 'Bienes raíces', 'Alternativos', 'Efectivo'],
  region: ['EE.UU.', 'México', 'Internacional desarrollado', 'Mercados emergentes', 'Global'],
  riesgo: ['Conservador', 'Moderado', 'Agresivo'],
  moneda: ['MXN', 'USD'],
};
const EXTRA_DEFAULTS = { tipo: 'Otro', clase: 'Renta fija', region: 'México', riesgo: 'Conservador', moneda: 'MXN' };
const EXTRA_CUT_FIELDS = ['valor', 'aportado', 'retirado', 'intereses_pagados'];
const EXTRA_META_FIELDS = ['nombre', 'plataforma', 'tipo', 'clase', 'region', 'riesgo', 'moneda', 'tasa_anual', 'inicio', 'vencimiento', 'notas'];

// CSV con comillas, separador coma o punto y coma (el que aparezca más en el encabezado)
function parseCsv(text) {
  const clean = text.replace(/^﻿/, '');
  const header = clean.split(/\r?\n/, 1)[0] || '';
  const sep = (header.match(/;/g) || []).length > (header.match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const char = clean[i];
    if (quoted) {
      if (char === '"' && clean[i + 1] === '"') { cell += '"'; i++; } else if (char === '"') quoted = false; else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === sep) { row.push(cell); cell = ''; }
    else if (char === '\n' || char === '\r') { if (char === '\r' && clean[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += char;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  const nonEmpty = rows.filter(cells => cells.some(value => value.trim() !== ''));
  if (!nonEmpty.length) return [];
  const keys = nonEmpty[0].map(key => key.trim().toLowerCase());
  return nonEmpty.slice(1).map(cells => Object.fromEntries(keys.map((key, idx) => [key, (cells[idx] ?? '').trim()])));
}

// Texto (JSON, CSV, o la respuesta de una IA con un bloque ```json / ```csv) → objeto del formato
function extraFromText(text) {
  const trimmed = String(text || '').trim();
  const fenced = trimmed.match(/```(json|csv)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[2].trim() : trimmed;
  if (body.startsWith('{') || (fenced && /json/i.test(fenced[1] || ''))) return JSON.parse(body.slice(body.indexOf('{'), body.lastIndexOf('}') + 1));
  if (body.includes('{') && !body.split(/\r?\n/, 1)[0].includes(',') && !body.split(/\r?\n/, 1)[0].includes(';')) return JSON.parse(body.slice(body.indexOf('{'), body.lastIndexOf('}') + 1));
  return extraFromCsvRows(parseCsv(body));
}
function extraFromCsvRows(rows) {
  const out = { formato: EXTRA_FORMAT, instrumentos: {}, cortes: [] };
  rows.forEach(row => {
    const id = row.id || row.instrumento;
    if (!id) return;
    const meta = out.instrumentos[id] || (out.instrumentos[id] = {});
    EXTRA_META_FIELDS.forEach(field => { if (row[field] && meta[field] == null) meta[field] = row[field]; });
    const cut = { mes: row.mes, id };
    EXTRA_CUT_FIELDS.forEach(field => { if (row[field] !== undefined && row[field] !== '') cut[field] = row[field]; });
    out.cortes.push(cut);
  });
  return out;
}

const toNum = value => {
  if (typeof value === 'number') return isFinite(value) ? value : null;
  if (value == null || value === '') return null;
  let cleaned = String(value).replace(/[$\s]|MXN|USD/gi, '');
  if (/^-?[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(cleaned) || /^-?\d+,\d{1,2}$/.test(cleaned)) cleaned = cleaned.replace(/\./g, '').replace(',', '.');   // 1.234,56 o 12,5
  else cleaned = cleaned.replace(/,/g, '');                                                                                                          // 1,234.56
  const num = Number(cleaned);
  return isFinite(num) ? num : null;
};
const okYm = value => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(value || ''));

// Valida un objeto del formato. Devuelve { instruments: {id: meta}, cuts: [{ym, id, valor, aportado, retirado, int}], errors, warnings }
// errors/warnings: [{ msg, fix }] (fix = qué hacer). Lo inválido se descarta; lo demás se usa.
function validateExtra(raw, source) {
  const errors = [], warnings = [], instruments = {}, cuts = [];
  const where = source ? `${source}: ` : '';
  if (!raw || typeof raw !== 'object') return { instruments, cuts, errors: [{ msg: where + L('no es un objeto JSON', 'not a JSON object'), fix: L('Revisa que el archivo empiece con { y termine con }.', 'Check that the file starts with { and ends with }.') }], warnings };
  if (raw.formato && raw.formato !== EXTRA_FORMAT) warnings.push({ msg: where + L(`formato "${raw.formato}" desconocido; se intenta leer como ${EXTRA_FORMAT}`, `unknown format "${raw.formato}"; reading it as ${EXTRA_FORMAT}`), fix: '' });
  const metas = raw.instrumentos || raw.instruments || {};
  const gbmTickers = new Set(Object.keys((DATA.portfolio && DATA.portfolio.instruments) || {}));
  Object.entries(metas).forEach(([rawId, meta]) => {
    const id = String(rawId).trim();
    if (!id) return;
    if (gbmTickers.has(id) || id === 'EFECTIVO') { errors.push({ msg: where + L(`"${id}" ya es un instrumento de GBM`, `"${id}" is already a GBM instrument`), fix: L('Usa otro id (por ejemplo, agrega la plataforma: "Finsus 360").', 'Use another id (for example, add the platform: "Finsus 360").') }); return; }
    if (id.length > 24) warnings.push({ msg: where + L(`id "${id}" es largo; se verá cortado en las gráficas`, `id "${id}" is long; it will be cut off in charts`), fix: L('Usa un id corto (hasta 24 caracteres) y pon el nombre completo en "nombre".', 'Use a short id (up to 24 characters) and put the full name in "nombre".') });
    const clean = { nombre: String(meta && meta.nombre || id).slice(0, 80), plataforma: meta && meta.plataforma ? String(meta.plataforma).slice(0, 40) : '' };
    Object.entries(EXTRA_ALLOWED).forEach(([field, options]) => {
      const value = meta ? meta[field] : null;
      if (options.includes(value)) clean[field] = value;
      else {
        clean[field] = EXTRA_DEFAULTS[field];
        if (value != null && value !== '') warnings.push({ msg: where + L(`${id}: ${field} "${value}" no es una opción válida; se usa "${clean[field]}"`, `${id}: ${field} "${value}" is not a valid option; using "${clean[field]}"`), fix: L(`Opciones: ${options.join(', ')}. También lo puedes cambiar en "Todos los instrumentos".`, `Options: ${options.join(', ')}. You can also change it in "All instruments".`) });
      }
    });
    if (meta && meta.notas) clean.notas = String(meta.notas).slice(0, 300);
    const rate = toNum(meta && meta.tasa_anual);
    if (rate != null) clean.tasa_anual = rate >= 1 && rate < 100 ? rate / 100 : rate;   // vino en porcentaje
    ['inicio', 'vencimiento'].forEach(field => { const value = meta && meta[field]; if (value && /^\d{4}-\d{2}(-\d{2})?$/.test(String(value))) clean[field] = String(value); else if (value) warnings.push({ msg: where + L(`${id}: ${field} "${value}" no es una fecha AAAA-MM-DD`, `${id}: ${field} "${value}" is not a YYYY-MM-DD date`), fix: '' }); });
    instruments[id] = clean;
  });
  const cutsRaw = raw.cortes || raw.cuts || [];
  if (!Array.isArray(cutsRaw)) errors.push({ msg: where + L('"cortes" no es una lista', '"cortes" is not a list'), fix: L('Debe ser [ {"mes": "AAAA-MM", "id": …, "valor": …}, … ].', 'It must be [ {"mes": "YYYY-MM", "id": …, "valor": …}, … ].') });
  const seen = new Set();
  (Array.isArray(cutsRaw) ? cutsRaw : []).forEach((cut, idx) => {
    const id = cut && String(cut.id ?? '').trim(), row = L(`corte ${idx + 1}`, `cut ${idx + 1}`);
    if (!id || !instruments[id]) {
      if (id && !metas[id]) errors.push({ msg: where + L(`${row}: el id "${id}" no está en "instrumentos"`, `${row}: id "${id}" is not in "instrumentos"`), fix: L('Agrega el instrumento en "instrumentos" o corrige el id.', 'Add the instrument to "instrumentos" or fix the id.') });
      return;
    }
    const ym = String(cut.mes || '').slice(0, 7);
    if (!okYm(ym)) { errors.push({ msg: where + L(`${row} (${id}): mes "${cut.mes}" inválido`, `${row} (${id}): invalid month "${cut.mes}"`), fix: L('Usa AAAA-MM, el mes del cierre (p. ej. "2026-03").', 'Use YYYY-MM, the closing month (e.g. "2026-03").') }); return; }
    const valor = toNum(cut.valor);
    if (valor == null || valor < 0) { errors.push({ msg: where + L(`${row} (${id}, ${ym}): "valor" falta o no es un número`, `${row} (${id}, ${ym}): "valor" is missing or not a number`), fix: L('Pon el saldo al cierre del mes, sin $ ni comas (0 si ya lo cerraste).', 'Put the month-end balance, without $ or commas (0 if you closed it).') }); return; }
    const key = `${id}|${ym}`;
    if (seen.has(key)) warnings.push({ msg: where + L(`${id}: dos cortes en ${ym}; se usa el último`, `${id}: two cuts in ${ym}; using the last one`), fix: '' });
    seen.add(key);
    const num = field => { const value = toNum(cut[field]); if (cut[field] != null && cut[field] !== '' && value == null) warnings.push({ msg: where + L(`${id} ${ym}: "${field}" no es un número; se toma 0`, `${id} ${ym}: "${field}" is not a number; using 0`), fix: '' }); return Math.abs(value || 0); };
    cuts.push({ ym, id, valor, aportado: num('aportado'), retirado: num('retirado'), int: num('intereses_pagados'), hasAportado: (toNum(cut.aportado) || 0) > 0 });   // "aportado": 0 en el primer corte = ya lo tenías
  });
  Object.keys(instruments).forEach(id => { if (!cuts.some(cut => cut.id === id)) warnings.push({ msg: where + L(`${id} no tiene cortes; no aparece en el dashboard`, `${id} has no cuts; it won't show in the dashboard`), fix: '' }); });
  return { instruments, cuts, errors, warnings };
}

/* ---------- Fuentes: private/otros/ (DATA.extra) y lo importado en este navegador (gana por id) ---------- */
function readExtraSources() {
  const fromFiles = (DATA.extra || []).map(file => ({ name: file.name, text: file.text, origin: 'archivo' }));
  let fromBrowser = [];
  try { fromBrowser = JSON.parse(localStorage.getItem(EXTRA_LS_KEY) || '[]').map(item => ({ ...item, origin: 'navegador' })); } catch (err) { fromBrowser = []; }
  return [...fromFiles, ...fromBrowser];
}
function saveBrowserExtra(list) { try { if (list.length) localStorage.setItem(EXTRA_LS_KEY, JSON.stringify(list)); else localStorage.removeItem(EXTRA_LS_KEY); return true; } catch (err) { return false; } }

// Lee y valida todas las fuentes; un id de una fuente posterior reemplaza completo al de una anterior
function loadExtra(sources) {
  const instruments = {}, cutsById = {}, origin = {}, issues = [];
  sources.forEach(source => {
    let parsed;
    try { parsed = extraFromText(source.text); } catch (err) { issues.push({ ym: null, level: 'revisar', msg: L(`${source.name}: no se pudo leer (${err.message})`, `${source.name}: could not be read (${err.message})`), fix: L('Revisa que sea JSON o CSV del formato de docs/otras-inversiones.md.', 'Check that it is JSON or CSV in the docs/otras-inversiones.md format.') }); return; }
    const result = validateExtra(parsed, source.name);
    result.errors.forEach(item => issues.push({ ym: null, level: 'revisar', ...item }));
    result.warnings.forEach(item => issues.push({ ym: null, level: 'revisar', ...item }));
    Object.entries(result.instruments).forEach(([id, meta]) => {
      if (instruments[id]) issues.push({ ym: null, level: 'info', msg: L(`${id}: viene en ${origin[id]} y en ${source.name}; se usa ${source.name}`, `${id}: comes from ${origin[id]} and ${source.name}; using ${source.name}`), fix: '' });
      instruments[id] = meta; origin[id] = source.name; cutsById[id] = [];
    });
    result.cuts.forEach(cut => { if (origin[cut.id] === source.name) cutsById[cut.id].push(cut); });
  });
  return { instruments, cutsById, origin, issues };
}

/* ---------- Mezcla con los meses de GBM ----------
 * - Rejilla de meses continua: de lo más antiguo a lo más reciente de todas las fuentes.
 * - Meses sin estado de cuenta de GBM (huecos o después del último): se repiten los títulos y el efectivo del mes
 *   anterior, sin flujos. Antes del primer estado de cuenta, GBM vale 0.
 * - Apertura ("base"): el primer valor de GBM (si la rejilla empieza antes) y el primer corte de un instrumento sin
 *   "aportado" se toman como dinero que ya tenías (aportación), no como rendimiento.
 * - Entre dos cortes, interpolación geométrica (mismo rendimiento cada mes); después del último corte se repite el
 *   valor (sin extrapolar) y se avisa. Esos meses se marcan como estimados.
 * - Un instrumento sólo se cierra con un corte de valor 0; si no trae "retirado", se asume que sacaste lo último.
 */
function mergeExtra(gbm, extra) {
  const ids = Object.keys(extra.instruments).filter(id => extra.cutsById[id].length);
  const baseIssues = gbm.issues || (gbm.warnings || []).map(msg => ({ ym: null, level: 'revisar', msg, fix: '' }));   // portfolio.json viejo: sólo warnings
  if (!ids.length) return { ...gbm, issues: [...baseIssues, ...extra.issues], extIds: [] };
  const gbmMonths = gbm.months || [];
  const allYm = [...gbmMonths.map(month => month.ym), ...ids.flatMap(id => extra.cutsById[id].map(cut => cut.ym))].sort();
  const grid = []; for (let ym = allYm[0]; ym <= allYm[allYm.length - 1]; ym = addMonthsYm(ym, 1)) grid.push(ym);
  const byYm = Object.fromEntries(gbmMonths.map(month => [month.ym, month]));
  const issues = [...baseIssues, ...extra.issues];
  const gbmFirst = gbmMonths.length ? gbmMonths[0].ym : null, gbmLast = gbmMonths.length ? gbmMonths[gbmMonths.length - 1].ym : null;
  let prevGbm = null;
  const months = grid.map((ym, idx) => {
    const source = byYm[ym];
    let month;
    if (source) month = { ...source, hold: { ...source.hold }, flows: { ...source.flows }, ext: { ...(source.ext || {}) } };
    else if (prevGbm) month = { ym, mode: ym > gbmLast ? 'despues' : 'hueco', cash: prevGbm.cash, hold: { ...prevGbm.hold }, flows: {}, ext: { dep: 0, wd: 0 }, fees: 0, trade_fees: 0, interest: 0 };
    else month = { ym, mode: 'sin-gbm', cash: 0, hold: {}, flows: {}, ext: { dep: 0, wd: 0 }, fees: 0, trade_fees: 0, interest: 0 };
    month.base = {}; month.est = {};
    if (source && ym === gbmFirst && idx > 0) {   // GBM abre a media rejilla: su saldo inicial es aportación
      Object.keys(month.hold).forEach(tk => { month.base[tk] = true; });
      month.base.EFECTIVO = true; month.gbmExt = month.ext; month.ext = { dep: 0, wd: 0 };
    }
    if (source) prevGbm = source;
    return month;
  });
  if (gbmLast && gbmLast < grid[grid.length - 1]) issues.push({ ym: gbmLast, level: 'revisar', msg: L(`El último estado de cuenta de GBM es de ${gbmLast}; los meses siguientes repiten ese saldo`, `The last GBM statement is from ${gbmLast}; later months repeat that balance`), fix: L('Descarga los estados de cuenta más recientes (`uv run gbm download`).', 'Download the latest statements (`uv run gbm download`).') });
  grid.forEach((ym, idx) => { if (gbmFirst && ym > gbmFirst && ym < gbmLast && !byYm[ym]) issues.push({ ym, level: 'revisar', msg: L('Falta el estado de cuenta de GBM de este mes; se repite el saldo del mes anterior', 'The GBM statement for this month is missing; the previous month is repeated'), fix: L('Descárgalo de nuevo (`uv run gbm download`).', 'Download it again (`uv run gbm download`).') }); });

  const instruments = { ...(gbm.instruments || {}) };
  ids.forEach(id => {
    const meta = extra.instruments[id];
    const cuts = {}; extra.cutsById[id].forEach(cut => { cuts[cut.ym] = cut; });
    const cutIdx = grid.map((ym, idx) => cuts[ym] ? idx : -1).filter(idx => idx >= 0);
    let value = 0, open = false, lastCut = null;
    for (let idx = cutIdx[0]; idx < grid.length; idx++) {
      const month = months[idx], cut = cuts[grid[idx]];
      if (cut) {
        const flow = {};
        const opening = !open && !cut.hasAportado;
        if (opening) month.base[id] = true;                                          // ya lo tenías: apertura
        else if (cut.aportado) { flow.buy = cut.aportado; month.ext.dep = (month.ext.dep || 0) + cut.aportado; }
        let retirado = cut.retirado;
        if (open && cut.valor === 0 && !retirado && value > 0) {
          retirado = value;
          issues.push({ ym: grid[idx], level: 'info', msg: L(`${id}: corte en 0 sin "retirado"; se asume que sacaste ${Math.round(value)}`, `${id}: zero cut without "retirado"; assuming you withdrew ${Math.round(value)}`), fix: L('Si no es así, agrega "retirado" a ese corte.', 'If not, add "retirado" to that cut.') });
        }
        if (opening) retirado = 0;                                                    // en la apertura el valor ya es neto
        if (retirado) { flow.sell = retirado; month.ext.wd = (month.ext.wd || 0) + retirado; }
        if (cut.int && !opening) { flow.int = cut.int; month.ext.wd = (month.ext.wd || 0) + cut.int; }   // intereses que salieron del portafolio
        if (Object.keys(flow).length) month.flows[id] = flow;
        value = cut.valor; open = value > 0; lastCut = idx;
      } else if (!open) {
        continue;
      } else {
        const next = cutIdx.find(cIdx => cIdx > idx);
        if (next != null) {   // interpolación geométrica hacia el siguiente corte (sin sus flujos)
          const nextCut = cuts[grid[next]];
          // cierre en 0 sin "retirado": se mantiene plano (luego se asume que sacaste todo), no se inventa una caída
          const target = nextCut.valor === 0 && !nextCut.retirado ? value : nextCut.valor - (nextCut.aportado || 0) + (nextCut.retirado || 0) + (nextCut.int || 0);
          const steps = next - idx + 1, startValue = value;
          value = startValue > 0 && target > 0 ? startValue * Math.pow(target / startValue, 1 / steps) : startValue + (Math.max(target, 0) - startValue) / steps;
        }
        month.est[id] = true;
      }
      if (value > 0 || cut) month.hold[id] = [null, Math.round(value * 100) / 100];
    }
    const last = grid[lastCut], end = grid[grid.length - 1];
    if (open && last < end) issues.push({ ym: last, level: 'revisar', msg: L(`${id}: el último corte es de ${last}; los meses siguientes repiten ese valor`, `${id}: the last cut is from ${last}; later months repeat that value`), fix: L('Agrega un corte más reciente, o uno con valor 0 si ya lo cerraste.', 'Add a more recent cut, or one with value 0 if you closed it.') });
    const flowCuts = extra.cutsById[id].slice(1).filter(cut => cut.aportado || cut.retirado || cut.int).length;
    if (extra.cutsById[id].length > 2 && !flowCuts) issues.push({ ym: null, level: 'revisar', msg: L(`${id}: ningún corte trae aportaciones ni retiros; todo cambio de valor se cuenta como rendimiento`, `${id}: no cut has contributions or withdrawals; every change in value counts as return`), fix: L('Si metiste o sacaste dinero, agrega "aportado"/"retirado" a esos cortes.', 'If you added or withdrew money, add "aportado"/"retirado" to those cuts.') });
    instruments[id] = { serie: '', section: 'otros', ext: true, notas: meta.notas, plataforma: meta.plataforma, tasa_anual: meta.tasa_anual, inicio: meta.inicio, vencimiento: meta.vencimiento, first: grid[cutIdx[0]], last, cuts: cutIdx, origin: extra.origin[id] };
  });
  return { ...gbm, months, instruments, issues, extIds: ids, extMeta: Object.fromEntries(ids.map(id => [id, extra.instruments[id]])), first: gbm.first || null, last: gbm.last || null, events: gbm.events || [], returns: gbm.returns || {} };
}
function addMonthsYm(ym, delta) { let [year, month] = ym.split('-').map(Number); month += delta; while (month > 12) { month -= 12; year++; } while (month < 1) { month += 12; year--; } return `${year}-${String(month).padStart(2, '0')}`; }

// Se ejecuta antes de core.js: DATA.portfolio queda con todo mezclado
const EXTRA_SOURCES = readExtraSources();
const EXTRA = loadExtra(EXTRA_SOURCES);
DATA.portfolio = mergeExtra(DATA.portfolio || { months: [], instruments: {}, events: [], returns: {}, issues: [] }, EXTRA);
DATA.cls = DATA.cls || {};
Object.entries(DATA.portfolio.extMeta || {}).forEach(([id, meta]) => {
  if (!DATA.cls[id]) DATA.cls[id] = { nombre: meta.nombre, tipo: meta.tipo, clase: meta.clase, region: meta.region, riesgo: meta.riesgo, moneda: meta.moneda };
});
