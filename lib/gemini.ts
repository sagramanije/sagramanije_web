import "server-only";
import { setTimeout as attesa } from "node:timers/promises";
import {
  ApiError,
  ThinkingLevel,
  type GenerateContentParameters,
  type GenerateContentResponse,
  type GoogleGenAI,
} from "@google/genai";

export const MODELLI_GEMINI = [
  "gemini-4-hydrogen",
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash-lite",
] as const;
export type ModelloGemini = (typeof MODELLI_GEMINI)[number];
const ATTESA_BASE_MS = 800;
const MIME_SUPPORTATI = new Set([
  "application/pdf",
  "image/heic",
  "image/heif",
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const MIME_PER_ESTENSIONE: Record<string, string> = {
  heic: "image/heic",
  heif: "image/heif",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  pdf: "application/pdf",
  png: "image/png",
  webp: "image/webp",
};

export function mimeTypeGemini(file: { name: string; type: string }): string | null {
  const dichiarato = file.type.toLowerCase().split(";", 1)[0].trim();
  const normalizzato = dichiarato === "image/jpg" ? "image/jpeg" : dichiarato;
  if (MIME_SUPPORTATI.has(normalizzato)) return normalizzato;

  const estensione = file.name.toLowerCase().split(".").pop() ?? "";
  return MIME_PER_ESTENSIONE[estensione] ?? null;
}

function statoErroreGemini(errore: unknown): number | undefined {
  if (errore instanceof ApiError) return errore.status;

  const messaggio = errore instanceof Error ? errore.message : String(errore);
  if (/\b429\b|quota|resource_exhausted/i.test(messaggio)) return 429;
  if (/\b503\b|overloaded|high demand/i.test(messaggio)) return 503;
}

export async function conFallbackGemini<T>(
  chiamata: (modello: ModelloGemini) => Promise<T>,
  {
    modelloIniziale = MODELLI_GEMINI[0],
    segnale,
  }: { modelloIniziale?: ModelloGemini; segnale?: AbortSignal } = {},
): Promise<T> {
  const modelli = MODELLI_GEMINI.slice(MODELLI_GEMINI.indexOf(modelloIniziale));
  for (const [indice, modello] of modelli.entries()) {
    segnale?.throwIfAborted();
    try {
      return await chiamata(modello);
    } catch (errore) {
      const stato = statoErroreGemini(errore);
      const modelloNonDisponibile = stato === 404 || stato === 429 || stato === 503;
      const prossimoModello = modelli[indice + 1];
      if (segnale?.aborted || !prossimoModello || !modelloNonDisponibile) throw errore;
      console.warn(`[gemini] ${modello} ha risposto con ${stato}, passo a ${prossimoModello}.`);
      if (stato === 503) {
        await attesa(ATTESA_BASE_MS * (indice + 1), undefined, { signal: segnale });
      }
    }
  }
  throw new Error("Richiesta a Gemini fallita dopo i tentativi previsti.");
}

export function generaContenutoLocandina(
  client: GoogleGenAI,
  richiesta: Omit<GenerateContentParameters, "model">,
): Promise<GenerateContentResponse> {
  return conFallbackGemini((model) => {
    const config = model === "gemini-4-hydrogen"
      ? { ...richiesta.config, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
      : richiesta.config;
    return client.models.generateContent({ ...richiesta, model, config });
  }, { segnale: richiesta.config?.abortSignal });
}

export function messaggioErroreGemini(errore: unknown): string | null {
  const stato = statoErroreGemini(errore);
  if (stato === 404) {
    return "I modelli Gemini non sono al momento disponibili per l'analisi della locandina.";
  }
  if (stato === 429) {
    return "Gemini ha raggiunto il limite di utilizzo (errore 429). Riprova più tardi.";
  }
  if (stato === 503) {
    return "Il modello Gemini è momentaneamente sovraccarico (Errore 503). Riprova tra qualche secondo.";
  }
  return null;
}
