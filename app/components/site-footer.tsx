import Link from "next/link";
import { ORGANIZZATORI_PATH } from "../../lib/organizzatori";
import { MERCATINI_PATH } from "../../lib/site";
import { EMAIL } from "../data";
import { Wordmark } from "./wordmark";

export default function SiteFooter() {
  return (
    <footer className="border-t border-black/5">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-10 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-3">
          <Wordmark />
          <Link
            href="/sagre/abruzzo"
            className="text-sm font-semibold text-muted hover:text-ink"
          >
            Calendario delle sagre in Abruzzo
          </Link>
          <Link href={MERCATINI_PATH} className="text-sm font-semibold text-muted hover:text-ink">Mercatini di Natale in Abruzzo</Link>
          <Link href={ORGANIZZATORI_PATH} className="text-sm font-semibold text-muted hover:text-ink">Per Pro Loco e organizzatori</Link>
          <Link href="/fornacella" className="text-sm font-semibold text-muted hover:text-ink">Gioca a La Fornacella</Link>
        </div>
        <div className="flex flex-col gap-1 text-sm text-muted sm:items-end">
          <a href={`mailto:${EMAIL}`} className="font-semibold text-blue-ink">
            {EMAIL}
          </a>
          <p>Sagre e feste di paese dell&apos;Abruzzo.</p>
          <Link href="/supporto" className="font-semibold hover:text-ink">
            Supporto
          </Link>
          <Link href="/privacy" className="font-semibold hover:text-ink">
            Privacy Policy
          </Link>
        </div>
      </div>
    </footer>
  );
}
