"use client";

import { CalendarClock, Plus } from "lucide-react";
import { useId, useRef, useState } from "react";
import {
  MAX_ATTIVITA_ORGANIZZATORI,
  MAX_DESCRIZIONE_ATTIVITA_ORGANIZZATORI,
  PREFISSO_PROGRAMMA_ORGANIZZATORI as PREFISSO,
} from "../../lib/organizzatori";
import Campo, { CAMPO_PROPOSTA } from "./campo-proposta";
import styles from "./proposta-form.module.css";

function Attivita({
  indice, idTitolo, inizio, fine, rimuovi,
}: {
  indice: number;
  idTitolo: string;
  inizio: string;
  fine: string;
  rimuovi: () => void;
}) {
  const [giorno, setGiorno] = useState<string | null>(null);
  const piuGiorni = Boolean(fine && fine !== inizio);

  return (
    <fieldset className={`${styles.attivita} min-w-0 space-y-4 rounded-2xl border border-beige bg-cream/55 p-4 sm:p-5`}>
      <legend className="sr-only">Attività {indice + 1}</legend>
      <div className="flex items-center justify-between gap-3">
        <p className="font-title text-lg font-bold" aria-hidden>Attività {indice + 1}</p>
        <button type="button" onClick={rimuovi} aria-label={`Rimuovi attività ${indice + 1}`}
          className="min-h-11 rounded-xl px-2 text-sm font-bold text-primary-ink transition-colors hover:bg-primary/10 motion-reduce:transition-none">
          Rimuovi
        </button>
      </div>
      <Campo etichetta="Titolo dell’attività" name={`${PREFISSO}titolo_${indice}`} id={idTitolo}
        required maxLength={255} placeholder="Es. Apertura degli stand gastronomici" />
      {piuGiorni ? (
        <Campo etichetta="Giorno dell’attività" name={`${PREFISSO}giorno_${indice}`}
          type="date" required min={inizio} max={fine} value={giorno ?? inizio} onChange={(e) => setGiorno(e.target.value)} />
      ) : <input name={`${PREFISSO}giorno_${indice}`} type="hidden" value={inizio} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo etichetta="Ora di inizio (facoltativa)" name={`${PREFISSO}ora_inizio_${indice}`} type="time" />
        <Campo etichetta="Ora di fine (facoltativa)" name={`${PREFISSO}ora_fine_${indice}`} type="time" />
      </div>
      <label className="block text-sm font-bold">
        Dettagli (facoltativi)
        <textarea name={`${PREFISSO}descrizione_${indice}`} rows={2} maxLength={MAX_DESCRIZIONE_ATTIVITA_ORGANIZZATORI}
          placeholder="Es. Ritrovo in piazza, ingresso gratuito" className={CAMPO_PROPOSTA} />
      </label>
    </fieldset>
  );
}

export default function ProgrammaProposta({
  righe, onChange, inizio, fine,
}: {
  righe: number[];
  onChange: (righe: number[]) => void;
  inizio: string;
  fine: string;
}) {
  const id = useId();
  const ultimaChiave = useRef(0);
  const aggiungi = useRef<HTMLButtonElement>(null);

  function aggiungiAttivita() {
    const chiave = ++ultimaChiave.current;
    onChange([...righe, chiave]);
    requestAnimationFrame(() => document.getElementById(`${id}-titolo-${chiave}`)?.focus());
  }

  return (
    <>
      <input type="hidden" name={`${PREFISSO}totale_attivita`} value={righe.length} />
      <div className="flex items-start gap-3 rounded-2xl bg-primary/8 p-4 text-sm sm:p-5">
        <CalendarClock className="mt-0.5 shrink-0 text-primary-ink" size={22} aria-hidden />
        <div className="space-y-2 leading-relaxed">
          <p>Il programma è l’elenco di quello che succede durante l’evento, giorno per giorno.</p>
          <p>Le persone cercano soprattutto <strong>cosa succede e a che ora</strong> per decidere quando venire. Dopo la verifica della redazione, le attività saranno visibili nella scheda dell’evento sul sito e nell’app.</p>
          <p className="text-muted">Per esempio, <strong>sabato alle 19:00</strong> apertura degli stand e <strong>alle 21:30</strong> musica in piazza.</p>
        </div>
      </div>
      {righe.map((chiave, indice) => (
        <Attivita key={chiave} indice={indice} idTitolo={`${id}-titolo-${chiave}`} inizio={inizio} fine={fine}
          rimuovi={() => {
            onChange(righe.filter((riga) => riga !== chiave));
            requestAnimationFrame(() => aggiungi.current?.focus());
          }} />
      ))}
      <button ref={aggiungi} type="button" onClick={aggiungiAttivita} disabled={righe.length >= MAX_ATTIVITA_ORGANIZZATORI}
        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-primary px-4 text-sm font-bold text-primary-ink transition-colors hover:bg-primary/8 disabled:opacity-60 motion-reduce:transition-none">
        <Plus size={17} aria-hidden /> Aggiungi attività
      </button>
    </>
  );
}
