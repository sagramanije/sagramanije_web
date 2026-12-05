"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, CheckCircle2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  CATEGORIE_ORGANIZZATORI, MAX_LOCANDINA_ORGANIZZATORI,
  type PosizioneEvento, type RisultatoIndirizzo,
} from "../../lib/organizzatori";
import Campo, { CAMPO_PROPOSTA as CAMPO } from "./campo-proposta";
import ProgrammaProposta from "./programma-proposta";
import styles from "./proposta-form.module.css";
import VerificaAntispam from "./verifica-antispam";

const MappaLuogo = dynamic(() => import("./mappa-luogo"), {
  ssr: false,
  loading: () => <p role="status" className="text-sm text-muted">Caricamento della mappa…</p>,
});

const PASSAGGI = ["Evento", "Luogo", "Programma", "Contatti"];
const PASSAGGIO_PROGRAMMA = 2;
const PASSAGGIO_INVIO = PASSAGGI.length - 1;
const CLASSE_PASSO = `${styles.passo} min-w-0 space-y-5`;
const AVANTI = "inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 font-bold text-white transition-colors hover:bg-primary-ink disabled:opacity-65 motion-reduce:transition-none";
const INDIETRO = "inline-flex min-h-12 items-center gap-2 rounded-full px-3 font-bold text-ink transition-colors hover:bg-beige/50 motion-reduce:transition-none";

type Provincia = { sigla: string; nome: string };
type Opzioni = { chiaveTurnstile: string; chiaveMappa: string; ricercaDisponibile: boolean; province: Provincia[] };

