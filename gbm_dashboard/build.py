"""Genera un único HTML autocontenido (dist/index.html) con los datos embebidos.

El HTML incluye tus montos: está en dist/, que se ignora en git. Ábrelo directo en el navegador.
"""
import json
import sys
from datetime import datetime
from pathlib import Path

from . import known, paths

JS_ORDER = ['i18n.js', 'extra.js', 'core.js', 'helpers.js', 'sections1.js', 'sections2.js', 'timeplay.js', 'ai.js', 'extra-ui.js', 'main.js']


EMPTY_PORTFOLIO = {'months': [], 'instruments': {}, 'events': [], 'returns': {}, 'issues': [], 'warnings': [], 'first': None, 'last': None}


def read_extra(folder):
    """Archivos de otras inversiones (JSON o CSV), tal cual: el dashboard los valida y avisa de los errores."""
    folder = Path(folder)
    if not folder.is_dir():
        return []
    files = []
    for path in sorted(folder.iterdir()):
        if path.suffix.lower() not in ('.json', '.csv') or path.name.startswith('.'):
            continue
        try:
            text = path.read_text(encoding='utf-8-sig')
        except UnicodeDecodeError:
            text = path.read_text(encoding='latin-1')   # CSV exportado de Excel en Windows
        files.append({'name': path.name, 'text': text})
    return files


def render_html(portfolio, classification, aliases=None, demo=False, lang=None, extra=None):
    inpc = json.loads(paths.INPC.read_text())['values'] if paths.INPC.exists() else {}
    from .ai import FRECUENCIAS, build_prompt
    data = {'portfolio': portfolio, 'cls': classification, 'aliases': aliases or {}, 'inpc': inpc, 'demo': demo,
            'aiPrompt': build_prompt(portfolio['instruments'], classification), 'frecuencias': FRECUENCIAS, 'lang': lang, 'extra': extra or [],
            'built': datetime.now().isoformat(timespec='seconds')}
    payload = json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
    web = paths.TEMPLATE.parent
    app = '\n'.join((web / 'js' / name).read_text() for name in JS_ORDER)
    html = paths.TEMPLATE.read_text()
    return (html.replace('/*__CSS__*/', (web / 'style.css').read_text())
                .replace('//__APP__', app)
                .replace('__DATA__', payload))


def build(demo=False, out=None, lang=None):
    if demo:
        from .demo import demo_extra, demo_portfolio
        portfolio = demo_portfolio()
        classification = {tk: known.suggest(tk, info) for tk, info in portfolio['instruments'].items()}
        aliases, extra = {}, demo_extra(portfolio)
    else:
        extra = read_extra(paths.OTROS)
        if paths.PORTFOLIO.exists():
            portfolio = json.loads(paths.PORTFOLIO.read_text())
        elif extra:
            portfolio = dict(EMPTY_PORTFOLIO)
            print(f'Sin estados de cuenta de GBM: el dashboard sólo tendrá {paths.OTROS.name}/ ({len(extra)} archivo(s)).', file=sys.stderr)
        else:
            raise SystemExit('No encontré private/portfolio.json ni archivos en private/otros/. Corre `uv run gbm all`, agrega tus otras '
                             'inversiones (docs/otras-inversiones.md) o usa `uv run gbm build --demo` para ver un ejemplo.')
        saved = json.loads(paths.INSTRUMENTS.read_text()) if paths.INSTRUMENTS.exists() else {}
        classification, aliases = dict(saved.get('instruments', {})), saved.get('aliases', {})
        missing = [tk for tk in portfolio['instruments'] if tk not in classification]
        for tk in missing:
            classification[tk] = known.suggest(tk, portfolio['instruments'][tk])
        if missing:
            print(f'Sin clasificar (se usan sugerencias): {", ".join(missing)}. Corre `uv run gbm classify`.', file=sys.stderr)
        if extra:
            print(f'Otras inversiones: {", ".join(item["name"] for item in extra)} (los avisos y errores aparecen arriba en el dashboard, debajo de los indicadores).', file=sys.stderr)
    html = render_html(portfolio, classification, aliases, demo, lang, extra)
    target = paths.DIST / ('demo.html' if demo else 'index.html') if out is None else Path(out)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(html)
    print(f'{target} ({len(html) // 1024} KB)', file=sys.stderr)
    return target
