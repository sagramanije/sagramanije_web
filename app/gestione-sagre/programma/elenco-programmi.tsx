"use client";

import {
  AlertCircle,
  CheckCircle2,
  ImageOff,
  Loader2,
  RefreshCw,
  Search,
  Wand2,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  estraiESalvaProgramma,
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

function RigaSagra({ sagra }: { sagra: SagraProgramma }) {
  const [attivita, setAttivita] = useState(sagra.attivita);
  const [inCorso, setInCorso] = useState(false);
  const [esito, setEsito] = useState<RisultatoEstrazioneProgramma | null>(null);

  const senzaFonti = !sagra.locandina && !sagra.haLinkUfficiale;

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
    try {
      const risultato = await estraiESalvaProgramma({
        idSagra: sagra.id,
        sostituisci,
      });
      // Programma comparso nel frattempo (altra sessione): aggiorna il
      // conteggio così il prossimo clic chiede conferma.
      if (risultato.esito === "errore" && risultato.esistenti) {
        setAttivita(risultato.esistenti);
      }
      if (risultato.esito === "successo") setAttivita(risultato.salvate);
      setEsito(risultato);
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
    <li className="rounded-2xl bg-surface p-3 shadow-sm sm:p-4">
      <div className="flex items-center gap-3 sm:gap-4">
        {sagra.locandina ? (
          <a
            href={sagra.locandina}
            target="_blank"
            rel="noopener noreferrer"
            title="Apri la locandina"
            className="shrink-0"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={sagra.locandina}
              alt={`Locandina ${sagra.nome}`}
              loading="lazy"
              decoding="async"
              className="h-20 w-16 rounded-xl bg-beige/40 object-cover"
            />
          </a>
        ) : (
          <span
            title="Nessuna locandina"
            className="flex h-20 w-16 shrink-0 items-center justify-center rounded-xl bg-beige/40 text-muted"
          >
            <ImageOff aria-hidden size={20} />
          </span>
        )}

        <div className="min-w-0 flex-1">
          <p className="truncate font-title text-lg">{sagra.nome}</p>
          <p className="mt-0.5 text-sm text-muted">{periodo(sagra)}</p>
          {attivita > 0 ? (
            <p className="mt-1 text-xs font-bold text-green">
              {attivita} attività in programma
            </p>
          ) : null}
        </div>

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

      {esito ? (
        <div
          role={esito.esito === "errore" ? "alert" : "status"}
          className="mt-3 space-y-1.5 border-t border-beige pt-3 text-sm"
        >
          {esito.esito === "successo" ? (
            <>
              <p className="flex items-start gap-2 font-semibold text-green">
                <CheckCircle2 aria-hidden size={17} className="mt-0.5 shrink-0" />
                {esito.salvate} attività salvate
                {esito.scartate > 0
                  ? ` (${esito.scartate} scartate perché senza data valida nel periodo della sagra)`
                  : ""}
                .
              </p>
              {[...esito.note, ...esito.avvisi].length > 0 ? (
                <details className="text-muted">
                  <summary className="cursor-pointer text-xs font-bold">
                    {esito.note.length > 0
                      ? `${esito.note.length} ${esito.note.length === 1 ? "nota" : "note"} da verificare`
                      : "Avvisi sulle fonti"}
                  </summary>
                  <ul className="mt-1 list-disc space-y-1 pl-5 text-xs">
                    {[...esito.note, ...esito.avvisi].map((voce) => (
                      <li key={voce}>{voce}</li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </>
          ) : (
            <p className="flex items-start gap-2 font-semibold text-primary-ink">
              <AlertCircle aria-hidden size={17} className="mt-0.5 shrink-0" />
              {esito.messaggio}
            </p>
          )}
        </div>
      ) : null}
    </li>
  );
}

/**
 * Elenco compatto delle sagre: per ognuna solo nome, locandina e date, con
 * un pulsante che estrae il programma da locandina e post e lo salva.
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
