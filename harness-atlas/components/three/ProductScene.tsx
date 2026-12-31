import { Viewer } from "@/components/Viewer";
import type { ProductVisual } from "@/data/catalog";

export function ProductScene({ visual }: { visual: ProductVisual }) {
  return <Viewer key={visual} visual={visual} />;
}
