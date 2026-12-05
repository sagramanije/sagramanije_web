import "server-only";
import { ErroreValidazione } from "./validazione-sagra";

export type VoceProgramma = {
  giorno: string;
  oraInizio: string | null;
  oraFine: string | null;
  titolo: string;
  descrizione: string | null;
};

export const MASSIMO_ATTIVITA = 50;

function testo(
  formData: FormData,
  nome: string,
  massimo: number,
  obbligatorio = false,
): string | null {
  const grezzo = formData.get(nome);
  const valore = typeof grezzo === "string" ? grezzo.trim() : "";
  if (!valore) {
    if (obbligatorio) {
      throw new ErroreValidazione("Compila tutti i titoli del programma.");
    }
    return null;
  }
  if (valore.length > massimo) {
    throw new ErroreValidazione(
      `Un campo del programma supera il limite di ${massimo} caratteri.`,
    );
  }
  return valore;
}

function data(formData: FormData, nome: string): string {
  const valore = testo(formData, nome, 10);
  if (!valore || !/^\d{4}-\d{2}-\d{2}$/.test(valore)) {
    throw new ErroreValidazione("Inserisci una data valida per ogni attività.");
  }
  const parsed = new Date(`${valore}T00:00:00Z`);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== valore
  ) {
    throw new ErroreValidazione("Inserisci una data valida per ogni attività.");
  }
  return valore;
}

function orario(formData: FormData, nome: string): string | null {
  const valore = testo(formData, nome, 5);
  if (!valore) return null;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(valore)) {
    throw new ErroreValidazione("Uno degli orari inseriti non è valido.");
  }
  return valore;
}

/**
 * Legge le voci del programma inviate da un form. I campi seguono lo schema
 * `${prefisso}giorno_${indice}` e il totale sta in `${prefisso}totale_attivita`:
 * il prefisso evita collisioni quando il programma convive con altri campi
 * (es. `ora_inizio` della sagra nel form di revisione).
 */
export function leggiVociProgramma(
  formData: FormData,
  {
    prefisso = "",
    minimo = 1,
    massimo = MASSIMO_ATTIVITA,
    maxDescrizione = 20_000,
  }: { prefisso?: string; minimo?: number; massimo?: number; maxDescrizione?: number } = {},
): VoceProgramma[] {
  const grezzo = formData.get(`${prefisso}totale_attivita`);
  const totale = grezzo === null || grezzo === "" ? 0 : Number(grezzo);
  if (
    !Number.isInteger(totale) ||
    totale < minimo ||
    totale > massimo
  ) {
    throw new ErroreValidazione(
      `Il programma deve contenere da ${minimo} a ${massimo} attività.`,
    );
  }

  return Array.from({ length: totale }, (_, indice) => ({
    giorno: data(formData, `${prefisso}giorno_${indice}`),
    oraInizio: orario(formData, `${prefisso}ora_inizio_${indice}`),
    oraFine: orario(formData, `${prefisso}ora_fine_${indice}`),
    titolo: testo(formData, `${prefisso}titolo_${indice}`, 255, true)!,
    descrizione: testo(formData, `${prefisso}descrizione_${indice}`, maxDescrizione),
  }));
}

/** Ogni attività deve cadere nel periodo della sagra, se questo è noto. */
export function verificaPeriodoVoci(
  voci: VoceProgramma[],
  dataInizio: string | null,
  dataFine: string | null,
): void {
  const fine = dataFine ?? dataInizio;
  for (const [indice, voce] of voci.entries()) {
    if (dataInizio && voce.giorno < dataInizio) {
      throw new ErroreValidazione(
        `La data dell’attività ${indice + 1} precede l’inizio della sagra.`,
      );
    }
    if (fine && voce.giorno > fine) {
      throw new ErroreValidazione(
        `La data dell’attività ${indice + 1} supera la fine della sagra.`,
      );
    }
  }
}

/** Valori per `INSERT INTO attivita (...) VALUES ${placeholders}`. */
export function parametriInsertAttivita(
  idSagra: number,
  voci: VoceProgramma[],
): { placeholders: string; valori: (string | number | null)[] } {
  return {
    placeholders: voci.map(() => "(?, ?, ?, ?, ?, ?)").join(", "),
    valori: voci.flatMap((voce) => [
      idSagra,
      voce.giorno,
      voce.oraInizio,
      voce.oraFine,
      voce.titolo,
      voce.descrizione,
    ]),
  };
}

const ORARIO = /^([01]\d|2[0-3]):[0-5]\d$/;

function giornoValido(valore: string | null | undefined): string | null {
  if (!valore || !/^\d{4}-\d{2}-\d{2}$/.test(valore)) return null;
  const parsed = new Date(`${valore}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === valore
    ? valore
    : null;
}

export type VociClassificate = {
  /** Voci con giorno nel periodo della sagra. */
  nelPeriodo: VoceProgramma[];
  /** Voci valide ma con giorno fuori dal periodo della sagra. */
  fuoriPeriodo: VoceProgramma[];
  /** Voci senza titolo o senza una data ricavabile: non salvabili. */
  scartate: number;
};

/**
 * Normalizza le voci (estratte dall'AI o rimandate dal client) e le divide
 * rispetto al periodo della sagra. Gli orari non validi vengono azzerati.
 * Le voci senza giorno vanno al giorno della sagra solo se questa dura un
 * giorno e nessun'altra voce indica giorni diversi: altrimenti non si può
 * sapere a quale giorno appartengono e vengono scartate.
 */
export function classificaVoci(
  voci: Partial<VoceProgramma>[],
  dataInizio: string | null,
  dataFine: string | null,
  { deduciGiornoUnico = true }: { deduciGiornoUnico?: boolean } = {},
): VociClassificate {
  const fine = dataFine ?? dataInizio;
  const normalizzate = voci.slice(0, MASSIMO_ATTIVITA).map((voce) => {
    const oraInizio = voce.oraInizio?.trim() ?? "";
    const oraFine = voce.oraFine?.trim() ?? "";
    return {
      giorno: giornoValido(voce.giorno?.trim()),
      oraInizio: ORARIO.test(oraInizio) ? oraInizio : null,
      oraFine: ORARIO.test(oraFine) ? oraFine : null,
      titolo: voce.titolo?.trim().slice(0, 255) ?? "",
      descrizione: voce.descrizione?.trim().slice(0, 20_000) || null,
    };
  });

  const giornoUnico =
    deduciGiornoUnico && dataInizio &&
    fine === dataInizio &&
    normalizzate.every((voce) => !voce.giorno || voce.giorno === dataInizio)
      ? dataInizio
      : null;

  const risultato: VociClassificate = {
    nelPeriodo: [],
    fuoriPeriodo: [],
    scartate: 0,
  };
  for (const voce of normalizzate) {
    const giorno = voce.giorno ?? giornoUnico;
    if (!giorno || !voce.titolo) {
      risultato.scartate += 1;
      continue;
    }
    const completa: VoceProgramma = { ...voce, giorno };
    if ((dataInizio && giorno < dataInizio) || (fine && giorno > fine)) {
      risultato.fuoriPeriodo.push(completa);
    } else {
      risultato.nelPeriodo.push(completa);
    }
  }
  return risultato;
}

/** Primo e ultimo giorno coperti dalle voci, o null se non ce ne sono. */
export function periodoVoci(
  voci: VoceProgramma[],
): { inizio: string; fine: string } | null {
  if (voci.length === 0) return null;
  const giorni = voci.map((voce) => voce.giorno).sort();
  return { inizio: giorni[0], fine: giorni[giorni.length - 1] };
}
