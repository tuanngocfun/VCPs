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
    mime = {'.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp'}[asset.suffix]
    return 'data:' + mime + ';base64,' + b64encode(asset.read_bytes()).decode()


def datasets():
    questions = []
    for name in ['core', 'rounds', 'behavior', 'cases', 'frontier']:
        path = SRC / f'{name}.json'
        if name == 'frontier' and not path.exists():
            continue
        questions.extend(json.loads(path.read_text(encoding="utf-8")))
    cases = [json.loads(read(f'{name}.json')) for name in ('compress', 'self-improve')]
    questions.extend(c['round'] for c in cases)
    questions.append(json.loads(read('cips.json')))
    questions.extend(json.loads(read(f'{name}.json')) for name in ('gpu', 'long-context', 'fp4-outlier'))
    assert len({r['id'] for r in questions}) == len(questions)

    enrich_path = SRC / 'enrichments.json'
    if enrich_path.exists():
        enrichments = json.loads(enrich_path.read_text(encoding="utf-8"))
        assert isinstance(enrichments, dict), "enrichments.json must be a JSON object keyed by round id"
        by_id = {q['id']: q for q in questions}
        for qid, en in enrichments.items():
            if qid not in by_id or not isinstance(en, dict):
                continue
            q = by_id[qid]
            if en.get('pseudocode') and str(en['pseudocode']).strip():
                q['pseudocode'] = en['pseudocode']
            if en.get('progression') and isinstance(en['progression'], list):
                q['progression'] = en['progression']
            if en.get('code') and str(en['code']).strip():
                q['code'] = en['code']

    for q in questions:
        brief = q['brief']
        assert all(isinstance(s, str) and s.strip() for s in (
            q['scenario'], q['prompt'], brief['core'], brief['start']
        )), q['id']
        if q['category'] == 'Coding':
            check = brief['check']
            assert 0 <= check['correct'] < len(check['options']) == len(check['feedback']) == 3, q['id']
            assert len(set(check['options'])) == 3, q['id']
            compile(brief['starter'], q['id'], 'exec')
            assert all(brief[key] and isinstance(brief[key], list) for key in ('given', 'deliver')), q['id']
            assert all(isinstance(s, str) and s.strip() for s in (
                *(stage['notesPrompt'] for stage in q['stages']),
                brief['starter'], *check['options'], *check['feedback'], *brief['given'], *brief['deliver'],
                *(brief['example'][k] for k in ('input','output','why'))
            )), q['id']
        assert len(q['stages']) == len(q['rubric']) == 3, q['id']
        assert all(len(stage['hints']) == 3 for stage in q['stages'])
        assert 0 <= q['quiz']['correct'] < len(q['quiz']['options']) == 4
        assert q['difficulty'] in ['Easy','Medium','Hard']
        if 'progression' in q:
            assert isinstance(q['progression'], list) and all(
                isinstance(step, dict) and step.get('stage') and step.get('summary')
                for step in q['progression']
            ), f"invalid progression in {q['id']}"
    systems = json.loads(read('systems.json'))
    reports = json.loads(read('reports.json'))
    q_ids = {q['id'] for q in questions}
    assert len(reports) >= 30, f"expected >= 30 reports, got {len(reports)}"
    drills_match = re.search(r"const\s+reportedDrills\s*=\s*\[([^\]]+)\]", read('main.js'))
    assert drills_match, "reportedDrills not found in src/main.js"
    drills = re.findall(r"['\"]([^'\"]+)['\"]", drills_match.group(1))
    assert len(drills) == len(reports), f"reportedDrills count {len(drills)} != {len(reports)}"
    missing_drills = [d for d in drills if d not in q_ids]
    assert not missing_drills, f"reportedDrills references unknown IDs: {missing_drills}"
    packets = json.loads(read('packets.json'))
    for case in cases:
        case_id = case['system']['id']
        assert case_id == case['round']['id'] and case_id not in packets
        systems.append(case['system'])
        packets[case_id] = case['packets']
    internals = {}
    for group in ('product', 'infra', 'training'):
        parts = json.loads(read(f'parts-{group}.json'))
        assert not internals.keys() & parts.keys()
        internals.update(parts)
    assert set(internals) == {s['id'] for s in systems}
    for system in systems:
        # C1 defines the boundary. Only internal nodes get implementation traces.
        traces = internals[system['id']]
        assert len(traces) == 3
        for level, entries in zip(system['levels'][1:], traces):
            assert len(entries) == len(level['nodes'])
            for node, example in zip(level['nodes'], entries):
                where = system['id'], level['scope'], node['name']
                assert isinstance(example['input'], str) and example['input'].strip(), where
                steps = example['steps']
                assert len(steps) == 3 and all(len(step) == 3 for step in steps), where
                which, *failure = example['fault']
                assert type(which) is int and 0 <= which < len(steps) and len(failure) == 3, where
                assert all(isinstance(t, str) and t.strip() for a in [*steps, failure] for t in a), where
                node['parts'] = example
        assert system['id'] in q_ids
        assert len(system['levels']) == 4
        messages = packets[system['id']]
        assert len(messages) == len(system['levels'])
        for level, examples in zip(system['levels'], messages):
            assert len(examples) == len(level['edges']) and all(examples)
            level['examples'] = examples
            assert len(level['nodes']) == 5
            assert all(0 <= i < len(level['nodes']) for e in level['edges'] for i in e[:2])
    print(f"{len(questions)} questions, {len(reports)} reports, {len(systems)} systems")
    return dict(rounds=questions, reports=reports, systems=systems)


