"""Secondary video-only FMPE repeat with the TCN's two augmented train views."""
import hashlib
import json
import time

import numpy as np
import torch
import yaml
from torch.utils.data import DataLoader, TensorDataset

from eval.review_io import ROOT, SEEDS, load_v0, output, save_cases, sibling, test_sets, write_json
from eval.review_inference import predict_a
from models.fmpe_backbone import TrackAFlowPolicy
from models.review_direct import direct
from models.review_robust import rerender
from models.run_exp1_track_a import _train_fmpe_a
from models.v_phys import encode_track_a_state


class AlternatingViews:
    """One complete training view per epoch, matching the augmented TCN."""
    def __init__(self, views, bs):
        self.loaders = [DataLoader(ds, batch_size=bs, shuffle=True, drop_last=True) for ds in views]
        self.epoch = 0

    def __iter__(self):
        loader = self.loaders[self.epoch % len(self.loaders)]
        self.epoch += 1
        return iter(loader)


@torch.no_grad()
def eval_frozen(seed, d):
    for name in ("flow_video", "flow_av", "grpo", "unet_av"):
        run = "loop-006_direct" if name == "unet_av" else "loop-001_flow"
        model = TrackAFlowPolicy(mode="video_only" if name == "flow_video" else "multimodal")
        model.load_state_dict(torch.load(sibling(run) / f"{name}_{seed}.pt", map_location="cpu", weights_only=True))
        model.cuda().eval()
        if name == "unet_av":
            v, a = (torch.from_numpy(d[k]).cuda() for k in ("obs_vision", "obs_audio"))
            y = torch.cat([direct(model, vb, ab) for vb, ab in zip(v.split(128), a.split(128))])
            save_cases("a", "extra", name, seed, xy=(y[..., :2]*12.).cpu().numpy(),
                       contact=(y[..., 2] > 0).cpu().numpy())
        else:
            predict_a(model, d, "extra", name, seed)


def main():
    cfg = yaml.safe_load((ROOT / "configs/phase0_10g.yaml").read_text())["exp1_track_a"]
    train = load_v0("physink", "train")
    tests = test_sets("a")
    folder = sibling("loop-009_robust")
    data = folder / "extra.npz"
    assert hashlib.sha256(data.read_bytes()).hexdigest() == json.loads((folder / "extra.json").read_text())["sha256"]
    tests["extra"] = dict(np.load(data))
    for seed in SEEDS:
        torch.manual_seed(seed)
        np.random.seed(seed)
        start = time.monotonic()
        model = TrackAFlowPolicy(mode="video_only")
        views = []
        for j in (1, 2):
            v, z = rerender(train["z_true"], 100*seed+j, return_state=True)
            views.append(TensorDataset(torch.from_numpy(v), torch.zeros_like(torch.from_numpy(v)),
                                       encode_track_a_state(torch.from_numpy(z))))
        loader = AlternatingViews(views, cfg["batch_size"])
        _train_fmpe_a(model, loader, cfg["fmpe_epochs"], cfg["fmpe_lr"], torch.device("cuda"))
        torch.cuda.synchronize()
        record = dict(seed=seed, train_sec_including_render=round(time.monotonic()-start, 3))
        print(record, flush=True)
        write_json(output() / f"augflow_{seed}.json", record)
        torch.save(model.state_dict(), output() / f"augflow_{seed}.pt")
        model.eval()
        for split, d in tests.items():
            predict_a(model, d, split, "augflow", seed)
        eval_frozen(seed, tests["extra"])
        print("Done including predictions", seed, round(time.monotonic()-start, 3), flush=True)


if __name__ == "__main__":
    main()
