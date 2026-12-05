"use server";

import { randomBytes } from "node:crypto";
import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { sessioneAdminValida } from "../../../lib/admin-auth";
import { categoriaStandard, formatCategoria } from "../../../lib/categorie-eventi";
import { conConnessioneDb } from "../../../lib/db";
import { inviaEmailOrganizzatori } from "../../../lib/email-organizzatori";
import {
  caricaLocandina,
  eliminaLocandinaDaMinio,
  type DestinazioneLocandina,
} from "../../../lib/locandina-storage";
import type { FornitoreProgramma } from "../../../lib/programma-ai";
import {
  estraiProgrammaDaFonti,
  estraiProgrammaDaModulo,
  type RisultatoProgrammaFonti,
} from "../../../lib/programma-fonti";
import {
  leggiVociProgramma,
  parametriInsertAttivita,
  verificaPeriodoVoci,
} from "../../../lib/programma-voci";
import { estraiImmagineDaLinkSocial } from "../../../lib/social-image-extractor";
import {
  leggiContattoProposta,
  leggiLocandinaProposta,
  registraEsitoProposta,
} from "../../../lib/proposte-organizzatori";
import {
  coordinata,
  dataIso,
  ErroreValidazione,
  ora,
  testo,
  url,
} from "../../../lib/validazione-sagra";

export type StatoAzione = {
  esito: "idle" | "errore" | "successo";
  messaggio: string;
};

/** Prefisso dei campi del programma nel form di revisione. */
const PREFISSO_PROGRAMMA = "att_";

async function bloccaBozza(connessione: PoolConnection, id: number) {
  const [[bozza]] = await connessione.execute<(RowDataPacket & {
    locandina: string | null;
    nome_sagra: string;
    category: string | null;
  })[]>(
    "SELECT locandina, nome_sagra, category FROM sagre_pre_prod WHERE id = ? FOR UPDATE",
    [id],
  );
  if (!bozza) throw new ErroreValidazione("La bozza è già stata elaborata. Aggiorna la lista di revisione.");
  return bozza;
}

/**
 * Convalida una bozza: inserisce i dati (validati) in sagre, l'eventuale
 * programma in attivita e rimuove la riga corrispondente da sagre_pre_prod,
 * nella stessa transazione — se un'operazione fallisce non deve restare né
 * duplicata né persa.
 */
