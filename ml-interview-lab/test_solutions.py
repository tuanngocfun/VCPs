"""Run every worked solution, check its behavior and recompute architecture figures.

Needs only Python. Solutions using NumPy or PyTorch are skipped when those are missing.
"""
import asyncio
from contextlib import redirect_stdout
from importlib.util import find_spec
from io import StringIO
from math import exp, expm1, log
import json
import re

import build

with redirect_stdout(StringIO()):
    DATA = build.datasets()
CODE = {q['id']: q['code'] for q in DATA['rounds'] if q.get('code')}
MISSING = {name for name in ('numpy', 'torch') if not find_spec(name)}


def load(qid):
    scope = {'__name__': 'solution'}
    with redirect_stdout(StringIO()):
        exec(compile(CODE[qid], qid, 'exec'), scope)
    return scope


def check_figures():
    """Recompute numbers quoted in the Parts map from their inputs."""
    text = {name: json.dumps(json.loads(build.read(f'parts-{name}.json')), ensure_ascii=False)
            for name in ('product', 'infra', 'training')}
    kib, mib = 1024, 1024**2
    kv = 2 * 80 * 8 * 128 * 2
    small, edge8 = 256e6 + 256e6 / 64 * 2, 512e6 + 512e6 / 64 * 2
    delta = log(1.4)
    cost = expm1(-delta) + delta
    token = -1.2 + .04 * cost
    reply = (token - 2) / 3
    page, slot = divmod(2048, 16)
    expected = {
        'infra': [f'{kv // kib} KiB = {1024 * kv // mib} MiB · {1024 * kv // mib // 4} MiB per rank',
                  f'page {page}, slot {slot}', '{:,.0f} B'.format(small + 128 * mib),
                  f'{small / mib + 128:.2f} MiB', f'{edge8 / mib + 128:.2f} MiB',
                  f'{512 - small / mib - 128:.2f} MiB', f'{512e6 * 2 / mib:.2f} MiB',
                  f'{2 * 16 * 4 * 64 * 2:,} B per slot'],
        'training': [f'{delta:.6f}', f'{cost:.6f}', f'{token:.5f}'.replace('-', '−'),
                     f'{reply:.5f}'.replace('-', '−'), f'{(2 * reply + 2) / 4:.4f}'.replace('-', '−'),
                     f'{(token - 2) / 4:.5f}'.replace('-', '−'), f'{128 * 4 * 512:,}',
                     f'{2 * 1000 * 4 * 256:,}', f'{100 * (20 - 10) / (500 - 20):.2f} pp'],
        'product': [f'B={1 / 62 + 1 / 63:.4f}', f'A={1 / 61:.4f}', f'C={2 / 61:.4f}', f'p={1 - .05 + .05 / 2:.3f}',
                    f'{4096 - 768 - 256}', f'remaining={4096 - 768 - 256 - 720 - 664}'],
    }
    for name, values in expected.items():
        for value in values:
            assert value in text[name], f'{name}: expected {value}'
    assert abs(exp(-.863528 + 1.2) - 1.4) < 1e-5
    print(sum(map(len, expected.values())), 'architecture figures match their inputs')


def run_all():
    done = []
    for qid, code in CODE.items():
        if MISSING & set(re.findall(r'^\s*(?:from|import) (\w+)', code, re.M)):
            continue
        load(qid)
        done.append(qid)
    note = f' ({len(CODE) - len(done)} need {" and ".join(sorted(MISSING))})' if MISSING else ''
    print(f'{len(done)} of {len(CODE)} solutions ran{note}')


def check_coding_examples():
    """Use the same inputs as the coding briefs and warm-ups."""
    nucleus = load('nucleus')['nucleus']
    logits = [0, log(2), -float('inf'), 0]
    assert nucleus(logits, .7) == ([1, 0], [1., .5])
    assert nucleus(logits, .5)[0] == [1]
    assert nucleus(logits, 1)[0] == [1, 0, 3]
    pack = load('packing')['pack_indices']
    assert pack([[1, 2], [1, 2], [7, 8, 9]], 5) == [[2, 0], [1]]
    assert pack([[1, 2], [1, 2], [7, 8, 9]], 4) == [[2], [0, 1]]
    load('clone')['check_clone']()

    async def check_workers():
        score = load('workers')['score']

        async def style(_):
            return .5

        async def arithmetic(_):
            if timed_out:
                raise asyncio.TimeoutError()
            return 0

        async def coverage(_):
            return 1.

        judges = [('style', .6, style), ('arithmetic', .3, arithmetic), ('coverage', .1, coverage)]
        for timed_out, expected in [(True, 4/7), (False, .4)]:
            value, failed = await score(judges, 'result')
            assert abs(value - expected) < 1e-7
            assert failed == (['arithmetic'] if timed_out else [])

    asyncio.run(check_workers())
    print('Top-p, packing, graph and judge examples passed')


