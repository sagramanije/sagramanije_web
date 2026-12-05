import Link from "next/link";
import { ArrowDownToLine, Flame } from "lucide-react";
import { ORGANIZZATORI_PATH } from "../../lib/organizzatori";
import { MERCATINI_PATH } from "../../lib/site";
import { Wordmark } from "./wordmark";

export default function SiteNav() {
  return (
    <header className="sticky top-0 z-50 border-b border-beige bg-cream/95 backdrop-blur">
      <nav aria-label="Navigazione principale" className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 px-5 sm:px-6">
        <Link href="/" aria-label="Sagramanije, vai alla home" className="py-3.5"><Wordmark /></Link>
        <div className="order-last flex w-full flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-beige py-1 text-xs font-bold text-muted sm:text-sm md:order-none md:w-auto md:gap-x-4 md:border-0 lg:gap-x-5">
          <Link href="/sagre/abruzzo" aria-label="Calendario sagre" className="inline-flex min-h-11 items-center gap-1 whitespace-nowrap hover:text-primary-ink">
            Calendario<span className="hidden lg:inline">sagre</span>
          </Link>
          <Link href={MERCATINI_PATH} aria-label="Mercatini di Natale" className="inline-flex min-h-11 items-center gap-1 whitespace-nowrap hover:text-primary-ink">
            Mercatini<span className="hidden lg:inline">di Natale</span>
          </Link>
          <Link href="/#prossime-sagre" className="hidden min-h-11 items-center hover:text-primary-ink lg:inline-flex">Esplora</Link>
          <Link href="/fornacella" className="flex min-h-11 items-center gap-1 text-primary-ink hover:text-ink">
            <Flame size={14} aria-hidden /> Gioca
          </Link>
          <Link
            href={ORGANIZZATORI_PATH}
            className="inline-flex min-h-11 items-center gap-1 whitespace-nowrap text-primary-ink underline decoration-primary-ink/40 underline-offset-4 hover:decoration-current"
          >
            <span className="hidden lg:inline">Per</span>
            <span className="capitalize lg:normal-case">organizzatori</span>
          </Link>
        </div>
        <Link href="/scarica" className="flex items-center gap-2 rounded-full bg-ink px-4 py-2.5 text-xs font-bold text-cream hover:bg-primary-ink sm:text-sm">
          Scarica l’app <ArrowDownToLine size={15} aria-hidden />
        </Link>
      </nav>
    </header>
  );
}
