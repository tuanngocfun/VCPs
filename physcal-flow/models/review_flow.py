"""Repeat Phase 0 A video, base and untempered GRPO with matched initial weights."""
import time

import numpy as np
import torch
import yaml
from torch.utils.data import DataLoader, TensorDataset

from eval.review_io import ROOT, SEEDS, load_v0, output, write_json
from models.fmpe_backbone import TrackAFlowPolicy
from models.posttrain_harness import clone_frozen_ref, freeze_encoder, run_flow_grpo_step
from models.run_exp1_track_a import _train_fmpe_a
from models.v_phys import TrackAVerifier, decode_track_a_state, encode_track_a_state


def fit_grpo(model, vis, aud, seed, cfg):
    ref = clone_frozen_ref(model)
    freeze_encoder(model)
    model.train()
    opt = torch.optim.AdamW([p for p in model.parameters() if p.requires_grad], lr=1.5e-4)
    rng = np.random.default_rng(seed + 500)
    torch.manual_seed(seed + 1000)
    verifier = TrackAVerifier()
    weights = torch.tensor([1., 1., .05, .05, 1., 1.], device="cuda").view(1, 1, 6)
    history = []
    for _ in range(cfg["posttrain_steps"]):
        idx = rng.integers(0, len(vis), size=cfg["posttrain_batch"])
        v, a = vis[idx].cuda(), aud[idx].cuda()
        with torch.no_grad():
            cond = model.encode_obs(v, a)

        def reward(x, group):
            return verifier.reward_per_sample(
                decode_track_a_state(x), v.repeat_interleave(group, 0), a.repeat_interleave(group, 0)
            )

        history.append(run_flow_grpo_step(
            model, ref, opt, cond, (vis.size(1), 6), reward,
            group_size=cfg["group_size_G"], sde_steps=cfg["sde_steps_K"],
            sigma0=cfg["sde_sigma0"], t_min=cfg["sde_t_min"], t_max=cfg["sde_t_max"],
            clip_eps=cfg["grpo_clip_eps"], sigma_floor=cfg["grpo_sigma_floor"],
            beta_kl=cfg["grpo_beta_untemp"], coord_kl_weights=weights, n_ppo_epochs=2,
        ))
    write_json(output() / f"grpo_trace_{seed}.json", history)


def main():
    cfg = yaml.safe_load((ROOT / "configs/phase0_10g.yaml").read_text())["exp1_track_a"]
    tr = load_v0("physink", "train")
    v, a, z = (torch.from_numpy(tr[k]) for k in ("obs_vision", "obs_audio", "z_true"))
    ds = TensorDataset(v, a, encode_track_a_state(z))
    print(torch.cuda.get_device_properties(0))
    for seed in SEEDS:
        for name, mode in [("flow_video", "video_only"), ("flow_av", "multimodal"), ("grpo", "multimodal")]:
            dest = output() / f"{name}_{seed}.pt"
            if dest.exists() and dest.with_suffix(".json").exists():
                continue
            torch.cuda.reset_peak_memory_stats()
            torch.manual_seed(seed)
            np.random.seed(seed)
            start = time.monotonic()
            model = TrackAFlowPolicy(mode=mode)
            if name == "grpo":
                model.load_state_dict(torch.load(output() / f"flow_av_{seed}.pt", map_location="cpu", weights_only=True))
                fit_grpo(model.cuda(), v, a, seed, cfg)
            else:
                loader = DataLoader(ds, batch_size=cfg["batch_size"], shuffle=True, drop_last=True)
                _train_fmpe_a(model, loader, cfg["fmpe_epochs"], cfg["fmpe_lr"], torch.device("cuda"))
            torch.cuda.synchronize()
            record = dict(name=name, seed=seed, train_sec=round(time.monotonic()-start, 3),
                          params=sum(p.numel() for p in model.parameters()),
                          peak_mib=round(torch.cuda.max_memory_allocated() / 2**20, 1))
            torch.save(model.cpu().state_dict(), dest)
            write_json(dest.with_suffix(".json"), record)
            print(record, flush=True)


if __name__ == "__main__":
    main()
