import Link from "next/link";
import Image from "next/image";
import { ArrowRight, ArrowUpRight, Box, SlidersHorizontal } from "lucide-react";
import { families, products } from "@/data/catalog";
import { catalogOrder } from "@/lib/catalog";
import { threats } from "@/data/threats";
import { DownloadCatalogButton } from "@/components/DownloadCatalogButton";
import { ProductCard } from "@/components/ProductCard";
import { HarnessScene } from "@/components/three/HarnessScene";
import { InteractiveThreat } from "@/components/InteractiveThreat";
import { ApplicationList } from "@/components/ApplicationList";

export default function HomePage() {
  const featured = catalogOrder.filter(product => product.featured).slice(0, 3);
  return (
    <>
      <section className="hero">
        <div className="hero-layout">
          <div className="shell">
            <div className="hero-copy">
              <p className="hero-kicker"><Box size={18} strokeWidth={1.8} aria-hidden /> Interactive 3D catalog</p>
              <h1>Wire harness<br />protection<span>.</span></h1>
              <p className="hero-desc">
                Explore protective sleeving in 3D, compare materials, and find the right fit for your application.
              </p>
              <div className="hero-actions">
                <Link className="button" href="/solutions">
                  Explore catalog <ArrowRight size={18} aria-hidden />
                </Link>
                <Link className="button-secondary" href="/engineering">
                  <SlidersHorizontal size={17} aria-hidden /> Start selector
                </Link>
              </div>
            </div>
          </div>
          <div className="hero-stage">
            <HarnessScene />
          </div>
        </div>
      </section>

      <section className="shell family-section" aria-labelledby="family-title">
        <div className="section-head">
          <h2 className="section-title" id="family-title">Protection families</h2>
          <Link href="/solutions" className="button-quiet">View all products <ArrowRight aria-hidden size={17} /></Link>
        </div>
        <div className="family-grid">
          {families.map(family => {
            const members = products.filter(p => p.family === family);
            return (
              <Link className="family-card" href={`/solutions?family=${encodeURIComponent(family)}`} key={family}>
                <div className="family-image">
                  <Image src={`/renders/${members[0].visual}.webp`} width={960} height={800} alt="" unoptimized />
                </div>
                <div className="family-info">
                  <h3>{family}</h3>
                  <span>{members.length} {members.length === 1 ? "product" : "products"}</span>
                  <ArrowUpRight size={19} aria-hidden />
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="conditions">
        <div className="shell threat-layout">
          <div>
            <p className="eyebrow">Exposure guide</p>
            <h2 className="section-title">What does your harness need to withstand?</h2>
            <p className="lede">Check each section of the route for heat, movement and other stresses before choosing a sleeve.</p>
            <Link className="button" href="/engineering">Open selector <ArrowRight size={18} aria-hidden /></Link>
          </div>
          <div className="threat-list">
            {threats.map(threat => <InteractiveThreat key={threat.id} threat={threat} />)}
          </div>
        </div>
      </section>

      <section className="shell section">
        <div className="section-head">
          <h2 className="section-title">Featured products</h2>
          <Link className="button-quiet" href="/compare">Compare products <ArrowRight size={17} aria-hidden /></Link>
        </div>
        <div className="product-grid">
          {featured.map(item => <ProductCard product={item} key={item.slug} />)}
        </div>
      </section>

      <section className="shell application-section">
        <h2 className="section-title">Browse by application</h2>
        <ApplicationList />
      </section>
      <div className="shell callout">
        <div>
          <h2 className="section-title">Take the catalog with you</h2>
          <p>Save all {products.length} product references, specifications and sources for offline review.</p>
        </div>
        <DownloadCatalogButton />
      </div>
    </>
  );
}
