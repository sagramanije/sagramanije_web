import "server-only";
import sharp from "sharp";
import type { ParteProgramma, RisultatoAi } from "./programma-ai";

const MODELLO_LUNA = "gpt-6-luna";

type RispostaLuna = {
  status?: string;
  output?: {
    type: string;
    content?: { type: string; text?: string }[];
  }[];
};

async function preparaParte(parte: ParteProgramma) {
  if ("testo" in parte) return { type: "input_text", text: parte.testo };

  let { buffer, mimeType } = parte.documento;
  if (mimeType === "image/heic" || mimeType === "image/heif") {
    buffer = await sharp(buffer, { limitInputPixels: 40_000_000 }).rotate().jpeg({ quality: 90 }).toBuffer();
    mimeType = "image/jpeg";
  }
  const dataUrl = `data:${mimeType};base64,${buffer.toString("base64")}`;
  return mimeType === "application/pdf"
    ? { type: "input_file", filename: "locandina.pdf", file_data: dataUrl }
    : { type: "input_image", image_url: dataUrl, detail: "high" };
}

function erroreHttp(stato: number): string {
  if (stato === 401 || stato === 403) return "OpenAI ha rifiutato la chiave API o i permessi del progetto.";
  if (stato === 404) return "GPT-6 Luna non è disponibile per il progetto OpenAI associato alla chiave.";
  if (stato === 429) return "OpenAI ha raggiunto il limite di utilizzo o di credito. Controlla il progetto o riprova più tardi.";
  if (stato === 413) return "Gli allegati sono troppo grandi per Luna.";
  return `Luna non ha completato l’analisi (HTTP ${stato}).`;
}

export async function richiediJsonALuna({
  parti,
  istruzioni,
  schema,
  maxOutputTokens,
  massimoCaratteri,
}: {
  parti: ParteProgramma[];
  istruzioni: string;
  schema: object;
  maxOutputTokens: number;
  massimoCaratteri: number;
}): Promise<RisultatoAi<unknown>> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return { esito: "errore", messaggio: "Configura OPENAI_API_KEY sul server per usare Luna." };

  const content = await Promise.all(parti.map(preparaParte)).catch(() => null);
  if (!content) {
    return { esito: "errore", messaggio: "Luna non ha potuto leggere un allegato. Usa immagini JPG, PNG o WebP." };
  }

  const scadenza = AbortSignal.timeout(240_000);
  try {
    const risposta = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODELLO_LUNA,
        instructions: istruzioni,
        input: [{ role: "user", content }],
        reasoning: { effort: "low" },
        max_output_tokens: maxOutputTokens,
        store: false,
        text: { format: { type: "json_schema", name: "programma_sagra", strict: true, schema } },
      }),
      cache: "no-store",
      signal: scadenza,
    });
    if (!risposta.ok) {
      console.warn("[programma-luna] Errore OpenAI", risposta.status, risposta.headers.get("x-request-id"));
      return { esito: "errore", messaggio: erroreHttp(risposta.status) };
    }

    const dati: RispostaLuna = await risposta.json();
    const blocchi = dati.output?.flatMap((elemento) => elemento.type === "message" ? elemento.content ?? [] : []) ?? [];
    if (blocchi.some((blocco) => blocco.type === "refusal")) {
      return { esito: "errore", messaggio: "Luna ha rifiutato l’analisi di queste fonti." };
    }
    const testo = blocchi.filter((blocco) => blocco.type === "output_text").map((blocco) => blocco.text).join("");
    if (dati.status !== "completed" || !testo || testo.length > massimoCaratteri) {
      return { esito: "errore", messaggio: "Luna ha restituito un’analisi incompleta. Riprova." };
    }
    return { esito: "successo", data: JSON.parse(testo) as unknown };
  } catch (errore) {
    if (scadenza.aborted) return { esito: "errore", messaggio: "Luna non ha risposto entro 240 secondi. Riprova." };
    console.warn("[programma-luna] Risposta non utilizzabile", errore instanceof Error ? errore.name : "Errore");
    return { esito: "errore", messaggio: "Non è stato possibile leggere la risposta di Luna. Riprova." };
  }
}
