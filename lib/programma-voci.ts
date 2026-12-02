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
  { prefisso = "", minimo = 1 }: { prefisso?: string; minimo?: number } = {},
): VoceProgramma[] {
  const grezzo = formData.get(`${prefisso}totale_attivita`);
  const totale = grezzo === null || grezzo === "" ? 0 : Number(grezzo);
  if (
    !Number.isInteger(totale) ||
    totale < minimo ||
    totale > MASSIMO_ATTIVITA
  ) {
    throw new ErroreValidazione(
      `Il programma deve contenere da ${minimo} a ${MASSIMO_ATTIVITA} attività.`,
    );
  }

  return Array.from({ length: totale }, (_, indice) => ({
    giorno: data(formData, `${prefisso}giorno_${indice}`),
    oraInizio: orario(formData, `${prefisso}ora_inizio_${indice}`),
    oraFine: orario(formData, `${prefisso}ora_fine_${indice}`),
    titolo: testo(formData, `${prefisso}titolo_${indice}`, 255, true)!,
    descrizione: testo(formData, `${prefisso}descrizione_${indice}`, 20_000),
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
