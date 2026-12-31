import { describe, expect, it } from "vitest";
import { products } from "@/data/catalog";
import {
  catalogOrder,
  filterProducts,
  normalizeCompareSlugs,
  recommendProducts,
} from "@/lib/catalog";

describe("catalog filtering", () => {
  it("shows every reference exactly once and starts with five distinct families", () => {
    expect([...catalogOrder].map(p => p.slug).sort()).toEqual(products.map(p => p.slug).sort());
    expect(new Set(catalogOrder.slice(0, 5).map(p => p.family)).size).toBe(5);
  });

  it("filters by family, application, and free text", () => {
    const result = filterProducts(products, {
      family: "Thermal",
      application: "EV",
      query: "silicone",
    });

    expect(result.length).toBeGreaterThan(0);
    expect(result.every((item) => item.family === "Thermal")).toBe(true);
    expect(result.every((item) => item.applications.includes("EV"))).toBe(true);
  });

  it("returns an empty list for an impossible query", () => {
    expect(filterProducts(products, { query: "not-a-real-material" })).toEqual([]);
  });
});

describe("engineering recommendations", () => {
  it("prioritizes self-closing products for terminated harnesses", () => {
    const result = recommendProducts({
      maxTemperature: 140,
      installStage: "terminated",
      application: "Automotive",
      threats: ["abrasion", "noise"],
    });

    expect(result.length).toBeGreaterThan(0);
    expect(["Self-closing", "Mechanical"]).toContain(result[0].product.family);
    expect(
      result.some((item) =>
        item.reasons.includes("can be installed after termination"),
      ),
    ).toBe(true);
  });

  it("does not treat bundling alone as an abrasion claim", () => {
    const matches = recommendProducts({
      maxTemperature: 150,
      installStage: "new",
      application: "Automotive",
      threats: ["abrasion"],
    });
    expect(matches.some(item => item.reasons.includes("addresses abrasion"))).toBe(true);
    for (const { product, reasons } of matches) {
      if (reasons.includes("addresses abrasion")) {
        expect(product.protection.some(term => /abrasion/i.test(term))).toBe(true);
      }
    }
  });

  it("never trades the temperature limit for retrofit or threat points", () => {
    const result = recommendProducts({
      maxTemperature: Math.max(...products.map(item => item.maxTemp)) + 1,
      installStage: "terminated",
      application: "Automotive",
      threats: ["heat", "abrasion", "noise", "fire", "impact", "emi"],
    });
    expect(result).toEqual([]);
  });

  it("excludes products below the requested continuous temperature", () => {
    const result = recommendProducts({
      maxTemperature: 300,
      installStage: "new",
      application: "Construction",
      threats: ["heat"],
    });

    expect(result.every((item) => item.product.maxTemp >= 300)).toBe(true);
  });
});

describe("comparison normalization", () => {
  it("removes duplicates, invalid values, and caps the list at six", () => {
    const values = [
      products[0].slug,
      products[0].slug,
      "invalid",
      ...products.slice(1, 9).map((item) => item.slug),
    ];
    const result = normalizeCompareSlugs(values);

    expect(result).toHaveLength(6);
    expect(new Set(result).size).toBe(6);
    expect(result).not.toContain("invalid");
  });
});
