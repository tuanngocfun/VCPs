import { Viewer } from "@/components/Viewer";

export function HarnessScene({ className }: { className?: string }) {
  return <Viewer visual="harness" className={className} />;
}
