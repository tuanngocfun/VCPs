"use client";

import { jsPDF } from "jspdf";
import { products, sources } from "@/data/catalog";

export function downloadCatalog() {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const margin = 46;
  let y = margin;

  const nextPage = (needed = 90) => {
    if (y + needed > height - margin) {
      doc.addPage();
      y = margin;
    }
  };

  doc.setFillColor(16, 24, 36);
  doc.rect(0, 0, width, 180, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(30);
  doc.text("HARNESS ATLAS", margin, 75);
  doc.setFontSize(15);
  doc.text("Wire-harness protection reference catalog", margin, 105);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(220, 226, 233);
  doc.text("Unofficial educational study · generated from the project dataset", margin, 135);
  y = 220;

  doc.setTextColor(56, 70, 88);
  doc.setFontSize(9);
  const disclaimer = doc.splitTextToSize(
    "Harness Atlas is independent and unaffiliated. Product names belong to their owners. Confirm all specifications, certifications, variants, and suitability with the manufacturer before engineering use.",
    width - margin * 2,
  );
  doc.text(disclaimer, margin, y);
  y += disclaimer.length * 12 + 24;

  for (const [index, product] of products.entries()) {
    nextPage(150);
    doc.setDrawColor(220, 226, 233);
    doc.line(margin, y, width - margin, y);
    y += 18;
    doc.setTextColor(18, 78, 237);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.text(`${String(index + 1).padStart(2, "0")} / ${product.family.toUpperCase()}`, margin, y);
    y += 20;
    doc.setTextColor(16, 24, 36);
    doc.setFontSize(16);
    doc.text(product.name, margin, y);
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.text(`${product.temperature}  ·  ${product.expansion}`, width - margin, y, {
      align: "right",
    });
    y += 16;
    const summary = doc.splitTextToSize(product.summary, width - margin * 2);
    doc.setTextColor(69, 86, 108);
    doc.text(summary, margin, y);
    y += summary.length * 11 + 8;
    doc.setFont("helvetica", "bold");
    doc.setTextColor(16, 24, 36);
    doc.text(`Protection: ${product.protection.join(", ")}`, margin, y);
    y += 14;
    doc.setFont("helvetica", "normal");
    doc.text(`Standards (verify applicability): ${product.standards.join(", ")}`, margin, y);
    y += 14;
    doc.setTextColor(69, 86, 108);
    const citations = sources.filter(source => product.sourceIds.includes(source.id));
    doc.text("Source: " + citations.map(s => s.title).join(", "), margin, y);
    y += 24;
  }

  nextPage(160);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(16, 24, 36);
  doc.text("Source register", margin, y);
  y += 25;
  doc.setFontSize(8);
  for (const source of sources) {
    nextPage(45);
    doc.setFont("helvetica", "bold");
    doc.text(source.title, margin, y);
    y += 11;
    doc.setFont("helvetica", "normal");
    doc.setTextColor(69, 86, 108);
    const url = doc.splitTextToSize(source.id === "draft" ? "Internal research draft. Confirm with manufacturer." : source.url, width - margin * 2);
    doc.text(url, margin, y);
    y += url.length * 10 + 12;
    doc.setTextColor(16, 24, 36);
  }

  doc.save("harness-atlas-reference-catalog.pdf");
}
