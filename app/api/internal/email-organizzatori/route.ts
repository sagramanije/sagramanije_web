import { timingSafeEqual } from "node:crypto";
import { smaltisciEmailOrganizzatori } from "../../../../lib/email-organizzatori";

export const runtime = "nodejs";
export const maxDuration = 150;

export async function POST(richiesta: Request) {
  const segreto = process.env.EMAIL_ORGANIZZATORI_CRON_SECRET?.trim();
  const fornito = Buffer.from(richiesta.headers.get("authorization") ?? "");
  const atteso = Buffer.from(`Bearer ${segreto}`);
  if (!segreto || fornito.length !== atteso.length || !timingSafeEqual(fornito, atteso)) {
    return new Response(null, { status: 401 });
  }

  try {
    return Response.json({ tentativi: await smaltisciEmailOrganizzatori() });
  } catch {
    console.error("Elaborazione della coda email organizzatori fallita");
    return new Response(null, { status: 503 });
  }
}
