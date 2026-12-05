import "server-only";

import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import sharp from "sharp";
import { codiceMysql, conConnessioneDb, db } from "./db";
import { accodaEmailOrganizzatori, emailEsitoProposta, emailNuovaProposta } from "./email-organizzatori";
import {
  CATEGORIE_ORGANIZZATORI, MAX_ATTIVITA_ORGANIZZATORI, MAX_DESCRIZIONE_ATTIVITA_ORGANIZZATORI,
  MAX_LOCANDINA_ORGANIZZATORI, PREFISSO_PROGRAMMA_ORGANIZZATORI, posizioneInAbruzzo,
} from "./organizzatori";
import { leggiVociProgramma, verificaPeriodoVoci, type VoceProgramma } from "./programma-voci";
import { ErroreProposta, improntaOrganizzatori, limitaOrganizzatori } from "./sicurezza-organizzatori";
import { coordinata, dataIso, ErroreValidazione, ora, url } from "./validazione-sagra";

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const EMAIL = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i;

function campo(dati: FormData, chiave: string, etichetta: string, massimo: number): string {
  const valore = dati.get(chiave);
  if (typeof valore !== "string" || !valore.trim() || valore.trim().length > massimo) {
    throw new ErroreProposta(400, `Controlla il campo “${etichetta}”.`);
  }
  return valore.trim();
}

export function leggiLuogo(dati: FormData) {
  const comune = campo(dati, "citta", "Comune", 100);
  const provincia = campo(dati, "provincia", "Provincia", 2);
  if (!["AQ", "CH", "PE", "TE"].includes(provincia)) {
    throw new ErroreProposta(400, "Seleziona una provincia abruzzese.");
  }
  return {
    comune,
    provincia,
    indirizzo: campo(dati, "indirizzo", "Indirizzo o luogo", 255),
  };
}

export function leggiProposta(dati: FormData) {
  const id = campo(dati, "invio_id", "Invio", 36).toLowerCase();
  if (!UUID.test(id)) throw new ErroreProposta(400, "Ricarica la pagina per iniziare una nuova proposta.");

  const nome = campo(dati, "nome_sagra", "Nome dell’evento", 255);
  const organizzatore = campo(dati, "organizzatore", "Nome dell’organizzazione", 150);
  const email = campo(dati, "email", "Email", 254);
  if (!EMAIL.test(email) || email.split("@")[0].length > 64 || email.includes("..")) {
    throw new ErroreProposta(400, "Inserisci un indirizzo email valido.");
  }
  const categoria = CATEGORIE_ORGANIZZATORI.find((valore) => valore === dati.get("category"));
  if (!categoria) throw new ErroreProposta(400, "Scegli una categoria per l’evento.");

  const { comune, provincia, indirizzo } = leggiLuogo(dati);
  const inizio = dataIso(dati, "data_inizio");
  const fine = dataIso(dati, "data_fine");
  if (!inizio || inizio < "1000-01-01" || (fine && fine < inizio)) {
    throw new ErroreProposta(400, "Controlla le date. La data di fine deve coincidere con quella di inizio o essere successiva.");
  }
  const lat = coordinata(dati, "lat", -90, 90);
  const lon = coordinata(dati, "leng", -180, 180);
  if ((lat === null) !== (lon === null) || (lat && lon && !posizioneInAbruzzo({ lat: Number(lat), lon: Number(lon) }))) {
    throw new ErroreProposta(400, "Controlla il segnaposto sulla mappa.");
  }

  const link = url(dati, "link_pagina_ufficiale", false);
  if (link && (link.length > 500 || new URL(link).username || new URL(link).password)) {
    throw new ErroreProposta(400, "Controlla il link alla pagina ufficiale.");
  }
  const grezza = dati.get("descrizione");
  const descrizione = typeof grezza === "string" ? grezza.trim() : "";
  if (descrizione.length > 5_000) throw new ErroreProposta(400, "La descrizione può contenere fino a 5.000 caratteri.");
  const programma = leggiVociProgramma(dati, {
    prefisso: PREFISSO_PROGRAMMA_ORGANIZZATORI,
    minimo: 0,
    massimo: MAX_ATTIVITA_ORGANIZZATORI,
    maxDescrizione: MAX_DESCRIZIONE_ATTIVITA_ORGANIZZATORI,
  });
  verificaPeriodoVoci(programma, inizio, fine);

  const impronta = improntaOrganizzatori(JSON.stringify([
    "evento", email.toLowerCase(), nome.normalize("NFKC").toLowerCase().replace(/\s+/g, " "),
    comune.normalize("NFKC").toLowerCase().replace(/\s+/g, " "), provincia, inizio,
  ]));
  return {
    id, impronta, nome, organizzatore, email, categoria, comune, provincia, indirizzo,
    inizio, fine: fine ?? inizio, lat, lon, link, descrizione: descrizione || null, orario: ora(dati), programma,
  };
}

async function preparaFoto(file: FormDataEntryValue | null): Promise<Buffer | null> {
  if (file === null || (file instanceof File && file.size === 0 && !file.name)) return null;
  if (!(file instanceof File) || !file.size || file.size > MAX_LOCANDINA_ORGANIZZATORI) {
    throw new ErroreProposta(400, "Scegli una locandina JPEG, PNG o WebP fino a 3 MB.");
  }
  try {
    const immagine = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 32_000_000, failOn: "warning" });
    const dati = await immagine.metadata();
    if (!["jpeg", "png", "webp"].includes(dati.format) || (dati.pages ?? 1) !== 1) throw new Error();
    const webp = await immagine.autoOrient().resize({
      width: 1600, height: 1600, fit: "inside", withoutEnlargement: true,
    }).webp({ quality: 80 }).toBuffer();
    if (webp.length > 1_500_000) throw new Error();
    return webp;
  } catch {
    throw new ErroreProposta(400, "La locandina non si apre o è troppo grande. Prova con una foto JPEG, PNG o WebP.");
  }
}

