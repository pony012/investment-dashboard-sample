/* ============================== Otras inversiones: prompts e importación ==============================
 * El dashboard no llama a ninguna IA: arma un prompt según de dónde vienen tus datos, tú lo pegas en la IA que
 * prefieras junto con tus documentos, y pegas aquí su respuesta. Se valida con las mismas reglas que los archivos de
 * private/otros/ (extra.js) y se guarda en este navegador o se descarga para guardarla en private/otros/.
 */
const EXTRA_SOURCES_KIND = {
  pdf: {
    label: L('Estado de cuenta (PDF)', 'Account statement (PDF)'),
    intro: L('Te adjunto uno o varios estados de cuenta en PDF de una inversión (SOFIPO, PPR, afore, fondo, otra casa de bolsa…).', 'I am attaching one or more PDF account statements from an investment (SOFIPO, retirement plan, pension fund, mutual fund, another broker…).'),
    how: L(`- Cada estado de cuenta es un corte: usa el saldo o valor total al cierre del periodo que cubre.
- Los depósitos y retiros del periodo van en "aportado" y "retirado"; los intereses que te depositaron a otra cuenta, en "intereses_pagados".
- Si un estado trae varios productos (por ejemplo, varios plazos fijos o pagarés), crea un instrumento por producto; si son muchos, uno por plataforma y explícalo en "notas".`, `- Each statement is one cut: use the total balance or value at the end of the period it covers.
- Deposits and withdrawals in the period go in "aportado" and "retirado"; interest paid to another account goes in "intereses_pagados".
- If a statement has several products (for example, several fixed-term deposits), create one instrument per product; if there are many, one per platform, and explain in "notas".`),
  },
  csv: {
    label: L('Exportación CSV / Excel', 'CSV / Excel export'),
    intro: L('Te pego (o adjunto) una exportación CSV o Excel de una plataforma de inversión.', 'I am pasting (or attaching) a CSV or Excel export from an investment platform.'),
    how: L(`- Si trae saldos, toma el último saldo de cada mes.
- Si sólo trae movimientos, calcula el saldo al cierre de cada mes acumulando los movimientos, y usa los depósitos/retiros de cada mes para "aportado"/"retirado".
- Ignora columnas que no sean fecha, producto, saldo o movimientos.`, `- If it has balances, take the last balance of each month.
- If it only has transactions, compute the month-end balance by accumulating them, and use each month's deposits/withdrawals for "aportado"/"retirado".
- Ignore columns other than date, product, balance or transactions.`),
  },
  screenshot: {
    label: L('Capturas de pantalla', 'Screenshots'),
    intro: L('Te adjunto capturas de pantalla de una app o página de inversión.', 'I am attaching screenshots from an investment app or website.'),
    how: L(`- Cada captura es un corte con el saldo que muestra. Usa la fecha visible en la captura; si no hay fecha, usa el mes que te indico aquí: ____ (AAAA-MM).
- Lee los números con cuidado: no confundas comas de miles con decimales.
- Si la captura no muestra aportaciones ni retiros, omítelos y dilo en "notas".`, `- Each screenshot is one cut with the balance it shows. Use the date visible in the screenshot; if there is none, use the month I give you here: ____ (YYYY-MM).
- Read the numbers carefully: do not confuse thousands separators with decimals.
- If the screenshot doesn't show contributions or withdrawals, omit them and say so in "notas".`),
  },
  notes: {
    label: L('Notas u hoja propia', 'Notes or own spreadsheet'),
    intro: L('Te pego mis notas o una hoja de cálculo propia con el historial de mis inversiones (por ejemplo, una tabla por mes o trimestre con nombre, tipo y monto).', 'I am pasting my notes or my own spreadsheet with the history of my investments (for example, a table per month or quarter with name, type and amount).'),
    how: L(`- Cada bloque de fecha (mes o trimestre) es un corte: si dice "2024 Q1", el mes es 2024-03; si la fecha es el día 1 de un mes, corresponde al cierre del mes anterior.
- Mantén el mismo "id" para la misma inversión en todos los cortes aunque el nombre cambie un poco.
- Si la hoja trae columnas de ingresos/retiros, úsalas para "aportado"/"retirado". Si no, compara los montos entre cortes y NO asumas que todo cambio es rendimiento: pregúntame o anótalo en "notas".
- Si una inversión deja de aparecer, agrega un corte con "valor": 0 en el primer corte donde ya no está (si sabes que se cerró) o anótalo en "notas".`, `- Each date block (month or quarter) is one cut: "2024 Q1" means 2024-03; if the date is the 1st of a month, it refers to the end of the previous month.
- Keep the same "id" for the same investment across cuts even if the name changes slightly.
- If the sheet has deposit/withdrawal columns, use them for "aportado"/"retirado". If not, compare amounts between cuts and DO NOT assume every change is return: ask me or note it in "notas".
- If an investment stops appearing, add a cut with "valor": 0 at the first cut where it's gone (if you know it was closed) or note it in "notas".`),
  },
};
const extraUi = { kind: 'pdf', parsed: null, text: '' };

