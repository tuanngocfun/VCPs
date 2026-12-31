import Link from "next/link";
import { ArrowUpRight, CarFront, Construction, Tractor, TrainFront, Truck } from "lucide-react";
import { applications } from "@/data/applications";

export const platformIcons = {
  "electric-vehicles": CarFront,
  "construction-machines": Construction,
  railway: TrainFront,
  "buses-and-trucks": Truck,
  agriculture: Tractor,
};

export function ApplicationList() {
  return (
    <div className="application-list">
      {applications.map(({ slug, name, eyebrow, zones }) => {
        const Platform = platformIcons[slug as keyof typeof platformIcons];
        return (
          <Link href={`/applications/${slug}`} key={slug}>
            <Platform aria-hidden size={26} strokeWidth={1.6} />
            <h3>{name}</h3>
            <span>{eyebrow}</span>
            <small>{zones.length} zones</small>
            <ArrowUpRight size={20} aria-hidden />
          </Link>
        );
      })}
    </div>
  );
}
