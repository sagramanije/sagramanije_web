import "server-only";

import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import type { RowDataPacket } from "mysql2";
import { conConnessioneDb } from "./db";
import { SITE_URL } from "./site";

export class ErroreProposta extends Error {
  constructor(
    public stato: number,
    messaggio: string,
    public riprovaTra?: number,
  ) {
    super(messaggio);
  }
}

export function moduloOrganizzatoriAttivo(): boolean {
  return process.env.ORGANIZZATORI_ATTIVO === "true"
    && Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim())
    && Boolean(process.env.TURNSTILE_SECRET_KEY?.trim())
    && Boolean(process.env.ORGANIZZATORI_SECRET?.trim())
    && Boolean(process.env.EMAIL_ORGANIZZATORI_TEAM?.trim())
    && Boolean(process.env.EMAIL_ORGANIZZATORI_DA?.trim())
    && Boolean(process.env.RESEND_API_KEY?.trim());
}

export function origineOrganizzatori(richiesta: Request): URL {
  if (!moduloOrganizzatoriAttivo()) {
    throw new ErroreProposta(503, "Il modulo è temporaneamente indisponibile.");
  }

  const origine = richiesta.headers.get("origin");
  const extra = process.env.ORGANIZZATORI_ORIGINI?.split(",").map((valore) => valore.trim()) ?? [];
  if (!origine || ![SITE_URL, ...extra].includes(origine)) {
    throw new ErroreProposta(403, "Apri il modulo sul sito di Sagramanije e riprova.");
  }
  return new URL(origine);
}

export function ipOrganizzatori(richiesta: Request): string {
  // Vercel controlla questo header all'ingresso. Sul server locale le richieste
  // condividono un contatore e non possono scegliere il proprio indirizzo.
  if (process.env.VERCEL !== "1") return "locale";
  const ip = richiesta.headers.get("x-vercel-forwarded-for")?.trim() ?? "";
  if (!isIP(ip)) {
    throw new ErroreProposta(503, "La verifica della connessione è temporaneamente indisponibile.");
  }
  return ip;
}

export function improntaOrganizzatori(dati: string): Buffer {
  const segreto = process.env.ORGANIZZATORI_SECRET?.trim();
  if (!segreto) throw new Error("ORGANIZZATORI_SECRET assente");
  return createHmac("sha256", segreto).update(dati).digest();
}

export async function limitaOrganizzatori(
  ambito: string,
  valore: string,
  massimo: number,
  durataSecondi: number,
): Promise<void> {
  const ora = Date.now() / 1000;
  const finestra = Math.floor(ora / durataSecondi);
  const scadenza = (finestra + 1) * durataSecondi;
  const chiave = improntaOrganizzatori(JSON.stringify([ambito, valore]));

  const numero = await conConnessioneDb(async (connessione) => {
    await connessione.beginTransaction();
    try {
      await connessione.execute(
        `INSERT INTO limiti_organizzatori (chiave, finestra, richieste, scade_il)
         VALUES (?, ?, 1, ?) ON DUPLICATE KEY UPDATE richieste = LEAST(richieste + 1, ?)`,
        [chiave, finestra, new Date(scadenza * 1000).toISOString().slice(0, 19).replace("T", " "), massimo + 1],
      );
      const [[riga]] = await connessione.execute<(RowDataPacket & { richieste: number })[]>(
        "SELECT richieste FROM limiti_organizzatori WHERE chiave = ? AND finestra = ?",
        [chiave, finestra],
      );
      await connessione.commit();
      return riga.richieste;
    } catch (errore) {
      await connessione.rollback();
      throw errore;
    }
  });

  if (numero > massimo) {
    throw new ErroreProposta(429, "Hai fatto diversi tentativi in poco tempo. Riprova più tardi.", Math.ceil(scadenza - ora));
  }
}

export async function verificaTurnstile(token: string, origine: URL, ip: string): Promise<void> {
  try {
    const risposta = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({
        secret: process.env.TURNSTILE_SECRET_KEY!.trim(),
        response: token,
        ...(ip !== "locale" ? { remoteip: ip } : {}),
      }),
      signal: AbortSignal.timeout(5_000),
    });
    if (!risposta.ok) throw new Error("Siteverify indisponibile");
    const esito = await risposta.json();
    if (esito["error-codes"]?.includes("internal-error")) throw new Error("Siteverify indisponibile");

    // Le chiavi di prova Cloudflare restituiscono hostname e action fittizi.
    const provaLocale = process.env.NODE_ENV === "development"
      && ["localhost", "127.0.0.1"].includes(origine.hostname)
      && process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY === "1x00000000000000000000AA";
    if (
      esito.success === true
      && (provaLocale || (esito.hostname === origine.hostname && esito.action === "proposta_evento"))
    ) return;
  } catch {
    throw new ErroreProposta(503, "La verifica di sicurezza è temporaneamente indisponibile. Riprova.");
  }

  throw new ErroreProposta(400, "La verifica di sicurezza è scaduta o non è valida. Riprova.");
}

export async function leggiCorpoLimitato(richiesta: Request, massimo: number): Promise<ArrayBuffer> {
  const lunghezza = Number(richiesta.headers.get("content-length"));
  if (lunghezza > massimo) throw new ErroreProposta(413, "I dati inviati superano la dimensione consentita.");
  if (!richiesta.body) throw new ErroreProposta(400, "Mancano i dati della richiesta.");

  const lettore = richiesta.body.getReader();
  const blocchi: Uint8Array[] = [];
  let totale = 0;
  try {
    for (;;) {
      const { done, value } = await lettore.read();
      if (done) break;
      totale += value.byteLength;
      if (totale > massimo) {
        await lettore.cancel().catch(() => undefined);
        throw new ErroreProposta(413, "I dati inviati superano la dimensione consentita.");
      }
      blocchi.push(value);
    }
  } finally {
    lettore.releaseLock();
  }
  const corpo = new Uint8Array(totale);
  let inizio = 0;
  for (const blocco of blocchi) {
    corpo.set(blocco, inizio);
    inizio += blocco.byteLength;
  }
  return corpo.buffer;
}

export function rispostaErroreOrganizzatori(errore: unknown): Response {
  if (errore instanceof ErroreProposta) {
    return Response.json({ errore: errore.message }, {
      status: errore.stato,
      headers: errore.riprovaTra ? { "Retry-After": String(errore.riprovaTra) } : undefined,
    });
  }
  // Nessun dato del form, indirizzo IP o messaggio SQL nei log.
  const codice = typeof errore === "object" && errore && "code" in errore ? errore.code : "errore";
  console.error("Richiesta organizzatori fallita", codice);
  return Response.json({ errore: "Il servizio è temporaneamente indisponibile. Riprova tra poco." }, { status: 503 });
}
