"""Export aggregate rehearsal evidence only, after the checkpoint replay passes."""
import csv
import hashlib
import json
import os
from pathlib import Path
import sys

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

from physics.rehearsal_inputs import completed


def plot(gate, output):
    fig, (arms, writers) = plt.subplots(1, 2, figsize=(11.4, 4.5), gridspec_kw={"width_ratios":[1.2,1]})
    fig.subplots_adjust(left=.18, right=.96, top=.78, bottom=.19, wspace=.32)
    navy, teal, gold = "#173551", "#00796f", "#b74818"
    wins = sum(row["gain_pp"] > 0 for row in gate["per_writer"])
    outcome = "passed" if gate["pass"] else "failed"
    title = f"Geometry helped {wins} of 20 test writers. The five-point gate {outcome}."
    if wins == 20 and gate["gain_pp"] < 5:
        title = "Geometry helped all 20 test writers. The average gain fell short of 5 points."
    fig.text(.035,.92,title,
             fontsize=15,weight="bold",color=navy)
    fig.text(.035,.84,"Simulated strings   /   50 per writer   /   3 paired runs   /   Separate readers for the primary comparison",
             fontsize=10,color="#455567")
    for ax in (arms, writers):
        ax.set_axisbelow(True)
        ax.grid(axis="x",color="#e2e8eb")
        ax.spines[:].set_visible(False)
        ax.tick_params(length=0, pad=6, colors=navy)
    methods = ["true","p1","geometry","p0"]
    names = ["True path","P1   Marks + geometry","Geometry alone","P0   Marks only"]
    for i,k in enumerate(methods):
        v = gate["means"][k]*100
        arms.barh(i,v,height=.48,color=teal if k=="p1" else navy)
        arms.text(v+.35,i,f"{v:.2f}%",ha="left",va="center",color=navy,fontsize=10)
    arms.set(yticks=range(4),yticklabels=names,xticks=[0,5,10,15,20],xlim=(0,21),ylim=(3.6,-.6))
    arms.set_xlabel("Character error rate (%)",color=navy,labelpad=10)
    delta=sorted(row["gain_pp"] for row in gate["per_writer"])
    writers.axvline(5,ls="--",lw=1.4,color=gold)
    writers.scatter(delta, range(20),s=26,color=teal)
    writers.text(5.15,18.5,"5-point gate",color=gold,fontsize=9)
    writers.axvline(0,lw=.9,color="#8f9da8")
    writers.plot(gate["ci95_pp"],[-3,-3],lw=3,color=navy)
    writers.scatter(gate["gain_pp"],-3,marker="D",s=45,color=navy)
    writers.text(0,-3,"Mean and 95% CI",va="center",fontsize=9,color=navy)
    writers.set(xticks=range(0,9,2),yticks=[],xlim=(-.1,8.1),ylim=(-4.5,20.5))
    writers.set_xlabel("P0 minus P1 by writer (percentage points)",color=navy,labelpad=10)
    fig.savefig(output, dpi=180, facecolor="white")
    plt.close(fig)


def main():
    os.environ["CAMPAIGN_DIR"] = sys.argv[1]
    path = completed("compare")/"gate.json"
    evidence = (completed("replay")/"evidence.json").read_bytes()
    if hashlib.sha256(path.read_bytes()).hexdigest() != json.loads(evidence)["compare/gate.json"]:
        raise ValueError("Report changed since replay")
    gate = json.loads(path.read_text())
    out = Path(sys.argv[2])
    out.mkdir(parents=True,exist_ok=True)
    (out/"gate.json").write_bytes(path.read_bytes())
    (out/"evidence.json").write_bytes(evidence)
    with (out/"writers.csv").open("w", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(gate["per_writer"][0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(gate["per_writer"])
    plot(gate,out/"writers.png")


if __name__ == "__main__":
    main()
