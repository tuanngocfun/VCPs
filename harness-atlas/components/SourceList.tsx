import { ArrowUpRight, FileText, NotebookPen } from "lucide-react";
import type { SourceRecord } from "@/data/catalog";

export function SourceList({ records }: { records: SourceRecord[] }) {
  return (
    <ul className="source-list">
      {records.map(source => {
        const draft = source.id === "draft";
        return (
          <li key={source.id}>
            {draft ? <NotebookPen aria-hidden /> : <FileText aria-hidden />}
            <div>
              <h3>
                {draft ? source.title : (
                  <a href={source.url} target="_blank" rel="noreferrer">{source.title}<ArrowUpRight size={16} aria-hidden /></a>
                )}
              </h3>
              <p>{source.note}</p>
              <small>{source.publisher} · {draft ? "Internal draft" : "Accessed"} {source.accessed}</small>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
