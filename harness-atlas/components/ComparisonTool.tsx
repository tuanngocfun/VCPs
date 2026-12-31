"use client";

import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Check, ChevronLeft, ChevronRight, FilePenLine, Link2, Search, X } from "lucide-react";
import { products, type Product } from "@/data/catalog";
import { normalizeCompareSlugs } from "@/lib/catalog";

export function ProductPicker({
  selected,
  onSelect,
}: {
  selected: string[];
  onSelect: (slugs: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const visible = products.filter((product) =>
    `${product.name} ${product.family}`.toLowerCase().includes(query.toLowerCase().trim()),
  );

  return (
    <fieldset className="tool-picker">
      <legend className="sr-only">Product references</legend>
      <div className="tool-heading">
        <span aria-live="polite">{selected.length} of 6 products selected</span>
        <button
          type="button"
          className="tool-action"
          disabled={!selected.length}
          onClick={() => onSelect([])}
        >
          Clear all
        </button>
      </div>
      <label className="tool-search">
        <Search size={17} aria-hidden="true" />
        <input
          type="search"
          className="input"
          placeholder="Search by name or family"
          aria-label="Search products or families"
          value={query}
          onKeyDown={(event) => {
            // Searching inside a consultation must never submit the draft.
            if (event.key === "Enter") event.preventDefault();
          }}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <div className="picker-items">
        {visible.map((product) => {
          const checked = selected.includes(product.slug);
          return (
            <label className="check-card" key={product.slug}>
              <input
                type="checkbox"
                checked={checked}
                disabled={!checked && selected.length >= 6}
                onChange={() => onSelect(
                  checked
                    ? selected.filter((slug) => slug !== product.slug)
                    : [...selected, product.slug],
                )}
              />
              <span>{product.name}</span>
              <small>{product.family}</small>
            </label>
          );
        })}
        {!visible.length && (
          <p className="tool-hint" role="status">
            No matches. <button type="button" className="tool-action" onClick={() => setQuery("")}>Clear search</button>
          </p>
        )}
      </div>
    </fieldset>
  );
}

const properties: [string, (item: Product) => string][] = [
  ["Family", (item) => item.family],
  ["Material", (item) => item.material],
  ["Temperature", (item) => item.temperature],
  ["Construction", (item) => item.expansion],
  ["Protection", (item) => item.protection.join(", ")],
  ["Applications", (item) => item.applications.join(", ")],
  ["Standards", (item) => item.standards.join(", ")],
];

function ComparisonTable({
  items,
  onRemove,
}: {
  items: Product[];
  onRemove: (slug: string) => void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(true);
  const [differences, setDifferences] = useState(false);
  const filter = items.length > 1 && differences;
  const [copyStatus, setCopy] = useState<{ selection: Product[]; ok: boolean }>();
  const copied = copyStatus?.selection === items ? copyStatus.ok : undefined;
  const rows = properties.filter(([, value]) =>
    !filter || new Set(items.map(value)).size > 1,
  );

  useEffect(() => {
    const area = viewport.current;
    if (!area) return;
    function update() {
      if (!area) return;
      setAtStart(area.scrollLeft <= 2);
      setAtEnd(area.scrollWidth - area.clientWidth - area.scrollLeft <= 2);
    }
    const resize = new ResizeObserver(update);
    resize.observe(area);
    area.addEventListener("scroll", update);
    return () => {
      resize.disconnect();
      area.removeEventListener("scroll", update);
    };
  }, [items.length]);

  function move(direction: number) {
    const area = viewport.current;
    const column = area?.querySelector("th:nth-child(2)");
    if (area && column) area.scrollBy({ left: direction * column.getBoundingClientRect().width });
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopy({ selection: items, ok: true });
    } catch {
      setCopy({ selection: items, ok: false });
    }
  }

  return (
    <section className="tool-panel compare-panel" aria-label="Product specifications">
      <div className="tool-heading">
        <label className="compare-diff">
          <input
            type="checkbox"
            disabled={items.length < 2}
            checked={filter}
            onChange={(event) => setDifferences(event.target.checked)}
          />
          Differences only
        </label>
        <button type="button" className="tool-action" onClick={copyLink} aria-live="polite">
          {copied ? <Check size={16} /> : <Link2 size={16} />}
          {copied ? "Link copied" : "Copy link"}
        </button>
      </div>
      {copied === false && (
        <p className="tool-hint" role="status">
          Clipboard access is unavailable. Copy the link from your address bar to share this comparison.
        </p>
      )}
      <div className="comparison-frame">
        {(!atStart || !atEnd) && (
          <div className="compare-scroll">
            <button type="button" onClick={() => move(-1)} disabled={atStart} aria-label="Previous product">
              <ChevronLeft size={17} />
            </button>
            <button type="button" onClick={() => move(1)} disabled={atEnd} aria-label="Next product">
              <ChevronRight size={17} />
            </button>
          </div>
        )}
        <div ref={viewport} className="comparison-wrap" tabIndex={0} role="region" aria-label="Scrollable product comparison">
          <table className="comparison-table">
            <caption className="sr-only">Selected product comparison</caption>
            <thead>
              <tr>
                <th scope="col">Property</th>
                {items.map((item) => (
                  <th scope="col" key={item.slug}>
                    <button
                      type="button"
                      className="remove-reference"
                      aria-label={`Remove ${item.name}`}
                      onClick={() => onRemove(item.slug)}
                    >
                      <X size={15} />
                    </button>
                    <Link href={`/solutions/${item.slug}`}>
                      <Image unoptimized loading="eager" src={`/renders/${item.visual}.webp`} alt="" width={960} height={800} />
                      {item.name} <ArrowUpRight size={15} />
                    </Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(([label, value]) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  {items.map((item) => (
                    <td key={item.slug}>{value(item) || "Unlisted"}</td>
                  ))}
                </tr>
              ))}
              {!rows.length && (
                <tr><td colSpan={items.length + 1}>All listed properties match.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      <div className="compare-foot">
        <Link className="button" href={`/consult?products=${items.map((item) => item.slug).join(",")}`}>
          <FilePenLine size={17} /> Create consultation draft
        </Link>
      </div>
    </section>
  );
}

export function ComparisonTool() {
  const params = useSearchParams();
  const selected = normalizeCompareSlugs((params.get("products") ?? "").split(","));
  const items = selected.map((slug) => products.find((item) => item.slug === slug)!);

  function select(slugs: string[]) {
    const path = window.location.pathname;
    window.history.replaceState(null, "", slugs.length ? `${path}?products=${slugs.join(",")}` : path);
  }

  return (
    <div className="tool-layout compare-layout">
      <section className="tool-panel compare-choices" aria-label="Choose products">
        <ProductPicker selected={selected} onSelect={select} />
      </section>
      {items.length ? (
        <ComparisonTable
          items={items}
          onRemove={(slug) => select(selected.filter((item) => item !== slug))}
        />
      ) : (
        <div className="tool-panel tool-empty">
          <div className="compare-example" aria-hidden="true">
            <Image unoptimized loading="eager" src="/renders/braid.webp" alt="" width={960} height={800} />
            <Image unoptimized loading="eager" src="/renders/thermal.webp" alt="" width={960} height={800} />
          </div>
          <h2>Select two or more products</h2>
          <p className="tool-hint">
            Pick products from the list or start with a mechanical and a thermal sleeve.
          </p>
          <button
            type="button"
            className="button-secondary"
            onClick={() => select(["periflex-ps", "revitex-vsc25"])}
          >
            Try an example
          </button>
        </div>
      )}
    </div>
  );
}
