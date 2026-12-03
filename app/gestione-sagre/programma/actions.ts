"use server";

import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { revalidatePath } from "next/cache";
import { sessioneAdminValida } from "../../../lib/admin-auth";
import { conConnessioneDb } from "../../../lib/db";
import { estraiProgrammaDaFonti } from "../../../lib/programma-fonti";
import {
  classificaVoci,
  parametriInsertAttivita,
  periodoVoci,
  type VoceProgramma,
} from "../../../lib/programma-voci";
import { locandinaOriginale } from "../../../lib/sagre";
import { ErroreValidazione } from "../../../lib/validazione-sagra";

const SESSIONE_SCADUTA =
  "La sessione è scaduta. Ricarica la pagina ed effettua l’accesso.";

type Periodo = { inizio: string; fine: string };

type SagraDb = RowDataPacket & {
  locandina: string | null;
  link_pagina_ufficiale: string | null;
  data_inizio: string | null;
  data_fine: string | null;
};

export type AttivitaSalvata = {
  id: number;
  giorno: string | null;
  oraInizio: string | null;
  oraFine: string | null;
  titolo: string;
  descrizione: string | null;
};

type AttivitaDb = RowDataPacket & {
  id: number;
  giorno: string | null;
  ora_inizio: string | null;
  ora_fine: string | null;
  titolo: string;
  descrizione: string | null;
};

function idValido(idSagra: number): boolean {
  return Number.isInteger(idSagra) && idSagra > 0;
}

/** Programma salvato di una sagra, in ordine cronologico. Solo lettura. */
export async function leggiProgramma(
  idSagra: number,
): Promise<
  | { esito: "successo"; attivita: AttivitaSalvata[] }
  | { esito: "errore"; messaggio: string }
> {
  if (!(await sessioneAdminValida())) {
    return { esito: "errore", messaggio: SESSIONE_SCADUTA };
  }
  if (!idValido(idSagra)) {
    return { esito: "errore", messaggio: "La sagra selezionata non è valida." };
  }

  try {
    const [righe] = await conConnessioneDb((connessione) =>
      connessione.execute<AttivitaDb[]>(
        `SELECT
          id,
          DATE_FORMAT(giorno, '%Y-%m-%d') AS giorno,
          TIME_FORMAT(ora_inizio, '%H:%i') AS ora_inizio,
          TIME_FORMAT(ora_fine, '%H:%i') AS ora_fine,
          titolo,
          descrizione
        FROM attivita
        WHERE id_sagra = ?
        ORDER BY giorno ASC, ora_inizio IS NULL, ora_inizio ASC, id ASC`,
        [idSagra],
      ),
    );
    return {
      esito: "successo",
      attivita: righe.map((riga) => ({
        id: riga.id,
        giorno: riga.giorno,
        oraInizio: riga.ora_inizio,
        oraFine: riga.ora_fine,
        titolo: riga.titolo,
        descrizione: riga.descrizione,
      })),
    };
  } catch (errore) {
    console.error("Lettura programma fallita", errore);
    return {
      esito: "errore",
      messaggio: "Non è stato possibile caricare il programma.",
    };
  }
}

export type EstrazioneSagra =
  | {
      esito: "successo";
      /** Voci salvabili (nel periodo e fuori), in ordine cronologico. */
      voci: VoceProgramma[];
      fuoriPeriodo: number;
      /** Voci senza titolo o data ricavabile, non salvabili. */
      scartate: number;
      periodoSagra: { inizio: string | null; fine: string | null };
      periodoProgramma: Periodo | null;
      /** Differenze tra locandina e post segnalate dall'AI. */
      note: string[];
      /** Problemi sulle fonti (caption non letta, locandina non scaricabile…). */
      avvisi: string[];
      immaginiPostUsate: number;
    }
  | { esito: "errore"; messaggio: string };

/**
 * Estrae il programma della sagra da locandina e post ufficiale, senza
 * salvarlo: il client decide come procedere in base al confronto con il
 * periodo registrato. Fonti e date si leggono dal database.
 */