async function propostaGiaRicevuta({ id, impronta }: ReturnType<typeof leggiProposta>): Promise<boolean> {
  const [[riga]] = await db().execute<RowDataPacket[]>(
    "SELECT 1 FROM proposte_organizzatori WHERE id = ? OR impronta = ? LIMIT 1",
    [id, impronta],
  );
  return Boolean(riga);
}

export async function salvaPropostaOrganizzatori(
  proposta: ReturnType<typeof leggiProposta>,
  file: FormDataEntryValue | null,
): Promise<string | null> {
  if (await propostaGiaRicevuta(proposta)) return null;
  await limitaOrganizzatori("invio-email", proposta.email.toLowerCase(), 5, 86_400);
  const foto = await preparaFoto(file);
  const { id, impronta, nome, organizzatore, email, categoria, comune, provincia,
    indirizzo, inizio, fine, lat, lon, link, descrizione, orario, programma } = proposta;

  try {
    return await conConnessioneDb(async (connessione) => {
      await connessione.beginTransaction();
      try {
        // La chiave univoca precede l'inserimento della bozza, così due invii
        // concorrenti non creano due righe in pre-prod né due avvisi.
        await connessione.execute(
          `INSERT INTO proposte_organizzatori (id, impronta, organizzatore, email, indirizzo, locandina, programma)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [id, impronta, organizzatore, email, indirizzo, foto, programma.length ? JSON.stringify(programma) : null],
        );
        const [bozza] = await connessione.execute<ResultSetHeader>(
          `INSERT INTO sagre_pre_prod (nome_sagra, data_inizio, data_fine, citta, provincia,
              lat, leng, link_pagina_ufficiale, category, descrizione, ora_inizio, regione)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Abruzzo')`,
          [nome, inizio, fine, comune, provincia, lat, lon, link, categoria, descrizione, orario],
        );
        await connessione.execute(
          "UPDATE proposte_organizzatori SET pre_prod_id = ? WHERE id = ?",
          [bozza.insertId, id],
        );
        const notifica = emailNuovaProposta(id, bozza.insertId, categoria, nome);
        await accodaEmailOrganizzatori(connessione, notifica);
        await connessione.commit();
        return notifica.id;
      } catch (errore) {
        await connessione.rollback();
        throw errore;
      }
    });
  } catch (errore) {
    if (codiceMysql(errore, "ER_DUP_ENTRY") && await propostaGiaRicevuta(proposta)) return null;
    throw errore;
  }
}

export type ContattoProposta = {
  id: string;
  organizzatore: string | null;
  email: string;
  indirizzo: string | null;
  ha_locandina: number;
};

export async function leggiContattoProposta(
  preProdId: number,
  connessione?: PoolConnection,
): Promise<ContattoProposta | null> {
  try {
    const [[riga]] = await (connessione ?? db()).execute<(ContattoProposta & RowDataPacket)[]>(
      `SELECT id, organizzatore, email, indirizzo, locandina IS NOT NULL AS ha_locandina
       FROM proposte_organizzatori WHERE pre_prod_id = ? AND email IS NOT NULL AND email <> ''`,
      [preProdId],
    );
    return riga ?? null;
  } catch (errore) {
    // Durante il rollout la revisione delle bozze importate funziona anche
    // prima che sia stata eseguita la migrazione additiva.
    if (codiceMysql(errore, "ER_NO_SUCH_TABLE")) return null;
    throw errore;
  }
}

export async function leggiLocandinaProposta(
  preProdId: number,
  connessione?: PoolConnection,
): Promise<Buffer | null> {
  const [[riga]] = await (connessione ?? db()).execute<(RowDataPacket & { locandina: Buffer | null })[]>(
    "SELECT locandina FROM proposte_organizzatori WHERE pre_prod_id = ? AND email IS NOT NULL AND email <> ''",
    [preProdId],
  );
  return riga?.locandina ?? null;
}

export async function leggiProgrammaProposta(preProdId: number): Promise<VoceProgramma[]> {
  const [[riga]] = await db().execute<(RowDataPacket & { programma: VoceProgramma[] | null })[]>(
    "SELECT programma FROM proposte_organizzatori WHERE pre_prod_id = ? AND email IS NOT NULL AND email <> ''",
    [preProdId],
  );
  return Array.isArray(riga?.programma) ? riga.programma : [];
}

export async function registraEsitoProposta(
  connessione: PoolConnection,
  proposta: ContattoProposta,
  nome: string,
  categoria: string | null,
  approvata: boolean,
  motivo?: string | null,
): Promise<string> {
  const notifica = emailEsitoProposta({ id: proposta.id, email: proposta.email, nome, categoria, approvata, motivo });
  await accodaEmailOrganizzatori(connessione, notifica);
  await connessione.execute(
    `UPDATE proposte_organizzatori
     SET pre_prod_id = NULL, organizzatore = NULL, email = NULL, indirizzo = NULL,
         locandina = NULL, programma = NULL, decisa_il = UTC_TIMESTAMP()
     WHERE id = ?`,
    [proposta.id],
  );
  return notifica.id;
}

export function erroreCampiProposta(errore: unknown): unknown {
  if (errore instanceof ErroreValidazione) {
    const messaggio = errore.message
      .replace("data_inizio", "Data di inizio")
      .replace("data_fine", "Data di fine")
      .replace("della sagra", "dell’evento")
      .replace("link_pagina_ufficiale", "Link alla pagina ufficiale");
    return new ErroreProposta(400, messaggio);
  }
  return errore;
}
