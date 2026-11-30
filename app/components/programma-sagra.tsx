"use client";

import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useSyncExternalStore } from "react";
import type { GiornoProgramma } from "../../lib/programma";
import { dataProgramma, oraProgramma } from "../../lib/scheda-evento";

const formatoGiorno = new Intl.DateTimeFormat("it-IT", {
  weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Rome",
});
const formatoMese = new Intl.DateTimeFormat("it-IT", {
  month: "long", year: "numeric", timeZone: "UTC",
});
const settimana = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];

function ascoltaData(aggiorna: () => void) {
  window.addEventListener("hashchange", aggiorna);
  return () => window.removeEventListener("hashchange", aggiorna);
}

function selezionaData(data: string) {
  window.history.replaceState(null, "", `#programma-${data}`);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

export default function ProgrammaSagra({
  giorni,
  oggi,
}: {
  giorni: GiornoProgramma[];
  oggi: string;
}) {
  const hash = useSyncExternalStore(ascoltaData, () => window.location.hash, () => "");
  const agenda = giorni.map(({ giorno, attivita }) => ({
    data: dataProgramma.format(giorno),
    etichetta: formatoGiorno.format(giorno),
    attivita,
  })).sort((a, b) => a.data.localeCompare(b.data));
  const attivo = agenda.find(voce => `#programma-${voce.data}` === hash)
    ?? agenda.find(voce => voce.data >= oggi)
    ?? agenda[0];
  if (!attivo) return null;

  const mesi = [...new Set(agenda.map(voce => voce.data.slice(0, 7)))];
  const mese = attivo.data.slice(0, 7);
  const indiceMese = mesi.indexOf(mese);
  const [anno, numeroMese] = mese.split("-").map(Number);
  const primoDelMese = new Date(Date.UTC(anno, numeroMese - 1, 1));
  const spazi = (primoDelMese.getUTCDay() + 6) % 7;
  const giorniNelMese = new Date(Date.UTC(anno, numeroMese, 0)).getUTCDate();
  const dateDelMese = new Map(agenda.filter(voce => voce.data.startsWith(mese)).map(voce => [voce.data, voce]));
  const precedente = agenda.find(voce => voce.data.slice(0, 7) === mesi[indiceMese - 1]);
  const successivo = agenda.find(voce => voce.data.slice(0, 7) === mesi[indiceMese + 1]);

  return (
    <section className="evento-programma" aria-labelledby="programma-sagra">
      {agenda.map(({ data }) => (
        <span className="programma-ancora" id={`programma-${data}`} key={data} aria-hidden />
      ))}
      <h2 id="programma-sagra" className="evento-h2 mb-4 scroll-mt-28">Il programma</h2>
      <noscript>
        <style>{".programma-layout { display: block } .programma-calendario { display: none } .programma-pannello[data-attivo] { display: block }"}</style>
      </noscript>
      <div className="programma-layout" data-calendario={agenda.length > 1}>
        {agenda.length > 1 && (
          <div className="programma-calendario">
            <div className="programma-mese">
              <button type="button" aria-label="Mese precedente" disabled={!precedente}
                onClick={() => precedente && selezionaData(precedente.data)}>
                <ChevronLeft size={19} aria-hidden />
              </button>
              <p aria-live="polite">{formatoMese.format(primoDelMese)}</p>
              <button type="button" aria-label="Mese successivo" disabled={!successivo}
                onClick={() => successivo && selezionaData(successivo.data)}>
                <ChevronRight size={19} aria-hidden />
              </button>
            </div>
            <div className="programma-griglia" role="group" aria-label="Scegli una data del programma">
              {settimana.map(giorno => <span className="programma-settimana" key={giorno} aria-hidden>{giorno}</span>)}
              {Array.from({ length: spazi }, (_, i) => <span key={`spazio-${i}`} aria-hidden />)}
              {Array.from({ length: giorniNelMese }, (_, i) => {
                const numero = i + 1;
                const data = `${mese}-${String(numero).padStart(2, "0")}`;
                const voce = dateDelMese.get(data);
                return voce ? (
                  <button type="button" key={data} aria-label={voce.etichetta}
                    aria-pressed={data === attivo.data} aria-controls="programma-attivita"
                    onClick={() => selezionaData(data)}>
                    {numero}
                  </button>
                ) : <span className="programma-giorno-vuoto" key={data} aria-hidden>{numero}</span>;
              })}
            </div>
          </div>
        )}
        <div id="programma-attivita" className="programma-attivita">
          <p className="sr-only" role="status">{attivo.etichetta}, attività in programma</p>
          {agenda.map(({ data, etichetta, attivita: voci }) => (
            <section className="programma-pannello" key={data} data-attivo={data === attivo.data}>
              <h3 className="programma-data">
                <CalendarDays size={19} aria-hidden />
                <time dateTime={data}>{etichetta}</time>
              </h3>
              <ol className="programma-voci">
                {voci.map(attivita => {
                  const inizio = oraProgramma(attivita.ora_inizio);
                  const fine = oraProgramma(attivita.ora_fine);

                  return (
                    <li key={attivita.id} className="programma-voce">
                      <div className="programma-orari">
                        {inizio ? <span>{inizio}</span> : (
                          <span className="text-muted"><span aria-hidden>—</span><span className="sr-only">Orario non indicato</span></span>
                        )}
                        {fine && <span className="text-muted">{fine}</span>}
                      </div>
                      <div>
                        <p className="font-bold leading-snug">{attivita.titolo}</p>
                        {attivita.descrizione && <p className="mt-1 text-sm leading-relaxed text-muted">{attivita.descrizione}</p>}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      </div>
    </section>
  );
}
