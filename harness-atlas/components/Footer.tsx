import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Brand } from "./Brand";

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="shell">
        <div className="footer-grid">
          <div>
            <Brand />
            <p>An independent 3D guide to wire harness protection. Verify specifications with the manufacturer before choosing a product.</p>
          </div>
          <div className="footer-links">
            <strong>Explore</strong>
            <Link href="/solutions">Product catalog</Link>
            <Link href="/applications">Applications</Link>
            <Link href="/sources">Sources & licenses</Link>
          </div>
          <div className="footer-links">
            <strong>Tools</strong>
            <Link href="/engineering">Engineering selector</Link>
            <Link href="/compare">Compare products</Link>
            <Link href="/consult">Consultation draft</Link>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© 2026 Harness Atlas · Independent study, unaffiliated with Relats.</span>
          <a href="https://relats.com" rel="noreferrer" target="_blank">
            Manufacturer website <ArrowUpRight size={15} aria-hidden />
          </a>
        </div>
      </div>
    </footer>
  );
}
