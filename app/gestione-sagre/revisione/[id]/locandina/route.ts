import { sessioneAdminValida } from "../../../../../lib/admin-auth";
import { leggiLocandinaProposta } from "../../../../../lib/proposte-organizzatori";

export const runtime = "nodejs";

export async function GET(_richiesta: Request, { params }: { params: Promise<{ id: string }> }) {
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  if (!(await sessioneAdminValida())) return new Response(null, { status: 404, headers });
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id < 1) return new Response(null, { status: 404, headers });
  const locandina = await leggiLocandinaProposta(id);
  if (!locandina) return new Response(null, { status: 404, headers });

  return new Response(new Uint8Array(locandina), {
    headers: { ...headers, "Content-Type": "image/webp" },
  });
}
