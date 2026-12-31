import type { Metadata } from "next";
import { Suspense } from "react";
import { CatalogExplorer } from "@/components/CatalogExplorer";
import { Disclaimer } from "@/components/Disclaimer";
import { DownloadCatalogButton } from "@/components/DownloadCatalogButton";

export const metadata: Metadata = {
  title: "Product catalog",
  description: "Browse and filter wire harness protection systems by application, material and standard.",
};

export default function SolutionsPage() {
  return (
    <div className="shell catalog-page">
      <header className="page-hero section-head">
        <div>
          <p className="eyebrow">Protection systems</p>
          <h1 className="page-title">Product catalog</h1>
        </div>
        <DownloadCatalogButton />
      </header>
      <Suspense fallback={<p>Loading catalog filters…</p>}>
        <CatalogExplorer />
      </Suspense>
      <Disclaimer compact />
    </div>
  );
}
