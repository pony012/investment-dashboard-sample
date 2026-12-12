"""Otras inversiones: lectura de private/otros/, build sin GBM y la mezcla en JavaScript (con node, si está instalado)."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

from gbm_dashboard import build, paths
from gbm_dashboard.demo import demo_extra, demo_portfolio

ROOT = Path(__file__).resolve().parent.parent


def test_read_extra_takes_json_and_csv_only(tmp_path):
    (tmp_path / 'b.csv').write_text('mes,id,valor\n2024-01,PPR,100\n', encoding='utf-8-sig')
    (tmp_path / 'a.json').write_text('{"cortes": []}')
    (tmp_path / 'notas.txt').write_text('ignorar')
    (tmp_path / '.oculto.json').write_text('{}')
    files = build.read_extra(tmp_path)
    assert [item['name'] for item in files] == ['a.json', 'b.csv']
    assert files[1]['text'].startswith('mes,id')        # sin BOM
    assert build.read_extra(tmp_path / 'no-existe') == []


def test_build_without_gbm_uses_only_other_investments(tmp_path):
    keep = paths.PRIVATE
    try:
        paths.set_private(tmp_path)
        paths.OTROS.mkdir()
        (paths.OTROS / 'ppr.csv').write_text('mes,id,valor,nombre\n2024-01,PPR,100,PPR\n2024-04,PPR,120,PPR\n')
        target = build.build(out=tmp_path / 'index.html')
        html = target.read_text()
        assert '"name":"ppr.csv"' in html and 'otras-inversiones' in html
    finally:
        paths.set_private(keep)


def test_build_fails_clearly_without_any_data(tmp_path):
    keep = paths.PRIVATE
    try:
        paths.set_private(tmp_path)
        with pytest.raises(SystemExit, match='private/otros'):
            build.build(out=tmp_path / 'index.html')
    finally:
        paths.set_private(keep)


def test_demo_extra_is_valid_format():
    files = demo_extra(demo_portfolio(n_months=24))
    sofipo = json.loads(files[0]['text'])
    assert sofipo['formato'] == 'otras-inversiones/v1' and sofipo['cortes'][0]['mes'] < demo_portfolio(n_months=24)['first']
    header, *rows = files[1]['text'].strip().splitlines()
    assert all(len(row.split(',')) == len(header.split(',')) for row in rows)


@pytest.mark.skipif(shutil.which('node') is None, reason='node no está instalado')
def test_js_merge():
    result = subprocess.run(['node', str(ROOT / 'tests' / 'js' / 'merge.test.mjs')], capture_output=True, text=True)
    assert result.returncode == 0, result.stdout + result.stderr
