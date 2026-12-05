import type { MetadataRoute } from "next";
import { ORGANIZZATORI_PATH } from "../lib/organizzatori";
import {
  dataModifica,
  dataUscitaDagliElenchi,
  eConclusa,
  eMercatino,
  getSagreAbruzzo,
  getSchede,
  getTutteLeSagre,
  mesePassato,
  mesiConSagre,
  PROVINCE,
  type Sagra,
  sagreDiProvincia,
  sagreNelMese,
} from "../lib/sagre";
import { MERCATINI_PATH, SITE_URL } from "../lib/site";

/** La data più recente fra quelle date ("YYYY-MM-DD" si confronta come stringa). */
function piuRecente(date: (string | null)[]): string | undefined {
  let max: string | undefined;
  for (const d of date) if (d && (!max || d > max)) max = d;
  return max;
}

/**
 * lastmod di una pagina che elenca solo le sagre non ancora concluse: cambia
 * quando una sagra viene aggiunta o modificata, e quando una finisce ed esce
 * dall'elenco.
 */
function lastmodElenco(sagre: Sagra[]): string | undefined {
  return piuRecente(sagre.flatMap((s) => [dataModifica(s), dataUscitaDagliElenchi(s)]));
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // lastmod solo dove è vero: Google lo usa per decidere cosa riscansionare,
  // ma smette di fidarsene (per tutto il sito) se lo vede cambiare senza che
  // cambi la pagina. Per questo home e "questo weekend", il cui contenuto
  // dipende dal giorno più che dai dati, ne restano senza. changeFrequency e
  // priority Google li ignora; restano per gli altri motori.
  const senzaDati: MetadataRoute.Sitemap = [
    { url: SITE_URL, changeFrequency: "weekly", priority: 1 },
    {
      url: `${SITE_URL}/sagre/abruzzo/questo-weekend`,
      changeFrequency: "daily",
      priority: 0.8,
    },
    { url: SITE_URL + "/fornacella", changeFrequency: "monthly", priority: 0.7 },
    { url: `${SITE_URL}/supporto`, changeFrequency: "monthly", priority: 0.5 },
    { url: SITE_URL + ORGANIZZATORI_PATH, changeFrequency: "monthly", priority: 0.7 },
  ];
  const elenchi = (sagre: Sagra[] | null): MetadataRoute.Sitemap => [
    {
      url: `${SITE_URL}/sagre/abruzzo`,
      lastModified: sagre ? lastmodElenco(sagre) : undefined,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: SITE_URL + MERCATINI_PATH,
      lastModified: sagre ? lastmodElenco(sagre.filter(eMercatino)) : undefined,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    ...PROVINCE.map((p) => ({
      url: `${SITE_URL}/sagre/abruzzo/provincia/${p.slug}`,
      lastModified: sagre ? lastmodElenco(sagreDiProvincia(sagre, p)) : undefined,
      changeFrequency: "daily" as const,
      priority: 0.7,
    })),
  ];

  try {
    const sagre = await getSagreAbruzzo();

    // Mesi ed eventi passati restano in sitemap — sono pagine vive, che Google
    // deve continuare a conoscere — ma con priorità e frequenza più basse:
    // non cambiano più e non sono lì che vogliamo il traffico. La pagina mese
    // tiene anche le sagre concluse, quindi cambia solo coi dati.
    const mesi = mesiConSagre(sagre).map((m) => {
      const passato = mesePassato(m);
      return {
        url: `${SITE_URL}/sagre/abruzzo/${m.slug}`,
        lastModified: piuRecente(sagreNelMese(sagre, m).map(dataModifica)),
        changeFrequency: passato ? ("yearly" as const) : ("daily" as const),
        priority: passato ? 0.3 : 0.8,
      };
    });

    // Una voce per scheda: doppioni ed edizioni passate vivono sotto lo
    // stesso URL, gli altri loro indirizzi fanno solo redirect. La scheda
    // cambia quando cambia uno qualsiasi dei suoi record.
    const modificaScheda = new Map<string, string>();
    for (const s of await getTutteLeSagre()) {
      modificaScheda.set(s.slug, piuRecente([modificaScheda.get(s.slug) ?? null, dataModifica(s)])!);
    }
    const eventi = (await getSchede()).map((s) => ({
      url: `${SITE_URL}/sagra/${s.slug}`,
      lastModified: modificaScheda.get(s.slug),
      changeFrequency: eConclusa(s) ? ("yearly" as const) : ("weekly" as const),
      priority: eConclusa(s) ? 0.3 : 0.6,
    }));

    return [...senzaDati, ...elenchi(sagre), ...mesi, ...eventi];
  } catch {
    // API irraggiungibile: meglio una sitemap parziale che un 500.
    return [...senzaDati, ...elenchi(null)];
  }
}
