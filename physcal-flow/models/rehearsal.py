"""Matched temporal models on the synthetic Step 1 archive. No film or live input."""
import json
import os
import string
import sys
import time
from pathlib import Path

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

from eval.rehearsal_gate import SEEDS, cer, check_true, decide
from physics.rehearsal_inputs import completed

CHARS = "_" + string.ascii_lowercase + string.digits
GRID = np.linspace(0, 1, 192)
DEVICE = "cuda"


def segments(lengths):
    end = np.cumsum(lengths)
    return zip(end - lengths, end)


def resample(xy, contact):
    """Use detected stroke boundaries only. Never split a string into letters."""
    idx = np.flatnonzero(contact)
    if idx.size == 0:
        return np.zeros((192, 3), dtype=np.float32)
    stroke = (np.diff(idx, prepend=-2) > 1).cumsum()
    # Allocate time by ink duration. Keep a visible sample for very short dots.
    count = np.bincount(stroke)[stroke]
    t = np.cumsum(1 + 3 / count)
    sample = GRID * (t[-1] - t[0]) + t[0]
    pos = np.interp(sample, t, np.arange(len(idx)))
    i, j = np.floor(pos).astype(int), np.ceil(pos).astype(int)
    u = np.where(stroke[i] == stroke[j], pos-i, np.round(pos)-i)
    path = xy[idx[i]] * (1-u[:, None]) + xy[idx[j]] * u[:, None]
    group = stroke[np.rint(pos).astype(int)]
    return np.column_stack([path, group]).astype('f')


def ink(path, down, lengths):
    return np.stack([resample(path[a:b], down[a:b]) for a, b in segments(lengths)])


def descriptors(samples):
    xy, stroke = samples[:, :, :2], samples[:, :, 2]
    valid = stroke[:, :1].ne(0)
    xy = xy - xy.mean(1, keepdim=True)
    # Remove translation and normalize by the within-string vertical extent.
    scale = xy[:, :, 1].std(1).clamp(min=.7).view(-1, 1, 1)
    xy = (xy / scale).clamp(-12, 12)
    feats = [xy * xy.new_tensor([.12, .65])]
    for lag in [1, 4, 10]:
        for sign in [-1, 1]:
            shift = (torch.arange(192, device=xy.device) + lag*sign).clamp(0,191)
            same = (stroke[:, shift] == stroke).unsqueeze(-1)
            diff = (xy[:, shift] - xy).clamp(-4, 4)
            feats.extend([same.float(), diff * same * (4 / lag)**.5, diff * ~same * .3])
    return torch.cat(feats, 2).transpose(1, 2).contiguous() * valid[:, :, None]


class Block(nn.Module):
    def __init__(self, width, dilation, normalize):
        super().__init__()
        self.layers = nn.Sequential(
            nn.Conv1d(width, width, 5, padding=2*dilation, dilation=dilation),
            nn.BatchNorm1d(width) if normalize else nn.Identity(),
            nn.SiLU(),
            nn.Conv1d(width, width, 1))

    def forward(self, x):
        return x + self.layers(x)


def reader():
    return nn.Sequential(nn.Conv1d(32, 96, 5, 2, 2), nn.BatchNorm1d(96), nn.SiLU(),
                         Block(96, 1, True), Block(96, 2, True),
                         nn.Conv1d(96, 96, 5, 2, 2), nn.BatchNorm1d(96), nn.SiLU(),
                         Block(96, 1, True), Block(96, 2, True), Block(96, 4, True),
                         nn.Dropout(.15), nn.Conv1d(96, len(CHARS), 1))


def tracker():
    return nn.Sequential(nn.Conv1d(18, 64, 1), *[Block(64, k, False) for k in (1, 2, 4, 8, 1)],
                         nn.Conv1d(64, 2, 1))


def optimize(model, steps, objective):
    optimizer = torch.optim.AdamW(model.parameters(), fused=True)
    schedule = torch.optim.lr_scheduler.OneCycleLR(optimizer, .003, steps, pct_start=.10)
    for step in range(steps):
        optimizer.zero_grad(set_to_none=True)
        loss = objective()
        loss.backward()
        nn.utils.clip_grad_norm_(model.parameters(), 3., error_if_nonfinite=False)
        optimizer.step()
        schedule.step()
        if (step+1) % 400 == 0:
            if not torch.isfinite(loss):
                raise ValueError("Nonfinite training loss")
            print(f"  step {step+1}/{steps} loss {loss.item():.5f}", flush=True)
    model.eval()


