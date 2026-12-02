"use server";

import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { revalidatePath } from "next/cache";
import { sessioneAdminValida } from "../../../lib/admin-auth";
import { conConnessioneDb } from "../../../lib/db";
import { mimeTypeGemini } from "../../../lib/gemini";
import {
  estraiProgrammaDaLocandina,
  type RisultatoAnalisiProgramma,
} from "../../../lib/programma-ai";
import {
  leggiVociProgramma,
  parametriInsertAttivita,
  verificaPeriodoVoci,
} from "../../../lib/programma-voci";
import { ErroreValidazione } from "../../../lib/validazione-sagra";

export type StatoProgramma = {
  esito: "idle" | "errore" | "successo";
  messaggio: string;
  salvataggio?: number;
};

export type AttivitaProgrammaAdmin = {
  id: number;
  giorno: string | null;
  oraInizio: string | null;
  oraFine: string | null;
  titolo: string;
  descrizione: string | null;
};

export type ProgrammaAdmin = {
  attivita: AttivitaProgrammaAdmin[];
  errore?: string;
};

type SagraDb = RowDataPacket & {
  data_inizio: string | null;
  data_fine: string | null;
};

type AttivitaDb = RowDataPacket & {
  id: number;
  giorno: string | null;
  ora_inizio: string | null;
  ora_fine: string | null;
  titolo: string;
  descrizione: string | null;
};

function interoPositivo(formData: FormData, nome: string): number {
  const valore = Number(formData.get(nome));
  if (!Number.isInteger(valore) || valore <= 0) {
    throw new ErroreValidazione("Seleziona una sagra valida.");
  }
  return valore;
}

export async function caricaProgramma(
  idSagra: number,
): Promise<ProgrammaAdmin> {
  if (!(await sessioneAdminValida())) {
    return {
      attivita: [],
      errore: "La sessione è scaduta. Ricarica la pagina ed effettua l’accesso.",
    };
  }
  if (!Number.isInteger(idSagra) || idSagra <= 0) {
    return { attivita: [], errore: "La sagra selezionata non è valida." };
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
        ORDER BY giorno ASC, ora_inizio ASC, id ASC`,
        [idSagra],
      ),
    );

    return {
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
      attivita: [],
      errore: "Non è stato possibile caricare il programma già inserito.",
    };
  }
}

export async function salvaProgramma(
  _stato: StatoProgramma,
  formData: FormData,
): Promise<StatoProgramma> {
  if (!(await sessioneAdminValida())) {
    return {
      esito: "errore",
      messaggio:
        "La sessione è scaduta. Ricarica la pagina ed effettua l’accesso.",
    };
  }

  try {
    const idSagra = interoPositivo(formData, "id_sagra");
    const voci = leggiVociProgramma(formData);

    await conConnessioneDb(async (connessione) => {
      await connessione.beginTransaction();
      try {
        const [sagre] = await connessione.execute<SagraDb[]>(
          `SELECT
            DATE_FORMAT(data_inizio, '%Y-%m-%d') AS data_inizio,
            DATE_FORMAT(data_fine, '%Y-%m-%d') AS data_fine
          FROM sagre
          WHERE id = ?
          LIMIT 1
          FOR SHARE`,
          [idSagra],
        );
        const sagra = sagre[0];
        if (!sagra) {
          throw new ErroreValidazione("La sagra selezionata non esiste più.");
        }

        verificaPeriodoVoci(voci, sagra.data_inizio, sagra.data_fine);

        const { placeholders, valori } = parametriInsertAttivita(idSagra, voci);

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
      messaggio: `${voci.length} ${
        voci.length === 1 ? "attività salvata" : "attività salvate"
      } correttamente.`,
      salvataggio: Date.now(),
    };
  } catch (errore) {
    if (errore instanceof ErroreValidazione) {
      return { esito: "errore", messaggio: errore.message };
    }
    console.error("Inserimento programma fallito", errore);
    return {
      esito: "errore",
      messaggio:
        "Il database non ha accettato il programma. Riprova o controlla i log.",
    };
  }
}

export async function analizzaLocandina(
  formData: FormData,
): Promise<RisultatoAnalisiProgramma> {
  if (!(await sessioneAdminValida())) {
    return {
      esito: "errore",
      messaggio: "La sessione è scaduta. Ricarica la pagina ed effettua l’accesso.",
    };
  }

  const file = formData.get("locandina") as File | null;
  if (!file) {
    return { esito: "errore", messaggio: "Nessun file caricato." };
  }
  const mimeType = mimeTypeGemini(file);
  if (!mimeType) {
    return {
      esito: "errore",
      messaggio: "Formato non supportato. Usa PDF, PNG, JPEG, WebP, HEIC o HEIF.",
    };
  }

  const campo = (nome: string) => {
    const valore = formData.get(nome);
    return typeof valore === "string" && valore.trim() ? valore.trim() : null;
  };

  return estraiProgrammaDaLocandina({
    buffer: Buffer.from(await file.arrayBuffer()),
    mimeType,
    dataInizio: campo("data_inizio_sagra"),
    dataFine: campo("data_fine_sagra"),
  });
}
