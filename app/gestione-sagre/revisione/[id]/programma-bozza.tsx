import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  GripVertical,
  Loader2,
  Plus,
  Trash2,
  Wand2,
} from "lucide-react";
import { useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import type { FornitoreProgramma, VoceEstratta } from "../../../../lib/programma-ai";
import type { VoceProgramma } from "../../../../lib/programma-voci";
import FontiProgramma, {
  ErrorePreparazioneFonti,
  FONTI_PROGRAMMA_VUOTE,
  preparaFontiProgramma,
} from "../../fonti-programma";
import {
  estraiProgrammaBozza,
  type RisultatoProgrammaBozza,
} from "../actions";

// Deve coincidere con PREFISSO_PROGRAMMA in ../actions.ts.
const PREFISSO = "att_";
const MASSIMO_ATTIVITA = 50;
const INPUT =
  "mt-2 min-h-12 w-full rounded-2xl border border-beige bg-white px-4 py-3 outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/10";
const LABEL = "text-sm font-bold";

type RigaProgramma = VoceEstratta & { chiave: number; giorno: string };
type Estrazione = Extract<RisultatoProgrammaBozza, { esito: "successo" }>;

export default function ProgrammaBozza({
  fornitorePredefinito,
  programmaProposto,
  nomeSagra,
  locandinaUrl,
  urlPost,
  dataInizio,
  dataFine,
  analizzando,
  onAnalisi,
}: {
  fornitorePredefinito: FornitoreProgramma;
  programmaProposto: VoceProgramma[];
  nomeSagra: string;
  locandinaUrl: string;
  urlPost: string;
  dataInizio: string;
  dataFine: string;
  analizzando: boolean;
  onAnalisi: (inCorso: boolean) => void;
}) {
  const [righe, setRighe] = useState<RigaProgramma[]>(() =>
    programmaProposto.map((voce, indice) => ({ ...voce, chiave: indice + 1 })),
  );
  const [errore, setErrore] = useState<string | null>(null);
  const [estrazione, setEstrazione] = useState<Estrazione | null>(null);
  const [fontiManuali, setFontiManuali] = useState(FONTI_PROGRAMMA_VUOTE);
  const [fornitore, setFornitore] = useState(fornitorePredefinito);
  const ultimaChiave = useRef(programmaProposto.length);
  const { pending } = useFormStatus();

  const minimo = dataInizio || undefined;
  const massimo = dataFine || dataInizio || undefined;
  const nessunaFonte = !locandinaUrl.trim() && !urlPost.trim();
  // Le righe con giorno fuori dalle date della bozza bloccano la convalida
  // (min/max dei campi data): meglio dirlo subito che al submit.
  const fuoriPeriodo = righe.filter(
    (riga) =>
      riga.giorno &&
      ((minimo && riga.giorno < minimo) || (massimo && riga.giorno > massimo)),
  ).length;

  function righeDaVoci(voci: VoceEstratta[], giornoPredefinito: string) {
    return voci.slice(0, MASSIMO_ATTIVITA).map((voce) => ({
      ...voce,
      giorno: voce.giorno || giornoPredefinito,
      chiave: ++ultimaChiave.current,
    }));
  }

  async function estrai(origine: "modulo" | "scheda") {
    if (analizzando || pending) return;
    if (
      righe.length > 0 &&
      !confirm("Sostituire le voci attuali con quelle estratte?")
    ) {
      return;
    }

    onAnalisi(true);
    setErrore(null);
    setEstrazione(null);
    try {
      const fonti = origine === "modulo" ? await preparaFontiProgramma(fontiManuali) : undefined;
      const risultato = await estraiProgrammaBozza({
        nomeSagra,
        urlLocandina: locandinaUrl,
        urlPost,
        dataInizio: dataInizio || null,
        dataFine: dataFine || null,
        fonti,
        fornitore,
      });
      if (risultato.esito === "errore") {
        setErrore(risultato.messaggio);
        return;
      }
      setEstrazione(risultato);
      if (risultato.programma.length > 0) {
        setRighe(righeDaVoci(risultato.programma, origine === "modulo" ? "" : dataInizio));
      }
    } catch (err) {
      console.error(err);
      setErrore(err instanceof ErrorePreparazioneFonti ? err.message : "Errore durante l'estrazione del programma.");
    } finally {
      onAnalisi(false);
    }
  }

  return (
    <fieldset disabled={pending} className="space-y-5 border-t border-beige pt-7">
      <legend className="font-title text-xl">Programma facoltativo</legend>

      <input
        type="hidden"
        name={`${PREFISSO}totale_attivita`}
        value={righe.length}
      />

      <p className="text-sm text-muted">
        {righe.length === 0
          ? "Puoi convalidare la sagra anche senza programma."
          : `${righe.length} attività da salvare alla convalida.`}
      </p>

      {programmaProposto.length > 0 && (
        <p className="rounded-2xl bg-beige/60 p-3 text-sm text-ink">
          L’organizzatore ha inviato il programma. Controlla le attività prima di pubblicarle.
        </p>
      )}

      <FontiProgramma
        fonti={fontiManuali}
        fornitore={fornitore}
        onChange={setFontiManuali}
        onFornitore={setFornitore}
        onAnalizza={() => void estrai("modulo")}
        occupato={analizzando}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void estrai("scheda")}
            disabled={analizzando || nessunaFonte}
            title={
              nessunaFonte
                ? "Inserisci l'URL della locandina o il link della pagina ufficiale"
                : undefined
            }
            className="inline-flex min-h-11 items-center gap-2 rounded-2xl bg-primary/10 px-4 py-2 text-sm font-bold text-primary-ink transition hover:bg-primary/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Wand2 aria-hidden size={17} />
            Estrai da locandina e post
          </button>
          {righe.length > 0 ? (
            <button
              type="button"
              disabled={analizzando}
              onClick={() => {
                if (confirm("Rimuovere tutte le attività del programma?")) {
                  setRighe([]);
                  setEstrazione(null);
                }
              }}
              className="inline-flex min-h-11 items-center gap-2 rounded-2xl px-4 py-2 text-sm font-bold text-muted transition hover:bg-primary/10 hover:text-primary-ink"
            >
              <Trash2 aria-hidden size={17} />
              Svuota
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setRighe([...righe, ...righeDaVoci([{}], dataInizio)])}
            disabled={analizzando || righe.length >= MASSIMO_ATTIVITA}
            className="inline-flex min-h-11 items-center gap-2 rounded-2xl border border-primary bg-white px-4 py-2 text-sm font-bold text-primary-ink transition hover:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus aria-hidden size={17} />
            Aggiungi attività
          </button>
        </div>
      </div>

      {analizzando ? (
        <p role="status" className="flex items-center gap-2 text-sm text-muted">
          <Loader2 aria-hidden size={16} className="animate-spin" />
          Analisi delle fonti in corso…
        </p>
      ) : null}

      {errore ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl bg-primary/10 p-3 text-sm font-medium text-primary-ink"
        >
          <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden />
          <p className="flex-1">{errore}</p>
        </div>
      ) : null}

      {estrazione ? (
        <div className="space-y-3 rounded-2xl bg-beige/40 p-3 text-sm sm:p-4">
          <p
            role="status"
            className={`flex items-start gap-2 font-semibold ${
              estrazione.programma.length > 0 ? "text-green" : "text-primary-ink"
            }`}
          >
            {estrazione.programma.length > 0 ? (
              <CheckCircle2 size={17} className="mt-0.5 shrink-0" aria-hidden />
            ) : (
              <AlertCircle size={17} className="mt-0.5 shrink-0" aria-hidden />
            )}
            {estrazione.programma.length > 0
              ? `${estrazione.programma.length} ${
                  estrazione.programma.length === 1
                    ? "attività estratta"
                    : "attività estratte"
                }. Controlla il programma prima di convalidare.`
              : "Nessun programma trovato nelle fonti analizzate."}
          </p>

          {estrazione.locandinaUsata || estrazione.immaginiUsate > 0 ? (
            <p className="text-xs text-muted">
              {estrazione.locandinaUsata ? "Locandina analizzata. " : ""}
              {estrazione.immaginiUsate > 0 ? `Immagini allegate analizzate: ${estrazione.immaginiUsate}.` : ""}
            </p>
          ) : null}

          {estrazione.avvisi.length > 0 ? (
            <ul className="space-y-1 text-xs text-muted">
              {estrazione.avvisi.map((avviso) => (
                <li key={avviso} className="flex items-start gap-1.5">
                  <AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden />
                  {avviso}
                </li>
              ))}
            </ul>
          ) : null}

          {estrazione.note.length > 0 ? (
            <div>
              <p className="flex items-center gap-2 font-bold">
                <AlertTriangle aria-hidden size={16} className="text-warm" />
                Da verificare
              </p>
              <ul className="mt-1 list-disc space-y-1 pl-6">
                {estrazione.note.map((nota) => (
                  <li key={nota}>{nota}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {estrazione.caption ? (
            <details>
              <summary className="cursor-pointer font-bold">Testo del post ({estrazione.caption.fonte})</summary>
              <p className="mt-2 max-h-64 overflow-y-auto whitespace-pre-line text-muted">
                {estrazione.caption.testo}
              </p>
            </details>
          ) : null}
        </div>
      ) : null}

      {fuoriPeriodo > 0 ? (
        <p
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-warm/40 bg-beige/60 p-3 text-sm font-medium"
        >
          <AlertTriangle aria-hidden size={18} className="mt-0.5 shrink-0 text-warm" />
          {fuoriPeriodo} {fuoriPeriodo === 1 ? "attività cade" : "attività cadono"}{" "}
          fuori dalle date della sagra: correggi data di inizio/fine in alto
          oppure rimuovile, altrimenti la convalida non parte.
        </p>
      ) : null}

      <div className="space-y-4">
        {righe.map((riga, indice) => (
          <fieldset
            key={riga.chiave}
            disabled={analizzando}
            className="rounded-3xl border border-beige bg-cream/60 p-4 sm:p-5"
          >
            <legend className="sr-only">Attività {indice + 1}</legend>
            <div className="mb-4 flex items-center justify-between gap-3">
              <p className="flex items-center gap-2 font-title text-lg">
                <GripVertical aria-hidden size={18} className="text-warm" />
                Attività {indice + 1}
              </p>
              <button
                type="button"
                onClick={() =>
                  setRighe(righe.filter((r) => r.chiave !== riga.chiave))
                }
                aria-label={`Rimuovi attività ${indice + 1}`}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-muted transition hover:bg-primary/10 hover:text-primary-ink"
              >
                <Trash2 aria-hidden size={18} />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor={`${PREFISSO}giorno_${indice}`} className={LABEL}>
                  Giorno *
                </label>
                <input
                  id={`${PREFISSO}giorno_${indice}`}
                  name={`${PREFISSO}giorno_${indice}`}
                  type="date"
                  required
                  min={minimo}
                  max={massimo}
                  value={riga.giorno}
                  onChange={(evento) => {
                    const giorno = evento.target.value;
                    setRighe((attuali) => attuali.map((voce) =>
                      voce.chiave === riga.chiave ? { ...voce, giorno } : voce,
                    ));
                  }}
                  className={INPUT}
                />
              </div>
              <div>
                <label
                  htmlFor={`${PREFISSO}ora_inizio_${indice}`}
                  className={LABEL}
                >
                  Ora inizio
                </label>
                <input
                  id={`${PREFISSO}ora_inizio_${indice}`}
                  name={`${PREFISSO}ora_inizio_${indice}`}
                  type="time"
                  defaultValue={riga.oraInizio || ""}
                  className={INPUT}
                />
              </div>
              <div>
                <label
                  htmlFor={`${PREFISSO}ora_fine_${indice}`}
                  className={LABEL}
                >
                  Ora fine
                </label>
                <input
                  id={`${PREFISSO}ora_fine_${indice}`}
                  name={`${PREFISSO}ora_fine_${indice}`}
                  type="time"
                  defaultValue={riga.oraFine || ""}
                  className={INPUT}
                />
              </div>
            </div>

            <div className="mt-4">
              <label htmlFor={`${PREFISSO}titolo_${indice}`} className={LABEL}>
                Titolo *
              </label>
              <input
                id={`${PREFISSO}titolo_${indice}`}
                name={`${PREFISSO}titolo_${indice}`}
                required
                maxLength={255}
                defaultValue={riga.titolo || ""}
                placeholder="Es. Apertura stand gastronomici"
                className={INPUT}
              />
            </div>

            <div className="mt-4">
              <label
                htmlFor={`${PREFISSO}descrizione_${indice}`}
                className={LABEL}
              >
                Descrizione
              </label>
              <textarea
                id={`${PREFISSO}descrizione_${indice}`}
                name={`${PREFISSO}descrizione_${indice}`}
                rows={3}
                maxLength={20_000}
                defaultValue={riga.descrizione || ""}
                placeholder="Dettagli facoltativi sull’attività"
                className={`${INPUT} min-h-24 resize-y`}
              />
            </div>
          </fieldset>
        ))}
      </div>
    </fieldset>
  );
}
