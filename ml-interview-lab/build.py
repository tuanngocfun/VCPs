"""Compile one network-independent HTML document. Python 3.10+, no dependencies."""
from pathlib import Path
from base64 import b64encode
import json
import re

ROOT = Path(__file__).resolve().parent
SRC = ROOT / 'src'
ASSETS = ROOT / 'assets'


def read(name):
    return (SRC / name).read_text(encoding="utf-8")


def uri(name):
    asset = ASSETS / name
    mime = {'.woff2': 'font/woff2', '.png': 'image/png'}[asset.suffix]
    return 'data:' + mime + ';base64,' + b64encode(asset.read_bytes()).decode()


def datasets():
    questions = []
    for name in ['core', 'rounds', 'behavior', 'cases']:
        questions.extend(json.loads(read(name+'.json')))
    assert len({r['id'] for r in questions}) == len(questions)
    for q in questions:
        assert len(q['stages']) == len(q['rubric']) == 3, q['id']
        assert all(len(stage['hints']) == 3 for stage in q['stages'])
        assert 0 <= q['quiz']['correct'] < len(q['quiz']['options']) == 4
        assert q['difficulty'] in ['Easy','Medium','Hard']
    systems = json.loads(read('systems.json'))
    reports = json.loads(read('reports.json'))
    q_ids = {q['id'] for q in questions}
    assert len(reports) == 30, f"expected 30 reports, got {len(reports)}"
    drills_match = re.search(r"const\s+reportedDrills\s*=\s*\[([^\]]+)\]", read('main.js'))
    assert drills_match, "reportedDrills not found in src/main.js"
    drills = re.findall(r"['\"]([^'\"]+)['\"]", drills_match.group(1))
    assert len(drills) == len(reports), f"reportedDrills count {len(drills)} != {len(reports)}"
    missing_drills = [d for d in drills if d not in q_ids]
    assert not missing_drills, f"reportedDrills references unknown IDs: {missing_drills}"
    for system in systems:
        assert system['id'] in q_ids
        assert len(system['levels']) == 4
        for level in system['levels']:
            assert all(0 <= i < len(level['nodes']) for e in level['edges'] for i in e[:2])
    print(f"{len(questions)} questions, {len(reports)} reports, {len(systems)} systems")
    return dict(rounds=questions, reports=reports, systems=systems)


def build():
    vendor = ASSETS / 'katex'
    css = re.sub(r'src:url\((fonts/[^)]+.woff2)\)[^}]+',
                 lambda m: 'src:url('+uri('katex/'+m[1])+') format("woff2")',
                 (vendor / 'katex.min.css').read_text())
    css += '\n'.join(read(n+'.css') for n in ['style','round','design'])
    css = re.sub(r'asset\(([\w.-]+)\)',lambda m: 'url('+uri(m[1])+')',css)
    data = json.dumps(datasets(), ensure_ascii=False, separators=(',',':')).replace('<',r'\u003c')
    js = '\n'.join(read(n+'.js') for n in ['main','labs','round','game','weekly','design'])
    html = read('shell.tpl').replace('/*CSS*/',css).replace('/*VENDOR*/',(vendor/'katex.min.js').read_text())
    html = html.replace('/*DATA*/',data).replace('/*SCRIPT*/',js)
    licenses = '\n'.join(p.read_text() for p in sorted(ASSETS.rglob('*LICENSE.txt')))
    html += '\n<!--\n' + licenses.replace('--','- -') + '\n-->\n'
    (ROOT/'index.html').write_text(html,encoding='utf-8')
    print(f"Wrote index.html, {len(html.encode()):,} bytes")


if __name__ == '__main__':
    build()
