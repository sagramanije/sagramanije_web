import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { ORGANIZZATORI_PATH } from "../../lib/organizzatori";

export default function InvitoOrganizzatori({
  domanda,
  azione,
}: {
  domanda: string;
  azione: string;
}) {
  return (
    <aside aria-label="Per chi organizza" className="mt-10 flex flex-wrap items-center justify-between gap-x-5 gap-y-1 rounded-2xl border border-beige bg-surface px-5 py-3 sm:px-6">
      <p className="font-title text-lg font-bold">{domanda}</p>
      <Link
        href={ORGANIZZATORI_PATH}
        className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-primary-ink underline decoration-primary-ink/40 underline-offset-4 hover:decoration-current"
      >
        {azione} <ArrowRight size={16} aria-hidden />
      </Link>
    </aside>
  );
}
