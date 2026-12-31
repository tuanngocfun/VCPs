import { families, products, type Product, type ProductFamily } from "@/data/catalog";

// Show one example of each construction before repeating a family.
const groups = families.map(family => products.filter(product => product.family === family));
export const catalogOrder = Array.from(
  { length: Math.max(...groups.map(group => group.length)) },
  (_, index) => groups.flatMap(group => group.slice(index, index + 1)),
).flat();

export interface CatalogFilters {
  query?: string;
  family?: ProductFamily | "All";
  application?: string;
}

export function filterProducts(
  list: Product[],
  { query = "", family = "All", application = "All" }: CatalogFilters,
) {
  const term = query.trim().toLocaleLowerCase();
  return list.filter((product) => {
    const matchesFamily = family === "All" || product.family === family;
    const matchesApplication =
      application === "All" || product.applications.includes(application);
    const haystack = [
      product.name,
      product.family,
      product.tagline,
      product.material,
      ...product.protection,
      ...product.standards,
      ...product.applications,
    ]
      .join(" ")
      .toLocaleLowerCase();
    const matchesQuery = !term || haystack.includes(term);
    return matchesFamily && matchesApplication && matchesQuery;
  });
}

export interface SelectorInput {
  maxTemperature: number;
  installStage: "new" | "terminated";
  threats: string[];
  application: string;
}

export interface Recommendation {
  product: Product;
  score: number;
  reasons: string[];
}

const threatTerms: Record<string, string[]> = {
  abrasion: ["Abrasion", "Heavy abrasion"],
  heat: ["Heat", "Extreme heat", "Fire"],
  impact: ["Impact", "High impact", "Very high impact", "Crush"],
  emi: ["EMI"],
  noise: ["Noise", "Vibration"],
  fire: ["Fire", "Flame", "Smoke"],
};

export function recommendProducts(input: SelectorInput): Recommendation[] {
  return products
    .filter((product) => product.maxTemp >= input.maxTemperature)
    .map((product) => {
      let score = 3;
      const reasons = [`listed range reaches ${product.maxTemp}°C`];

      if (product.applications.includes(input.application)) {
        score += 2;
        reasons.push(`listed for ${input.application}`);
      }

      if (
        input.installStage === "terminated" &&
        (product.family === "Self-closing" || product.expansion.includes("Self-closing"))
      ) {
        score += 4;
        reasons.push("can be installed after termination");
      } else if (input.installStage === "terminated") {
        score -= 2;
      }

      input.threats.forEach((threat) => {
        const terms = threatTerms[threat] ?? [];
        if (terms.some((term) => product.protection.includes(term))) {
          score += 3;
          reasons.push(`addresses ${threat}`);
        }
      });

      return { product, score, reasons };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.product.name.localeCompare(b.product.name))
    .slice(0, 6);
}

export function normalizeCompareSlugs(slugs: string[]) {
  return Array.from(new Set(slugs))
    .filter((slug) => products.some((product) => product.slug === slug))
    .slice(0, 6);
}
