import "server-only";

import type { IncomingMessage } from "node:http";
import { normalizzaUrlHttpsPubblico, richiediUrlHttpsPubblico } from "./public-image-fetch";
import {
  decodificaStringa,
  estraiShortcodeInstagram,
  generaVariantiShortcode,
  shortcodeToMediaId,
} from "./social-image-extractor";

/**
 * Recupera il testo di un post o di una pagina web e le immagini pubbliche
 * dei post Facebook da incrociare con la locandina.
 *
 * Le piattaforme cambiano spesso markup e restrizioni: ogni sorgente prova
 * più strade, dalla più completa alla più fragile, e restituisce null se
 * nessuna funziona invece di bloccare l'analisi.
 */

const MAX_BYTES_PAGINA = 5 * 1024 * 1024;
const MAX_CARATTERI_TESTO = 8_000;

const UA_BROWSER =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36";
const UA_FACEBOOK =
  "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";

export type FonteCaption =
  | "instagram:api"
  | "instagram:embed"
  | "instagram:og"
  | "facebook:post"
  | "facebook:og"
  | "pagina";

type ContenutoPost = {
  testo: string;
  fonte: FonteCaption;
  urlImmagini?: string[];
  immaginiSoloAnteprima?: boolean;
};

async function leggiTesto(body: IncomingMessage): Promise<string | null> {
  const parti: Buffer[] = [];
  let totale = 0;
  for await (const chunk of body) {
    const valore = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totale += valore.byteLength;
    if (totale > MAX_BYTES_PAGINA) {
      body.destroy();
      return null;
    }
    parti.push(valore);
  }
  return Buffer.concat(parti, totale).toString("utf8");
}

/** GET anti-SSRF: il link arriva dal form ed è controllato dall'utente. */
async function scaricaTesto(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 12_000,
): Promise<string | null> {
  try {
    const risposta = await richiediUrlHttpsPubblico(url, {
      headers: { "Accept-Language": "it-IT,it;q=0.9,en;q=0.7", ...headers },
      maxRedirects: 5,
      timeoutMs,
    });
    const status = risposta.statusCode ?? 0;
    if (status < 200 || status >= 300) {
      risposta.destroy();
      return null;
    }
    return await leggiTesto(risposta);
  } catch (errore) {
    console.warn(`[Caption] Download di ${url} fallito:`, errore);
    return null;
  }
}

/** Decodifica una stringa così come appare dentro un letterale JSON. */
function decodificaLetteraleJson(grezzo: string): string {
  try {
    return JSON.parse(`"${grezzo}"`) as string;
  } catch {
    return decodificaStringa(grezzo);
  }
}

