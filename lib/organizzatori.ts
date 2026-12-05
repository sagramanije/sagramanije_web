export const ORGANIZZATORI_PATH = "/organizzatori";
export const CATEGORIE_ORGANIZZATORI = ["Sagra", "Mercatini", "Evento", "Altro"] as const;
export const MAX_LOCANDINA_ORGANIZZATORI = 3 * 1024 * 1024;
export const MAX_ATTIVITA_ORGANIZZATORI = 50;
export const MAX_DESCRIZIONE_ATTIVITA_ORGANIZZATORI = 1_000;
export const PREFISSO_PROGRAMMA_ORGANIZZATORI = "programma_";
export const CENTRO_ABRUZZO = { lat: 42.24, lon: 13.87 };

export type PosizioneEvento = { lat: number; lon: number };
export type RisultatoIndirizzo = PosizioneEvento & { indirizzo: string };

export function posizioneInAbruzzo({ lat, lon }: PosizioneEvento): boolean {
  // Rettangolo di plausibilità. La redazione controlla il luogo esatto.
  return lat >= 41.55 && lat <= 43.02 && lon >= 12.98 && lon <= 14.94;
}
