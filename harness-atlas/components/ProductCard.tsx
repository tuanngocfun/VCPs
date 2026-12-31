import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Thermometer } from "lucide-react";
import type { Product } from "@/data/catalog";

export function ProductCard({ product, children, eager = false }: {
  product: Product;
  children?: React.ReactNode;
  eager?: boolean;
}) {
  return (
    <article className="card product-card">
      <div className="product-visual">
        <Image alt="" src={`/renders/${product.visual}.webp`} width={960} height={800} loading={eager ? "eager" : "lazy"} unoptimized />
        <span className="tag">{product.family}</span>
      </div>
      <div className="card-body">
        <h3>
          <Link href={`/solutions/${product.slug}`}>
            {product.name} <ArrowUpRight aria-hidden size={20} />
          </Link>
        </h3>
        <p>{product.tagline}</p>
        <div className="card-foot">
          <span><Thermometer aria-hidden size={16} /> {product.temperature}</span>
          <span>{product.expansion}</span>
        </div>
      </div>
      {children}
    </article>
  );
}
