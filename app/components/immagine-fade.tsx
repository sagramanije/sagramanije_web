"use client";

import Image, { type ImageProps } from "next/image";
import { useState } from "react";

// next/image che entra in dissolvenza quando il file è caricato e decodificato,
// invece di sostituire di colpo il placeholder sottostante. Next chiama onLoad
// anche per le immagini già complete prima dell'idratazione (es. dalla cache),
// quindi non restano mai invisibili. Senza JS le mostra la regola <noscript>
// nel layout. Pensata per immagini remote (locandine): per quelle statiche
// sopra la piega è meglio il normale <Image>, per non ritardare l'LCP.
export default function ImmagineFade({ alt, className = "", onLoad, ...props }: ImageProps) {
  const [caricata, setCaricata] = useState(false);
  return (
    <Image
      {...props}
      alt={alt}
      className={`immagine-fade ${className}`}
      data-caricata={caricata || undefined}
      onLoad={(e) => {
        setCaricata(true);
        onLoad?.(e);
      }}
    />
  );
}