def fit_reader(seed, paths, text):
    torch.manual_seed(seed)
    x = descriptors(torch.as_tensor(paths, device=DEVICE))
    labels = torch.tensor([[CHARS.index(c) for c in s] for s in text], device=DEVICE)
    model = reader().to(DEVICE)
    ilen = torch.full((128,), 48, dtype=torch.long)
    olen = torch.full((128,), 6, dtype=torch.long)

    def objective():
        idx = torch.randint(len(x), (128,), device=DEVICE)
        logits = model(x[idx]).permute(2, 0, 1).log_softmax(2)
        return F.ctc_loss(logits, labels[idx], ilen, olen)
    optimize(model, 1200, objective)
    return model


@torch.inference_mode()
def read(model, paths, text):
    x = descriptors(torch.as_tensor(paths, device=DEVICE))
    tokens = torch.cat([model(b).argmax(1) for b in x.split(128)]).cpu().numpy()
    strings = [''.join(CHARS[k] for i,k in enumerate(row) if k and (not i or k != row[i-1]))
               for row in tokens]
    return np.array([cer(ref, guess) for ref, guess in zip(text, strings, strict=True)])


def position_features(data, arm):
    x = torch.as_tensor(data['features'], device=DEVICE).clone()
    if arm == 'p0':
        x[:, -2:] = 0
    elif arm != 'p1':
        raise ValueError(arm)
    return x


def fit_position(seed, data, arm):
    torch.manual_seed(seed)
    x = position_features(data, arm)
    y = torch.as_tensor(data['xy'], device=DEVICE)
    down = torch.as_tensor(data['contact'], device=DEVICE)
    lengths = torch.as_tensor(data['lengths'], device=DEVICE)
    starts = lengths.cumsum(0) - lengths
    offset = torch.arange(192, device=DEVICE)
    model = tracker().to(DEVICE)

    def objective():
        ids = torch.randint(len(lengths), (64,), device=DEVICE)
        n = lengths[ids, None]
        begin = (torch.rand(64, 1, device=DEVICE) * (n - 191).clamp(min=1)).long()
        local = begin + offset
        keep = local < n
        idx = starts[ids, None] + local.minimum(n-1)
        mask = down[idx] & keep
        pred = model((x[idx] * keep[..., None]).transpose(1, 2)).transpose(1, 2) * 20
        err = pred - y[idx]
        loss = (err.abs().sum(-1) * mask).sum() / mask.sum().clamp(min=1)
        for lag, weight in [(1, 1.), (5, 2.)]:
            both = mask[:, lag:] & mask[:, :-lag]
            motion = (err[:, lag:] - err[:, :-lag]).abs().sum(-1)
            loss = loss + weight * (motion * both).sum() / both.sum().clamp(min=1)
        return loss
    optimize(model, 1600, objective)
    return model


@torch.inference_mode()
def track(model, data, arm):
    x = position_features(data, arm)
    pred = []
    intervals = list(segments(data['lengths']))
    for i in range(0, len(intervals), 64):
        spans = intervals[i:i+64]
        padded = nn.utils.rnn.pad_sequence([x[a:b] for a,b in spans], batch_first=True)
        result = model(padded.transpose(1, 2)).transpose(1, 2).cpu().numpy() * 20
        pred.extend(row[:b-a] for row,(a,b) in zip(result, spans))
    return np.concatenate(pred)


def load(split, observed=False):
    with np.load(completed("data") / f"{split}.npz") as f:
        data = {k:f[k] for k in ('xy','contact','lengths','writer','text')}
    if observed:
        with np.load(completed("prepare") / f"{split}.npz") as obs:
            for k in ("writer", "lengths"):
                np.testing.assert_array_equal(obs[k], data[k])
            data.update(features=obs['features'], detected=obs['contact'], geometry=obs['geometry'])
    return data


def rmse(path, d):
    delta = (path - d['xy'])[d['contact']].astype(float)
    return float(np.sqrt((delta**2).sum(1).mean()))


def save(out, name, model):
    torch.save(model.state_dict(), out/f'{name}.pt')


