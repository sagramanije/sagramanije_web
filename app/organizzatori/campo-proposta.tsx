"use client";

import { useId, type InputHTMLAttributes } from "react";

export const CAMPO_PROPOSTA = "mt-1.5 min-h-12 w-full min-w-0 rounded-xl border border-beige bg-white px-3 py-2 text-ink focus-visible:outline-2 focus-visible:outline-primary";

export default function CampoProposta({
  etichetta, aiuto, id: idFornito, ...input
}: InputHTMLAttributes<HTMLInputElement> & { etichetta: string; aiuto?: string }) {
  const idGenerato = useId();
  const id = idFornito ?? idGenerato;
  return (
    <div>
      <label className="text-sm font-bold" htmlFor={id}>{etichetta}</label>
      <input {...input} id={id} className={CAMPO_PROPOSTA} aria-describedby={aiuto ? `${id}-aiuto` : undefined} />
      {aiuto && <p id={`${id}-aiuto`} className="mt-1.5 text-sm text-muted">{aiuto}</p>}
    </div>
  );
}