export async function estraiProgrammaSagra(
  idSagra: number,
): Promise<EstrazioneSagra> {
  if (!(await sessioneAdminValida())) {
    return { esito: "errore", messaggio: SESSIONE_SCADUTA };
  }
  if (!idValido(idSagra)) {
    return { esito: "errore", messaggio: "La sagra selezionata non è valida." };
  }

  try {
    const [sagre] = await conConnessioneDb((connessione) =>
      connessione.execute<SagraDb[]>(
        `SELECT
          locandina,
          link_pagina_ufficiale,
          DATE_FORMAT(data_inizio, '%Y-%m-%d') AS data_inizio,
          DATE_FORMAT(data_fine, '%Y-%m-%d') AS data_fine
        FROM sagre
        WHERE id = ?
        LIMIT 1`,
        [idSagra],
      ),
    );
    const sagra = sagre[0];
    if (!sagra) {
      return { esito: "errore", messaggio: "La sagra non esiste più." };
    }

    const estrazione = await estraiProgrammaDaFonti({
      // Le locandine di sagr.it passano dal loro /_next/image: serve l'originale.
      urlLocandina: locandinaOriginale(sagra),
      urlPost: sagra.link_pagina_ufficiale,
      dataInizio: sagra.data_inizio,
      dataFine: sagra.data_fine,
    });
    if (estrazione.esito === "errore") return estrazione;

    const { nelPeriodo, fuoriPeriodo, scartate } = classificaVoci(
      estrazione.programma,
      sagra.data_inizio,
      sagra.data_fine,
    );
    const voci = [...nelPeriodo, ...fuoriPeriodo].sort(
      (a, b) =>
        a.giorno.localeCompare(b.giorno) ||
        (a.oraInizio ?? "99").localeCompare(b.oraInizio ?? "99"),
    );
    if (voci.length === 0) {
      const messaggio = estrazione.programma.length === 0
        ? "Nelle fonti non è stato trovato nessun programma."
        : `Le ${estrazione.programma.length} attività trovate non hanno una data ricavabile.`;
      return {
        esito: "errore",
        messaggio: [messaggio, ...estrazione.avvisi].join(" "),
      };
    }

    return {
      esito: "successo",
      voci,
      fuoriPeriodo: fuoriPeriodo.length,
      scartate,
      periodoSagra: { inizio: sagra.data_inizio, fine: sagra.data_fine },
      periodoProgramma: periodoVoci(voci),
      note: estrazione.note,
      avvisi: estrazione.avvisi,
      immaginiPostUsate: estrazione.immaginiPostUsate,
    };
  } catch (errore) {
    console.error("Estrazione programma fallita", errore);
    return {
      esito: "errore",
      messaggio: "Errore imprevisto durante l'estrazione. Riprova o controlla i log.",
    };
  }
}

export type RisultatoSalvataggioProgramma =
  | {
      esito: "successo";
      salvate: number;
      /** Voci non salvate perché fuori dal periodo (se non si estende). */
      escluse: number;
      /** Nuovo periodo della sagra, se è stato esteso. */
      dateAggiornate: Periodo | null;
    }
  | {
      esito: "errore";
      messaggio: string;
      /** Attività già presenti: il client chiede conferma per sostituirle. */
      esistenti?: number;
    };

/** Le voci arrivano dal client: si tengono solo i campi stringa attesi. */
function vociDalClient(valore: unknown): Partial<VoceProgramma>[] {
  if (!Array.isArray(valore)) {
    throw new ErroreValidazione("Programma non valido.");
  }
  const stringa = (v: unknown) => (typeof v === "string" ? v : undefined);
  return valore.map((voce) => {
    const v = (voce && typeof voce === "object" ? voce : {}) as Record<
      string,
      unknown
    >;
    return {
      giorno: stringa(v.giorno),
      oraInizio: stringa(v.oraInizio) ?? null,
      oraFine: stringa(v.oraFine) ?? null,
      titolo: stringa(v.titolo),
      descrizione: stringa(v.descrizione) ?? null,
    };
  });
}

/**
 * Salva in attivita le voci estratte da `estraiProgrammaSagra`.
 * - `estendiDate`: allarga data_inizio/data_fine della sagra per coprire
 *   tutto il programma e salva ogni voce;
 * - altrimenti salva solo le voci nel periodo registrato.
 * Con `sostituisci` il programma esistente viene cancellato; tutto avviene
 * in un'unica transazione.
 */
