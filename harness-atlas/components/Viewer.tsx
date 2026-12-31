"use client";

import {
  Image as ImageIcon, Layers, LoaderCircle, Maximize2, Minimize2, Orbit,
  RotateCcw, ZoomIn, ZoomOut,
} from "lucide-react";
import Image from "next/image";
import {
  type KeyboardEvent, type PointerEvent, useEffect, useLayoutEffect, useRef, useState,
} from "react";
import type { ProductVisual } from "@/data/catalog";
import type { CableRenderer, CableView } from "./three/cableRenderer";
import "./viewer.css";

const initial = { yaw: 0, pitch: 0, zoom: 1, exploded: false };
const descriptions = {
  harness: "Wire harness cutaway with a braided sleeve, metallic shield and insulated copper wires",
  braid: "Mechanical braided sleeve",
  closure: "Self-closing sleeve",
  thermal: "Thermal sleeve",
  impact: "Impact-resistant sleeve",
  emi: "Conductive shielding sleeve",
};

function Callouts() {
  return (
    <span className="viewer-callouts" aria-hidden="true">
      <svg viewBox="0 0 600 500" fill="none" stroke="currentColor">
        <path d="M353 167 L300 114 H269 M331 293 L374 336 H391" vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="viewer-pin" style={{ left: "58.83%", top: "33.4%" }} />
      <span className="viewer-label" style={{ right: "56.6%", top: "22.8%" }}>Braided sleeve</span>
      <span className="viewer-pin" style={{ left: "55.17%", top: "58.6%" }} />
      <span className="viewer-label" style={{ left: "66.4%", top: "67.2%" }}>Metallic shield</span>
    </span>
  );
}

export function Viewer({ visual, className = "" }: {
  visual: ProductVisual | "harness";
  className?: string;
}) {
  const hero = visual === "harness";
  const dialog = useRef<HTMLDialogElement>(null);
  const poster = useRef<HTMLSpanElement>(null);
  const host = useRef<HTMLSpanElement>(null);
  const expandButton = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ x: number; y: number; id: number; moved: boolean } | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [requested, setRequested] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [engine, setEngine] = useState<CableRenderer | null>(null);
  const [view, setView] = useState<CableView | null>(null);
  const live = !!view && !!engine && !unavailable;
  const loading = !!view && !engine && !unavailable;

  useEffect(() => {
    if (!requested) return;
    const controller = new AbortController();
    const { signal } = controller;
    let renderer: CableRenderer | undefined;
    const fallback = () => {
      if (!signal.aborted) setUnavailable(true);
    };
    import("./three/cableRenderer")
      .then(({ createRenderer }) => createRenderer(`/models/${visual}.glb`, signal, fallback))
      .then((result) => {
        if (signal.aborted) return result.dispose();
        renderer = result;
        setEngine(result);
      })
      .catch(fallback);
    return () => {
      controller.abort();
      renderer?.dispose();
    };
  }, [requested, visual]);

  useLayoutEffect(() => {
    if (expanded) dialog.current?.showModal();
    else if (dialog.current?.open) {
      dialog.current.close();
      expandButton.current?.focus({ preventScroll: true });
    }
  }, [expanded]);

  useLayoutEffect(() => {
    if (!engine || !host.current || !poster.current || unavailable) return;
    engine.mount(host.current, poster.current);
    engine.update(view);
  }, [engine, view, expanded, unavailable]);

  function change(transform: (v: CableView) => CableView) {
    if (unavailable) return;
    setRequested(true);
    setView((v) => transform(v ?? initial));
  }

  function rotate(x: number, y: number) {
    change((v) => ({ ...v, pitch: v.pitch + y, yaw: v.yaw + x }));
  }

  function zoom(amount: number) {
    change((v) => ({ ...v, zoom: Math.max(0.65, Math.min(2.2, v.zoom + amount)) }));
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    switch (event.key) {
      case "ArrowLeft": rotate(-0.25, 0); break;
      case "ArrowRight": rotate(0.25, 0); break;
      case "ArrowUp": rotate(0, -0.25); break;
      case "ArrowDown": rotate(0, 0.25); break;
      case "Home": setView(null); break;
      case "+": case "=": zoom(0.15); break;
      case "-": zoom(-0.15); break;
      default: return;
    }
    event.preventDefault();
  }

  function onPointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, id: event.pointerId, moved: false };
  }

  function onPointerMove(event: PointerEvent<HTMLButtonElement>) {
    const start = drag.current;
    if (!start || !event.currentTarget.hasPointerCapture(event.pointerId) || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!start.moved && Math.hypot(dx, dy) < 4) return;
    start.x = event.clientX;
    start.y = event.clientY;
    start.moved = true;
    const speed = 5 / Math.max(event.currentTarget.clientWidth, 350);
    rotate(dx * speed, dy * speed);
  }

  const label = descriptions[visual];
  const content = (
    <div className={`atlas-viewer atlas-viewer--${hero ? "hero" : "product"} ${className}`}
      data-live={live} data-expanded={expanded}>
      <button
        className="viewer-stage"
        aria-label={unavailable ? label : `${label}. Drag or use arrow keys to rotate. Press Home to reset.`}
        type="button"
        disabled={unavailable}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onClick={(e) => {
          if (e.detail === 0 || !drag.current?.moved) rotate(Math.PI / 6, 0);
        }}
        onKeyDown={onKeyDown}
      >
        <span className="viewer-poster" ref={poster}>
          <Image src={`/renders/${visual}.webp`} alt={label} fill unoptimized preload draggable={false} />
          {hero && <Callouts />}
        </span>
        <span className="viewer-surface" ref={host} aria-hidden="true" />
      </button>

      <div className="viewer-controls" role="group" aria-label="Model controls">
        <span className="viewer-hint" role="status">
          {unavailable ? <><ImageIcon /> Static view</> :
            loading ? <><LoaderCircle className="viewer-loading" /> Loading 3D</> :
            <><Orbit /> Drag to rotate</>}
        </span>
        {!unavailable && (
          <>
            {expanded && (
              <>
                <button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => zoom(-0.2)}
                  disabled={!!view && view.zoom <= 0.65}><ZoomOut /></button>
                <button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => zoom(0.2)}
                  disabled={!!view && view.zoom >= 2.2}><ZoomIn /></button>
              </>
            )}
            <button
              type="button" aria-pressed={!!view?.exploded}
              aria-label="Explode layers" title={view?.exploded ? "Reassemble layers" : "Explode layers"}
              onClick={() => change((v) => ({ ...v, exploded: !v.exploded }))}
            ><Layers /></button>
            <button type="button" aria-label="Reset view" title="Reset view" onClick={() => setView(null)}>
              <RotateCcw />
            </button>
          </>
        )}
        <button
          type="button" ref={expandButton}
          aria-label={expanded ? "Close viewer" : "Expand viewer"}
          title={expanded ? "Close viewer" : "Expand viewer"}
          onClick={() => setExpanded(!expanded)}
        >{expanded ? <Minimize2 /> : <Maximize2 />}</button>
      </div>
    </div>
  );

  return (
    <>
      {expanded ? <div className={`atlas-viewer atlas-viewer--${hero ? "hero" : "product"} ${className}`} /> : content}
      <dialog ref={dialog} aria-label={label} className="viewer-dialog"
        onCancel={(event) => { event.preventDefault(); setExpanded(false); }}>
        {expanded && content}
      </dialog>
    </>
  );
}
