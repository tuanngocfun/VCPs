"use client";

import { useSearchParams } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import {
  CheckCircle2, ChevronDown, ClipboardList, FolderOpen, Layers,
  LockKeyhole, Save, UserRound, X,
} from "lucide-react";
import { ProductPicker } from "@/components/ComparisonTool";
import { applications } from "@/data/applications";
import { products } from "@/data/catalog";
import { normalizeCompareSlugs } from "@/lib/catalog";
import { consultationSchema, type Consultation } from "@/lib/consultation";

const inboxEnabled = process.env.NEXT_PUBLIC_LOCAL_INBOX === "true";
const storageKey = "harness-atlas-consultation";
const applicationNames = ["Automotive", ...applications.map(({ name }) => name)];
const aliases = new Map([
  ["EV", "Electric vehicles"],
  ["Trucks", "Buses and trucks"],
  ["Construction", "Construction machines"],
]);

function savedDraft() {
  try {
    return !inboxEnabled && Boolean(localStorage.getItem(storageKey));
  } catch {
    return false;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

export function ConsultationForm() {
  const params = useSearchParams();
  const application = params.get("application") ?? "";
  const temperature = params.get("temperature") ?? "";
  const [selected, setSelected] = useState(() => normalizeCompareSlugs([
    params.get("product") ?? "",
    ...(params.get("products") ?? "").split(","),
  ]));
  const hasDraft = useSyncExternalStore(subscribe, savedDraft, () => false);
  const [restored, setRestored] = useState<Consultation>();
  const [edited, setEdited] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<
    { state: "idle" | "working" | "success" | "error"; message: string }
  >({ state: "idle", message: "" });

  function restore() {
    try {
      const draft = consultationSchema.parse(JSON.parse(localStorage.getItem(storageKey) ?? "null"));
      setRestored(draft);
      setSelected(normalizeCompareSlugs(draft.products));
      setErrors({});
      setStatus({ state: "idle", message: "" });
    } catch {
      setStatus({ state: "error", message: "This saved draft could not be opened." });
    }
  }

  function markEdited() {
    setEdited(true);
    setStatus({ state: "idle", message: "" });
  }

  function field(name: string) {
    return {
      id: name,
      name,
      required: name !== "company",
      "aria-invalid": Boolean(errors[name]),
      "aria-describedby": errors[name] ? `${name}-error` : undefined,
      onChange: () => {
        markEdited();
        if (errors[name]) setErrors({ ...errors, [name]: "" });
      },
    };
  }

  function error(name: string) {
    return errors[name] && <span className="tool-error" id={`${name}-error`}>{errors[name]}</span>;
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const parsed = consultationSchema.safeParse({
      name: data.get("name"),
      email: data.get("email"),
      company: data.get("company"),
      application: data.get("application"),
      temperature: data.get("temperature"),
      requirements: data.get("requirements"),
      products: selected,
      createdAt: new Date().toISOString(),
    });
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      parsed.error.issues.forEach((issue) => {
        const key = String(issue.path[0] ?? "form");
        fieldErrors[key] ??= issue.message;
      });
      setErrors(fieldErrors);
      setStatus({
        state: "error",
        message: "The draft was not saved. Correct the marked fields and try again.",
      });
      const first = form.elements.namedItem(Object.keys(fieldErrors)[0]);
      if (first instanceof HTMLElement) first.focus();
      return;
    }

    setErrors({});
    setStatus({ state: "working", message: "Saving consultation draft…" });
    try {
      if (inboxEnabled) {
        const response = await fetch("/api/consultations", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(parsed.data),
        });
        if (!response.ok || (await response.json()).stored !== true) {
          throw new Error("Local inbox rejected the draft.");
        }
        setStatus({
          state: "success",
          message: "Draft saved to the local JSONL inbox. No company received it.",
        });
      } else {
        localStorage.setItem(storageKey, JSON.stringify(parsed.data));
        setStatus({
          state: "success",
          message: "Draft saved in this browser only. Nothing was sent to Harness Atlas, Relats, or any third party.",
        });
      }
    } catch {
      setStatus({
        state: "error",
        message: inboxEnabled
          ? "The draft was not saved. Check that the local inbox is available."
          : "The draft was not saved. Check that your browser allows local storage.",
      });
    }
  }

  return (
    <form className="consult-form" noValidate onSubmit={submit}>
      <fieldset className="tool-layout draft-layout" disabled={status.state === "working"}>
        <legend className="sr-only">Consultation details</legend>
        <section className="tool-panel draft-fields" key={restored?.createdAt}>
          {hasDraft && !restored && !edited && (
            <button type="button" className="tool-action restore-draft" onClick={restore}>
              <FolderOpen size={17} /> Restore last saved draft
            </button>
          )}
          {restored && !edited && (
            <p className="tool-hint" role="status">Loaded the draft saved on {new Date(restored.createdAt).toLocaleDateString()}.</p>
          )}
          <h2><UserRound size={19} /> Contact details</h2>
          <div className="field">
            <label htmlFor="name">Name</label>
            <input className="input" {...field("name")} autoComplete="name" maxLength={80} defaultValue={restored?.name} />
            {error("name")}
          </div>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input className="input" {...field("email")} type="email" autoComplete="email" defaultValue={restored?.email} />
            {error("email")}
          </div>
          <div className="field full-field">
            <label htmlFor="company">Company or project <span>(optional)</span></label>
            <input className="input" {...field("company")} autoComplete="organization" maxLength={120} defaultValue={restored?.company} />
            {error("company")}
          </div>

          <h2><ClipboardList size={19} /> Route details</h2>
          <div className="field">
            <label htmlFor="application">Application</label>
            <select className="select" {...field("application")} defaultValue={restored?.application ?? aliases.get(application) ?? application}>
              <option value="">Select an application</option>
              {applicationNames.map((name) => <option key={name}>{name}</option>)}
            </select>
            {error("application")}
          </div>
          <div className="field">
            <label htmlFor="temperature">Maximum operating temperature</label>
            <input
              className="input"
              {...field("temperature")}
              placeholder="e.g. 180°C continuous"
              maxLength={20}
              defaultValue={restored?.temperature ?? (/^\d{2,3}$/.test(temperature) ? `${temperature}°C continuous` : "")}
            />
            {error("temperature")}
          </div>
          <div className="field full-field">
            <label htmlFor="requirements">Route and protection requirements</label>
            <textarea
              className="textarea"
              {...field("requirements")}
              placeholder="Describe the routing, contact points and risks you need to address."
              maxLength={2000}
              defaultValue={restored?.requirements}
            />
            {error("requirements")}
            <span className="tool-hint">20–2,000 characters</span>
          </div>
          <details className="draft-tips">
            <summary>What should I include? <ChevronDown size={15} /></summary>
            <ul>
              <li>Continuous and peak temperature</li>
              <li>Bundle diameter and connector size</li>
              <li>Movement, vibration and contact points</li>
              <li>Chemical exposure and outdoor conditions</li>
              <li>Voltage, shielding and electrical insulation needs</li>
              <li>Applicable standards and qualification stage</li>
            </ul>
          </details>
        </section>

        <aside className="tool-panel draft-products">
          <h2><Layers size={19} /> Product references</h2>
          <p className="tool-hint">Optional. Add the products you want to discuss.</p>
          {selected.length > 0 && (
            <div className="reference-chips">
              {selected.map((slug) => {
                const name = products.find((item) => item.slug === slug)?.name;
                return (
                  <button key={slug} type="button" aria-label={`Remove ${name}`} onClick={() => {
                    markEdited();
                    setSelected(selected.filter((item) => item !== slug));
                  }}>
                    {name} <X size={14} />
                  </button>
                );
              })}
            </div>
          )}
          <ProductPicker selected={selected} onSelect={(items) => { markEdited(); setSelected(items); }} />
        </aside>
      </fieldset>
      <div className="tool-panel draft-submit">
        <p className="tool-hint">
          <LockKeyhole size={17} />
          {inboxEnabled
            ? "Saving writes to the configured local server inbox. No company receives the draft."
            : "Only this browser stores the draft. Saving replaces the previous copy."}
        </p>
        <button className="button" type="submit" disabled={status.state === "working"}>
          <Save size={17} />
          {status.state === "working" ? "Saving draft…" : "Save consultation draft"}
        </button>
      </div>
      {status.state !== "idle" && (
        <div className="draft-status" data-state={status.state} role={status.state === "error" ? "alert" : "status"}>
          {status.state === "success" && <CheckCircle2 size={18} />}
          {status.message}
        </div>
      )}
    </form>
  );
}
