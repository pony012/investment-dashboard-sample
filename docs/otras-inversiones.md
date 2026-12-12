# Otras inversiones (fuera de GBM)

El dashboard lee tus estados de cuenta de GBM automáticamente. Todo lo demás (SOFIPOs, PPR, fondos de ahorro,
crowdfunding, CETES, Afore, cuentas en otras casas de bolsa…) lo agregas con un archivo **JSON o CSV** con cortes
mensuales o trimestrales. El dashboard es determinístico: no llama a ninguna IA. Si tus datos están en PDFs,
capturas de pantalla o una hoja desordenada, el dashboard te da un **prompt** para pegarlo en la IA que prefieras,
y tú importas su respuesta.

## Flujo

1. En el dashboard, sección **"Otras inversiones"** → elige de dónde vienen tus datos (estado de cuenta en PDF,
   exportación CSV/Excel, captura de pantalla o notas/hoja propia) → **Copiar prompt**.
2. Pega el prompt en tu IA (ChatGPT, Claude, Gemini…) y adjunta tus documentos.
3. Pega la respuesta en **"Pegar resultado"** → **Validar**. Verás qué instrumentos y meses se leyeron y los errores
   con cómo corregirlos.
4. **Usar en este navegador** para verlo de inmediato, y **Descargar archivo** para guardarlo en `private/otros/`.
   Con el archivo ahí, `uv run gbm build` lo incluye siempre (y no depende del navegador).

También puedes escribir el archivo a mano: abajo está el formato.

Puedes tener varios archivos en `private/otros/` (uno por plataforma, por ejemplo). Si el mismo `id` viene en dos
fuentes, se usa completo el de la última: primero los archivos en orden alfabético y al final lo importado en el
navegador. El dashboard lo avisa.

Sin estados de cuenta de GBM también funciona: `uv run gbm build` arma el dashboard sólo con `private/otros/`.

## Formato JSON

```json
{
  "formato": "otras-inversiones/v1",
  "instrumentos": {
    "finsus-plazo-360": {
      "nombre": "Finsus plazo fijo 360 días",
      "plataforma": "Finsus",
      "tipo": "SOFIPO / plazo fijo",
      "clase": "Renta fija",
      "region": "México",
      "riesgo": "Conservador",
      "moneda": "MXN",
      "tasa_anual": 0.105,
      "vencimiento": "2027-03-15"
    },
    "ppr-gnp": { "nombre": "PPR GNP", "plataforma": "GNP", "tipo": "PPR", "clase": "Renta variable", "region": "Global", "riesgo": "Moderado", "moneda": "MXN" }
  },
  "cortes": [
    { "mes": "2026-03", "id": "finsus-plazo-360", "valor": 102500, "aportado": 100000 },
    { "mes": "2026-03", "id": "ppr-gnp", "valor": 250000, "aportado": 6000 },
    { "mes": "2026-06", "id": "ppr-gnp", "valor": 262100, "aportado": 6000 }
  ]
}
```

- **`mes`**: el mes cuyo **cierre** describe el valor (`AAAA-MM`). Si llevas cortes trimestrales, usa marzo, junio,
  septiembre y diciembre.
- **`valor`**: saldo al cierre de ese mes, en la moneda del dashboard (pesos). Si la cuenta está en dólares,
  conviértelo con el tipo de cambio de ese día y deja `"moneda": "USD"` en el instrumento.
- **`aportado`** / **`retirado`**: dinero que metiste o sacaste **desde el corte anterior** (no acumulado).
- **`intereses_pagados`**: intereses o rendimientos que te depositaron fuera del instrumento (a tu cuenta de banco)
  desde el corte anterior. Si se reinvierten dentro del instrumento, no los pongas: ya están en `valor`.
- Un instrumento que vendiste o cerraste lleva un último corte con `"valor": 0` y lo que sacaste en `retirado`.
- El primer corte de cada instrumento sin `aportado` se toma como dinero que ya tenías (no como rendimiento).
- `tasa_anual`, `inicio` y `vencimiento` son opcionales (plazos fijos y pagarés) y se muestran en la tabla.
- `notas` (opcional, en el instrumento): aclaraciones; la IA las usa para decirte qué dedujo.
- El `id` no puede ser un ticker de GBM.

Valores permitidos (los mismos que la tabla "Todos los instrumentos"):

| Campo | Valores |
|---|---|
| tipo | se listan en el prompt del dashboard |
| clase | Renta variable, Renta fija, Bienes raíces, Alternativos, Efectivo |
| region | EE.UU., México, Internacional desarrollado, Mercados emergentes, Global |
| riesgo | Conservador, Moderado, Agresivo |
| moneda | MXN, USD |

## Formato CSV

Una fila por instrumento por corte. Las columnas del instrumento se repiten (basta con llenarlas en la primera fila
de cada instrumento):

```csv
mes,id,valor,aportado,retirado,intereses_pagados,nombre,plataforma,tipo,clase,region,riesgo,moneda,tasa_anual,inicio,vencimiento
2026-03,finsus-plazo-360,102500,100000,,,Finsus plazo fijo 360 días,Finsus,SOFIPO / plazo fijo,Renta fija,México,Conservador,MXN,0.105,2026-03-15,2027-03-15
2026-03,ppr-gnp,250000,6000,,,PPR GNP,GNP,PPR,Renta variable,Global,Moderado,MXN,,,
2026-06,ppr-gnp,262100,6000,,,,,,,,,,,,
```

Separador coma o punto y coma; números sin signo de pesos ni separador de miles (`262100.50`).

## Cómo se calculan

- **Entre dos cortes** (por ejemplo, trimestrales) el valor se interpola con el mismo rendimiento cada mes
  (interpolación geométrica). Las aportaciones y retiros se registran en el mes del corte que los trae. El
  rendimiento del trimestre es exacto; el de cada mes es un promedio, y esos meses se cuentan como "estimados".
- **Volatilidad**: en otras inversiones se calcula con los rendimientos de corte a corte (anualizada según la
  duración de los cortes), porque los meses interpolados la harían ver más baja. En los perfiles de riesgo y la
  frontera eficiente, que trabajan mes a mes, las inversiones con cortes trimestrales sí aparecen más estables de lo
  que son.
- **Después del último corte** se repite el último valor (no se extrapola) y el dashboard avisa que el dato es viejo.
- **Cierre**: sólo con un corte en 0. Si no trae `retirado`, se asume que sacaste el último valor (y se avisa).
- **GBM**: si tus otras inversiones empiezan antes que tus estados de cuenta de GBM, el saldo de GBM de su primer
  mes se toma como aportación. Si falta un mes de GBM, se repite el anterior.
- Los rendimientos usan el mismo método que GBM (Modified Dietz mensual, encadenado). La comparación con el
  rendimiento que reporta GBM usa sólo tus instrumentos de GBM.

## Para desarrolladores

La validación y la mezcla viven sólo en JavaScript (`web/js/extra.js`), porque el dashboard también recibe lo que
pegas: `gbm build` sólo lee los archivos y los embebe tal cual. (A diferencia de la clasificación con IA, que se
valida igual en `ai.py` y `ai.js`.) Pruebas: `node tests/js/merge.test.mjs` (también corre desde `pytest` si tienes
node).
