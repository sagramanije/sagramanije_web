import type { MeseAperture } from "../../lib/scheda-evento";

type Props = { mesi: MeseAperture[]; meseIniziale: string; titolo: string };

export default function ApertureMercatino({ mesi, meseIniziale, titolo }: Props) {
  return (
    <section className="evento-riga" aria-labelledby="titolo-aperture">
      <h2 id="titolo-aperture" className="evento-h2 scroll-mt-28">{titolo}</h2>
      <div>
        {mesi.map(({ chiave, mese, anno, intervalli }) => (
          <details key={chiave} name="mesi-apertura" open={chiave === meseIniziale} className="evento-mese">
            <summary>{mese} {anno}</summary>
            <ul className="evento-giorni">
              {intervalli.map(({ dal, al }) => (
                <li key={dal}>
                  <span>{dal}{al > dal && <><span className="sr-only"> fino al </span><span aria-hidden>–</span>{al}</>}</span>
                  {mese} {anno}
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>
    </section>
  );
}
