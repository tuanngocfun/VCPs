import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, ArrowUpRight } from "lucide-react";
import { applications, getApplication } from "@/data/applications";
import { products } from "@/data/catalog";
import { ProductCard } from "@/components/ProductCard";
import { Disclaimer } from "@/components/Disclaimer";
import { platformIcons } from "@/components/ApplicationList";

interface ApplicationPageProps {
  params: Promise<{ slug: string }>;
}

export function generateStaticParams() {
  return applications.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: ApplicationPageProps): Promise<Metadata> {
  const application = getApplication((await params).slug);
  if (!application) return {};
  return { title: application.name, description: application.summary };
}

export default async function ApplicationPage({ params }: ApplicationPageProps) {
  const application = getApplication((await params).slug);
  if (!application) notFound();
  const { name, slug, summary, eyebrow, challenge, standards, zones, catalogKey } = application;
  const Platform = platformIcons[slug as keyof typeof platformIcons];
  const matches = products.filter(item => item.applications.includes(catalogKey));
  const related = matches.slice().sort((a,b) =>
    Number(zones.some(zone => zone.family === b.family)) - Number(zones.some(zone => zone.family === a.family))
  ).slice(0,3);
  return (
    <div className="shell">
      <Link href="/applications" className="back-link"><ArrowLeft size={16} aria-hidden />All applications</Link>
      <header className="application-intro">
        <div>
          <p className="eyebrow"><Platform size={24} aria-hidden />{eyebrow}</p>
          <h1 className="page-title">{name}</h1>
          <p className="lede">{summary}</p>
        </div>
        <div>
          <h2>Design challenge</h2>
          <p className="context">{challenge}</p>
          <div className="tag-row">
            {standards.map(standard => <span className="tag" key={standard}>{standard}</span>)}
          </div>
        </div>
      </header>
      <section className="zone-section">
        <h2 className="section-title">Protection zones</h2>
        <div className="product-grid">
          {zones.map((zone, index) => {
            const exactMatch = matches.some(item => item.family === zone.family);
            return (
              <Link key={zone.name} className="zone card"
                href={`/solutions?family=${zone.family}${exactMatch ? "&application=" + catalogKey : ""}`}>
                <span className="card-kicker">Zone 0{index + 1}</span>
                <h3>{zone.name}</h3>
                <p>{zone.need}</p>
                <span className="button-quiet">
                  {exactMatch ? zone.family + " products" : "All " + zone.family + " products"}
                  <ArrowUpRight size={16} aria-hidden />
                </span>
              </Link>
            );
          })}
        </div>
      </section>
      <Disclaimer compact />
      <section className="section">
        <div className="section-head">
          <h2 className="section-title">Products for this platform</h2>
          <Link className="button-quiet" href={`/solutions?application=${catalogKey}`}>
            All {matches.length} references <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
        <div className="product-grid">
          {related.map(product => <ProductCard product={product} key={product.slug} />)}
        </div>
      </section>
    </div>
  );
}
