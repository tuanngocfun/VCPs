import { Info } from "lucide-react";
import Link from "next/link";

export function Disclaimer({ compact = false }: { compact?: boolean }) {
  return (
    <aside className="notice" aria-label="Project disclaimer">
      <Info size={18} aria-hidden />
      <div>
        <strong>Independent study.</strong>{" "}
        {!compact && "Harness Atlas has no manufacturer affiliation. Product names belong to their respective owners. "}
        Confirm draft specifications and suitability with the manufacturer.{" "}
        <Link href="/sources#register">Review sources</Link>
      </div>
    </aside>
  );
}
