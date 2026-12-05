"use client";

import { Trash2 } from "lucide-react";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { eliminaBozza, rifiutaProposta, type StatoAzione } from "../actions";

const STATO_INIZIALE: StatoAzione = { esito: "idle", messaggio: "" };

function TastoElimina({ proposta }: { proposta: boolean }) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-2xl border border-primary px-4 py-2 text-sm font-bold text-primary-ink transition hover:bg-primary/5 disabled:cursor-wait disabled:opacity-60"
    >
      <Trash2 aria-hidden size={16} />
      {pending ? "Elaborazione…" : proposta ? "Rifiuta proposta" : "Elimina bozza"}
    </button>
  );
}

export default function EliminaBozzaButton({
  preProdId,
  nomeSagra,
  proposta = false,
}: {
  preProdId: number;
  nomeSagra: string;
  proposta?: boolean;
}) {
  const [stato, azione] = useActionState(proposta ? rifiutaProposta : eliminaBozza, STATO_INIZIALE);

  return (
    <div className="space-y-2">
      <form
        action={azione}
        className="space-y-2"
        onSubmit={(evento) => {
          if (
            !window.confirm(
              proposta
                ? `Rifiutare la proposta “${nomeSagra}” e comunicarlo all’organizzatore via email?`
                : `Eliminare definitivamente la bozza “${nomeSagra}” da sagre_pre_prod? L'operazione non è reversibile.`,
            )
          ) {
            evento.preventDefault();
          }
        }}
      >
        <input type="hidden" name="pre_prod_id" value={preProdId} />
        {proposta && (
          <label className="block text-sm font-bold">
            Motivazione per l’organizzatore (facoltativa)
            <textarea name="motivazione" maxLength={500} rows={2}
              className="mt-1 block w-full rounded-xl border border-beige bg-white px-3 py-2 font-normal" />
          </label>
        )}
        <TastoElimina proposta={proposta} />
      </form>
      {stato.esito === "errore" ? (
        <p role="alert" className="text-sm font-semibold text-primary-ink">
          {stato.messaggio}
        </p>
      ) : null}
    </div>
  );
}
