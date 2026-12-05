import "server-only";

import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { codiceMysql, db } from "./db";
import { SITE_URL } from "./site";

type EmailOrganizzatori = {
  id: string;
  destinatario: string;
  oggetto: string;
  corpo: string;
};

export function accodaEmailOrganizzatori(connessione: PoolConnection, email: EmailOrganizzatori) {
  return connessione.execute(
    `INSERT INTO email_organizzatori
     (id, destinatario, oggetto, corpo, prossimo_tentativo, aggiornato_il)
     VALUES (?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())`,
    [email.id, email.destinatario, email.oggetto, email.corpo],
  );
}

export function emailNuovaProposta(id: string, bozza: number, categoria: string, nome: string): EmailOrganizzatori {
  const oggetto = categoria === "Sagra" ? "Una nuova sagra è stata proposta da un organizzatore"
    : categoria === "Mercatini" ? "Un mercatino è stato proposto da un organizzatore"
      : "Un nuovo evento è stato proposto da un organizzatore";
  return {
    id: `${id}/team`,
    destinatario: process.env.EMAIL_ORGANIZZATORI_TEAM!.trim(),
    oggetto,
    corpo: `${nome}\n\nApri la bozza in revisione\n${SITE_URL}/gestione-sagre/revisione/${bozza}`,
  };
}

export function emailEsitoProposta({
  id, email, nome, categoria, approvata, motivo,
}: {
  id: string;
  email: string;
  nome: string;
  categoria: string | null;
  approvata: boolean;
  motivo?: string | null;
}): EmailOrganizzatori {
  const oggetto = approvata
    ? categoria?.toLowerCase() === "sagra" ? "La tua sagra è stata accettata"
      : categoria?.toLowerCase() === "mercatini" ? "Il tuo mercatino è stato accettato"
        : "Il tuo evento è stato accettato"
    : "La tua proposta è stata rifiutata";
  const esito = approvata
    ? `Abbiamo approvato la proposta per “${nome}”. L’evento sarà visibile nel calendario al prossimo aggiornamento.\n\n${SITE_URL}/sagre/abruzzo`
    : `Abbiamo esaminato la proposta per “${nome}” e abbiamo deciso di rifiutarla.${motivo ? `\n\nMotivo della decisione\n${motivo}` : ""}`;
  return { id: `${id}/esito`, destinatario: email, oggetto, corpo: `Ciao,\n\n${esito}\n\nGrazie per averci fatto conoscere il tuo evento.\nLa redazione di Sagramanije` };
}

type EmailInCoda = EmailOrganizzatori & RowDataPacket & {
  tentativi: number;
  invio_incerto: number;
};

type EsitoInvio = {
  stato: "inviata" | "in_attesa" | "da_verificare";
  ritardo: number;
  incerto: boolean;
};

async function invia(email: EmailOrganizzatori, mittente: string, chiave: string): Promise<EsitoInvio> {
  try {
    const risposta = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${chiave}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `organizzatori/${email.id}`,
      },
      body: JSON.stringify({
        from: mittente,
        to: [email.destinatario],
        reply_to: "sagramanije@gmail.com",
        subject: email.oggetto,
        text: email.corpo,
      }),
      signal: AbortSignal.timeout(5_000),
    });
    if (risposta.ok) return { stato: "inviata", ritardo: 0, incerto: false };

    const dettaglio = await risposta.json().catch(() => null);
    if (risposta.status === 429) {
      const ritardo = dettaglio?.name === "daily_quota_exceeded" ? 3_600
        : dettaglio?.name === "monthly_quota_exceeded" ? 86_400 : 900;
      return { stato: "in_attesa", ritardo, incerto: false };
    }
    if (risposta.status >= 500 || dettaglio?.name === "concurrent_idempotent_requests") {
      return { stato: "in_attesa", ritardo: 900, incerto: true };
    }
    return { stato: "da_verificare", ritardo: 0, incerto: false };
  } catch {
    return { stato: "in_attesa", ritardo: 900, incerto: true };
  }
}

