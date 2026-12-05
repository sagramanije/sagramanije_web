import type { Metadata } from "next";
import { ArrowLeft, Compass, MapPin } from "lucide-react";
import { connection } from "next/server";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { sessioneAdminValida } from "../../../../lib/admin-auth";
import { fornitorePredefinitoProgramma } from "../../../../lib/programma-ai";
import { leggiContattoProposta, leggiProgrammaProposta } from "../../../../lib/proposte-organizzatori";
import { getSagraPreProdById } from "../../../../lib/sagre-pre-prod";
import { Wordmark } from "../../../components/wordmark";
import EliminaBozzaButton from "./elimina-bozza-button";
import RevisioneForm from "./revisione-form";

// Le Server Actions della pagina (estrazione del programma: caption,
// locandina e analisi AI) ereditano questo limite. 300 s è il massimo con Fluid
// Compute (attivo sul progetto); senza, Vercel rifiuterebbe il deploy oltre
// i 60 s. Le singole fasi hanno timeout propri che restano sotto, così
// l'utente riceve un messaggio invece di FUNCTION_INVOCATION_TIMEOUT.
export const maxDuration = 300;

export const metadata: Metadata = {
  title: "Revisiona bozza",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    noarchive: true,
    nosnippet: true,
  },
};

type Props = { params: Promise<{ id: string }> };

export default async function RevisioneSagraPage({ params }: Props) {
  // Cookie di sessione e dati dal DB sono runtime: niente pagina statica in build.
  await connection();
  if (!(await sessioneAdminValida())) {
    redirect("/gestione-sagre");
  }

  const { id } = await params;
  const idNumerico = Number(id);
  if (!Number.isInteger(idNumerico) || idNumerico <= 0) notFound();

  const bozza = await getSagraPreProdById(idNumerico);
  if (!bozza) notFound();
  const proposta = await leggiContattoProposta(idNumerico);
  const programmaProposto = proposta ? await leggiProgrammaProposta(idNumerico) : [];

  return (
    <main className="min-h-svh px-4 py-6 sm:px-6 sm:py-10">
      <div className="mx-auto w-full max-w-4xl">
        <header>
          <Wordmark />
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
            <Link
              href="/gestione-sagre/revisione"
              className="inline-flex items-center gap-1.5 text-sm font-bold text-muted hover:text-ink"
            >
              <ArrowLeft aria-hidden size={16} />
              Revisione bozze
            </Link>
            {!proposta && <EliminaBozzaButton
              preProdId={bozza.id}
              nomeSagra={bozza.nome_sagra}
            />}
          </div>
          <h1 className="mt-2 font-title text-3xl leading-tight sm:text-4xl">
            {bozza.nome_sagra}
          </h1>
          <p className="mt-1 text-sm text-muted">
            Bozza #{bozza.id} da sagre_pre_prod. Controlla e correggi i dati,
            poi convalida per trasferirli nella tabella sagre.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs font-semibold text-muted">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-beige/70 px-3 py-1 text-ink">
              <MapPin size={13} className="text-primary" aria-hidden />
              {bozza.citta || "Comune non indicato"}
              {bozza.provincia ? ` (${bozza.provincia})` : ""}
            </span>
            {bozza.lat && bozza.leng ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-beige/40 px-3 py-1 text-ink">
                <Compass size={13} className="text-muted" aria-hidden />
                Coordinate rilevate: {bozza.lat}, {bozza.leng}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-beige/30 px-3 py-1 text-warm">
                Coordinate non rilevate nella bozza
              </span>
            )}
          </div>
        </header>

        {proposta && (
          <section aria-label="Contatto dell’organizzatore" className="mt-7 space-y-3 rounded-3xl bg-beige/60 p-4 text-sm sm:p-6">
            <h2 className="font-title text-lg">Proposta da organizzatore</h2>
            <p className="break-words">
              {proposta.organizzatore ? `${proposta.organizzatore} · ` : ""}
              <a className="font-bold text-primary-ink underline underline-offset-4" href={`mailto:${encodeURIComponent(proposta.email)}`}>
                {proposta.email}
              </a>
            </p>
            {proposta.indirizzo && <p className="break-words">Luogo indicato · {proposta.indirizzo}</p>}
            <p className="text-muted">L’organizzatore riceverà un’email dopo la decisione.</p>
            <EliminaBozzaButton preProdId={bozza.id} nomeSagra={bozza.nome_sagra} proposta />
          </section>
        )}

        {bozza.verifica_data_esito || bozza.verifica_data_fonte ? (
          <section className="mt-7 rounded-3xl bg-beige/60 p-4 text-sm sm:p-6">
            <p className="font-bold">Verifica delle date (dalla bozza)</p>
            {bozza.verifica_data_esito ? (
              <p className="mt-1 text-muted">Esito: {bozza.verifica_data_esito}</p>
            ) : null}
            {bozza.verifica_data_fonte ? (
              <p className="mt-1 break-words text-muted">
                Fonte: {bozza.verifica_data_fonte}
              </p>
            ) : null}
          </section>
        ) : null}

        <section className="mt-7 rounded-3xl bg-surface p-4 shadow-sm sm:mt-7 sm:p-8">
          <RevisioneForm bozza={bozza} fornitorePredefinito={fornitorePredefinitoProgramma()}
            propostaOrganizzatore={Boolean(proposta)} haLocandinaProposta={Boolean(proposta?.ha_locandina)}
            programmaProposto={programmaProposto} />
        </section>
      </div>
    </main>
  );
}
