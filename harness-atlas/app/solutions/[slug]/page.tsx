import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Columns2, Plus } from "lucide-react";
import { Disclaimer } from "@/components/Disclaimer";
import { SourceList } from "@/components/SourceList";
import { ProductScene } from "@/components/three/ProductScene";
import { getProduct, products, sources } from "@/data/catalog";

interface ProductPageProps {
  params: Promise<{ slug: string }>;
}

export function generateStaticParams() {
  return products.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const product = getProduct((await params).slug);
  if (!product) return {};
  return { title: product.name, description: product.summary };
}

export default async function ProductPage({ params }: ProductPageProps) {
  const product = getProduct((await params).slug);
  if (!product) notFound();
  const sourceRecords = sources.filter(source => product.sourceIds.includes(source.id));
  const facts = [
    ["Material", product.material],
    ["Draft range", product.temperature],
    ["Construction", product.expansion],
    ["Applications", product.applications.join(", ")],
  ];

  return (
    <div className="shell product-page">
      <Link href={`/solutions?family=${product.family}`} className="back-link">
        <ArrowLeft size={16} aria-hidden /> {product.family} products
      </Link>
      <section className="product-hero-grid">
        <div className="product-intro">
          <p className="eyebrow">{product.family} protection</p>
          <h1 className="page-title">{product.name}</h1>
          <p className="lede">{product.summary}</p>
        </div>
        <div className="product-model">
          <ProductScene visual={product.visual} />
        </div>
        <div className="product-overview">
          <dl className="product-facts">
            {facts.map(([label, value]) => (
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
            ))}
          </dl>
          <div className="hero-actions">
            <Link className="button" href={`/consult?product=${product.slug}`}>
              <Plus size={18} aria-hidden />Add to consultation
            </Link>
            <Link className="button-secondary" href={`/compare?products=${product.slug}`}>
              <Columns2 size={17} aria-hidden />Compare
            </Link>
          </div>
        </div>
      </section>
      <Disclaimer compact />
      <section className="section content-grid">
        <div>
          <h2 className="section-title">Design features</h2>
          <ul className="feature-list">
            {product.highlights.map(highlight => <li key={highlight}>{highlight}</li>)}
          </ul>
        </div>
        <div>
          <h2 className="section-title">Protection and standards</h2>
          <div className="tag-row">
            {product.protection.map(item => <span className="tag" key={item}>{item}</span>)}
          </div>
          <p className="context">Check which standards apply to the specific variant before use.</p>
          <div className="tag-row">
            {product.standards.map(item => <span key={item} className="tag">{item}</span>)}
          </div>
        </div>
      </section>
      <section className="source-block">
        <p className="eyebrow">Evidence trail</p>
        <h2 className="section-title">Sources used for this record.</h2>
        <p className="context">The 3D model illustrates the {product.family.toLowerCase()} family. Dimensions and colors are illustrative.</p>
        <SourceList records={sourceRecords} />
      </section>
    </div>
  );
}
