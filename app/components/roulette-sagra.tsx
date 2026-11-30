"use client";

import { useEffect, useRef, useState } from "react";
import ImmagineFade from "./immagine-fade";
import Link from "next/link";
import { ArrowRight, CalendarDays, MapPin } from "lucide-react";
import styles from "./roulette-sagra.module.css";

export interface SagraRouletteItem {
  id: number;
  nome_sagra: string;
  slug: string;
  citta: string | null;
  provincia: string | null;
  locandinaUrl: string | null;
  dataFormatted: string;
}

const DURATA_GIRO = 900;

export default function RouletteSagra({ sagre }: { sagre: SagraRouletteItem[] }) {
  const [vincitore, setVincitore] = useState<SagraRouletteItem | null>(null);
  const [rotazione, setRotazione] = useState(0);
  const [inCorso, setInCorso] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);

  function estrai() {
    if (timer.current !== null || !sagre.length) return;

    const altre = vincitore ? sagre.filter(sagra => sagra.slug !== vincitore.slug) : sagre;
    const disponibili = altre.length ? altre : sagre;
    const indice = Math.floor(Math.random() * disponibili.length);
    const scelta = disponibili[indice];

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setVincitore(scelta);
      return;
    }

    setInCorso(true);
    setRotazione(gradi => gradi + 1080 + (indice % 8 + 1) * 45);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setVincitore(scelta);
      setInCorso(false);
    }, DURATA_GIRO);
  }

  const luogo = [vincitore?.citta, vincitore?.provincia].filter(Boolean).join(", ");

  return (
    <section id="roulette-sagra" className={styles.roulette} aria-labelledby="titolo-roulette">
      <div className={styles.pannelloRuota} aria-hidden="true">
        <div className={styles.meccanismo}>
          <div className={styles.ruota} style={{ transform: `rotate(${rotazione}deg)`, transitionDuration: `${DURATA_GIRO}ms` }} />
          <div className={styles.perno} />
          <div className={styles.indicatore} />
        </div>
      </div>

      <div className={styles.contenuto}>
        <h2 id="titolo-roulette" className={styles.titolo}>Tocc’ a <em>’ndà</em></h2>
        <p className={styles.descrizione}>
          {sagre.length > 1 ? `Sorteggia uno dei ${sagre.length} appuntamenti in calendario.`
            : sagre.length === 1 ? "C’è un appuntamento in calendario." : "Al momento il calendario è vuoto."}
        </p>
        <button
          type="button"
          onClick={estrai}
          disabled={!sagre.length}
          aria-disabled={inCorso || undefined}
          className={styles.pulsante}
        >
          {inCorso ? "Estrazione…" : vincitore ? "Estrai di nuovo" : "Estrai un appuntamento"}
        </button>

        <div role="status" className="sr-only">
          {inCorso ? "Estrazione in corso" : vincitore ? [vincitore.nome_sagra, luogo, vincitore.dataFormatted].filter(Boolean).join(". ") : ""}
        </div>
        {vincitore && (
          <div className={styles.risultato} key={vincitore.id}>
            {vincitore.locandinaUrl && (
              <div className={styles.locandina}>
                <ImmagineFade src={vincitore.locandinaUrl} alt="" fill sizes="64px" />
              </div>
            )}
            <div className={styles.dettagli}>
              <h3>{vincitore.nome_sagra}</h3>
              <div className={styles.coordinate}>
                {luogo && <span><MapPin size={14} aria-hidden />{luogo}</span>}
                <span><CalendarDays size={14} aria-hidden />{vincitore.dataFormatted}</span>
              </div>
              <Link href={`/sagra/${vincitore.slug}`} className={styles.scheda}>
                Apri la scheda <ArrowRight size={16} aria-hidden />
              </Link>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
