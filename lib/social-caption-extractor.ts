import "server-only";

import type { IncomingMessage } from "node:http";
import { richiediUrlHttpsPubblico } from "./public-image-fetch";
import {
  decodificaStringa,
  estraiShortcodeInstagram,
  generaVariantiShortcode,
  shortcodeToMediaId,
} from "./social-image-extractor";

/**
 * Recupera il testo (caption) di un post social o di una pagina web, da
 * incrociare con la locandina nell'analisi AI della bozza.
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

export type CaptionEstratta = { testo: string; fonte: FonteCaption };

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
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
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

function meta(html: string, nomi: string[]): string | null {
  for (const nome of nomi) {
    const pattern = new RegExp(
      `<meta[^>]+(?:property|name)=["']${nome}["'][^>]*content=["']([^"']*)["']` +
        `|<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${nome}["']`,
      "i",
    );
    const match = pattern.exec(html);
    const valore = match?.[1] ?? match?.[2];
    if (valore?.trim()) return decodificaEntita(valore).trim();
  }
  return null;
}

function tronca(testo: string): string {
  const pulito = testo.trim();
  return pulito.length > MAX_CARATTERI_TESTO
    ? `${pulito.slice(0, MAX_CARATTERI_TESTO)}…`
    : pulito;
}

async function captionInstagram(url: string): Promise<CaptionEstratta | null> {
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

async function captionFacebook(url: string): Promise<CaptionEstratta | null> {
  const html = await scaricaTesto(url, {
    "User-Agent": UA_FACEBOOK,
    Accept: "text/html,application/xhtml+xml",
  });
  if (!html) return null;

  // Il testo completo del post sta nel JSON della pagina come message.text;
  // og:description è spesso troncata.
  let migliore: string | null = null;
  for (const match of html.matchAll(
    /"message"\s*:\s*\{\s*"text"\s*:\s*"((?:[^"\\]|\\.)*)"/g,
  )) {
    const testo = decodificaLetteraleJson(match[1]).trim();
    if (testo && (!migliore || testo.length > migliore.length)) migliore = testo;
  }
  if (migliore) return { testo: migliore, fonte: "facebook:post" };

  // Senza login (es. eventi) Facebook espone solo titolo e un riassunto:
  // il titolo dell'evento contiene spesso il nome della sagra.
  const titolo = meta(html, ["og:title"]);
  const og = meta(html, ["og:description", "description"]);
  const testo = [titolo, og].filter(Boolean).join("\n");
  return testo ? { testo, fonte: "facebook:og" } : null;
}

async function testoPaginaGenerica(url: string): Promise<CaptionEstratta | null> {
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

export async function estraiCaptionDaLink(
  link: string,
): Promise<CaptionEstratta | null> {
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    return null;
  }
  if (eFileDiretto(url)) return null;

  const host = url.hostname.toLowerCase();
  let risultato: CaptionEstratta | null;
  if (host.endsWith("instagram.com") || host === "instagr.am") {
    risultato = await captionInstagram(url.href);
  } else if (
    host.endsWith("facebook.com") ||
    host === "fb.com" ||
    host === "fb.watch"
  ) {
    risultato = await captionFacebook(url.href);
  } else {
    risultato = await testoPaginaGenerica(url.href);
  }

  return risultato?.testo
    ? { testo: tronca(risultato.testo), fonte: risultato.fonte }
    : null;
}
