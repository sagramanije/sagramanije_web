"use server";

import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { revalidatePath } from "next/cache";
import { sessioneAdminValida } from "../../../lib/admin-auth";
import { conConnessioneDb } from "../../../lib/db";
import { estraiProgrammaDaFonti } from "../../../lib/programma-fonti";
import { locandinaOriginale } from "../../../lib/sagre";
import {
  parametriInsertAttivita,
  vociEstratteDaSalvare,
} from "../../../lib/programma-voci";

export type RisultatoEstrazioneProgramma =
  | {
      esito: "successo";
      salvate: number;
      /** Voci estratte ma scartate perché senza data valida o fuori periodo. */
      scartate: number;
      /** Differenze tra locandina e post segnalate dall'AI. */
      note: string[];
      /** Problemi sulle fonti (caption non letta, locandina non scaricabile…). */
      avvisi: string[];
    }
  | {
      esito: "errore";
      messaggio: string;
      /** Attività già presenti: il client chiede conferma per sostituirle. */
      esistenti?: number;
    };

type SagraDb = RowDataPacket & {
  locandina: string | null;
  link_pagina_ufficiale: string | null;
  data_inizio: string | null;
  data_fine: string | null;
};

/**
 * Estrae il programma della sagra da locandina e post ufficiale e lo salva
 * subito in attivita. Fonti e date si leggono dal database, non dal client.
 * Se la sagra ha già un programma serve `sostituisci`: in quel caso il
 * vecchio viene cancellato nella stessa transazione dell'inserimento.
 */
export async function estraiESalvaProgramma({
  idSagra,
  sostituisci,
}: {
  idSagra: number;
  sostituisci: boolean;
}): Promise<RisultatoEstrazioneProgramma> {
  if (!(await sessioneAdminValida())) {
    return {
      esito: "errore",
      messaggio:
        "La sessione è scaduta. Ricarica la pagina ed effettua l’accesso.",
    };
  }
  if (!Number.isInteger(idSagra) || idSagra <= 0) {
    return { esito: "errore", messaggio: "La sagra selezionata non è valida." };
  }

  try {
    const { sagra, esistenti } = await conConnessioneDb(async (connessione) => {
      const [sagre] = await connessione.execute<SagraDb[]>(
        `SELECT
          locandina,
          link_pagina_ufficiale,
          DATE_FORMAT(data_inizio, '%Y-%m-%d') AS data_inizio,
          DATE_FORMAT(data_fine, '%Y-%m-%d') AS data_fine
        FROM sagre
        WHERE id = ?
        LIMIT 1`,
        [idSagra],
      );
      const [conteggio] = await connessione.execute<
        (RowDataPacket & { totale: number })[]
      >("SELECT COUNT(*) AS totale FROM attivita WHERE id_sagra = ?", [idSagra]);
      return { sagra: sagre[0], esistenti: Number(conteggio[0]?.totale ?? 0) };
    });

    if (!sagra) {
      return { esito: "errore", messaggio: "La sagra non esiste più." };
    }
    if (esistenti > 0 && !sostituisci) {
      return {
        esito: "errore",
        messaggio: `La sagra ha già ${esistenti} attività.`,
        esistenti,
      };
    }

    const estrazione = await estraiProgrammaDaFonti({
      // Le locandine di sagr.it passano dal loro /_next/image: serve l'originale.
      urlLocandina: locandinaOriginale(sagra),
      urlPost: sagra.link_pagina_ufficiale,
      dataInizio: sagra.data_inizio,
      dataFine: sagra.data_fine,
    });
    if (estrazione.esito === "errore") return estrazione;

    const { valide, scartate } = vociEstratteDaSalvare(
      estrazione.programma,
      sagra.data_inizio,
      sagra.data_fine,
    );
    if (valide.length === 0) {
      return {
        esito: "errore",
        messaggio:
          estrazione.programma.length === 0
            ? "Nelle fonti non è stato trovato nessun programma. Nulla è stato modificato."
            : `Le ${estrazione.programma.length} attività trovate non hanno date valide nel periodo della sagra. Nulla è stato modificato.`,
      };
    }

    await conConnessioneDb(async (connessione) => {
      await connessione.beginTransaction();
      try {
        if (sostituisci) {
          await connessione.execute<ResultSetHeader>(
            "DELETE FROM attivita WHERE id_sagra = ?",
            [idSagra],
          );
        }
        const { placeholders, valori } = parametriInsertAttivita(idSagra, valide);
        await connessione.execute<ResultSetHeader>(
          `INSERT INTO attivita (
            id_sagra, giorno, ora_inizio, ora_fine, titolo, descrizione
          ) VALUES ${placeholders}`,
          valori,
        );
        await connessione.commit();
      } catch (errore) {
        await connessione.rollback();
        throw errore;
      }
    });

    revalidatePath("/sagra/[slug]", "page");
    return {
      esito: "successo",
      salvate: valide.length,
      scartate,
      note: estrazione.note,
      avvisi: estrazione.avvisi,
    };
  } catch (errore) {
    console.error("Estrazione e salvataggio programma falliti", errore);
    return {
      esito: "errore",
      messaggio:
        "Il database non ha accettato il programma. Riprova o controlla i log.",
    };
  }
}
