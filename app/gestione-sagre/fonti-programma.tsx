import { Wand2, X } from "lucide-react";
import { useId, useState } from "react";
import {
  FORMATI_IMMAGINI_PROGRAMMA,
  MAX_BYTE_IMMAGINI_PROGRAMMA,
  MAX_IMMAGINI_PROGRAMMA,
  MAX_TESTO_PROGRAMMA,
} from "../../lib/programma-allegati";
import type { FornitoreProgramma } from "../../lib/programma-ai";

export type FontiInserite = { immagini: File[]; testo: string };
export const FONTI_PROGRAMMA_VUOTE: FontiInserite = { immagini: [], testo: "" };

export class ErrorePreparazioneFonti extends Error {}

export async function preparaFontiProgramma({ immagini, testo }: FontiInserite): Promise<FormData> {
  const fonti = new FormData();
  fonti.set("testo", testo.trim());
  if (immagini.length === 0) return fonti;

  const totale = immagini.reduce((somma, file) => somma + file.size, 0);
  const limitePerFoto = Math.floor(MAX_BYTE_IMMAGINI_PROGRAMMA / immagini.length);

  for (const file of immagini) {
    if (totale <= MAX_BYTE_IMMAGINI_PROGRAMMA || file.size <= limitePerFoto) {
      fonti.append("immagini", file);
      continue;
    }

    try {
      const bitmap = await createImageBitmap(file);
      try {
        const canvas = document.createElement("canvas");
        const contesto = canvas.getContext("2d", { alpha: false });
        if (!contesto) throw new Error("Canvas non disponibile");

        let ridotta: Blob | null = null;
        for (const latoMassimo of [2560, 2048, 1600]) {
          const scala = Math.min(1, latoMassimo / Math.max(bitmap.width, bitmap.height));
          canvas.width = Math.max(1, Math.round(bitmap.width * scala));
          canvas.height = Math.max(1, Math.round(bitmap.height * scala));
          contesto.fillStyle = "white";
          contesto.fillRect(0, 0, canvas.width, canvas.height);
          contesto.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          ridotta = await new Promise<Blob | null>((risolvi) =>
            canvas.toBlob(risolvi, "image/jpeg", 0.88),
          );
          if (ridotta && ridotta.size <= limitePerFoto) break;
        }
        if (!ridotta || ridotta.size > limitePerFoto) throw new Error("Immagine troppo grande");
        fonti.append("immagini", ridotta, `${file.name.replace(/\.[^.]+$/, "")}.jpg`);
      } finally {
        bitmap.close();
      }
    } catch {
      throw new ErrorePreparazioneFonti(`Non è stato possibile preparare «${file.name}». Prova con un JPG, PNG o WebP più piccolo.`);
    }
  }
  return fonti;
}