async function consegnaEmail(id: string, mittente: string, chiave: string): Promise<void> {
  const [[email]] = await db().execute<EmailInCoda[]>(
    `SELECT id, destinatario, oggetto, corpo, tentativi,
            primo_tentativo_incerto IS NOT NULL AS invio_incerto
     FROM email_organizzatori
     WHERE id = ? AND stato = 'in_attesa' AND prossimo_tentativo <= UTC_TIMESTAMP()`,
    [id],
  );
  if (!email) return;

  // Prenota il tentativo prima della chiamata esterna. Un processo interrotto
  // lascia la riga riprendibile e conserva la finestra di idempotenza Resend.
  const [presa] = await db().execute<ResultSetHeader>(
    `UPDATE email_organizzatori
     SET tentativi = tentativi + 1, aggiornato_il = UTC_TIMESTAMP(),
         prossimo_tentativo = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 2 MINUTE),
         primo_tentativo_incerto = COALESCE(primo_tentativo_incerto, UTC_TIMESTAMP())
     WHERE id = ? AND stato = 'in_attesa' AND tentativi = ?
       AND prossimo_tentativo <= UTC_TIMESTAMP()
       AND (primo_tentativo_incerto IS NULL
            OR primo_tentativo_incerto > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 23 HOUR))`,
    [id, email.tentativi],
  );
  if (!presa.affectedRows) return;

  const esito = await invia(email, mittente, chiave);
  await db().execute(
    `UPDATE email_organizzatori
     SET stato = ?, prossimo_tentativo = DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? SECOND),
         aggiornato_il = UTC_TIMESTAMP(),
         primo_tentativo_incerto = IF(?, primo_tentativo_incerto, NULL)
     WHERE id = ? AND stato = 'in_attesa' AND tentativi = ?`,
    [esito.stato, esito.ritardo, esito.incerto || Boolean(email.invio_incerto), id, email.tentativi + 1],
  );
}

export async function inviaEmailOrganizzatori(id: string): Promise<void> {
  const mittente = process.env.EMAIL_ORGANIZZATORI_DA?.trim();
  const chiave = process.env.RESEND_API_KEY?.trim();
  if (!mittente || !chiave) return;
  try {
    await consegnaEmail(id, mittente, chiave);
  } catch {
    console.error("Email organizzatori da riprendere", id);
  }
}

export async function smaltisciEmailOrganizzatori(): Promise<number> {
  const mittente = process.env.EMAIL_ORGANIZZATORI_DA?.trim();
  const chiave = process.env.RESEND_API_KEY?.trim();
  if (!mittente || !chiave) throw new Error("Resend non configurato");

  await db().execute(
    `UPDATE email_organizzatori SET stato = 'da_verificare', aggiornato_il = UTC_TIMESTAMP()
     WHERE stato = 'in_attesa' AND primo_tentativo_incerto <= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 23 HOUR)`,
  );
  const [righe] = await db().query<(RowDataPacket & { id: string })[]>(
    `SELECT id FROM email_organizzatori
     WHERE stato = 'in_attesa' AND prossimo_tentativo <= UTC_TIMESTAMP()
     ORDER BY prossimo_tentativo, id LIMIT 24`,
  );
  for (const { id } of righe) {
    await consegnaEmail(id, mittente, chiave);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  await db().execute("DELETE FROM limiti_organizzatori WHERE scade_il < UTC_TIMESTAMP() LIMIT 2000");
  await db().execute(
    `DELETE FROM email_organizzatori WHERE stato = 'inviata'
     AND aggiornato_il < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY) LIMIT 500`,
  );
  await db().execute(
    "DELETE FROM proposte_organizzatori WHERE decisa_il < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY) LIMIT 500",
  );
  return righe.length;
}

export async function statoEmailOrganizzatori(): Promise<{
  inviate: number; inAttesa: number; daVerificare: number;
} | null> {
  try {
    const [righe] = await db().query<(RowDataPacket & { stato: string; totale: number })[]>(
      "SELECT stato, COUNT(*) AS totale FROM email_organizzatori GROUP BY stato",
    );
    const perStato = new Map(righe.map((riga) => [riga.stato, riga.totale]));
    return {
      inviate: perStato.get("inviata") ?? 0,
      inAttesa: perStato.get("in_attesa") ?? 0,
      daVerificare: perStato.get("da_verificare") ?? 0,
    };
  } catch (errore) {
    if (codiceMysql(errore, "ER_NO_SUCH_TABLE")) return null;
    throw errore;
  }
}
