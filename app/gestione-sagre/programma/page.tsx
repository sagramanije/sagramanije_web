import type { Metadata } from "next";
import type { RowDataPacket } from "mysql2";
import { ArrowLeft, CalendarPlus } from "lucide-react";
import { connection } from "next/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { sessioneAdminValida } from "../../../lib/admin-auth";
import { db } from "../../../lib/db";
import { fornitorePredefinitoProgramma } from "../../../lib/programma-ai";
import { locandinaOriginale } from "../../../lib/sagre";
import { Wordmark } from "../../components/wordmark";
import ElencoProgrammi, { type SagraProgramma } from "./elenco-programmi";

// Le Server Actions della pagina (estrazione del programma: caption,
// locandina e analisi AI) ereditano questo limite. 300 s è il massimo con Fluid
// Compute (attivo sul progetto); senza, Vercel rifiuterebbe il deploy oltre
// i 60 s. Le singole fasi hanno timeout propri che restano sotto, così
// l'utente riceve un messaggio invece di FUNCTION_INVOCATION_TIMEOUT.
export const maxDuration = 300;

export const metadata: Metadata = {
  title: "Programmi sagre",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    noarchive: true,
    nosnippet: true,
  },
};

type SagraRiga = RowDataPacket & {
  id: number;
  nome: string;
  data_inizio: string | null;
  data_fine: string | null;
  locandina: string | null;
  link_pagina_ufficiale: string | null;
  attivita: number;
};

async function getSagrePerProgramma(): Promise<SagraProgramma[]> {
  const [righe] = await db().execute<SagraRiga[]>(
    `SELECT
      id,
      nome_sagra AS nome,
      DATE_FORMAT(data_inizio, '%Y-%m-%d') AS data_inizio,
      DATE_FORMAT(data_fine, '%Y-%m-%d') AS data_fine,
      locandina,
      link_pagina_ufficiale,
      (SELECT COUNT(*) FROM attivita a WHERE a.id_sagra = sagre.id) AS attivita
    FROM sagre
    where regione = 'Abruzzo'
    ORDER BY
      CASE
        WHEN COALESCE(data_fine, data_inizio) >= CURDATE() THEN 0
        ELSE 1
      END,
      CASE
        WHEN COALESCE(data_fine, data_inizio) >= CURDATE() THEN data_inizio
      END ASC,
      data_inizio DESC,
      nome_sagra ASC`,
  );

  return righe.map((riga) => ({
    id: riga.id,
    nome: riga.nome,
    dataInizio: riga.data_inizio,
    dataFine: riga.data_fine,
    locandina: locandinaOriginale(riga),
    haLinkUfficiale: Boolean(riga.link_pagina_ufficiale?.trim()),
    attivita: Number(riga.attivita),
  }));
}

export default async function ProgrammaPage() {
  await connection();
  if (!(await sessioneAdminValida())) {
    redirect("/gestione-sagre");
  }

  const sagre = await getSagrePerProgramma();

  return (
    <main className="min-h-svh px-4 py-6 sm:px-6 sm:py-10">
      <div className="mx-auto w-full max-w-4xl">
        <header>
          <Wordmark />
          <div className="mt-6">
            <Link
              href="/gestione-sagre"
              className="inline-flex items-center gap-1.5 text-sm font-bold text-muted hover:text-ink"
            >
              <ArrowLeft aria-hidden size={16} />
              Gestione sagre
            </Link>
            <div className="mt-3 flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary text-white">
                <CalendarPlus aria-hidden size={22} />
              </span>
              <div>
                <h1 className="font-title text-3xl leading-tight sm:text-4xl">
                  Programmi sagre
                </h1>
                <p className="mt-1 text-sm text-muted">
                  Apri una sagra e aggiungi fino a cinque immagini e il testo del programma.
                </p>
              </div>
            </div>
          </div>
        </header>

        <section className="mt-7 sm:mt-10">
          <ElencoProgrammi sagre={sagre} fornitorePredefinito={fornitorePredefinitoProgramma()} />
        </section>
      </div>
    </main>
  );
}
