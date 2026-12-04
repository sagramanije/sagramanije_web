"use client";

import {
  AlertCircle,
  AlertTriangle,
  CalendarRange,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  ImageOff,
  Loader2,
  Search,
} from "lucide-react";
import { useMemo, useState } from "react";
import type { FornitoreProgramma } from "../../../lib/programma-ai";
import FontiProgramma, {
  ErrorePreparazioneFonti,
  FONTI_PROGRAMMA_VUOTE,
  preparaFontiProgramma,
} from "../fonti-programma";
import {
  estraiProgrammaSagra,
  leggiProgramma,
  salvaProgrammaSagra,
  type AttivitaSalvata,
  type EstrazioneSagra,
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

type Voce = Omit<AttivitaSalvata, "id">;
type Estrazione = Extract<EstrazioneSagra, { esito: "successo" }>;
type Origine = "manuale" | "scheda";
type Esito =
  | { tipo: "errore"; messaggio: string }
  | {
      tipo: "salvato";
      salvate: number;
      escluse: number;
      scartate: number;
      immaginiUsate: number;
      dateAggiornate: { inizio: string; fine: string } | null;
      segnalazioni: string[];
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

function periodo(inizio: string | null, fine: string | null): string {
  const da = formattaData(inizio);
  const a = formattaData(fine);
  if (!da) return "Data da definire";
  if (!a || a === da) return da;
  return `${da} – ${a}`;
}

function formattaGiorno(giorno: string | null): string {
  if (!giorno) return "Giorno da definire";
  const data = new Date(`${giorno}T00:00:00`);
  if (Number.isNaN(data.getTime())) return giorno;
  const testo = data.toLocaleDateString("it-IT", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return testo.charAt(0).toUpperCase() + testo.slice(1);
}

/** Programma raggruppato per giorno; `fuoriPeriodo` evidenzia i giorni esclusi. */
function ElencoAttivita({
  voci,
  fuoriPeriodo,
}: {
  voci: Voce[];
  fuoriPeriodo?: (giorno: string | null) => boolean;
}) {
  const perGiorno = new Map<string, Voce[]>();
  for (const voce of voci) {
    const chiave = voce.giorno ?? "";
    perGiorno.set(chiave, [...(perGiorno.get(chiave) ?? []), voce]);
  }

  return (
    <div className="space-y-4">
      {[...perGiorno.entries()].map(([giorno, vociGiorno]) => {
        const fuori = fuoriPeriodo?.(giorno || null) ?? false;
        return (
          <div key={giorno || "senza-data"} className={fuori ? "opacity-60" : ""}>
            <p className="flex flex-wrap items-center gap-2 text-sm font-bold">
              {formattaGiorno(giorno || null)}
              {fuori ? (
                <span className="rounded-full bg-warm/15 px-2 py-0.5 text-[11px] font-bold text-warm">
                  fuori periodo
                </span>
              ) : null}
            </p>
            <ol className="mt-1.5 overflow-hidden rounded-xl border border-beige bg-white px-3">
              {vociGiorno.map((voce, indice) => (
                <li
                  key={indice}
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
        );
      })}
    </div>
  );
}

function Segnalazioni({ voci }: { voci: string[] }) {
  if (voci.length === 0) return null;
  return (
    <ul className="list-disc space-y-1 pl-6 text-xs text-ink">
      {voci.map((voce) => (
        <li key={voce}>{voce}</li>
      ))}
    </ul>
  );
}

function EsitoSalvataggio({ esito }: { esito: Esito }) {
  if (esito.tipo === "errore") {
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

  const dettagli = [
    esito.dateAggiornate
      ? `date della sagra aggiornate a ${periodo(esito.dateAggiornate.inizio, esito.dateAggiornate.fine)}`
      : null,
    esito.escluse > 0 ? `${esito.escluse} fuori periodo non salvate` : null,
    esito.scartate > 0 ? `${esito.scartate} senza titolo o data scartate` : null,
  ].filter(Boolean);

  return (
    <div role="status" className="space-y-2 rounded-xl bg-green/10 p-3 text-sm">
      <p className="flex items-start gap-2 font-semibold text-green">
        <CheckCircle2 aria-hidden size={17} className="mt-0.5 shrink-0" />
        {esito.salvate} attività salvate
        {dettagli.length > 0 ? ` (${dettagli.join(", ")})` : ""}.
      </p>
      {esito.immaginiUsate > 0 ? (
        <p className="text-xs text-ink">Immagini analizzate: {esito.immaginiUsate}.</p>
      ) : null}
      <Segnalazioni voci={esito.segnalazioni} />
    </div>
  );
}

function RigaSagra({ sagra, fornitorePredefinito }: {
  sagra: SagraProgramma;
  fornitorePredefinito: FornitoreProgramma;
}) {
  const [periodoSagra, setPeriodoSagra] = useState({
    inizio: sagra.dataInizio,
    fine: sagra.dataFine,
  });
  const [attivita, setAttivita] = useState(sagra.attivita);
  const [inCorso, setInCorso] = useState<"estrazione" | "salvataggio" | null>(
    null,
  );
  const [esito, setEsito] = useState<Esito | null>(null);
  const [inAttesa, setInAttesa] = useState<{
    estrazione: Estrazione;
    sostituisci: boolean;
    origine: Origine;
  } | null>(null);
  const [aperto, setAperto] = useState(false);
  const [programma, setProgramma] = useState<AttivitaSalvata[] | null>(null);
  const [caricando, setCaricando] = useState(false);
  const [erroreProgramma, setErroreProgramma] = useState<string | null>(null);
  const [fontiManuali, setFontiManuali] = useState(FONTI_PROGRAMMA_VUOTE);
  const [fornitore, setFornitore] = useState(fornitorePredefinito);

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
    if (prossimo && programma === null && !caricando) void caricaProgramma();
  }

  async function salva(
    estrazione: Estrazione,
    sostituisci: boolean,
    estendiDate: boolean,
    origine: Origine,
  ) {
    setInCorso("salvataggio");
    try {
      const risultato = await salvaProgrammaSagra({
        idSagra: sagra.id,
        voci: estrazione.voci,
        sostituisci,
        estendiDate,
        versione: estrazione.versione,
      });
      if (risultato.esito === "errore") {
        setEsito({ tipo: "errore", messaggio: risultato.messaggio });
        if (risultato.ricarica) {
          setInAttesa(null);
          await caricaProgramma();
        }
        return;
      }
      setInAttesa(null);
      if (origine === "manuale") {
        setFontiManuali(FONTI_PROGRAMMA_VUOTE);
      }
      if (risultato.dateAggiornate) setPeriodoSagra(risultato.dateAggiornate);
      setEsito({
        tipo: "salvato",
        salvate: risultato.salvate,
        escluse: risultato.escluse,
        scartate: estrazione.scartate,
        immaginiUsate: estrazione.immaginiUsate,
        dateAggiornate: risultato.dateAggiornate,
        segnalazioni: [...estrazione.note, ...estrazione.avvisi],
      });
      await caricaProgramma();
    } catch (err) {
      console.error(err);
      setEsito({ tipo: "errore", messaggio: "Errore durante il salvataggio." });
    } finally {
      setInCorso(null);
    }
  }

  async function estrai(origine: Origine) {
    if (inCorso) return;
    const sostituisci = attivita > 0;
    if (
      sostituisci &&
      !confirm(
        `“${sagra.nome}” ha già ${attivita} attività. Vuoi sostituirle con il nuovo programma?`,
      )
    ) {
      return;
    }

    setInCorso("estrazione");
    setEsito(null);
    setInAttesa(null);
    try {
      const fonti = origine === "manuale" ? await preparaFontiProgramma(fontiManuali) : undefined;
      const risultato = await estraiProgrammaSagra(sagra.id, fonti, fornitore);
      if (risultato.esito === "errore") {
        setEsito({ tipo: "errore", messaggio: risultato.messaggio });
        return;
      }
      setPeriodoSagra(risultato.periodoSagra);
      const ultimoIdVisibile = programma?.reduce((ultimo, voce) => Math.max(ultimo, voce.id), 0);
      if (programma && (ultimoIdVisibile || null) !== risultato.versione.ultimoId) {
        setEsito({ tipo: "errore", messaggio: "Il programma della sagra è cambiato. Avvia una nuova analisi." });
        await caricaProgramma();
        return;
      }
      const daVerificare = risultato.fuoriPeriodo > 0 ||
        (origine === "manuale" && (risultato.note.length > 0 || risultato.scartate > 0));
      if (!daVerificare) {
        await salva(risultato, sostituisci, false, origine);
        return;
      }
      setInAttesa({ estrazione: risultato, sostituisci, origine });
    } catch (err) {
      console.error(err);
      setEsito({
        tipo: "errore",
        messaggio: err instanceof ErrorePreparazioneFonti
          ? err.message
          : "Errore durante l'estrazione del programma.",
      });
    } finally {
      setInCorso(null);
    }
  }

  const fuoriDalPeriodo = (giorno: string | null) => {
    if (!giorno) return false;
    const fine = periodoSagra.fine ?? periodoSagra.inizio;
    return Boolean(
      (periodoSagra.inizio && giorno < periodoSagra.inizio) ||
        (fine && giorno > fine),
    );
  };

  let periodoEsteso: { inizio: string; fine: string } | null = null;
  const programmaInAttesa = inAttesa?.estrazione.periodoProgramma;
  if (programmaInAttesa && inAttesa.estrazione.fuoriPeriodo > 0) {
    const fineSagra = periodoSagra.fine ?? periodoSagra.inizio;
    periodoEsteso = {
      inizio:
        periodoSagra.inizio && periodoSagra.inizio < programmaInAttesa.inizio
          ? periodoSagra.inizio
          : programmaInAttesa.inizio,
      fine:
        fineSagra && fineSagra > programmaInAttesa.fine
          ? fineSagra
          : programmaInAttesa.fine,
    };
  }

  return (
    <li className="overflow-hidden rounded-2xl bg-surface shadow-sm">
      <div className="flex p-3 sm:p-4">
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
              {periodo(periodoSagra.inizio, periodoSagra.fine)}
            </span>
            <span
              className={`mt-1 block text-xs font-bold ${
                attivita > 0 ? "text-green" : "text-muted"
              }`}
            >
              {attivita > 0
                ? `${attivita} attività in programma`
                : "Nessun programma"}
            </span>
          </span>
          <ChevronDown
            aria-hidden
            size={20}
            className={`shrink-0 text-muted transition ${aperto ? "rotate-180" : ""}`}
          />
        </button>
      </div>

      {aperto ? (
        <div
          id={idPannello}
          className="space-y-4 border-t border-beige bg-cream/40 p-3 sm:p-4"
        >
          <FontiProgramma
            fonti={fontiManuali}
            fornitore={fornitore}
            onChange={setFontiManuali}
            onFornitore={setFornitore}
            onAnalizza={() => void estrai("manuale")}
            occupato={inCorso !== null}
            etichetta="Analizza e salva il programma"
          />

          {!senzaFonti ? (
            <button
              type="button"
              disabled={inCorso !== null}
              onClick={() => void estrai("scheda")}
              className="mr-4 text-left text-xs font-bold text-primary-ink hover:underline disabled:opacity-60"
            >
              Analizza la locandina e il post della scheda
            </button>
          ) : null}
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
              {inCorso === "estrazione" ? "Analisi delle fonti in corso…" : "Salvataggio del programma…"}
            </p>
          ) : null}

          {esito ? <EsitoSalvataggio esito={esito} /> : null}

          {inAttesa ? (
            <div className="space-y-4">
              <div className="space-y-3 rounded-xl border border-warm/40 bg-beige/60 p-3 text-sm">
                <p className="flex items-start gap-2 font-semibold">
                  <AlertTriangle
                    aria-hidden
                    size={17}
                    className="mt-0.5 shrink-0 text-warm"
                  />
                  {periodoEsteso ? (
                    <span>
                      {inAttesa.estrazione.fuoriPeriodo} attività su {inAttesa.estrazione.voci.length}{" "}
                      cadono fuori dal periodo registrato ({periodo(periodoSagra.inizio, periodoSagra.fine)}).
                      Verifica prima di salvare.
                    </span>
                  ) : (
                    <span>Verifica le segnalazioni e il programma prima di salvarlo.</span>
                  )}
                </p>
                {inAttesa.estrazione.immaginiUsate > 0 ? (
                  <p className="text-xs text-ink">
                    Immagini analizzate: {inAttesa.estrazione.immaginiUsate}.
                  </p>
                ) : null}
                <Segnalazioni
                  voci={[
                    ...inAttesa.estrazione.note,
                    ...inAttesa.estrazione.avvisi,
                    ...(inAttesa.estrazione.scartate > 0
                      ? [
                          `Attività senza titolo o data ricavabile escluse dal programma: ${inAttesa.estrazione.scartate}.`,
                        ]
                      : []),
                  ]}
                />
                <div className="flex flex-wrap gap-2">
                  {periodoEsteso ? (
                    <button
                      type="button"
                      disabled={inCorso !== null}
                      onClick={() =>
                        void salva(inAttesa.estrazione, inAttesa.sostituisci, true, inAttesa.origine)
                      }
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-bold text-white transition hover:bg-primary/90 disabled:opacity-60"
                    >
                      <CalendarRange aria-hidden size={15} />
                      Estendi le date a {periodo(periodoEsteso.inizio, periodoEsteso.fine)}{" "}
                      e salva tutte ({inAttesa.estrazione.voci.length})
                    </button>
                  ) : null}
                  {inAttesa.estrazione.voci.length >
                  inAttesa.estrazione.fuoriPeriodo ? (
                    <button
                      type="button"
                      disabled={inCorso !== null}
                      onClick={() =>
                        void salva(inAttesa.estrazione, inAttesa.sostituisci, false, inAttesa.origine)
                      }
                      className="inline-flex min-h-10 items-center rounded-xl border border-primary bg-white px-3 py-2 text-xs font-bold text-primary-ink transition hover:bg-primary/5 disabled:opacity-60"
                    >
                      {inAttesa.estrazione.fuoriPeriodo > 0
                        ? `Salva solo le ${inAttesa.estrazione.voci.length - inAttesa.estrazione.fuoriPeriodo} nel periodo`
                        : "Salva il programma"}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={inCorso !== null}
                    onClick={() => setInAttesa(null)}
                    className="inline-flex min-h-10 items-center rounded-xl px-3 py-2 text-xs font-bold text-muted transition hover:text-ink disabled:opacity-60"
                  >
                    Annulla
                  </button>
                </div>
              </div>

              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">
                  Anteprima del programma estratto
                </p>
                <ElencoAttivita
                  voci={inAttesa.estrazione.voci}
                  fuoriPeriodo={fuoriDalPeriodo}
                />
              </div>
            </div>
          ) : caricando && inCorso === null ? (
            <p role="status" className="text-sm text-muted">
              Caricamento programma…
            </p>
          ) : erroreProgramma ? (
            <p role="alert" className="text-sm font-semibold text-primary-ink">
              {erroreProgramma}
            </p>
          ) : programma && programma.length > 0 ? (
            <ElencoAttivita voci={programma} />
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

export default function ElencoProgrammi({
  sagre,
  fornitorePredefinito,
}: {
  sagre: SagraProgramma[];
  fornitorePredefinito: FornitoreProgramma;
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
          <RigaSagra key={sagra.id} sagra={sagra} fornitorePredefinito={fornitorePredefinito} />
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