function buildExtraPrompt(kind) {
  const src = EXTRA_SOURCES_KIND[kind];
  const known = Object.entries(P.extMeta || {}).map(([id, meta]) => `"${id}" (${meta.nombre}${meta.plataforma ? ', ' + meta.plataforma : ''})`);
  const example = { formato: EXTRA_FORMAT, instrumentos: { 'Finsus 360': { nombre: 'Finsus plazo fijo 360 días', plataforma: 'Finsus', tipo: 'SOFIPO / plazo fijo', clase: 'Renta fija', region: 'México', riesgo: 'Conservador', moneda: 'MXN', tasa_anual: 0.105, inicio: '2026-03-15', vencimiento: '2027-03-15', notas: '' } },
    cortes: [{ mes: '2026-03', id: 'Finsus 360', valor: 100850.0, aportado: 100000 }, { mes: '2026-04', id: 'Finsus 360', valor: 101720.4 }] };
  const allowed = Object.entries(EXTRA_ALLOWED).map(([field, values]) => `  - "${field}": ${values.map(value => `"${value}"`).join(', ')}`).join('\n');
  return L(`Convierte información de mis inversiones en datos estructurados para un dashboard.

${src.intro}

Cómo leerla:
${src.how}

Responde ÚNICAMENTE con un bloque \`\`\`json con esta forma (formato "${EXTRA_FORMAT}"):

${JSON.stringify(example, null, 2)}

Reglas:
- "mes": AAAA-MM del cierre al que corresponde el saldo (cortes mensuales o trimestrales; no inventes meses que no aparecen).
- "valor": saldo al cierre de ese mes en PESOS MEXICANOS, número sin $ ni comas (punto decimal). Si está en otra moneda, conviértelo con el tipo de cambio de esa fecha, pon "moneda": "USD" en el instrumento y anota el tipo de cambio en "notas".
- "aportado" / "retirado": dinero que metí o saqué DESDE EL CORTE ANTERIOR (no acumulado). Es importante: sin ellos, las aportaciones se cuentan como rendimiento. Dedúcelos de los movimientos si no vienen explícitos; si no se pueden saber, omítelos y dilo en "notas".
- "intereses_pagados": intereses o rendimientos que me depositaron FUERA del instrumento desde el corte anterior. Si se reinvierten, no los pongas (ya están en "valor").
- Primer corte de cada instrumento: si ya tenía saldo de antes, no pongas "aportado".
- Si un instrumento se cerró o se vendió: un corte con "valor": 0 y lo que salió en "retirado".
- "id": corto (máximo 24 caracteres), único y el mismo en todos los cortes, por ejemplo "Finsus 360" o "PPR GNP". No uses tickers de GBM.${known.length ? `\n- Ya tengo estas inversiones; si es la misma, usa exactamente su id: ${known.join('; ')}.` : ''}
- "tasa_anual" (decimal: 0.105 = 10.5%), "inicio" y "vencimiento" (AAAA-MM-DD): sólo para plazos fijos o pagarés; omítelos en lo demás.
- Valores permitidos (usa exactamente uno de ellos):
${allowed}
- Si algo es ambiguo o lo dedujiste, explícalo en "notas" del instrumento. No inventes datos.`, `Convert information about my investments into structured data for a dashboard. Keep the JSON keys and the allowed values exactly as written (they are in Spanish).

${src.intro}

How to read it:
${src.how}

Reply ONLY with a \`\`\`json block with this shape (format "${EXTRA_FORMAT}"):

${JSON.stringify(example, null, 2)}

Rules:
- "mes": YYYY-MM of the month-end the balance refers to (monthly or quarterly cuts; do not invent months that don't appear).
- "valor": month-end balance in MEXICAN PESOS, a number without $ or thousands separators (dot as decimal). If it's in another currency, convert it with that date's exchange rate, set "moneda": "USD" on the instrument and note the rate in "notas".
- "aportado" / "retirado": money I put in or took out SINCE THE PREVIOUS CUT (not cumulative). This matters: without them, contributions count as return. Derive them from transactions if they're not explicit; if they can't be known, omit them and say so in "notas".
- "intereses_pagados": interest or returns paid OUTSIDE the instrument since the previous cut. If reinvested, leave it out (it's already in "valor").
- First cut of each instrument: if it already had a balance before, don't set "aportado".
- If an instrument was closed or sold: a cut with "valor": 0 and what came out in "retirado".
- "id": short (max 24 characters), unique and the same in every cut, e.g. "Finsus 360" or "PPR GNP". Don't use GBM tickers.${known.length ? `\n- I already have these investments; if it's the same one, use exactly its id: ${known.join('; ')}.` : ''}
- "tasa_anual" (decimal: 0.105 = 10.5%), "inicio" and "vencimiento" (YYYY-MM-DD): only for fixed-term deposits or notes; omit them otherwise.
- Allowed values (use exactly one of them):
${allowed}
- If something is ambiguous or inferred, explain it in the instrument's "notas". Don't make up data.`);
}

function extraSummary(parsed) {
  const byId = {};
  parsed.cuts.forEach(cut => { const item = byId[cut.id] || (byId[cut.id] = { cuts: 0, first: cut.ym, last: cut.ym, lastValue: 0, aport: 0 }); item.cuts++; if (cut.ym < item.first) item.first = cut.ym; if (cut.ym >= item.last) { item.last = cut.ym; item.lastValue = cut.valor; } item.aport += cut.aportado - cut.retirado; });
  return byId;
}

function renderExtraBox() {
  const box = document.getElementById('extraBox');
  const sources = EXTRA_SOURCES, browser = sources.filter(source => source.origin === 'navegador');
  const ids = P.extIds || [];
  const kinds = Object.entries(EXTRA_SOURCES_KIND).map(([key, src]) => `<button data-value="${key}">${src.label}</button>`).join('');
  box.innerHTML = `
    <p class="lede">${L('Todo lo que no está en GBM: SOFIPOs, PPR, afore, fondos de ahorro, crowdfunding, CETES, otras casas de bolsa… Se agrega con cortes mensuales o trimestrales en JSON o CSV (formato en <code>docs/otras-inversiones.md</code>). El dashboard no usa IA: si tus datos están en PDFs, capturas o una hoja propia, copia el prompt, pégalo en la IA que prefieras con tus documentos y pega aquí su respuesta.', 'Everything outside GBM: SOFIPOs, retirement plans, pension funds, savings funds, crowdfunding, CETES, other brokers… Add them as monthly or quarterly cuts in JSON or CSV (format in <code>docs/otras-inversiones.md</code>). The dashboard doesn’t use AI: if your data is in PDFs, screenshots or your own spreadsheet, copy the prompt, paste it into the AI you prefer with your documents, and paste its answer here.')}</p>
    ${ids.length ? `<div class="tablewrap"><table id="extraTbl"></table></div><p class="note" style="margin-bottom:12px">${L('Meses estimados: entre dos cortes (por ejemplo, trimestrales) el valor se interpola con el mismo rendimiento cada mes, y después del último corte se repite. Por eso la volatilidad de estos instrumentos se calcula de corte a corte. Los avisos (cortes viejos, sin aportaciones…) aparecen arriba, debajo de los indicadores.', 'Estimated months: between two cuts (for example, quarterly) the value is interpolated with the same return every month, and after the last cut it is repeated. That’s why these instruments’ volatility is computed cut to cut. Warnings (old cuts, no contributions…) appear at the top, below the indicators.')}</p>` : `<p class="note">${L('Todavía no tienes otras inversiones.', 'You don’t have other investments yet.')}</p>`}
    <p class="note">${L('Fuentes', 'Sources')}: ${sources.length ? sources.map(source => `<code>${esc(source.name)}</code> (${source.origin === 'archivo' ? L('archivo en private/otros/', 'file in private/otros/') : L('este navegador', 'this browser')})`).join(', ') : L('ninguna', 'none')}.
      ${L('Si el mismo id viene de dos fuentes, gana lo importado en el navegador.', 'If the same id comes from two sources, what you imported in the browser wins.')}</p>
    ${browser.length ? `<div class="actions" style="margin-bottom:10px">${browser.map((source, idx) => `<button data-remove="${idx}">✕ ${L('Quitar', 'Remove')} ${esc(source.name)}</button>`).join('')}</div>` : ''}
    <div class="card">
      <div class="card-head"><div><h3>${L('Agregar datos', 'Add data')}</h3><p class="hint">${L('1. ¿De dónde vienen tus datos? 2. Copia el prompt a tu IA junto con tus documentos. 3. Pega aquí su respuesta (JSON o CSV) y valídala.', '1. Where does your data come from? 2. Copy the prompt into your AI along with your documents. 3. Paste its answer here (JSON or CSV) and validate it.')}</p></div></div>
      <div class="seg" id="extraKind" style="margin-bottom:8px">${kinds}</div>
      <div class="grid2">
        <div><p class="note" style="margin:0 0 6px"><b>1–2.</b> ${L('Prompt (no incluye tus montos, sólo los ids que ya tienes)', 'Prompt (it doesn’t include your amounts, only the ids you already have)')}</p>
          <textarea id="extraPrompt" class="ai-area" rows="14" readonly></textarea>
          <div class="actions" style="margin-top:6px"><button id="extraCopy">${L('Copiar prompt', 'Copy prompt')}</button></div></div>
        <div><p class="note" style="margin:0 0 6px"><b>3.</b> ${L('Pega la respuesta de la IA, o tu propio JSON/CSV', 'Paste the AI’s answer, or your own JSON/CSV')}</p>
          <textarea id="extraPaste" class="ai-area" rows="14" placeholder='{ "formato": "${EXTRA_FORMAT}", "instrumentos": { … }, "cortes": [ … ] }'></textarea>
          <div class="actions" style="margin-top:6px"><button id="extraValidate">${L('Validar', 'Validate')}</button><button id="extraUse" disabled>${L('Usar en este navegador', 'Use in this browser')}</button><button id="extraDownload" disabled>${L('Descargar archivo', 'Download file')}</button></div></div>
      </div>
      <div id="extraResult"></div>
      <p class="note">${L('“Usar en este navegador” lo guarda aquí y recarga la página. Para que sea permanente y no dependa del navegador, “Descargar archivo”, guárdalo en <code>private/otros/</code> y corre <code>uv run gbm build</code>. Revisa lo que contestó la IA: puede equivocarse.', '“Use in this browser” saves it here and reloads the page. To make it permanent and independent of the browser, “Download file”, save it in <code>private/otros/</code> and run <code>uv run gbm build</code>. Check what the AI answered: it can be wrong.')}</p>
    </div>`;
  setSeg('extraKind', extraUi.kind);
  document.getElementById('extraPrompt').value = buildExtraPrompt(extraUi.kind);
  box.querySelectorAll('#extraKind button').forEach(button => button.onclick = () => { extraUi.kind = button.dataset.value; setSeg('extraKind', extraUi.kind); document.getElementById('extraPrompt').value = buildExtraPrompt(extraUi.kind); });
  document.getElementById('extraCopy').onclick = async () => {
    const area = document.getElementById('extraPrompt');
    try { await navigator.clipboard.writeText(area.value); } catch (err) { area.select(); document.execCommand('copy'); }
    toast(L('Prompt copiado: pégalo en tu IA con tus documentos', 'Prompt copied: paste it into your AI with your documents'));
  };
  document.getElementById('extraValidate').onclick = validateExtraPaste;
  document.getElementById('extraUse').onclick = () => {
    const list = JSON.parse(localStorage.getItem(EXTRA_LS_KEY) || '[]');
    const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
    list.push({ name: L(`pegado ${stamp}`, `pasted ${stamp}`), text: JSON.stringify(extraUi.parsed) });
    if (!saveBrowserExtra(list)) { toast(L('Este navegador no permite guardar; usa “Descargar archivo”.', 'This browser doesn’t allow saving; use “Download file”.')); return; }
    location.reload();   // la mezcla ocurre antes de calcular el modelo (extra.js)
  };
  document.getElementById('extraDownload').onclick = () => {
    const blob = new Blob([JSON.stringify(extraUi.parsed, null, 1)], { type: 'application/json' });
    const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = `otras-inversiones-${new Date().toISOString().slice(0, 10)}.json`; link.click();
  };
  box.querySelectorAll('button[data-remove]').forEach(button => button.onclick = () => {
    const list = JSON.parse(localStorage.getItem(EXTRA_LS_KEY) || '[]'); list.splice(+button.dataset.remove, 1); saveBrowserExtra(list); location.reload();
  });
}

// Normaliza lo pegado a JSON del formato (para guardarlo así, aunque haya llegado en CSV) y muestra qué se leyó
function validateExtraPaste() {
  const out = document.getElementById('extraResult'), text = document.getElementById('extraPaste').value;
  const disable = on => { document.getElementById('extraUse').disabled = on; document.getElementById('extraDownload').disabled = on; };
  let raw;
  try { raw = extraFromText(text); } catch (err) { out.innerHTML = `<ul class="warn-list"><li class="down">${L('No es JSON ni CSV válido: ', 'Not valid JSON or CSV: ')}${esc(err.message)}</li></ul>`; disable(true); return; }
  const result = validateExtra(raw, null);
  const byId = extraSummary(result);
  const ok = result.cuts.length > 0;
  extraUi.parsed = ok ? { formato: EXTRA_FORMAT, instrumentos: Object.fromEntries(Object.entries(result.instruments).filter(([id]) => byId[id])), cortes: result.cuts.map(cut => ({ mes: cut.ym, id: cut.id, valor: cut.valor, ...(cut.hasAportado ? { aportado: cut.aportado } : {}), ...(cut.retirado ? { retirado: cut.retirado } : {}), ...(cut.int ? { intereses_pagados: cut.int } : {}) })) } : null;
  const replaced = Object.keys(byId).filter(id => (P.extIds || []).includes(id));
  out.innerHTML = (ok ? `<div class="tablewrap" style="margin-top:10px"><table>${thead([[L('Id', 'Id'), 1], [L('Nombre', 'Name'), 1], [L('Tipo', 'Type'), 1], [L('Cortes', 'Cuts')], [L('Desde', 'From')], [L('Hasta', 'To')], [L('Último valor', 'Last value')], [L('Aportado neto', 'Net contributed')]])}<tbody>` +
    Object.entries(byId).map(([id, item]) => { const meta = result.instruments[id]; return '<tr>' + td(id, esc(id) + (replaced.includes(id) ? ` <span class="note">(${L('reemplaza', 'replaces')})</span>` : ''), 'l') + td(meta.nombre, esc(meta.nombre), 'l') + td(meta.tipo, esc(valueLabel(meta.tipo)), 'l') + td(item.cuts, item.cuts) + td(item.first, ymLabel(item.first)) + td(item.last, ymLabel(item.last)) + td(item.lastValue, money(item.lastValue)) + td(item.aport, money(item.aport)) + '</tr>'; }).join('') + '</tbody></table></div>' : '') +
    `<ul class="warn-list">${!ok ? `<li class="down">${L('No se leyó ningún corte válido.', 'No valid cut was read.')}</li>` : `<li class="up">${L(`${Object.keys(byId).length} instrumento(s), ${result.cuts.length} corte(s) listos para importar.`, `${Object.keys(byId).length} instrument(s), ${result.cuts.length} cut(s) ready to import.`)}</li>`}` +
    [...result.errors.map(item => ({ ...item, bad: true })), ...result.warnings].map(item => `<li class="${item.bad ? 'down' : ''}">${esc(item.msg)}${item.fix ? `<div class="dq-fix">→ ${esc(item.fix)}</div>` : ''}</li>`).join('') + '</ul>';
  disable(!ok);
}

// Tabla de las otras inversiones que ya están en el dashboard
function renderExtraTable() {
  const el = document.getElementById('extraTbl'); if (!el) return;
  const end = model.rangeEnd;
  const rows = (P.extIds || []).map(id => {
    const info = P.instruments[id], meta = P.extMeta[id] || {}, it = model.insts.find(inst => inst.tk === id);
    const estimated = MONTHS.filter(month => month.est && month.est[id]).length;
    return { id, info, meta, it, estimated, value: MONTHS[end].hold[id] ? MONTHS[end].hold[id][1] : 0 };
  });
  el.innerHTML = thead([[L('Id', 'Id'), 1], [L('Plataforma', 'Platform'), 1], [L('Tipo', 'Type'), 1], [L('Valor al cierre', 'Closing value')], [L('Anualizado', 'Annualized')], [L('Primer corte', 'First cut')], [L('Último corte', 'Last cut')], [L('Meses estimados', 'Estimated months')], [L('Tasa / vence', 'Rate / maturity'), 1], [L('Fuente', 'Source'), 1]]) + '<tbody>' +
    rows.map(row => '<tr>' + td(row.id, `<b>${esc(row.id)}</b>` + (row.meta.notas ? ` <span title="${esc(row.meta.notas)}" style="cursor:help">ⓘ</span>` : ''), 'l') + td(row.meta.plataforma, esc(row.meta.plataforma || '—'), 'l') + td(row.meta.tipo, esc(valueLabel(clsOf(row.id).tipo)), 'l') +
      td(row.value, money(row.value)) + td(row.it?.st.ann, row.it ? `<span class="${cls(row.it.st.ann)}">${pct(row.it.st.ann, 1, true)}</span>` : '—') +
      td(row.info.first, ymLabel(row.info.first)) + td(row.info.last, ymLabel(row.info.last)) + td(row.estimated, row.estimated) +
      td(row.meta.vencimiento || '', [row.meta.tasa_anual != null ? pct(row.meta.tasa_anual, 2) : null, row.meta.vencimiento ? L(`vence ${row.meta.vencimiento}`, `matures ${row.meta.vencimiento}`) : null].filter(Boolean).join(' · ') || '—', 'l') +
      td(row.info.origin, esc(row.info.origin || ''), 'l') + '</tr>').join('') + '</tbody>';
  sortable('extraTbl');
}
