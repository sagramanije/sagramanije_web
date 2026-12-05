import { Calendar, MapPin } from "lucide-react";
import Link from "next/link";
import { formatCategoria } from "../../lib/categorie-eventi";
import type { Sagra } from "../../lib/sagre";
import { eMercatino, formatIntervallo, locandinaProxyUrl } from "../../lib/sagre";
import ImmagineFade from "./immagine-fade";
import StripedPlaceholder from "./striped-placeholder";

// Card di una sagra vera (dall'API), nello stesso stile delle card mockup.
export default function EventCard({ sagra }: { sagra: Sagra }) {
  const locandina = locandinaProxyUrl(sagra, "card");

  return (
    <Link
      href={`/sagra/${sagra.slug}`}
      className="block overflow-hidden rounded-2xl border border-beige bg-surface shadow-sm transition-transform hover:-translate-y-1"
    >
      <div className="relative h-36">
        <StripedPlaceholder />
        {locandina ? (
          // La versione invalida la cache se l'origine assegna una nuova immagine.
          <ImmagineFade
            src={locandina}
            alt={`Locandina: ${sagra.nome_sagra}`}
            fill
            sizes="288px"
            className="object-cover"
          />
        ) : null}
        <div className="relative flex items-start justify-between p-4">
          <span className="rounded-full bg-primary px-3 py-1 text-xs font-bold text-white">
            {eMercatino(sagra) ? "Mercatino" : formatCategoria(sagra.category) || "Sagra"}
          </span>
        </div>
      </div>
      <div className="p-5">
        <h3 className="font-title text-lg leading-tight">{sagra.nome_sagra}</h3>
        {sagra.citta ? (
          <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-warm">
            <MapPin size={12} strokeWidth={2.5} />
            {sagra.citta}
            {sagra.provincia ? `, ${sagra.provincia}` : ""}
          </p>
        ) : null}
        <div className="my-3 h-px bg-warm/40" />
        <p className="flex items-center gap-2 text-xs font-bold">
          <Calendar size={14} className="shrink-0 text-primary" />
          {formatIntervallo(sagra)}
        </p>
      </div>
    </Link>
  );
}