def check_torch():
    import torch
    from torch.nn import functional as F
    torch.manual_seed(0)
    same = torch.allclose

    # A B C D -> B C D targets. Earlier outputs cannot see a changed future.
    leakage = load('leakage')
    window = torch.arange(4).view(1, 4)
    predict_next = lambda x: F.one_hot(x + 1, 4).float() * 30
    assert leakage['loss'](predict_next, window) < 1e-6
    v = torch.tensor([1., 3., 5.]).view(1, 1, 3, 1)
    zero = torch.zeros_like(v)
    result = leakage['attention'](zero, zero, v)
    assert same(result.flatten(), torch.tensor([1., 2., 3.]))
    v[..., 2, :] = 99
    assert same(leakage['attention'](zero, zero, v)[..., :2, :], result[..., :2, :])
    loss = load('contrastive')['symmetric_loss']
    assert abs(loss(torch.diag(torch.tensor([2., 3.])), torch.eye(2), 1.) - .31326) < 1e-5
    load('debug-transformer')['test_attention']()
    load('debug-rmsnorm')['test_norm']()
    print('Causal mask, image–caption, cache and RMSNorm examples passed')

    layer = load('debug-transformer')['FixedCausalSelfAttention'](32, 4, 2)
    x = torch.randn(2, 9, 32)
    full, _ = layer(x)
    parts, cache = [], None
    for chunk in x.split([4, 3, 1, 1], dim=1):
        out, cache = layer(chunk, cache)
        parts.append(out)
    assert same(torch.cat(parts, 1), full, atol=1e-5), 'cached decoding differs from a full pass'
    future = x.clone()
    future[:, 6] += 5
    assert same(layer(future)[0][:, :6], full[:, :6], atol=1e-6), 'attention sees the future'

    norm = load('debug-rmsnorm')['RMSNorm'](8)
    for dtype in (torch.float16, torch.bfloat16, torch.float32):
        out = norm((torch.randn(3, 8) * 300).to(dtype))
        assert out.dtype == dtype and out.isfinite().all(), f'RMSNorm changes {dtype}'

    base = torch.nn.Linear(6, 5)
    lora = load('lora')['LoRALinear'](base, r=2, alpha=4.)
    x = torch.randn(3, 6)
    assert same(lora(x), base(x))
    lora(x).square().sum().backward()
    assert lora.A.grad.abs().sum() == 0 < lora.B.grad.abs().sum()
    with torch.no_grad():
        lora.B.normal_()
    assert same(F.linear(x, lora.merged_weight(), base.bias), lora(x), atol=1e-5)

    ours = torch.nn.Parameter(torch.randn(4, 3))
    ref = torch.nn.Parameter(ours.detach().clone())
    opt = torch.optim.AdamW([ref], lr=1e-2, weight_decay=.1)
    step, m, v = load('regularization')['adamw_step'], [torch.zeros(4, 3)], [torch.zeros(4, 3)]
    for i in range(1, 6):
        for p in (ours, ref):
            p.grad = None
            (p.square().sum() + p.sin().sum()).backward()
        opt.step()
        step([ours], m, v, i, lr=1e-2, wd=.1)
    assert same(ours, ref, atol=1e-6), 'AdamW differs from torch.optim'

    # Uneven lengths separate a mean over responses from a mean over all tokens.
    old = torch.full((1, 4, 3), -1.2)
    mask = torch.ones(1, 4, 3)
    mask[0, 0, 1:] = 0
    rewards = torch.tensor([[1., 0, 1, 0]])
    loss = load('ppo')['grpo_clipped_loss']
    assert loss(old, old, old, rewards, mask).abs() < 1e-6, 'long responses outvote short ones'
    now = old.clone()
    now[0, 0, 1] = -.863528
    q37 = loss(now, old, old, torch.tensor([[1., 0, 0, 1]]), torch.ones(1, 4, 3))
    assert abs(q37 - (-1.06599 - 1 + 1 + 1) / 4) < 1e-4, 'disagrees with the Parts map'
    objective = load('grpo-variants')['rlvr_policy_loss']
    for name in ('grpo', 'dr_grpo', 'dapo', 'gspo', 'cispo'):
        logp = old.clone().requires_grad_()
        objective(logp, old, rewards, mask, variant=name).backward()
        g = logp.grad[0]
        assert g[0, 0] < 0 < g[1, 0] and g[0, 1:].abs().sum() == 0, name

    teacher = torch.tensor([[-1.] * 4, [-3., 0, 0, 0]])
    student = torch.full((2, 4), -2.)
    valid = torch.tensor([[1, 1, 1, 1], [1, 0, 0, 0]])
    value, _ = load('mopd-pipeline')['mopd_reverse_kl_loss'](student, student, teacher, valid)
    assert abs(value) < 1e-6, 'MOPD must average each response before the batch'

    # The observation at index 1 has a large value that action credit must skip.
    adv, _ = load('agentic-rl')['skip_observation_gae'](
        torch.tensor([0., 0, 0, 1]), torch.tensor([.5, 9, .6, .7]), torch.tensor([1, 0, 1, 1]))
    last = 1 - .7
    middle = .1 + .95 * last
    assert same(adv, torch.tensor([.1 + .95 * middle, 0, middle, last]))
    print('PyTorch solutions match reference behavior')


if __name__ == '__main__':
    check_figures()
    run_all()
    check_coding_examples()
    if 'torch' in MISSING:
        print('Install PyTorch to check the remaining solutions')
    else:
        check_torch()
