"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import {
  ArrowUpRight, ChevronDown, Columns2, FilePenLine, RotateCcw,
  SlidersHorizontal, Thermometer,
} from "lucide-react";
import { recommendProducts, type SelectorInput } from "@/lib/catalog";

const threatOptions = [
  ["abrasion", "Abrasion"],
  ["heat", "Heat"],
  ["impact", "Impact"],
  ["emi", "EMI"],
  ["noise", "Noise / vibration"],
  ["fire", "Fire"],
] as const;

const initial: SelectorInput = {
  maxTemperature: 150,
  installStage: "new",
  application: "Automotive",
  threats: ["abrasion"],
};

export function EngineeringSelector() {
  const [route, setRoute] = useState(initial);
  const recommendations = recommendProducts(route);
  const shortlist = recommendations.map(({ product }) => product.slug).join(",");

  function toggleThreat(value: string) {
    const threats = route.threats.includes(value)
      ? route.threats.filter((item) => item !== value)
      : [...route.threats, value];
    setRoute({ ...route, threats });
  }

  return (
    <div className="tool-layout selector-layout">
      <form className="tool-panel tool-conditions" onSubmit={(event) => event.preventDefault()}>
        <div className="tool-heading">
          <h2><SlidersHorizontal size={19} /> Route conditions</h2>
          <button className="tool-action" type="button" onClick={() => setRoute(initial)}>
            <RotateCcw size={15} /> Reset
          </button>
        </div>
        <div className="field">
          <label htmlFor="application">Application</label>
          <select
            id="application"
            className="select"
            value={route.application}
            onChange={(event) => setRoute({ ...route, application: event.target.value })}
          >
            {["Automotive", "EV", "Railway", "Construction", "Trucks", "Agriculture"].map(
              (item) => <option key={item}>{item}</option>,
            )}
          </select>
        </div>
        <div className="field tool-range">
          <div className="tool-heading">
            <label htmlFor="temperature">Max. continuous temperature</label>
            <output htmlFor="temperature">{route.maxTemperature}°C</output>
          </div>
          <input
            id="temperature"
            type="range"
            min="80"
            max="350"
            step="5"
            value={route.maxTemperature}
            aria-valuetext={`${route.maxTemperature} degrees Celsius`}
            onChange={(event) => setRoute({ ...route, maxTemperature: event.target.valueAsNumber })}
          />
          <div className="tool-heading" aria-hidden="true"><span>80°C</span><span>350°C</span></div>
        </div>
        <fieldset>
          <legend>Installation stage</legend>
          <div className="tool-choices">
            {(["new", "terminated"] as const).map((stage) => (
              <label className="check-card" key={stage}>
                <input
                  type="radio"
                  name="stage"
                  checked={route.installStage === stage}
                  onChange={() => setRoute({ ...route, installStage: stage })}
                />
                {stage === "new" ? "New harness / connectors accessible" : "Terminated harness / retrofit"}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Primary threats</legend>
          <div className="tool-choices threat-checks">
            {threatOptions.map(([value, label]) => (
              <label className="check-card" key={value}>
                <input
                  type="checkbox"
                  checked={route.threats.includes(value)}
                  onChange={() => toggleThreat(value)}
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
      </form>
      <section className="tool-panel tool-shortlist" aria-labelledby="shortlist-heading">
        <div className="tool-heading">
          <h2 id="shortlist-heading" aria-live="polite">
            {recommendations.length} {recommendations.length === 1 ? "reference" : "references"} shortlisted
          </h2>
        </div>
        <details className="score-details">
          <summary>How the score works <ChevronDown size={15} /></summary>
          <p>
            Products earn 3 points for meeting the temperature requirement, 2 for the
            application and 3 per matching threat. Retrofit selection adds 4 points
            for self-closing sleeves and subtracts 2 for other designs.
          </p>
          <p>
            The list shows up to six products. A high score can still mean a partial
            match. Verify fit, chemical exposure, electrical class and standards separately.
          </p>
        </details>
        {recommendations.length ? (
          <>
            <ol className="shortlist-items">
              {recommendations.map(({ product, score, reasons }) => (
                <li key={product.slug}>
                  <Link href={`/solutions/${product.slug}`}>
                    <Image unoptimized loading="eager" src={`/renders/${product.visual}.webp`} width={960} height={800} alt="" />
                    <div>
                      <h3>{product.name} <ArrowUpRight size={16} /></h3>
                      <p>{reasons.join(" · ")}</p>
                    </div>
                    <span className="score-value">{score} {score === 1 ? "pt" : "pts"}</span>
                  </Link>
                </li>
              ))}
            </ol>
            <div className="tool-actions">
              <Link className="button" href={`/compare?products=${shortlist}`}>
                <Columns2 size={17} /> Compare top results
              </Link>
              <Link
                className="button-secondary"
                href={`/consult?products=${shortlist}&application=${route.application}&temperature=${route.maxTemperature}`}
              >
                <FilePenLine size={17} /> Create consultation draft
              </Link>
            </div>
          </>
        ) : (
          <div className="tool-empty">
            <Thermometer size={36} />
            <h3>No matches at {route.maxTemperature}°C</h3>
            <p className="tool-hint">Check the operating range or record your requirements for review.</p>
            <Link className="button-secondary" href={`/consult?application=${route.application}&temperature=${route.maxTemperature}`}>
              <FilePenLine size={17} /> Create consultation draft
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}
