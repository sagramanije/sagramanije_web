import { preload } from "react-dom";

// Le larghezze generate da scripts/genera-immagini.mjs in public/illustrazioni/.
const LARGHEZZE = [640, 960, 1280] as const;

type Props = {
  nome: "mercatini-abruzzo" | "sagra-abruzzo";
  alt: string;
  /** Larghezza mostrata, come per next/image: il browser sceglie la variante. */
  sizes: string;
  className?: string;
  /** Per l'immagine LCP: la precarica e le dà priorità alta. */
  priorita?: boolean;
};

/**
 * Un'illustrazione statica in versione adattiva. Con images.unoptimized
 * next/image serve l'originale (1500px, 400-500 KB) a ogni schermo e ignora
 * sizes; qui il telefono scarica la variante da 640px (~80 KB).
 */
export default function Illustrazione({ nome, alt, sizes, className, priorita = false }: Props) {
  const srcSet = LARGHEZZE.map((w) => `/illustrazioni/${nome}-${w}.webp ${w}w`).join(", ");
  const src = `/illustrazioni/${nome}-960.webp`;
  // Il preload deve avere lo stesso srcset/sizes dell'<img>, o il browser
  // scarica due varianti diverse.
  if (priorita) preload(src, { as: "image", imageSrcSet: srcSet, imageSizes: sizes, fetchPriority: "high" });
  return (
    // eslint-disable-next-line @next/next/no-img-element -- next/image con images.unoptimized non genera srcset
    <img src={src} srcSet={srcSet} sizes={sizes} width={1500} height={1000} alt={alt}
      className={className} decoding="async" fetchPriority={priorita ? "high" : undefined} />
  );
}
