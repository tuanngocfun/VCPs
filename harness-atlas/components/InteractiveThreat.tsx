"use client";

import { useState } from "react";
import { ChevronDown, Flame, Radio, ShieldAlert, Thermometer, Layers, Droplet } from "lucide-react";
import { ThreatScene } from "@/components/three/ThreatScene";
import type { threats } from "@/data/threats";

const icons = { heat: Thermometer, emi: Radio, abrasion: Layers, chemical: Droplet, impact: ShieldAlert, fire: Flame };

export function InteractiveThreat({ threat }: { threat: (typeof threats)[number] }) {
  const [open, setOpen] = useState(false);
  const Icon = icons[threat.id];

  return (
    <article className="threat">
      <Icon size={21} aria-hidden />
      <div>
        <h3>{threat.title}</h3>
        <p>{threat.short}</p>
        {threat.shaderType !== "none" && (
          <>
            <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
              aria-label={`Visualize ${threat.title}`}>
              {open ? "Hide" : "Show"} visualization <ChevronDown size={15} aria-hidden />
            </button>
            {open && <ThreatScene type={threat.shaderType} />}
          </>
        )}
      </div>
    </article>
  );
}