function Modulo({ chiaveTurnstile, chiaveMappa, ricercaDisponibile, province, ricomincia }: Opzioni & { ricomincia: () => void }) {
  const [passaggio, setPassaggio] = useState(0);
  const [direzione, setDirezione] = useState<"avanti" | "indietro">("avanti");
  const [nome, setNome] = useState("");
  const [categoria, setCategoria] = useState("");
  const [inizio, setInizio] = useState("");
  const [fine, setFine] = useState("");
  const [comune, setComune] = useState("");
  const [provincia, setProvincia] = useState("");
  const [indirizzo, setIndirizzo] = useState("");
  const [attivita, setAttivita] = useState<number[]>([]);
  const [posizione, setPosizione] = useState<PosizioneEvento | null>(null);
  const [inquadratura, setInquadratura] = useState<PosizioneEvento | null>(null);
  const [mostraMappa, setMostraMappa] = useState(false);
  const [risultati, setRisultati] = useState<RisultatoIndirizzo[]>([]);
  const [ricerca, setRicerca] = useState("");
  const [cercando, setCercando] = useState(false);
  const richiestaMappa = useRef<AbortController | null>(null);
  const [errore, setErrore] = useState("");
  const [token, setToken] = useState("");
  const [tentativo, setTentativo] = useState(0);
  const [stato, setStato] = useState<"form" | "invio" | "successo">("form");
  const campi = useRef<(HTMLFieldSetElement | null)[]>([]);
  const titolo = useRef<HTMLHeadingElement>(null);
  const dialogo = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const invioId = useRef("");
  const invioInCorso = useRef(false);

  useEffect(() => {
    if (stato !== "form" && !dialogo.current?.open) dialogo.current?.showModal();
    if (stato === "form" && dialogo.current?.open) dialogo.current.close();
  }, [stato]);

  useEffect(() => () => richiestaMappa.current?.abort(), []);

  function vaiA(destinazione: number) {
    setErrore("");
    setToken("");
    setDirezione(destinazione < passaggio ? "indietro" : "avanti");
    setPassaggio(destinazione);
    requestAnimationFrame(() => titolo.current?.focus());
  }

  function campiValidi(indice: number): boolean {
    const nodi = campi.current[indice]?.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input, select, textarea");
    for (const nodo of nodi ?? []) {
      if (!nodo.checkValidity()) {
        if (indice === passaggio) nodo.reportValidity();
        else {
          vaiA(indice);
          requestAnimationFrame(() => nodo.reportValidity());
        }
        return false;
      }
    }
    return true;
  }

  function aggiornaLuogo(aggiorna: (valore: string) => void, valore: string) {
    aggiorna(valore);
    richiestaMappa.current?.abort();
    setCercando(false);
    setRisultati([]);
    setRicerca("");
    setPosizione(null);
    setInquadratura(null);
  }

  async function cercaIndirizzo() {
    if (!campiValidi(1)) return;
    richiestaMappa.current?.abort();
    const controller = new AbortController();
    richiestaMappa.current = controller;
    setRicerca("");
    setRisultati([]);
    setCercando(true);
    try {
      const risposta = await fetch("/api/organizzatori/indirizzi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ citta: comune, provincia, indirizzo }),
        signal: controller.signal,
      });
      const esito = await risposta.json();
      if (!risposta.ok) throw new Error(esito.errore);
      const trovati: RisultatoIndirizzo[] = esito.risultati;
      setRisultati(trovati);
      if (!trovati.length) setRicerca("Indirizzo non trovato. Scegli un punto sulla mappa o continua con l’indirizzo scritto.");
      if (trovati.length === 1) scegliRisultato(trovati[0]);
    } catch (causa) {
      if (!controller.signal.aborted) {
        setRicerca(causa instanceof Error && causa.message && !(causa instanceof SyntaxError)
          ? causa.message : "La ricerca non è disponibile. Puoi continuare con l’indirizzo scritto.");
      }
    } finally {
      if (!controller.signal.aborted) setCercando(false);
    }
  }

  function scegliRisultato(risultato: RisultatoIndirizzo) {
    const punto = { lat: risultato.lat, lon: risultato.lon };
    setInquadratura(punto);
    setPosizione(punto);
    setMostraMappa(true);
  }

  async function invia(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (stato !== "form" || invioInCorso.current) return;
    setErrore("");
    if (!campiValidi(passaggio)) return;
    if (passaggio < PASSAGGIO_INVIO) {
      vaiA(passaggio + 1);
      return;
    }
    for (let indice = 0; indice < PASSAGGIO_INVIO; indice++) {
      if (!campiValidi(indice)) return;
    }
    if (!token) {
      setErrore("Attendi che la verifica di sicurezza sia completata.");
      return;
    }

    const dati = new FormData(evento.currentTarget);
    const file = dati.get("locandina");
    if (file instanceof File && file.size > MAX_LOCANDINA_ORGANIZZATORI) {
      vaiA(0);
      setErrore("Scegli una locandina fino a 3 MB.");
      return;
    }
    invioId.current ||= crypto.randomUUID();
    dati.set("invio_id", invioId.current);
    dati.set("turnstile", token);
    if (posizione) {
      dati.set("lat", posizione.lat.toFixed(6));
      dati.set("leng", posizione.lon.toFixed(6));
    }
    invioInCorso.current = true;
    setStato("invio");

    try {
      const risposta = await fetch("/api/organizzatori/proposte", {
        method: "POST", body: dati, signal: AbortSignal.timeout(35_000),
      });
      const esito = await risposta.json().catch(() => null);
      if (!risposta.ok || esito?.ricevuta !== true) {
        throw new Error(esito?.errore || (risposta.status === 413 ? "La locandina supera la dimensione consentita."
          : risposta.status === 429 ? "Hai già fatto diversi tentativi. Riprova più tardi."
            : "Non abbiamo potuto confermare la ricezione. Riprova tra poco."));
      }
      setStato("successo");
      requestAnimationFrame(() => dialogo.current?.querySelector("button")?.focus());
    } catch (causa) {
      setStato("form");
      setErrore(causa instanceof Error && causa.name === "Error" ? causa.message
        : "Non abbiamo potuto confermare la ricezione. Riprova tra poco.");
      setToken("");
      setTentativo((precedente) => precedente + 1);
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[data-errore]")?.focus());
    } finally {
      invioInCorso.current = false;
    }
  }

  return (
    <>
      {stato === "successo" ? (
        <div className="space-y-4 rounded-3xl border border-beige bg-surface p-6">
          <h2 className="font-title text-2xl">Proposta ricevuta</h2>
          <button type="button" onClick={ricomincia} className={AVANTI}>Proponi un altro evento</button>
        </div>
      ) : (
        <form ref={form} onSubmit={invia} noValidate data-direzione={direzione}
          className={`${styles.modulo} space-y-6 rounded-3xl border border-beige bg-surface p-5 shadow-sm sm:p-8`}>
          <div className="space-y-3">
            <ol aria-label="Passaggi del modulo" className="grid grid-cols-4 gap-1 text-xs font-bold sm:gap-2 sm:text-sm">
              {PASSAGGI.map((titoloPassaggio, indice) => (
                <li key={titoloPassaggio} aria-current={indice === passaggio ? "step" : undefined}
                  className={`flex items-center justify-center gap-1 text-center ${indice === passaggio ? "text-primary-ink" : "text-muted"}`}>
                  {indice < passaggio && <Check size={13} className="hidden shrink-0 text-primary-ink sm:block" aria-hidden />}
                  {titoloPassaggio}
                </li>
              ))}
            </ol>
            <div className="h-1 overflow-hidden rounded-full bg-beige/70" aria-hidden>
              <div className={`${styles.barra} h-full w-full rounded-full bg-primary`}
                style={{ transform: `scaleX(${(passaggio + 1) / PASSAGGI.length})` }} />
            </div>
          </div>
          <h2 ref={titolo} tabIndex={-1} className="scroll-mt-32 font-title text-2xl">
            {passaggio === PASSAGGIO_INVIO ? "Contatti e riepilogo" : PASSAGGI[passaggio]}
            {passaggio === PASSAGGIO_PROGRAMMA && <span className="ml-2 text-base font-normal text-muted">(facoltativo)</span>}
          </h2>
          <div className="absolute h-px w-px overflow-hidden" aria-hidden="true">
            <label>Sito dell’organizzazione<input name="sito_contatto" type="text" tabIndex={-1} autoComplete="off" /></label>
          </div>

          <fieldset ref={(nodo) => { campi.current[0] = nodo; }} hidden={passaggio !== 0} className={CLASSE_PASSO}>
            <legend className="sr-only">Informazioni sull’evento</legend>
            <Campo etichetta="Nome dell’evento" name="nome_sagra" required maxLength={255}
              placeholder="Es. Sagra della castagna" value={nome} onChange={(e) => setNome(e.target.value)} />
            <label className="block text-sm font-bold">
              Categoria
              <select name="category" required className={CAMPO} value={categoria} onChange={(e) => setCategoria(e.target.value)}>
                <option value="">Scegli una categoria</option>
                {CATEGORIE_ORGANIZZATORI.map((voce) => <option key={voce}>{voce}</option>)}
              </select>
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo etichetta="Data di inizio" name="data_inizio" type="date" required min="1000-01-01" max="9999-12-31"
                value={inizio} onChange={(e) => setInizio(e.target.value)} />
              <Campo etichetta="Data di fine (facoltativa)" name="data_fine" type="date" min={inizio || "1000-01-01"} max="9999-12-31"
                value={fine} onChange={(e) => setFine(e.target.value)} />
            </div>
            <Campo etichetta="Orario di inizio (facoltativo)" name="ora_inizio" type="time" />
            <label className="block text-sm font-bold">
              Descrizione (facoltativa)
              <textarea name="descrizione" rows={4} maxLength={5000} className={CAMPO}
                placeholder="Racconta cosa rende speciale l’evento e cosa troveranno i visitatori." />
            </label>
            <Campo etichetta="Link ufficiale (facoltativo)" name="link_pagina_ufficiale" type="url" maxLength={500}
              aiuto="Puoi indicare il sito o il post social con i dettagli dell’evento." placeholder="https://…" />
            <Campo etichetta="Locandina (facoltativa)" name="locandina" type="file" accept="image/jpeg,image/png,image/webp"
              aiuto="Scegli una foto JPEG, PNG o WebP fino a 3 MB."
              onChange={(e) => {
                const file = e.target.files?.[0];
                const troppoGrande = Boolean(file && file.size > MAX_LOCANDINA_ORGANIZZATORI);
                e.currentTarget.setCustomValidity(troppoGrande ? "Scegli una foto fino a 3 MB." : "");
                if (troppoGrande) e.currentTarget.reportValidity();
              }} />
          </fieldset>

          <fieldset ref={(nodo) => { campi.current[1] = nodo; }} hidden={passaggio !== 1} className={CLASSE_PASSO}>
            <legend className="sr-only">Dove si svolge l’evento</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo etichetta="Comune" name="citta" required maxLength={100}
                value={comune} onChange={(e) => aggiornaLuogo(setComune, e.target.value)} />
              <label className="block text-sm font-bold">
                Provincia
                <select name="provincia" required className={CAMPO} value={provincia} onChange={(e) => aggiornaLuogo(setProvincia, e.target.value)}>
                  <option value="">Scegli la provincia</option>
                  {province.map(({ nome, sigla }) => <option value={sigla} key={sigla}>{nome}</option>)}
                </select>
              </label>
            </div>
            <Campo etichetta="Indirizzo o luogo" name="indirizzo" required maxLength={255} value={indirizzo}
              aiuto="Scrivi la via, la piazza, la frazione o il nome del luogo."
              onChange={(e) => aggiornaLuogo(setIndirizzo, e.target.value)} />
            {chiaveMappa ? (
              <div className="space-y-3">
                <p className="text-sm text-muted">
                  Trascina il segnaposto o tocca la mappa per indicare il punto esatto dell’evento.
                  Puoi anche proseguire con l’indirizzo scritto.
                </p>
                <div className="flex flex-wrap gap-2">
                  {ricercaDisponibile && (
                    <button type="button" onClick={cercaIndirizzo} disabled={cercando}
                      className="min-h-11 rounded-xl border border-primary px-4 font-bold text-primary-ink hover:bg-beige/50 disabled:opacity-65">
                      {cercando ? "Ricerca in corso…" : "Cerca sulla mappa"}
                    </button>
                  )}
                  {!mostraMappa && <button type="button" onClick={() => setMostraMappa(true)} className={INDIETRO}>Apri la mappa</button>}
                </div>
                {ricerca && <p role="status" className="text-sm text-primary-ink">{ricerca}</p>}
                {risultati.length > 1 && <div>
                  <p className="text-sm font-bold">Quale indirizzo corrisponde al tuo evento?</p>
                  <ul className="mt-2 space-y-1">
                    {risultati.map((risultato, indice) => (
                      <li key={indice}>
                        <button type="button" onClick={() => scegliRisultato(risultato)}
                          className="min-h-11 rounded-lg border border-beige px-3 text-left text-sm hover:bg-beige/50"
                          aria-pressed={inquadratura?.lat === risultato.lat && inquadratura?.lon === risultato.lon}>
                          {risultato.indirizzo}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>}
                {mostraMappa && <MappaLuogo chiave={chiaveMappa} posizione={posizione} inquadratura={inquadratura} scegli={setPosizione} />}
                {posizione && <p role="status" className="flex flex-wrap items-center gap-2 text-sm">
                  <CheckCircle2 size={16} aria-hidden /> Segnaposto selezionato
                  <button type="button" onClick={() => { setPosizione(null); setInquadratura(null); }} className="min-h-11 font-bold text-primary-ink underline underline-offset-4">Rimuovi</button>
                </p>}
              </div>
            ) : <p className="text-sm text-muted">Puoi indicare il luogo con l’indirizzo scritto.</p>}
          </fieldset>

          <fieldset ref={(nodo) => { campi.current[PASSAGGIO_PROGRAMMA] = nodo; }}
            hidden={passaggio !== PASSAGGIO_PROGRAMMA} className={CLASSE_PASSO}>
            <legend className="sr-only">Programma dell’evento</legend>
            <ProgrammaProposta righe={attivita} onChange={setAttivita} inizio={inizio} fine={fine} />
          </fieldset>

          <fieldset ref={(nodo) => { campi.current[PASSAGGIO_INVIO] = nodo; }}
            hidden={passaggio !== PASSAGGIO_INVIO} className={CLASSE_PASSO}>
            <legend className="sr-only">Contatti e riepilogo</legend>
            <Campo etichetta="Nome dell’organizzazione" name="organizzatore" required maxLength={150}
              autoComplete="organization" placeholder="Es. Pro Loco di …" />
            <Campo etichetta="Email di contatto" name="email" type="email" required maxLength={254} autoComplete="email"
              aiuto="La redazione userà questa email per comunicarti l’esito e chiedere eventuali chiarimenti. Il recapito resta riservato." />
            <div className="rounded-2xl bg-beige/45 p-4 text-sm">
              <p className="font-bold">{nome} · {categoria}</p>
              <p className="mt-1 text-muted">{comune} ({provincia}) · {indirizzo}</p>
              <p className="mt-1 text-muted">{[inizio, fine].filter(Boolean).map((data) => data.split("-").reverse().join("/")).join(" – ")}</p>
              {attivita.length > 0 && <p className="mt-1 text-muted">{attivita.length} attività in programma</p>}
            </div>
            <p className="text-sm text-muted">
              I dati servono per esaminare la proposta e contattarti.{" "}
              <Link href="/privacy#dati" className="font-bold text-primary-ink underline underline-offset-4" target="_blank" rel="noopener">Informativa privacy</Link>
            </p>
            {passaggio === PASSAGGIO_INVIO && <VerificaAntispam key={tentativo} chiave={chiaveTurnstile} aggiornaToken={setToken} />}
          </fieldset>

          {errore && <p role="alert" data-errore tabIndex={-1} className="rounded-xl bg-primary/10 p-3 text-sm font-semibold text-primary-ink">{errore}</p>}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-beige pt-4">
            <div>
              {passaggio > 0 && <button type="button" onClick={() => vaiA(passaggio - 1)} className={INDIETRO}>
                <ArrowLeft size={17} aria-hidden /> Indietro
              </button>}
            </div>
            <button type="submit" className={AVANTI} disabled={stato === "invio" || (passaggio === 1 && cercando)}>
              {passaggio === PASSAGGIO_INVIO
                ? "Invia la proposta"
                : passaggio === PASSAGGIO_PROGRAMMA && attivita.length === 0 ? "Continua senza programma" : "Continua"}
              <ArrowRight size={17} aria-hidden />
            </button>
          </div>
        </form>
      )}

      <dialog ref={dialogo} aria-labelledby="titolo-invio-proposta"
        onCancel={(evento) => { if (stato === "invio") evento.preventDefault(); }}
        className={`${styles.dialogo} m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border border-beige bg-surface p-6 text-ink shadow-xl backdrop:bg-ink/60 sm:p-8`}>
        {stato === "successo" ? (
          <div className={styles.ringraziamento}>
            <CheckCircle2 size={34} aria-hidden className="mb-4 text-primary-ink" />
            <h2 id="titolo-invio-proposta" className="font-title text-2xl">Grazie, abbiamo ricevuto la tua proposta</h2>
            <p className="mt-3 text-muted">La redazione la verificherà e ti scriverà all’indirizzo che hai indicato.</p>
            <button type="button" className={`${AVANTI} mt-5`} onClick={() => dialogo.current?.close()}>Chiudi</button>
          </div>
        ) : (
          <>
            <h2 id="titolo-invio-proposta" className="font-title text-2xl">Invio della proposta in corso</h2>
            <progress aria-label="Invio in corso" className="mt-5 h-2 w-full accent-primary" />
          </>
        )}
      </dialog>
    </>
  );
}

export default function PropostaForm(opzioni: Opzioni) {
  const [versione, setVersione] = useState(0);
  return <Modulo key={versione} {...opzioni} ricomincia={() => setVersione((precedente) => precedente + 1)} />;
}