export async function salvaProgrammaSagra({
  idSagra,
  voci,
  sostituisci,
  estendiDate,
}: {
  idSagra: number;
  voci: VoceProgramma[];
  sostituisci: boolean;
  estendiDate: boolean;
}): Promise<RisultatoSalvataggioProgramma> {
  if (!(await sessioneAdminValida())) {
    return { esito: "errore", messaggio: SESSIONE_SCADUTA };
  }
  if (!idValido(idSagra)) {
    return { esito: "errore", messaggio: "La sagra selezionata non è valida." };
  }

  try {
    const vociRicevute = vociDalClient(voci);

    const esito = await conConnessioneDb(async (connessione) => {
      await connessione.beginTransaction();
      try {
        const [sagre] = await connessione.execute<SagraDb[]>(
          `SELECT
            DATE_FORMAT(data_inizio, '%Y-%m-%d') AS data_inizio,
            DATE_FORMAT(data_fine, '%Y-%m-%d') AS data_fine
          FROM sagre
          WHERE id = ?
          LIMIT 1
          FOR UPDATE`,
          [idSagra],
        );
        const sagra = sagre[0];
        if (!sagra) throw new ErroreValidazione("La sagra non esiste più.");

        const [conteggio] = await connessione.execute<
          (RowDataPacket & { totale: number })[]
        >("SELECT COUNT(*) AS totale FROM attivita WHERE id_sagra = ?", [
          idSagra,
        ]);
        const esistenti = Number(conteggio[0]?.totale ?? 0);
        if (esistenti > 0 && !sostituisci) {
          await connessione.rollback();
          return {
            esito: "errore" as const,
            messaggio: `La sagra ha già ${esistenti} attività.`,
            esistenti,
          };
        }

        let { data_inizio: dataInizio, data_fine: dataFine } = sagra;
        let dateAggiornate: Periodo | null = null;
        if (estendiDate) {
          const tutte = classificaVoci(vociRicevute, null, null).nelPeriodo;
          const periodo = periodoVoci(tutte);
          if (periodo) {
            const fineAttuale = dataFine ?? dataInizio;
            const nuovoInizio =
              dataInizio && dataInizio < periodo.inizio ? dataInizio : periodo.inizio;
            const nuovaFine =
              fineAttuale && fineAttuale > periodo.fine ? fineAttuale : periodo.fine;
            if (nuovoInizio !== dataInizio || nuovaFine !== fineAttuale) {
              await connessione.execute<ResultSetHeader>(
                "UPDATE sagre SET data_inizio = ?, data_fine = ? WHERE id = ?",
                [nuovoInizio, nuovaFine, idSagra],
              );
              dateAggiornate = { inizio: nuovoInizio, fine: nuovaFine };
            }
            dataInizio = nuovoInizio;
            dataFine = nuovaFine;
          }
        }

        const { nelPeriodo, fuoriPeriodo } = classificaVoci(
          vociRicevute,
          dataInizio,
          dataFine,
        );
        if (nelPeriodo.length === 0) {
          throw new ErroreValidazione(
            "Nessuna attività cade nel periodo della sagra. Nulla è stato modificato.",
          );
        }

        if (esistenti > 0) {
          await connessione.execute<ResultSetHeader>(
            "DELETE FROM attivita WHERE id_sagra = ?",
            [idSagra],
          );
        }
        const { placeholders, valori } = parametriInsertAttivita(
          idSagra,
          nelPeriodo,
        );
        await connessione.execute<ResultSetHeader>(
          `INSERT INTO attivita (
            id_sagra, giorno, ora_inizio, ora_fine, titolo, descrizione
          ) VALUES ${placeholders}`,
          valori,
        );
        await connessione.commit();
        return {
          esito: "successo" as const,
          salvate: nelPeriodo.length,
          escluse: fuoriPeriodo.length,
          dateAggiornate,
        };
      } catch (errore) {
        await connessione.rollback();
        throw errore;
      }
    });

    if (esito.esito === "successo") {
      revalidatePath("/sagra/[slug]", "page");
    }
    return esito;
  } catch (errore) {
    if (errore instanceof ErroreValidazione) {
      return { esito: "errore", messaggio: errore.message };
    }
    console.error("Salvataggio programma fallito", errore);
    return {
      esito: "errore",
      messaggio:
        "Il database non ha accettato il programma. Riprova o controlla i log.",
    };
  }
}
