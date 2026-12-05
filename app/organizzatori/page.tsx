import type { Metadata } from "next";
import "leaflet/dist/leaflet.css";
import { ORGANIZZATORI_PATH } from "../../lib/organizzatori";
import { PROVINCE } from "../../lib/sagre";
import { OG_DEFAULTS } from "../../lib/site";
import { moduloOrganizzatoriAttivo } from "../../lib/sicurezza-organizzatori";
import SiteFooter from "../components/site-footer";
import SiteNav from "../components/site-nav";
import { EMAIL } from "../data";
import PropostaForm from "./proposta-form";

const title = "Visibilità gratuita per Pro Loco e organizzatori di eventi in Abruzzo";
const description = "Organizzi una sagra, un mercatino o una festa di paese in Abruzzo? Proponi l’evento per il calendario gratuito di Sagramanije.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: ORGANIZZATORI_PATH },
  openGraph: { ...OG_DEFAULTS, title, description, url: ORGANIZZATORI_PATH },
};

export default function OrganizzatoriPage() {
  const attivo = moduloOrganizzatoriAttivo();

  return (
    <>
      <SiteNav />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 pb-16 pt-12 sm:px-6 sm:pt-16">
        <header className="mb-9 space-y-4 sm:mb-12">
          <h1 className="max-w-2xl font-title text-4xl font-bold leading-tight sm:text-5xl">
            Visibilità gratuita per le Pro Loco e gli organizzatori di eventi in Abruzzo
          </h1>
          <p className="max-w-2xl text-base leading-relaxed text-muted sm:text-lg">
            Organizzi una sagra, un mercatino o una festa di paese? Raccontaci dove e quando si svolge.
            La redazione di Sagramanije esaminerà la proposta e ti scriverà via email.
            Gli eventi approvati entrano gratuitamente nel calendario.
          </p>
        </header>

        {attivo ? (
          <PropostaForm
            chiaveTurnstile={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY!.trim()}
            chiaveMappa={process.env.NEXT_PUBLIC_GEOAPIFY_MAP_KEY?.trim() ?? ""}
            ricercaDisponibile={Boolean(process.env.GEOAPIFY_GEOCODING_KEY?.trim())}
            province={PROVINCE}
          />
        ) : (
          <section aria-labelledby="titolo-contatto-organizzatori" className="rounded-3xl border border-beige bg-surface p-6 sm:p-8">
            <h2 id="titolo-contatto-organizzatori" className="font-title text-2xl">Proponi il tuo evento</h2>
            <p className="mt-2 text-muted">Il modulo è temporaneamente indisponibile. Puoi inviarci i dettagli via email.</p>
            <a href={`mailto:${EMAIL}?subject=Proposta%20evento`}
              className="mt-4 inline-block font-bold text-primary-ink underline underline-offset-4">{EMAIL}</a>
          </section>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