def reference(out):
    fit, dev = load('fit'), load('dev')
    def clean(d):
        return ink(d['xy'], d['contact'], d['lengths'])
    x,y = clean(fit), clean(dev)
    models, validation = [], []
    for seed in SEEDS:
        print('True trajectory reader', seed)
        model = fit_reader(seed, x, fit['text'])
        validation.append(float(read(model, y, dev['text']).mean()))
        print('Development CER', validation[-1])
        models.append(model)
        save(out, f'true_{seed}', model)
    if np.mean(validation) > .20:
        raise ValueError('Development CER too high. Test remains closed.')
    test = load('test')
    z = clean(test)
    errors = np.stack([read(m, z, test['text']) for m in models])
    np.savez(out/'true.npz', errors=errors, writer=test['writer'], validation=validation)
    print('True-path test CER', errors.mean(1).tolist())
    print('True-path check passed', check_true(errors, test['writer']))

def comparison(out):
    with np.load(completed("true") / "true.npz") as ref:
        truth, writers, validation = ref['errors'], ref['writer'], ref['validation']
    check_true(truth, writers)
    fit, test = load('fit', True), load('test', True)
    np.testing.assert_array_equal(writers, test['writer'])
    def strokes(xy, d):
        return ink(xy, d['detected'], d['lengths'])
    train_geo = strokes(fit['geometry'], fit)
    test_geo = strokes(test['geometry'], test)
    errors = {method: [] for method in ('p0','p1','geometry','shared_p0','shared_p1')}
    position = {'geometry':[rmse(test['geometry'],test)], 'true':[0.], 'p0':[], 'p1':[]}
    for seed in SEEDS:
        print('Reference readers', seed)
        geo = fit_reader(seed, train_geo, fit['text'])
        errors['geometry'].append(read(geo, test_geo, test['text']))
        save(out, f'geometry_{seed}', geo)
        jitter = np.random.default_rng(seed).normal(0, .35, fit['xy'].shape).astype('f')
        noisy = ink(fit['xy'] + jitter, fit['contact'], fit['lengths'])
        common = fit_reader(seed, noisy, fit['text'])
        save(out, f'shared_{seed}', common)
        for arm in ('p0','p1'):
            print('Position', arm, seed)
            model = fit_position(seed, fit, arm)
            save(out, f'tracker_{arm}_{seed}', model)
            x = strokes(track(model, fit, arm), fit)
            print('Reader', arm, seed)
            own = fit_reader(seed, x, fit['text'])
            save(out, f'reader_{arm}_{seed}', own)
            pred = track(model, test, arm)
            z = strokes(pred, test)
            position[arm].append(rmse(pred, test))
            errors[arm].append(read(own, z, test['text']))
            errors['shared_'+arm].append(read(common, z, test['text']))
        print('Completed seed', seed, flush=True)
    floor = np.array([cer(s,'000000') for s in test['text']])
    errors = {k:np.stack(v) for k,v in errors.items()}
    errors.update(true=truth, floor=np.tile(floor, (3,1)))
    result = decide(truth, errors['p0'], errors['p1'], writers)
    result['dev_true'] = validation.tolist()
    result['shared_check'] = decide(truth, errors['shared_p0'], errors['shared_p1'], writers)['ci95_pp']
    result['means'] = {k:float(v.mean()) for k,v in errors.items()}
    result['rmse_mm_by_seed'] = position
    result['exact'] = {k:float((v==0).mean()) for k,v in errors.items()}
    result['cer_by_seed'] = {k:v.mean(1).tolist() for k,v in errors.items()}
    result['parameters'] = {'tracker':sum(p.numel() for p in model.parameters()),
                            'reader':sum(p.numel() for p in own.parameters())}
    for row in result['per_writer']:
        row.update({k+'_cer':float(v[:,writers==row['writer']].mean()) for k,v in errors.items()})
    mask, lift = ~test['detected'], ~test['contact']
    result['lift_f1'] = float(2*(mask & lift).sum() / (mask.sum()+lift.sum()))
    np.savez(out/'scores.npz', writer=writers, **errors)
    (out/'gate.json').write_text(json.dumps(result,indent=2,allow_nan=False)+'\n')
    print({k:v for k,v in result.items() if k!='per_writer'})


if __name__ == '__main__':
    t0 = time.monotonic()
    torch.backends.cudnn.allow_tf32 = True
    print(torch.__version__, torch.cuda.get_device_name())
    {'true':reference, 'compare':comparison}[sys.argv[1]](Path(os.environ['RESULTS_DIR']))
    print('Peak allocated MB', torch.cuda.max_memory_allocated()/1e6,
          'elapsed seconds', time.monotonic()-t0)
