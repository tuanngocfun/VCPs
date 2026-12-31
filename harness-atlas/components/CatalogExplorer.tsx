"use client";

import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Search, X } from "lucide-react";
import { ProductCard } from "@/components/ProductCard";
import { families, products, type ProductFamily } from "@/data/catalog";
import { catalogOrder, filterProducts, normalizeCompareSlugs } from "@/lib/catalog";

const applications = ["All", ...new Set(products.flatMap(product => product.applications))];

export function CatalogExplorer() {
  const params = useSearchParams();
  const query = params.get("q") ?? "";
  const family = families.find(item => item === params.get("family")) ?? "All";
  const application = applications.find(item => item === params.get("application")) ?? "All";
  const selected = normalizeCompareSlugs(params.get("products")?.split(",") ?? []);
  const results = filterProducts(catalogOrder, { query, family, application });
  const filtered = !!query || family !== "All" || application !== "All";

  // The collection is local. Keep typing synchronous and the filtered URL shareable.
  function update(key: "q" | "family" | "application" | "products", value: string) {
    const url = new URL(window.location.href);
    if (!value || (key !== "q" && value === "All")) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
    window.history.replaceState(null, "", url);
  }

  function clear() {
    const url = new URL(window.location.pathname, window.location.origin);
    if (selected.length) url.searchParams.set("products", selected.join(","));
    window.history.replaceState(null, "", url);
    document.getElementById("catalog-search")?.focus();
  }

  return (
    <>
      <div className="catalog-toolbar">
        <div className="filter-tabs" role="group" aria-label="Filter by product family">
          {(["All", ...families] as (ProductFamily | "All")[]).map(item => (
            <button className="filter-tab" type="button" aria-pressed={family === item}
              onClick={() => update("family", item)} key={item}>
              {item}
            </button>
          ))}
        </div>
        <div className="catalog-search">
          <Search size={18} aria-hidden />
          <input className="search-field" id="catalog-search" type="search" aria-label="Search products"
            placeholder="Search products, materials, standards" value={query}
            onChange={event => update("q", event.target.value)} />
        </div>
        <select className="select-field" aria-label="Filter by application" value={application}
          onChange={event => update("application", event.target.value)}>
          {applications.map(item => (
            <option value={item} key={item}>{item === "All" ? "All applications" : item}</option>
          ))}
        </select>
      </div>
      <div className="catalog-status">
        <p className="result-count" aria-live="polite">
          {results.length} {results.length === 1 ? "reference" : "references"} shown
        </p>
        {filtered && results.length > 0 && (
          <button className="button-quiet" type="button" onClick={clear}><X aria-hidden size={15} /> Clear filters</button>
        )}
      </div>
      <h2 className="sr-only">Matching products</h2>
      <div className="product-grid">
        {results.map((item, index) => {
          const checked = selected.includes(item.slug);
          return (
            <ProductCard product={item} key={item.slug} eager={index < 3}>
              <label className="quick-compare">
                <input type="checkbox" checked={checked}
                  aria-label={`Compare ${item.name}`}
                  disabled={!checked && selected.length >= 6}
                  onChange={() => update("products", (checked
                    ? selected.filter(slug => slug !== item.slug)
                    : [...selected, item.slug]).join(","))} />
                Compare
              </label>
            </ProductCard>
          );
        })}
        {!results.length && (
          <div className="empty-state">
            <h2>No references match those filters.</h2>
            <p>Try another material, family or application.</p>
            <button className="button-secondary" type="button" onClick={clear}>Clear filters</button>
          </div>
        )}
      </div>
      {selected.length > 0 && (
        <aside className="compare-bar" aria-label="Comparison selection">
          <span role="status">{selected.length} of 6 selected</span>
          <button type="button" onClick={() => update("products", "")}>Clear</button>
          <Link className="button" href={`/compare?products=${selected.join(",")}`}>
            Compare <ArrowRight size={16} aria-hidden />
          </Link>
        </aside>
      )}
    </>
  );
}
