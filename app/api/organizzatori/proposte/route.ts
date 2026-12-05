import { after } from "next/server";
import { inviaEmailOrganizzatori } from "../../../../lib/email-organizzatori";
import {
  erroreCampiProposta, leggiProposta, salvaPropostaOrganizzatori,
} from "../../../../lib/proposte-organizzatori";
import {
  ErroreProposta, ipOrganizzatori, leggiCorpoLimitato, limitaOrganizzatori,
  origineOrganizzatori, rispostaErroreOrganizzatori, verificaTurnstile,
} from "../../../../lib/sicurezza-organizzatori";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(richiesta: Request) {
  try {
    const origine = origineOrganizzatori(richiesta);
    const tipo = richiesta.headers.get("content-type") ?? "";
    if (!tipo.startsWith("multipart/form-data;")) {
      throw new ErroreProposta(415, "Il formato della richiesta non è valido.");
    }
    const ip = ipOrganizzatori(richiesta);
    await limitaOrganizzatori("invio-ip", ip, 12, 900);

    const corpo = await leggiCorpoLimitato(richiesta, 3_500_000);
    const dati = await new Response(corpo, { headers: { "Content-Type": tipo } })
      .formData().catch(() => { throw new ErroreProposta(400, "Controlla i dati del modulo e riprova."); });
    if (dati.get("sito_contatto")) throw new ErroreProposta(400, "La verifica del modulo non è riuscita.");

    const token = dati.get("turnstile");
    if (typeof token !== "string" || !token || token.length > 2048) {
      throw new ErroreProposta(400, "Completa la verifica di sicurezza e riprova.");
    }

    const proposta = leggiProposta(dati);
    await verificaTurnstile(token, origine, ip);
    const notifica = await salvaPropostaOrganizzatori(proposta, dati.get("locandina"));
    if (notifica) after(() => inviaEmailOrganizzatori(notifica));

    return Response.json({ ricevuta: true });
  } catch (errore) {
    return rispostaErroreOrganizzatori(erroreCampiProposta(errore));
  }
}
