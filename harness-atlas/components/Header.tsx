"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useRef, useState } from "react";
import { ArrowUpRight, Columns2, Menu, X } from "lucide-react";
import { Brand } from "./Brand";

const links = [
  { href: "/", label: "Overview" },
  { href: "/solutions", label: "Catalog" },
  { href: "/applications", label: "Applications" },
  { href: "/engineering", label: "Engineering selector" },
  { href: "/compare", label: "Compare" },
  { href: "/consult", label: "Consultation" },
];

function CompareLink({ active }: { active: boolean }) {
  const products = useSearchParams().get("products");
  const link = products ? "/compare?products=" + encodeURIComponent(products) : "/compare";
  return (
    <Link href={link} aria-current={active ? "page" : undefined} className="nav-link">
      <Columns2 size={17} aria-hidden /> Compare
    </Link>
  );
}

export function Header() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);

  function navItem({ href, label }: (typeof links)[number]) {
    const active = path === href || path.startsWith(href + "/");
    const link = (
      <Link key={href} href={href}
        aria-current={active ? "page" : undefined}
        className={href === "/consult" ? "button nav-cta" : "nav-link"}>
        {href === "/compare" && <Columns2 size={17} aria-hidden />}
        {label}
        {href === "/consult" && <ArrowUpRight size={17} aria-hidden />}
      </Link>
    );
    if (href === "/compare" && (path === "/solutions" || path === "/solutions/" || path === "/compare" || path === "/compare/")) {
      return <Suspense fallback={link} key={href}><CompareLink active={active} /></Suspense>;
    }
    return link;
  }

  return (
    <header className="site-header" onClick={event => {
      if (event.target instanceof Element && event.target.closest("a")) setOpen(false);
    }} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }} onKeyDown={event => {
      if (event.key === "Escape" && open) {
        toggle.current?.focus();
        setOpen(false);
      }
    }}>
      <div className="shell nav-bar">
        <Brand />
        <nav className="desktop-nav" aria-label="Primary navigation">
          {links.slice(0, 4).map(navItem)}
          <div className="nav-end">{links.slice(4).map(navItem)}</div>
        </nav>
        <button type="button" ref={toggle} className="menu-button" aria-expanded={open}
          aria-controls="mobile-nav" onClick={() => setOpen(!open)}>
          Menu {open ? <X size={20} /> : <Menu size={20} />}
        </button>
        <nav id="mobile-nav" hidden={!open} className="mobile-nav" aria-label="Mobile navigation">
          {links.map(navItem)}
        </nav>
      </div>
    </header>
  );
}
