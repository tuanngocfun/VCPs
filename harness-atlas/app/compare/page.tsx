import type { Metadata } from "next";
import { Suspense } from "react";
import { ComparisonTool } from "@/components/ComparisonTool";
import { Disclaimer } from "@/components/Disclaimer";

export const metadata: Metadata = {
  title: "Compare products",
  description: "Compare up to six wire-harness protection references.",
};

export default function ComparePage() {
  return (
    <div className="shell tool-page">
      <header className="page-hero">
        <p className="eyebrow">Engineering tools</p>
        <h1 className="page-title">Compare products</h1>
        <p className="lede">
          Compare materials, operating ranges and protection across up to six products.
        </p>
      </header>
      <div className="tool-body">
        <Suspense fallback={<p role="status">Loading comparison…</p>}>
          <ComparisonTool />
        </Suspense>
        <Disclaimer compact />
      </div>
    </div>
  );
}
