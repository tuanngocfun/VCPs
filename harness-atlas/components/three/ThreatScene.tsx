"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import type { CableRenderer } from "./cableRenderer";
import "../viewer.css";

export function ThreatScene({ type }: { type: "thermal" | "emi" }) {
  const host = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(false);
  const label = type === "thermal" ? "Thermal stress" : "Electromagnetic interference";

  useEffect(() => {
    const stage = host.current;
    if (!stage) return;
    const enabled = window.matchMedia("(min-width: 681px) and (prefers-reduced-motion: no-preference)");
    const controller = new AbortController();
    const { signal } = controller;
    let active = false;
    let requested = false;
    let renderer: CableRenderer | undefined;
    const view = { yaw: 0, pitch: 0, zoom: 0.92, exploded: false };
    const fallback = () => {
      if (signal.aborted) return;
      renderer?.dispose();
      renderer = undefined;
      setLive(false);
    };

    function sync() {
      if (!stage || signal.aborted) return;
      const animate = enabled.matches && active;
      if (!requested && animate) {
        requested = true;
        import("./cableRenderer").then(({ createRenderer }) =>
          createRenderer(`/models/${type}.glb`, signal, fallback, type)
        ).then(result => {
          if (signal.aborted) return result.dispose();
          renderer = result;
          renderer.mount(stage, stage);
          sync();
        }).catch(fallback);
      }
      renderer?.update(animate ? view : null);
      setLive(!!renderer && animate);
    }

    const observer = new IntersectionObserver(([entry]) => {
      active = entry.isIntersecting;
      sync();
    });
    observer.observe(stage);
    enabled.addEventListener("change", sync, { signal });
    stage.addEventListener("pointerdown", event => {
      if (event.isPrimary) stage.setPointerCapture(event.pointerId);
    }, { signal });
    stage.addEventListener("pointermove", event => {
      if (!stage.hasPointerCapture(event.pointerId)) return;
      view.yaw += event.movementX * 0.01;
      view.pitch += event.movementY * 0.01;
    }, { signal });
    stage.addEventListener("keydown", event => {
      if (!enabled.matches || !active || !renderer || !event.key.startsWith("Arrow")) return;
      event.preventDefault();
      if (event.key === "ArrowLeft") view.yaw -= 0.2;
      if (event.key === "ArrowRight") view.yaw += 0.2;
      if (event.key === "ArrowUp") view.pitch -= 0.2;
      if (event.key === "ArrowDown") view.pitch += 0.2;
    }, { signal });
    return () => {
      controller.abort();
      observer.disconnect();
      renderer?.dispose();
    };
  }, [type]);

  return (
    <div className="scene-card threat-scene-card">
      <div className="scene-fallback">
        <Image src={`/renders/${type}.webp`} alt={`${label} sleeve`} unoptimized fill />
      </div>
      <div className="scene-canvas" ref={host} tabIndex={live ? 0 : -1}
        role="img" inert={!live} aria-hidden={!live} aria-label={`${label} illustration. Drag or use arrow keys to rotate.`}
        style={{ opacity: live ? 1 : 0 }} />
      <span className="scene-label">
        {live ? type === "thermal" ? "Cool → Hot" : "EMI field" : label} · Concept view
      </span>
    </div>
  );
}
