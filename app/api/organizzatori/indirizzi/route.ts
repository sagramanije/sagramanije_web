import { PROVINCE } from "../../../../lib/sagre";
import { posizioneInAbruzzo, type RisultatoIndirizzo } from "../../../../lib/organizzatori";
import { leggiLuogo } from "../../../../lib/proposte-organizzatori";
import {
  ErroreProposta, ipOrganizzatori, leggiCorpoLimitato, limitaOrganizzatori,
  origineOrganizzatori, rispostaErroreOrganizzatori,
} from "../../../../lib/sicurezza-organizzatori";

export const runtime = "nodejs";
export const maxDuration = 15;

type RispostaGeoapify = {
  results?: { lat?: number; lon?: number; formatted?: string; state?: string; country_code?: string }[];
};

export async function POST(richiesta: Request) {
  try {
    origineOrganizzatori(richiesta);
    const chiave = process.env.GEOAPIFY_GEOCODING_KEY?.trim();
    if (!chiave) throw new ErroreProposta(503, "La ricerca sulla mappa non è disponibile.");
    if (!richiesta.headers.get("content-type")?.startsWith("application/json")) {
      throw new ErroreProposta(415, "Controlla l’indirizzo e riprova.");
    }

    const ip = ipOrganizzatori(richiesta);
    const corpo = await leggiCorpoLimitato(richiesta, 2048);
    const dati = new FormData();
    try {
      const json = JSON.parse(new TextDecoder().decode(corpo));
      for (const campo of ["citta", "provincia", "indirizzo"]) {
        if (typeof json?.[campo] === "string") dati.set(campo, json[campo]);
      }
    } catch {
      throw new ErroreProposta(400, "Controlla l’indirizzo e riprova.");
    }
    const { indirizzo, comune, provincia } = leggiLuogo(dati);
    await limitaOrganizzatori("ricerca-ip", ip, 20, 900);
    await limitaOrganizzatori("ricerca-giornaliera", "tutte", 1_500, 86_400);
    await limitaOrganizzatori("ricerca-totale", "tutte", 4, 1);

    const nomeProvincia = PROVINCE.find(({ sigla }) => sigla === provincia)?.nome;
    const endpoint = new URL("https://api.geoapify.com/v1/geocode/search");
    endpoint.search = new URLSearchParams({
      text: `${indirizzo}, ${comune}, ${nomeProvincia}, Abruzzo`,
      filter: "countrycode:it|rect:12.98,41.55,14.94,43.02",
      lang: "it",
      limit: "5",
      format: "json",
      apiKey: chiave,
    }).toString();

    try {
      const risposta = await fetch(endpoint, { signal: AbortSignal.timeout(4_000), cache: "no-store" });
      if (!risposta.ok) throw new Error();
      const { results = [] }: RispostaGeoapify = await risposta.json();
      const risultati: RisultatoIndirizzo[] = [];
      for (const { lat, lon, formatted, country_code, state } of results) {
        if (typeof lat !== "number" || typeof lon !== "number" || !formatted
          || country_code !== "it" || (state && state.toLowerCase() !== "abruzzo")
          || !posizioneInAbruzzo({ lat, lon })) continue;
        risultati.push({ lat, lon, indirizzo: formatted });
      }
      return Response.json({ risultati });
    } catch {
      throw new ErroreProposta(503, "La ricerca è temporaneamente indisponibile. Puoi scegliere il punto sulla mappa o usare l’indirizzo scritto.");
    }
  } catch (errore) {
    return rispostaErroreOrganizzatori(errore);
  }
}
