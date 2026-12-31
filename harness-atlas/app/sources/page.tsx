import type { Metadata } from "next";
import { Disclaimer } from "@/components/Disclaimer";
import { SourceList } from "@/components/SourceList";
import { sources } from "@/data/catalog";

export const metadata: Metadata = {
  title: "Sources and licenses",
  description: "Technical references, visual assets and licenses for Harness Atlas.",
};

export default function SourcesPage() {
  return (
    <div className="shell">
      <header className="page-hero">
        <p className="eyebrow">About the atlas</p>
        <h1 className="page-title">Sources and licenses</h1>
        <p className="lede">Each reference identifies its sources. Entries based on the research draft alone still need manufacturer confirmation.</p>
      </header>
      <Disclaimer />
      <section id="register" className="section">
        <h2 className="section-title">Technical sources</h2>
        <SourceList records={sources} />
      </section>
      <section className="content-grid asset-notes">
        <div>
          <h2 className="section-title">No borrowed product imagery.</h2>
          <p className="context">The original Blender studio renders and Three.js models illustrate general sleeve construction. Geometry, dimensions, colors and animation are conceptual.</p>
          <p className="context">This independent portfolio has no affiliation with Relats or any standards body. Standards mentioned in the catalog require verification for the specific product variant.</p>
        </div>
        <div>
          <h2 className="section-title">Fonts and icons</h2>
          <ul className="feature-list">
            <li><a href="https://github.com/rsms/inter">Inter</a> by Rasmus Andersson and contributors, SIL Open Font License 1.1</li>
            <li><a href="https://github.com/IBM/plex">IBM Plex Mono</a> by IBM, SIL Open Font License 1.1</li>
            <li><a href="https://lucide.dev/license">Lucide</a> by Lucide and Feather contributors, ISC and MIT licenses</li>
          </ul>
          <a className="button-quiet" href="/licenses.txt">Read license notices</a>
        </div>
      </section>
    </div>
  );
}
