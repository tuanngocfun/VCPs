import type { Metadata } from "next";
import { Disclaimer } from "@/components/Disclaimer";
import { EngineeringSelector } from "@/components/EngineeringSelector";

export const metadata: Metadata = {
  title: "Engineering selector",
  description: "Build a transparent shortlist from route conditions and protection threats.",
};

export default function EngineeringPage() {
  return (
    <div className="shell tool-page">
      <header className="page-hero">
        <p className="eyebrow">Engineering tools</p>
        <h1 className="page-title">Engineering selector</h1>
        <p className="lede">
          Set the operating conditions to see which products match your route and why.
        </p>
      </header>
      <div className="tool-body">
        <EngineeringSelector />
        <Disclaimer compact />
      </div>
    </div>
  );
}
