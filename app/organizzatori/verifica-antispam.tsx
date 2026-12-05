"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";

type Turnstile = {
  render: (contenitore: HTMLElement, opzioni: {
    sitekey: string;
    action: string;
    callback: (token: string) => void;
    "expired-callback": () => void;
    "error-callback": () => void;
    "response-field": boolean;
    "refresh-expired": "auto";
  }) => string;
  remove: (id: string) => void;
};

function apiTurnstile() {
  return (window as Window & { turnstile?: Turnstile }).turnstile;
}

export default function VerificaAntispam({
  chiave, aggiornaToken,
}: {
  chiave: string;
  aggiornaToken: (token: string) => void;
}) {
  const contenitore = useRef<HTMLDivElement>(null);
  const [scriptPronto, setScriptPronto] = useState(false);
  const [errore, setErrore] = useState(false);

  useEffect(() => {
    if (!scriptPronto || !contenitore.current) return;
    const turnstile = apiTurnstile();
    if (!turnstile) return;
    const widget = turnstile.render(contenitore.current, {
      sitekey: chiave,
      action: "proposta_evento",
      callback: (token) => { setErrore(false); aggiornaToken(token); },
      "expired-callback": () => aggiornaToken(""),
      "error-callback": () => { setErrore(true); aggiornaToken(""); },
      "response-field": false,
      "refresh-expired": "auto",
    });
    return () => turnstile.remove(widget);
  }, [aggiornaToken, chiave, scriptPronto]);

  return (
    <div>
      <Script
        id="turnstile-organizzatori"
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        onReady={() => setScriptPronto(true)}
        onError={() => setErrore(true)}
      />
      <div ref={contenitore} aria-label="Verifica di sicurezza" />
      {errore && <p role="status" className="mt-2 text-sm text-primary-ink">
        La verifica di sicurezza fa fatica a caricarsi. Controlla la connessione o ricarica la pagina.
      </p>}
    </div>
  );
}
