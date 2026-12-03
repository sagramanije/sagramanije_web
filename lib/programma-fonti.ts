import "server-only";
import {
  estraiProgramma,
  scaricaLocandinaDaUrl,
  type ProgrammaEstratto,
} from "./programma-ai";
import {
  estraiContenutoDaLink,
  type FonteCaption,
} from "./social-caption-extractor";

export type RisultatoProgrammaFonti =
  | ({
      esito: "successo";
      /** Testo del post usato nell'analisi, da mostrare per verifica. */
      caption: { testo: string; fonte: string } | null;
      locandinaUsata: boolean;
      immaginiPostUsate: number;
      /** Problemi sulle fonti (locandina non scaricabile, caption assente…). */
      avvisi: string[];
    } & ProgrammaEstratto)
  | { esito: "errore"; messaggio: string };

const NOMI_FONTE: Record<FonteCaption, string> = {
  "instagram:api": "Instagram",
  "instagram:embed": "Instagram (embed)",
  "instagram:og": "Instagram (anteprima, può essere troncata)",
  "facebook:post": "Facebook",
  "facebook:og": "Facebook (anteprima, può essere troncata)",
  pagina: "pagina web",
};

/** Budget per la caption: Instagram prova più strade e varianti in serie. */
const TEMPO_MASSIMO_CAPTION_MS = 15_000;
const MAX_FOTO_POST = 6;
const MAX_BYTES_FOTO_POST = 3 * 1024 * 1024;

function entroIlTempo<T>(promessa: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(null), ms);
    promessa.then(
      (valore) => {
        clearTimeout(timer);
        resolve(valore);
      },
      (errore) => {
        clearTimeout(timer);
        reject(errore);
      },
    );
  });
}

function dataValida(valore: string | null): string | null {
  return valore && /^\d{4}-\d{2}-\d{2}$/.test(valore) ? valore : null;
}

/**
 * Scarica la locandina, il testo del post e le foto disponibili, poi chiede
 * all'AI di incrociare le fonti. Se una fonte manca, lo indica negli avvisi.
 */
export async function estraiProgrammaDaFonti({
  urlLocandina,
  urlPost,
  dataInizio,
  dataFine,
}: {
  urlLocandina: string | null;
  urlPost: string | null;
  dataInizio: string | null;
  dataFine: string | null;
}): Promise<RisultatoProgrammaFonti> {
  const linkLocandina = urlLocandina?.trim() ?? "";
  const linkPost = urlPost?.trim() ?? "";
  if (!linkLocandina && !linkPost) {
    return {
      esito: "errore",
      messaggio: "Servono l'URL della locandina o il link della pagina ufficiale.",
    };
  }

  const inizio = Date.now();
  const secondiDa = (da: number) => `${((Date.now() - da) / 1000).toFixed(1)}s`;
  const [esitoLocandina, esitoPost] = await Promise.allSettled([
    linkLocandina
      ? scaricaLocandinaDaUrl(linkLocandina).then((locandina) => {
          console.info(
            `[programma-fonti] Locandina scaricata in ${secondiDa(inizio)}: ${Math.round(locandina.buffer.byteLength / 1024)} KB, ${locandina.mimeType}`,
          );
          return locandina;
        })
      : Promise.resolve(null),
    linkPost
      ? entroIlTempo(estraiContenutoDaLink(linkPost), TEMPO_MASSIMO_CAPTION_MS)
      : Promise.resolve(null),
  ]);
  const post = esitoPost.status === "fulfilled" ? esitoPost.value : null;
  const caption = post?.testo ? post : null;
  const urlImmagini = post?.urlImmagini ?? [];
  const esitiFoto = await Promise.allSettled(
    urlImmagini.slice(0, MAX_FOTO_POST).map((url) => scaricaLocandinaDaUrl(url, {
      maxBytes: MAX_BYTES_FOTO_POST,
      timeoutMs: 5_000,
      soloImmagini: true,
    })),
  );
  const fotoScaricate = esitiFoto.flatMap((esito) =>
    esito.status === "fulfilled" && esito.value.buffer.length > 0
      ? [esito.value]
      : [],
  );

  const avvisi: string[] = [];
  const locandina =
    esitoLocandina.status === "fulfilled" ? esitoLocandina.value : null;
  const immaginiPost = fotoScaricate.filter((foto, indice) =>
    !locandina?.buffer.equals(foto.buffer) &&
    !fotoScaricate.slice(0, indice).some((altra) => altra.buffer.equals(foto.buffer)),
  );
  console.info(
    `[programma-fonti] Fonti pronte in ${secondiDa(inizio)} — testo: ${caption?.testo.length ?? 0} caratteri, foto del post scaricate: ${fotoScaricate.length}/${urlImmagini.length}, foto aggiunte all'analisi: ${immaginiPost.length}`,
  );
  if (esitoLocandina.status === "rejected") {
    avvisi.push(
      esitoLocandina.reason instanceof Error
        ? esitoLocandina.reason.message
        : "Locandina non scaricabile.",
    );
  } else if (!linkLocandina) {
    avvisi.push("Nessuna locandina registrata nella scheda della sagra.");
  }

  if (linkPost && !caption) {
    avvisi.push("Testo del post non disponibile per l'analisi.");
  } else if (!linkPost) {
    avvisi.push("Nessun link ufficiale registrato nella scheda della sagra.");
  } else if (caption?.fonte.endsWith(":og")) {
    avvisi.push(
      `Testo del post letto da ${NOMI_FONTE[caption.fonte]}: potrebbe mancare la parte finale.`,
    );
  }
  if (post?.urlImmagini && urlImmagini.length === 0) {
    avvisi.push("Facebook non ha reso disponibili foto del post da analizzare.");
  } else if (fotoScaricate.length < urlImmagini.length) {
    avvisi.push(`Foto del post scaricate per l'analisi: ${fotoScaricate.length} su ${urlImmagini.length}.`);
  }
  if (post?.immaginiSoloAnteprima && fotoScaricate.length > 0) {
    avvisi.push("Facebook ha fornito le immagini di anteprima. Il post potrebbe contenere altre foto.");
  }

  if (!locandina && !caption && immaginiPost.length === 0) {
    return {
      esito: "errore",
      messaggio: `Nessuna fonte utilizzabile. ${avvisi.join(" ")}`,
    };
  }

  const risultato = await estraiProgramma({
    locandina,
    caption: caption?.testo ?? null,
    immaginiPost,
    dataInizio: dataValida(dataInizio),
    dataFine: dataValida(dataFine),
  });
  console.info(
    `[programma-fonti] Estrazione ${risultato.esito} in ${secondiDa(inizio)} complessivi${
      risultato.esito === "successo"
        ? `: ${risultato.data.programma.length} attività, ${risultato.data.note.length} note`
        : ""
    }`,
  );
  if (risultato.esito === "errore") return risultato;
  if (risultato.data.modelloRiserva) {
    avvisi.unshift(
      `Programma estratto con il modello di riserva ${risultato.data.modelloRiserva}. Controlla che non manchino attività.`,
    );
  }

  return {
    esito: "successo",
    ...risultato.data,
    caption: caption
      ? { testo: caption.testo, fonte: NOMI_FONTE[caption.fonte] }
      : null,
    locandinaUsata: Boolean(locandina),
    immaginiPostUsate: immaginiPost.length,
    avvisi,
  };
}