function decodificaEntita(testo: string): string {
  return testo
    .replace(/&#(x[0-9a-f]+|\d+);/gi, (entita, n: string) => {
      const codice = /^x/i.test(n) ? parseInt(n.slice(1), 16) : Number(n);
      return codice <= 0x10ffff ? String.fromCodePoint(codice) : entita;
    })
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function htmlInTesto(html: string): string {
  return decodificaEntita(
    html
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function valoriMeta(html: string, nome: string): string[] {
  const pattern = new RegExp(
    `<meta[^>]+(?:property|name)=["']${nome}["'][^>]*content=(?:"([^"]*)"|'([^']*)')` +
      `|<meta[^>]+content=(?:"([^"]*)"|'([^']*)')[^>]*(?:property|name)=["']${nome}["']`,
    "gi",
  );
  return Array.from(html.matchAll(pattern), (match) =>
    decodificaEntita(match[1] ?? match[2] ?? match[3] ?? match[4]).trim(),
  ).filter(Boolean);
}

function meta(html: string, nomi: string[]): string | null {
  for (const nome of nomi) {
    const valore = valoriMeta(html, nome)[0];
    if (valore) return valore;
  }
  return null;
}

function tronca(testo: string): string {
  const pulito = testo.trim();
  return pulito.length > MAX_CARATTERI_TESTO
    ? `${pulito.slice(0, MAX_CARATTERI_TESTO)}…`
    : pulito;
}

async function captionInstagram(url: string): Promise<ContenutoPost | null> {
  const shortcode = estraiShortcodeInstagram(url);
  if (!shortcode) return null;
  const varianti = generaVariantiShortcode(shortcode);

  // 1. API web: caption completa, ma spesso richiede login.
  for (const code of varianti) {
    const mediaId = shortcodeToMediaId(code);
    if (!mediaId || mediaId === "0") continue;
    const corpo = await scaricaTesto(
      `https://www.instagram.com/api/v1/media/${mediaId}/info/`,
      {
        "User-Agent": UA_BROWSER,
        Accept: "*/*",
        "X-IG-App-ID": "936619743392459",
        "X-Requested-With": "XMLHttpRequest",
        Referer: `https://www.instagram.com/p/${code}/`,
      },
      8_000,
    );
    if (!corpo) continue;
    try {
      const dati = JSON.parse(corpo) as {
        items?: { caption?: { text?: string } | null }[];
      };
      const testo = dati.items?.[0]?.caption?.text?.trim();
      if (testo) return { testo, fonte: "instagram:api" };
    } catch {
      // Risposta non JSON (pagina di login): si passa all'embed.
    }
  }

  // 2. Embed pubblico con caption.
  for (const code of varianti) {
    const html = await scaricaTesto(
      `https://www.instagram.com/p/${code}/embed/captioned/`,
      { "User-Agent": UA_BROWSER, Accept: "text/html" },
    );
    if (!html || html.includes("EmbedBrokenMedia")) continue;

    const daJson =
      /\\?"edge_media_to_caption\\?"\s*:\s*\{\s*\\?"edges\\?"\s*:\s*\[\s*\{\s*\\?"node\\?"\s*:\s*\{\s*\\?"text\\?"\s*:\s*\\?"((?:[^"\\]|\\.)*?)\\?"\s*\}/.exec(
        html,
      );
    if (daJson?.[1]) {
      // Nell'embed il JSON è a volte annidato in una stringa: doppio escape.
      let testo = decodificaLetteraleJson(daJson[1]);
      if (/\\[nu"]/.test(testo)) testo = decodificaLetteraleJson(testo);
      if (testo.trim()) return { testo: testo.trim(), fonte: "instagram:embed" };
    }

    const daHtml =
      /<div class="Caption"[^>]*>([\s\S]*?)<div class="CaptionComments"/i.exec(
        html,
      );
    if (daHtml?.[1]) {
      const testo = htmlInTesto(
        daHtml[1].replace(/<a[^>]*class="CaptionUsername"[^>]*>[\s\S]*?<\/a>/i, ""),
      );
      if (testo) return { testo, fonte: "instagram:embed" };
    }
  }

  // 3. OpenGraph: `N likes, M comments - utente il <data>: "caption"`.
  const html = await scaricaTesto(`https://www.instagram.com/p/${shortcode}/`, {
    "User-Agent": UA_FACEBOOK,
    Accept: "text/html",
  });
  const og = html ? meta(html, ["og:description", "description"]) : null;
  if (og) {
    const caption = /:\s*["“]([\s\S]*)["”]\.?\s*$/.exec(og)?.[1] ?? og;
    return { testo: caption.trim(), fonte: "instagram:og" };
  }
  return null;
}

function* oggettiJson(valore: unknown, profondita = 0): Generator<Record<string, unknown>> {
  if (!valore || typeof valore !== "object" || profondita >= 80) return;
  if (Array.isArray(valore)) {
    for (const elemento of valore) yield* oggettiJson(elemento, profondita + 1);
    return;
  }
  const oggetto = valore as Record<string, unknown>;
  yield oggetto;
  for (const elemento of Object.values(oggetto)) yield* oggettiJson(elemento, profondita + 1);
}

function idPostFacebook(url: URL | null): string | undefined {
  if (!url) return;
  return url.searchParams.get("story_fbid") ?? /\/posts\/([^/]+)/.exec(url.pathname)?.[1];
}

/** Legge gli allegati del post, lasciando fuori le foto delle storie suggerite. */
function allegatiFacebook(html: string, urlPost: URL, testoPost: string | null) {
  const urlCanonico = normalizzaUrlHttpsPubblico(meta(html, ["og:url"]) ?? "");
  const idPost = idPostFacebook(urlPost) ?? idPostFacebook(urlCanonico);
  const daPost = new Map<string, { indirizzi: string[]; testo: string | null; priorita: number }>();
  for (const [, script] of html.matchAll(/<script\b[^>]*\btype=["']application\/json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let json: unknown;
    try {
      json = JSON.parse(script);
    } catch {
      continue;
    }
    for (const oggetto of oggettiJson(json)) {
      if (oggetto.__typename !== "Story" && !("message" in oggetto)) continue;
      if (!oggetto.attachments) continue;
      const indirizzi: string[] = [];
      for (const allegato of oggettiJson(oggetto.attachments)) {
        for (const chiave of ["full_image", "original_image", "photo_image", "image"]) {
          const foto = allegato[chiave] as { uri?: unknown; url?: unknown } | undefined;
          const indirizzo = foto?.uri ?? foto?.url;
          if (typeof indirizzo === "string") indirizzi.push(indirizzo);
        }
      }
      if (indirizzi.length === 0) continue;

      const messaggio = oggetto.message as { text?: unknown } | undefined;
      const testo = typeof messaggio?.text === "string" ? messaggio.text.trim() : null;
      const id = oggetto.post_id ?? oggetto.story_fbid ?? oggetto.id;
      const permalink = oggetto.url ?? oggetto.permalink_url;
      const idPermalink = typeof permalink === "string"
        ? idPostFacebook(normalizzaUrlHttpsPubblico(permalink))
        : undefined;
      const idCorrisponde = idPost && (idPost === String(id) || idPost === idPermalink);
      const priorita = idCorrisponde ? 2 : Number(Boolean(testo && testo === testoPost));
      const chiavePost = String(id ?? testo ?? indirizzi[0]);
      const precedente = daPost.get(chiavePost);
      daPost.set(chiavePost, {
        indirizzi: [...(precedente?.indirizzi ?? []), ...indirizzi],
        testo: testo || precedente?.testo || null,
        priorita: Math.max(precedente?.priorita ?? 0, priorita),
      });
    }
  }

  const candidati = [...daPost.values()];
  const prioritaMassima = Math.max(0, ...candidati.map((post) => post.priorita));
  const pertinenti = candidati.filter((post) =>
    (prioritaMassima > 0 && post.priorita === prioritaMassima) || (!idPost && candidati.length === 1),
  );
  return {
    indirizzi: pertinenti.flatMap((post) => post.indirizzi),
    testo: pertinenti.find((post) => post.testo)?.testo,
  };
}

function immaginiFacebook(indirizzi: string[]): string[] {
  const fotoUniche = new Map<string, string>();
  for (const indirizzo of indirizzi) {
    const url = normalizzaUrlHttpsPubblico(indirizzo);
    if (!url || !url.hostname.endsWith(".fbcdn.net") || url.pathname.startsWith("/rsrc.php")) {
      continue;
    }
    const nome = url.pathname.split("/").at(-1) || url.pathname;
    if (!fotoUniche.has(nome)) fotoUniche.set(nome, url.href);
  }
  return [...fotoUniche.values()];
}

async function contenutoFacebook(url: URL): Promise<ContenutoPost> {
  const html = await scaricaTesto(url.href, {
    "User-Agent": UA_FACEBOOK,
    Accept: "text/html,application/xhtml+xml",
  });
  if (!html) return { testo: "", fonte: "facebook:og", urlImmagini: [] };

  // Il testo completo del post sta nel JSON della pagina come message.text;
  // og:description è spesso troncata.
  let migliore: string | null = null;
  for (const match of html.matchAll(
    /"message"\s*:\s*\{\s*"text"\s*:\s*"((?:[^"\\]|\\.)*)"/g,
  )) {
    const testo = decodificaLetteraleJson(match[1]).trim();
    if (testo && (!migliore || testo.length > migliore.length)) migliore = testo;
  }
  const allegati = allegatiFacebook(html, url, migliore);
  const fotoAllegate = immaginiFacebook(allegati.indirizzi);
  const urlImmagini = immaginiFacebook([
    ...fotoAllegate,
    ...valoriMeta(html, "og:image:secure_url"),
    ...valoriMeta(html, "og:image"),
  ]);
  const immaginiSoloAnteprima = fotoAllegate.length === 0 && urlImmagini.length > 0;
  const caption = allegati.testo ?? migliore;
  if (caption) return { testo: caption, fonte: "facebook:post", urlImmagini, immaginiSoloAnteprima };

  // Senza login (es. eventi) Facebook espone solo titolo e un riassunto:
  // il titolo dell'evento contiene spesso il nome della sagra.
  const titolo = meta(html, ["og:title"]);
  const og = meta(html, ["og:description", "description"]);
  const testo = [titolo, og].filter(Boolean).join("\n");
  return { testo, fonte: "facebook:og", urlImmagini, immaginiSoloAnteprima };
}

async function testoPaginaGenerica(url: string): Promise<ContenutoPost | null> {
  const html = await scaricaTesto(url, {
    "User-Agent": UA_BROWSER,
    Accept: "text/html,application/xhtml+xml",
  });
  if (!html) return null;

  const descrizione = meta(html, ["og:description", "description"]);
  const corpoHtml =
    /<article[\s\S]*?<\/article>/i.exec(html)?.[0] ??
    /<main[\s\S]*?<\/main>/i.exec(html)?.[0] ??
    /<body[\s\S]*?<\/body>/i.exec(html)?.[0] ??
    "";
  const corpo = htmlInTesto(
    corpoHtml
      .replace(/<(script|style|noscript|svg|nav|header|footer|form)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " "),
  );

  const testo = [descrizione, corpo].filter(Boolean).join("\n\n").trim();
  return testo ? { testo, fonte: "pagina" } : null;
}

/** Link che puntano direttamente a un file: non hanno testo da estrarre. */
function eFileDiretto(url: URL): boolean {
  return /\.(jpe?g|png|webp|avif|gif|heic|heif|pdf)$/i.test(url.pathname);
}

export async function estraiContenutoDaLink(
  link: string,
): Promise<ContenutoPost | null> {
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    return null;
  }
  if (eFileDiretto(url)) return null;

  const host = url.hostname.toLowerCase();
  let risultato: ContenutoPost | null;
  if (host.endsWith("instagram.com") || host === "instagr.am") {
    risultato = await captionInstagram(url.href);
  } else if (
    host === "facebook.com" || host.endsWith(".facebook.com") ||
    host === "fb.com" ||
    host === "fb.watch"
  ) {
    risultato = await contenutoFacebook(url);
  } else {
    risultato = await testoPaginaGenerica(url.href);
  }

  return risultato
    ? { ...risultato, testo: tronca(risultato.testo) }
    : null;
}
