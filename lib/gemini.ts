import "server-only";
import {
  type GenerateContentParameters,
  type GenerateContentResponse,
  type GoogleGenAI,
} from "@google/genai";

const TENTATIVI_MASSIMI = 3;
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

function attesa(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function messaggioDi(errore: unknown): string {
  return errore instanceof Error ? errore.message : String(errore);
}

function eSovraccarico(errore: unknown): boolean {
  const messaggio = messaggioDi(errore).toLowerCase();
  return (
    messaggio.includes("503") ||
    messaggio.includes("overloaded") ||
    messaggio.includes("high demand")
  );
}

/**
 * In caso di picchi di traffico Gemini risponde 503 anche su richieste
 * valide: un paio di retry con backoff risolvono la maggior parte dei casi
 * senza dover disturbare chi sta compilando il form.
 */
async function conRetrySuSovraccarico<T>(chiamata: () => Promise<T>): Promise<T> {
  for (let tentativo = 1; tentativo <= TENTATIVI_MASSIMI; tentativo++) {
    try {
      return await chiamata();
    } catch (errore) {
      if (!eSovraccarico(errore) || tentativo === TENTATIVI_MASSIMI) throw errore;
      console.warn(`Gemini sovraccarico (tentativo ${tentativo}), riprovo.`);
      await attesa(ATTESA_BASE_MS * tentativo);
    }
  }
  throw new Error("Richiesta a Gemini fallita dopo i tentativi previsti.");
}

export function generaContenutoConRetry(
  client: GoogleGenAI,
  richiesta: GenerateContentParameters,
): Promise<GenerateContentResponse> {
  return conRetrySuSovraccarico(() => client.models.generateContent(richiesta));
}

/**
 * Come generaContenutoConRetry ma in streaming: il retry copre l'apertura
 * della richiesta, dove arrivano 503 e 429; un errore a metà stream viene
 * propagato a chi legge.
 */
export function generaStreamConRetry(
  client: GoogleGenAI,
  richiesta: GenerateContentParameters,
): Promise<AsyncGenerator<GenerateContentResponse>> {
  return conRetrySuSovraccarico(() =>
    client.models.generateContentStream(richiesta),
  );
}

/** Quota del modello esaurita (429 / RESOURCE_EXHAUSTED), al minuto o al giorno. */
export function eQuotaEsaurita(errore: unknown): boolean {
  const messaggio = messaggioDi(errore).toLowerCase();
  return (
    messaggio.includes("429") ||
    messaggio.includes("quota") ||
    messaggio.includes("resource_exhausted")
  );
}

/** Messaggio utente per i casi noti (quota, sovraccarico); null se non riconosciuto. */
export function messaggioErroreGemini(errore: unknown): string | null {
  if (eQuotaEsaurita(errore)) {
    return "Limite richieste raggiunto su Gemini (Errore 429). Riprova tra qualche minuto.";
  }
  if (eSovraccarico(errore)) {
    return "Il modello Gemini è momentaneamente sovraccarico (Errore 503). Riprova tra qualche secondo.";
  }
  return null;
}