def write_netlify_catalog(ds):
    rounds_cat = [
        dict(id=q['id'], title=q['title'], category=q['category'], difficulty=q['difficulty'])
        for q in ds['rounds']
    ]
    systems_cat = [
        dict(id=s['id'], title=s['title'])
        for s in ds['systems']
    ]
    out_dir = ROOT / 'netlify' / 'lib'
    out_dir.mkdir(parents=True, exist_ok=True)
    content = (
        "// Auto-generated by build.py from src/*.json — do not edit manually.\n"
        f"export const ROUNDS_CATALOG = {json.dumps(rounds_cat, ensure_ascii=False, indent=2)};\n\n"
        f"export const SYSTEMS_CATALOG = {json.dumps(systems_cat, ensure_ascii=False, indent=2)};\n"
    )
    out_path = out_dir / 'catalog.mjs'
    out_path.write_text(content, encoding='utf-8')
    print(f"Wrote {out_path.relative_to(ROOT)} ({len(rounds_cat)} rounds, {len(systems_cat)} systems)")


def build():
    vendor = ASSETS / 'katex'
    css = re.sub(r'src:url\((fonts/[^)]+.woff2)\)[^}]+',
                 lambda m: 'src:url('+uri('katex/'+m[1])+') format("woff2")',
                 (vendor / 'katex.min.css').read_text())
    css += '\n'.join(read(n+'.css') for n in ['style','round','brief','design','trace','trace-figures','cache-volume','math','flash','grpo-lab','stage','design-lab','parts','cips','gpu','memory-lab'])
    css = re.sub(r'asset\(([\w.-]+)\)',lambda m: 'url('+uri(m[1])+')',css)
    ds = datasets()
    write_netlify_catalog(ds)
    data = json.dumps(ds, ensure_ascii=False, separators=(',',':')).replace('<',r'\u003c')
    js = '\n'.join(read(n+'.js') for n in ['main','math','flash','grpo-lab','labs','brief','round','game','weekly','design-lab','parts','design',
            'trace-math','trace-reasoning','trace-systems','trace-rl','trace-frontier','trace-figures','cache-volume','trace','stage','stage-math','stage-systems','stage-rl','stage-people','stage-mechanisms','stage-frontier','cips','gpu','long-context','fp4'])
    html = read('shell.tpl').replace('/*CSS*/',css).replace('/*VENDOR*/',(vendor/'katex.min.js').read_text())
    html = html.replace('/*DATA*/',data).replace('/*SCRIPT*/',js)
    licenses = '\n'.join(p.read_text() for p in sorted(ASSETS.rglob('*LICENSE.txt')))
    html += '\n<!--\n' + licenses.replace('--','- -') + '\n-->\n'
    (ROOT/'index.html').write_text(html,encoding='utf-8')
    print(f"Wrote index.html, {len(html.encode()):,} bytes")


if __name__ == '__main__':
    build()
