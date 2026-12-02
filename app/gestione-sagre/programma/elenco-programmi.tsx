"use client";

import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  ImageOff,
  Loader2,
  RefreshCw,
  Search,
  Wand2,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  estraiESalvaProgramma,
  leggiProgramma,
  type AttivitaSalvata,
  type RisultatoEstrazioneProgramma,
} from "./actions";

export type SagraProgramma = {
  id: number;
  nome: string;
  dataInizio: string | null;
  dataFine: string | null;
  locandina: string | null;
  haLinkUfficiale: boolean;
  /** Attività già presenti in attivita. */
  attivita: number;
};

const PAGINA = 40;

function normalizzaRicerca(valore: string): string {
  return valore
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

function formattaData(iso: string | null): string | null {
  if (!iso) return null;
  const data = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(data.getTime())) return null;
  return data.toLocaleDateString("it-IT", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function periodo(sagra: SagraProgramma): string {
  const inizio = formattaData(sagra.dataInizio);
  const fine = formattaData(sagra.dataFine);
  if (!inizio) return "Data da definire";
  if (!fine || fine === inizio) return inizio;
  return `${inizio} – ${fine}`;
}

function formattaGiorno(giorno: string | null): string {
  if (!giorno) return "Giorno da definire";
  const data = new Date(`${giorno}T00:00:00`);
  if (Number.isNaN(data.getTime())) return giorno;
  const testo = data.toLocaleDateString("it-IT", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  return testo.charAt(0).toUpperCase() + testo.slice(1);
}

function ProgrammaSalvato({ attivita }: { attivita: AttivitaSalvata[] }) {
  const perGiorno = new Map<string, AttivitaSalvata[]>();
  for (const voce of attivita) {
    const chiave = voce.giorno ?? "";
    perGiorno.set(chiave, [...(perGiorno.get(chiave) ?? []), voce]);
  }

  return (
    <div className="space-y-4">
      {[...perGiorno.entries()].map(([giorno, voci]) => (
        <div key={giorno || "senza-data"}>
          <p className="text-sm font-bold">{formattaGiorno(giorno || null)}</p>
          <ol className="mt-1.5 overflow-hidden rounded-xl border border-beige bg-white px-3">
            {voci.map((voce) => (
              <li
                key={voce.id}
                className="grid grid-cols-[5.5rem_1fr] gap-3 border-b border-beige py-2 text-sm last:border-b-0"
              >
                <span className="font-bold text-primary-ink">
                  {voce.oraInizio
                    ? voce.oraFine
                      ? `${voce.oraInizio}–${voce.oraFine}`
                      : voce.oraInizio
                    : "—"}
                </span>
                <div className="min-w-0">
                  <p className="font-semibold leading-snug">{voce.titolo}</p>
                  {voce.descrizione ? (
                    <p className="mt-0.5 text-xs leading-relaxed text-muted">
                      {voce.descrizione}
                    </p>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
}

function EsitoEstrazione({ esito }: { esito: RisultatoEstrazioneProgramma }) {
  if (esito.esito === "errore") {
    return (
      <p
        role="alert"
        className="flex items-start gap-2 rounded-xl bg-primary/10 p-3 text-sm font-semibold text-primary-ink"
      >
        <AlertCircle aria-hidden size={17} className="mt-0.5 shrink-0" />
        {esito.messaggio}
      </p>
    );
  }

  const segnalazioni = [...esito.note, ...esito.avvisi];
  return (
    <div role="status" className="space-y-2 rounded-xl bg-green/10 p-3 text-sm">
      <p className="flex items-start gap-2 font-semibold text-green">
        <CheckCircle2 aria-hidden size={17} className="mt-0.5 shrink-0" />
        {esito.salvate} attività salvate
        {esito.scartate > 0
          ? ` (${esito.scartate} scartate perché senza data valida nel periodo della sagra)`
          : ""}
        .
      </p>
      {segnalazioni.length > 0 ? (
        <ul className="list-disc space-y-1 pl-6 text-xs text-ink">
          {segnalazioni.map((voce) => (
            <li key={voce}>{voce}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function RigaSagra({ sagra }: { sagra: SagraProgramma }) {
  const [attivita, setAttivita] = useState(sagra.attivita);
  const [inCorso, setInCorso] = useState(false);
  const [esito, setEsito] = useState<RisultatoEstrazioneProgramma | null>(null);
  const [aperto, setAperto] = useState(false);
  const [programma, setProgramma] = useState<AttivitaSalvata[] | null>(null);
  const [caricando, setCaricando] = useState(false);
  const [erroreProgramma, setErroreProgramma] = useState<string | null>(null);

  const senzaFonti = !sagra.locandina && !sagra.haLinkUfficiale;
  const idPannello = `programma-sagra-${sagra.id}`;

  async function caricaProgramma() {
    setCaricando(true);
    setErroreProgramma(null);
    try {
      const risultato = await leggiProgramma(sagra.id);
      if (risultato.esito === "errore") {
        setErroreProgramma(risultato.messaggio);
      } else {
        setProgramma(risultato.attivita);
        setAttivita(risultato.attivita.length);
      }
    } catch (err) {
      console.error(err);
      setErroreProgramma("Non è stato possibile caricare il programma.");
    } finally {
      setCaricando(false);
    }
  }

  function alterna() {
    const prossimo = !aperto;
    setAperto(prossimo);
    // Il programma si carica alla prima apertura; dopo un'estrazione viene
    // ricaricato esplicitamente.
    if (prossimo && programma === null && !caricando) void caricaProgramma();
  }

  async function estrai() {
    const sostituisci = attivita > 0;
    if (
      sostituisci &&
      !confirm(
        `“${sagra.nome}” ha già ${attivita} attività. Sostituirle con il programma estratto da locandina e post?`,
      )
    ) {
      return;
    }

    setInCorso(true);
    setEsito(null);
    setAperto(true);
    try {
      const risultato = await estraiESalvaProgramma({
        idSagra: sagra.id,
        sostituisci,
      });
      setEsito(risultato);
      // Si mostra sempre il programma effettivamente salvato: quello nuovo,
      // quello comparso nel frattempo da un'altra sessione o, in caso di
      // errore, quello rimasto invariato.
      if (
        risultato.esito === "successo" ||
        risultato.esistenti ||
        programma === null
      ) {
        await caricaProgramma();
      }
    } catch (err) {
      console.error(err);
      setEsito({
        esito: "errore",
        messaggio: "Errore durante l'estrazione del programma.",
      });
    } finally {
      setInCorso(false);
    }
  }

  return (
    <li className="overflow-hidden rounded-2xl bg-surface shadow-sm">
      <div className="flex items-center gap-2 p-3 sm:gap-3 sm:p-4">
        <button
          type="button"
          onClick={alterna}
          aria-expanded={aperto}
          aria-controls={idPannello}
          className="flex min-w-0 flex-1 items-center gap-3 text-left sm:gap-4"
        >
          {sagra.locandina ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={sagra.locandina}
              alt=""
              loading="lazy"
              decoding="async"
              className="h-20 w-16 shrink-0 rounded-xl bg-beige/40 object-cover"
            />
          ) : (
            <span
              title="Nessuna locandina"
              className="flex h-20 w-16 shrink-0 items-center justify-center rounded-xl bg-beige/40 text-muted"
            >
              <ImageOff aria-hidden size={20} />
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate font-title text-lg">
              {sagra.nome}
            </span>
            <span className="mt-0.5 block text-sm text-muted">
              {periodo(sagra)}
            </span>
            <span
              className={`mt-1 block text-xs font-bold ${
                attivita > 0 ? "text-green" : "text-muted"
              }`}
            >
              {attivita > 0 ? `${attivita} attività in programma` : "Nessun programma"}
            </span>
          </span>
          <ChevronDown
            aria-hidden
            size={20}
            className={`shrink-0 text-muted transition ${aperto ? "rotate-180" : ""}`}
          />
        </button>

        <button
          type="button"
          onClick={estrai}
          disabled={inCorso || senzaFonti}
          title={
            senzaFonti ? "Nessuna locandina né link ufficiale" : undefined
          }
          className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-2xl bg-primary/10 px-3 py-2 text-sm font-bold text-primary-ink transition hover:bg-primary/20 disabled:cursor-not-allowed disabled:opacity-50 sm:px-4"
        >
          {inCorso ? (
            <Loader2 aria-hidden size={17} className="animate-spin" />
          ) : attivita > 0 ? (
            <RefreshCw aria-hidden size={17} />
          ) : (
            <Wand2 aria-hidden size={17} />
          )}
          <span className="hidden sm:inline">
            {inCorso ? "Estrazione…" : attivita > 0 ? "Rifai" : "Estrai"}
          </span>
        </button>
      </div>

      {aperto ? (
        <div
          id={idPannello}
          className="space-y-4 border-t border-beige bg-cream/40 p-3 sm:p-4"
        >
          {sagra.locandina ? (
            <a
              href={sagra.locandina}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
            >
              <ExternalLink aria-hidden size={12} />
              Apri la locandina
            </a>
          ) : null}

          {inCorso ? (
            <p role="status" className="flex items-center gap-2 text-sm text-muted">
              <Loader2 aria-hidden size={16} className="animate-spin" />
              Estrazione da locandina e post in corso…
            </p>
          ) : null}

          {esito ? <EsitoEstrazione esito={esito} /> : null}

          {caricando && !inCorso ? (
            <p role="status" className="text-sm text-muted">
              Caricamento programma…
            </p>
          ) : erroreProgramma ? (
            <p role="alert" className="text-sm font-semibold text-primary-ink">
              {erroreProgramma}
            </p>
          ) : programma && programma.length > 0 ? (
            <ProgrammaSalvato attivita={programma} />
          ) : programma ? (
            <p className="rounded-xl border border-dashed border-beige px-3 py-4 text-sm text-muted">
              Questa sagra non ha ancora un programma.
            </p>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/**
 * Elenco delle sagre a fisarmonica: chiusa mostra solo locandina, nome e
 * date; aperta il programma salvato. Il pulsante estrae il programma da
 * locandina e post, lo salva e apre la sagra per mostrare il risultato.
 */
export default function ElencoProgrammi({
  sagre,
}: {
  sagre: SagraProgramma[];
}) {
  const [ricerca, setRicerca] = useState("");
  const [soloSenzaProgramma, setSoloSenzaProgramma] = useState(false);
  const [visibili, setVisibili] = useState(PAGINA);

  const filtrate = useMemo(() => {
    const query = normalizzaRicerca(ricerca.trim());
    return sagre.filter(
      (sagra) =>
        (!soloSenzaProgramma || sagra.attivita === 0) &&
        (!query ||
          normalizzaRicerca(`${sagra.nome} ${sagra.id}`).includes(query)),
    );
  }, [ricerca, sagre, soloSenzaProgramma]);

  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search
            aria-hidden
            size={18}
            className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted"
          />
          <input
            type="search"
            value={ricerca}
            onChange={(e) => {
              setRicerca(e.target.value);
              setVisibili(PAGINA);
            }}
            placeholder="Cerca per nome o ID…"
            autoComplete="off"
            className="min-h-12 w-full rounded-2xl border border-beige bg-white py-3 pl-11 pr-4 outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/10"
          />
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-sm font-bold">
          <input
            type="checkbox"
            checked={soloSenzaProgramma}
            onChange={(e) => {
              setSoloSenzaProgramma(e.target.checked);
              setVisibili(PAGINA);
            }}
            className="h-4 w-4 accent-primary"
          />
          Solo senza programma
        </label>
      </div>

      <p className="mt-3 text-xs text-muted">
        {filtrate.length} {filtrate.length === 1 ? "sagra" : "sagre"}
      </p>

      <ul className="mt-3 space-y-3">
        {filtrate.slice(0, visibili).map((sagra) => (
          <RigaSagra key={sagra.id} sagra={sagra} />
        ))}
      </ul>

      {filtrate.length > visibili ? (
        <button
          type="button"
          onClick={() => setVisibili((n) => n + PAGINA)}
          className="mt-5 w-full rounded-2xl border border-beige bg-white px-4 py-3 text-sm font-bold text-muted transition hover:text-ink"
        >
          Mostra altre ({filtrate.length - visibili})
        </button>
      ) : null}
    </div>
  );
}
