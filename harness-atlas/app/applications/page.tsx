import type { Metadata } from "next";
import { ApplicationList } from "@/components/ApplicationList";

export const metadata: Metadata = {
  title: "Applications",
  description: "Representative wire harness protection zones across five mobility sectors.",
};

export default function ApplicationsPage() {
  return (
    <div className="shell application-section">
      <header className="page-hero">
        <p className="eyebrow">Operating environments</p>
        <h1 className="page-title">Applications</h1>
        <p className="lede">Choose a platform to explore its harness zones, common risks and relevant protection families.</p>
      </header>
      <h2 className="sr-only">Vehicle platforms</h2>
      <ApplicationList />
    </div>
  );
}
