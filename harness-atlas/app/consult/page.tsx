import type { Metadata } from "next";
import { Suspense } from "react";
import { ConsultationForm } from "@/components/ConsultationForm";

export const metadata: Metadata = {
  title: "Consultation draft",
  description: "Create and save a local engineering consultation draft.",
};

export default function ConsultPage() {
  return (
    <div className="shell tool-page">
      <header className="page-hero">
        <p className="eyebrow">Engineering tools</p>
        <h1 className="page-title">Consultation draft</h1>
        <p className="lede">
          Bring your route requirements and product shortlist together for review.
        </p>
      </header>
      <div className="tool-body">
        <Suspense fallback={<p role="status">Loading consultation form…</p>}>
          <ConsultationForm />
        </Suspense>
      </div>
    </div>
  );
}