export async function convalidaSagra(
  _stato: StatoAzione,
  formData: FormData,
): Promise<StatoAzione> {
  if (!(await sessioneAdminValida())) {
    return {
      esito: "errore",
      messaggio: "La sessione è scaduta. Ricarica la pagina ed effettua l’accesso.",
    };
  }

  const preProdId = Number(formData.get("pre_prod_id"));
  if (!Number.isInteger(preProdId) || preProdId <= 0) {
    return { esito: "errore", messaggio: "Bozza non valida." };
  }

  try {
    const nomeSagra = testo(formData, "nome_sagra", 255, true);
    const citta = testo(formData, "citta", 150, true);
    const dataInizio = dataIso(formData, "data_inizio");
    const dataFine = dataIso(formData, "data_fine");
    if (dataInizio && dataFine && dataFine < dataInizio) {
      throw new ErroreValidazione(
        "La data di fine non può precedere quella di inizio.",
      );
    }

    const voci = leggiVociProgramma(formData, {
      prefisso: PREFISSO_PROGRAMMA,
      minimo: 0,
    });
    verificaPeriodoVoci(voci, dataInizio, dataFine);

    const provincia = testo(formData, "provincia", 100);
    if (provincia && !["AQ", "CH", "PE", "TE"].includes(provincia)) {
      throw new ErroreValidazione("La provincia selezionata non è valida.");
    }

    const categoriaRicevuta = formData.get("category");
    const selezione = (typeof categoriaRicevuta === "string" && categoriaRicevuta.trim()) || "Sagra";
    const categoriaPredefinita = categoriaStandard(selezione);

    const locandina = url(formData, "locandina", true);
    const lat = coordinata(formData, "lat", -90, 90);
    const leng = coordinata(formData, "leng", -180, 180);
    const linkUfficiale = url(formData, "link_pagina_ufficiale", false);
    const descrizione = testo(formData, "descrizione", 20_000);
    const orario = ora(formData);

    const notifica = await conConnessioneDb(async (connessione) => {
      await connessione.beginTransaction();
      let locandinaPubblicata: string | null = null;
      let commitIniziato = false;
      try {
        const bozza = await bloccaBozza(connessione, preProdId);
        const categoriaBozza = formatCategoria(bozza.category ?? "");
        const categoria = categoriaPredefinita ?? (selezione === categoriaBozza ? categoriaBozza : null);
        if (!categoria) {
          throw new ErroreValidazione("La categoria selezionata non è valida.");
        }
        const proposta = await leggiContattoProposta(preProdId, connessione);
        if (proposta?.ha_locandina && !locandina && formData.get("ignora_locandina_proposta") !== "on") {
          const foto = await leggiLocandinaProposta(preProdId, connessione);
          if (foto) {
            try {
              locandinaPubblicata = await caricaLocandina(foto, "image/webp", "minio");
            } catch {
              console.error("Caricamento locandina proposta fallito", preProdId);
              throw new ErroreValidazione("Caricamento della locandina fallito. Riprova oppure escludila prima di approvare.");
            }
          }
        }
        const [inserimento] = await connessione.execute<ResultSetHeader>(
          `INSERT INTO sagre (
            event_key, nome_sagra, data_inizio, data_fine, citta, provincia,
            lat, leng, locandina, link_pagina_ufficiale, category, descrizione,
            ora_inizio, regione
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            randomBytes(32).toString("hex"), nomeSagra, dataInizio, dataFine,
            citta, provincia, lat, leng, locandinaPubblicata ?? locandina,
            linkUfficiale, categoria, descrizione, orario, "Abruzzo",
          ],
        );

        if (voci.length > 0) {
          const { placeholders, valori: valoriAttivita } =
            parametriInsertAttivita(inserimento.insertId, voci);
          await connessione.execute<ResultSetHeader>(
            `INSERT INTO attivita (
              id_sagra, giorno, ora_inizio, ora_fine, titolo, descrizione
            ) VALUES ${placeholders}`,
            valoriAttivita,
          );
        }

        const [eliminazione] = await connessione.execute<ResultSetHeader>(
          "DELETE FROM sagre_pre_prod WHERE id = ?",
          [preProdId],
        );
        if (eliminazione.affectedRows === 0) {
          throw new Error(
            "La bozza risulta già rimossa: forse convalidata da un'altra sessione.",
          );
        }

        const idNotifica = proposta
          ? await registraEsitoProposta(connessione, proposta, nomeSagra!, categoria, true)
          : null;
        commitIniziato = true;
        await connessione.commit();
        return idNotifica;
      } catch (errore) {
        await connessione.rollback();
        // Dopo un errore di rete sul commit il file potrebbe essere già
        // referenziato dall'evento pubblicato. In quel caso si conserva.
        if (locandinaPubblicata && !commitIniziato) {
          const daEliminare = locandinaPubblicata;
          after(() => eliminaLocandinaDaMinio(daEliminare));
        }
        throw errore;
      }
    });
    if (notifica) after(() => inviaEmailOrganizzatori(notifica));
  } catch (errore) {
    if (errore instanceof ErroreValidazione) {
      return { esito: "errore", messaggio: errore.message };
    }
    console.error("Convalida sagra fallita", errore);
    return {
      esito: "errore",
      messaggio:
        "Il database non ha accettato la convalida. Riprova o controlla i log.",
    };
  }

  redirect("/gestione-sagre/revisione");
}

/** Elimina una bozza da sagre_pre_prod senza trasferirla in sagre. */
export async function eliminaBozza(
  _stato: StatoAzione,
  formData: FormData,
): Promise<StatoAzione> {
  return chiudiBozza(formData, false);
}

export async function rifiutaProposta(
  _stato: StatoAzione,
  formData: FormData,
): Promise<StatoAzione> {
  return chiudiBozza(formData, true);
}

async function chiudiBozza(formData: FormData, rifiuto: boolean): Promise<StatoAzione> {
  if (!(await sessioneAdminValida())) {
    return {
      esito: "errore",
      messaggio: "La sessione è scaduta. Ricarica la pagina ed effettua l’accesso.",
    };
  }

  const preProdId = Number(formData.get("pre_prod_id"));
  if (!Number.isInteger(preProdId) || preProdId <= 0) {
    return { esito: "errore", messaggio: "Bozza non valida." };
  }

  try {
    const motivo = rifiuto ? testo(formData, "motivazione", 500) : null;
    const { locandinaDaEliminare, notifica } = await conConnessioneDb(async (connessione) => {
      await connessione.beginTransaction();
      try {
        const bozza = await bloccaBozza(connessione, preProdId);
        const proposta = await leggiContattoProposta(preProdId, connessione);
        if (Boolean(proposta) !== rifiuto) {
          throw new ErroreValidazione("L’azione selezionata non è disponibile per questa bozza.");
        }
        const notifica = proposta
          ? await registraEsitoProposta(connessione, proposta, bozza.nome_sagra, bozza.category, false, motivo)
          : null;
        await connessione.execute("DELETE FROM sagre_pre_prod WHERE id = ?", [preProdId]);
        await connessione.commit();
        return { locandinaDaEliminare: bozza.locandina, notifica };
      } catch (errore) {
        await connessione.rollback();
        throw errore;
      }
    });

    if (notifica) after(() => inviaEmailOrganizzatori(notifica));
    if (locandinaDaEliminare) {
      await eliminaLocandinaDaMinio(locandinaDaEliminare);
    }
  } catch (errore) {
    if (errore instanceof ErroreValidazione) return { esito: "errore", messaggio: errore.message };
    console.error("Eliminazione bozza fallita", errore);
    return {
      esito: "errore",
      messaggio:
        "Il database non ha accettato l'eliminazione. Riprova o controlla i log.",
    };
  }

  redirect("/gestione-sagre/revisione");
}

export type RisultatoSalvataggioSocial =
  | {
      esito: "successo";
      urlLocandina: string;
      messaggio: string;
    }
  | {
      esito: "errore";
      messaggio: string;
    };

/**
 * Estrae la foto/locandina da un post social (Facebook, Instagram, o link web),
 * la carica nello storage (MinIO o Cloudinary) e aggiorna la riga della bozza in sagre_pre_prod.
 */
export async function salvaLocandinaDaSocial({
  preProdId,
  urlSocial,
  destinazione = "minio",
}: {
  preProdId: number;
  urlSocial: string;
  destinazione?: DestinazioneLocandina;
}): Promise<RisultatoSalvataggioSocial> {
  if (!(await sessioneAdminValida())) {
    return {
      esito: "errore",
      messaggio:
        "La sessione è scaduta. Ricarica la pagina ed effettua l’accesso.",
    };
  }

  if (!Number.isInteger(preProdId) || preProdId <= 0) {
    return { esito: "errore", messaggio: "Identificativo bozza non valido." };
  }

  const link = urlSocial?.trim();
  if (!link) {
    return {
      esito: "errore",
      messaggio: "Inserisci l'URL del post social prima di estrarre la foto.",
    };
  }

  try {
    const { buffer, mimeType } = await estraiImmagineDaLinkSocial(link);

    const urlLocandina = await caricaLocandina(buffer, mimeType, destinazione);

    await conConnessioneDb(async (connessione) => {
      const [righe] = await connessione.execute<
        (RowDataPacket & { locandina: string | null })[]
      >("SELECT locandina FROM sagre_pre_prod WHERE id = ?", [preProdId]);

      const vecchiaLocandina = righe[0]?.locandina ?? null;

      const [aggiornamento] = await connessione.execute<ResultSetHeader>(
        "UPDATE sagre_pre_prod SET locandina = ?, link_pagina_ufficiale = COALESCE(NULLIF(link_pagina_ufficiale, ''), ?) WHERE id = ?",
        [urlLocandina, link, preProdId],
      );

      if (aggiornamento.affectedRows === 0) {
        throw new Error("La bozza non è stata trovata o è già stata rimossa.");
      }

      if (vecchiaLocandina && vecchiaLocandina !== urlLocandina) {
        await eliminaLocandinaDaMinio(vecchiaLocandina);
      }
    });

    return {
      esito: "successo",
      urlLocandina,
      messaggio: "Foto estratta e salvata correttamente nello storage!",
    };
  } catch (errore) {
    console.error("Estrazione foto social fallita:", errore);
    const messaggio =
      errore instanceof Error
        ? errore.message
        : "Errore imprevisto durante l'estrazione della foto.";
    return { esito: "errore", messaggio };
  }
}

export type RisultatoProgrammaBozza = RisultatoProgrammaFonti;

/** Estrae le voci da rivedere nel form prima della convalida. */
export async function estraiProgrammaBozza({
  urlLocandina,
  urlPost,
  dataInizio,
  dataFine,
  nomeSagra,
  fonti,
  fornitore = "gemini",
}: {
  urlLocandina: string;
  urlPost: string;
  dataInizio: string | null;
  dataFine: string | null;
  nomeSagra: string;
  fonti?: FormData;
  fornitore?: FornitoreProgramma;
}): Promise<RisultatoProgrammaBozza> {
  if (!(await sessioneAdminValida())) {
    return {
      esito: "errore",
      messaggio:
        "La sessione è scaduta. Ricarica la pagina ed effettua l’accesso.",
    };
  }
  try {
    if (fonti !== undefined) {
      const nome = typeof nomeSagra === "string" ? nomeSagra.trim().slice(0, 255) : "";
      return await estraiProgrammaDaModulo(fonti, { nomeSagra: nome, dataInizio, dataFine, fornitore });
    }
    return await estraiProgrammaDaFonti({ urlLocandina, urlPost, dataInizio, dataFine, fornitore });
  } catch (errore) {
    if (errore instanceof ErroreValidazione) {
      return { esito: "errore", messaggio: errore.message };
    }
    console.error("Estrazione programma bozza fallita", errore);
    return { esito: "errore", messaggio: "Non è stato possibile analizzare le fonti del programma." };
  }
}