export default function FontiProgramma({
  fonti,
  fornitore,
  onChange,
  onFornitore,
  onAnalizza,
  occupato,
  etichetta = "Analizza il programma",
}: {
  fonti: FontiInserite;
  fornitore: FornitoreProgramma;
  onChange: (fonti: FontiInserite) => void;
  onFornitore: (fornitore: FornitoreProgramma) => void;
  onAnalizza: () => void;
  occupato: boolean;
  etichetta?: string;
}) {
  const id = useId();
  const { immagini, testo } = fonti;
  const [erroreAllegati, setErroreAllegati] = useState<string | null>(null);

  function aggiungiImmagini(file: FileList | null) {
    const selezionate = Array.from(file ?? []);
    if (immagini.length + selezionate.length > MAX_IMMAGINI_PROGRAMMA) {
      setErroreAllegati(`Puoi allegare fino a ${MAX_IMMAGINI_PROGRAMMA} immagini.`);
      return;
    }
    if (selezionate.some((immagine) => !/\.(jpe?g|png|webp)$/i.test(immagine.name) || immagine.size === 0)) {
      setErroreAllegati("Seleziona immagini JPG, PNG o WebP.");
      return;
    }
    setErroreAllegati(null);
    onChange({ ...fonti, immagini: [...immagini, ...selezionate] });
  }

  return (
    <fieldset disabled={occupato} className="min-w-0 space-y-3 rounded-xl border border-beige bg-white p-3 sm:p-4">
      <legend className="px-1 font-title text-lg">Fonti del programma</legend>
      <div>
        <label htmlFor={`${id}-fornitore`} className="block text-sm font-bold">Servizio di analisi</label>
        <select
          id={`${id}-fornitore`}
          value={fornitore}
          onChange={(evento) => onFornitore(evento.target.value === "luna" ? "luna" : "gemini")}
          className="mt-1 min-h-10 rounded-lg border border-beige bg-white px-3 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/10"
        >
          <option value="gemini">Gemini</option>
          <option value="luna">Luna (OpenAI)</option>
        </select>
      </div>
      <div>
        <p id={`${id}-conteggio`} className="text-sm font-bold">
          Immagini ({immagini.length}/{MAX_IMMAGINI_PROGRAMMA})
        </p>
        <input
          id={`${id}-immagini`}
          type="file"
          multiple
          accept={Object.values(FORMATI_IMMAGINI_PROGRAMMA).join(",")}
          disabled={immagini.length === MAX_IMMAGINI_PROGRAMMA}
          aria-describedby={`${id}-conteggio ${id}-formati`}
          onChange={(evento) => {
            aggiungiImmagini(evento.currentTarget.files);
            evento.currentTarget.value = "";
          }}
          className="peer sr-only"
        />
        <label
          htmlFor={`${id}-immagini`}
          className="mt-1 inline-flex min-h-10 cursor-pointer items-center rounded-lg bg-beige/60 px-3 text-sm font-bold text-ink hover:bg-beige peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary peer-disabled:cursor-default peer-disabled:opacity-60"
        >
          Aggiungi immagini
        </label>
        <p id={`${id}-formati`} className="mt-1 text-xs text-muted">JPG, PNG o WebP.</p>
        {erroreAllegati ? <p role="alert" className="mt-1 text-sm text-primary-ink">{erroreAllegati}</p> : null}
        {immagini.length > 0 ? (
          <ul className="mt-2 flex flex-wrap gap-2">
            {immagini.map((file, indice) => (
              <li key={`${file.name}-${indice}`} className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-lg bg-beige/60 pl-2 text-xs">
                <span className="truncate" title={file.name}>{file.name}</span>
                <button
                  type="button"
                  aria-label={`Rimuovi ${file.name}`}
                  onClick={() => {
                    onChange({ ...fonti, immagini: immagini.filter((_, posizione) => posizione !== indice) });
                    setErroreAllegati(null);
                  }}
                  className="grid size-8 shrink-0 place-items-center rounded-lg hover:bg-beige"
                >
                  <X aria-hidden size={14} />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <div>
        <label htmlFor={`${id}-testo`} className="block text-sm font-bold">Testo del programma</label>
        <textarea
          id={`${id}-testo`}
          rows={4}
          maxLength={MAX_TESTO_PROGRAMMA}
          value={testo}
          onChange={(evento) => onChange({ ...fonti, testo: evento.target.value })}
          placeholder="Incolla il testo del programma o del post ufficiale"
          className="mt-1 block w-full rounded-xl border border-beige px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/10"
        />
      </div>
      <p className="text-xs text-muted">Carica immagini, inserisci il testo o usa entrambi.</p>
      <button
        type="button"
        onClick={() => {
          setErroreAllegati(null);
          onAnalizza();
        }}
        disabled={immagini.length === 0 && !testo.trim()}
        className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-white transition hover:bg-primary/90 disabled:opacity-50"
      >
        <Wand2 aria-hidden size={16} />
        {etichetta}
      </button>
    </fieldset>
  );
}
