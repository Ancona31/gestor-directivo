import { connection } from "next/server";
import { SIN_COMPROBAR, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { capturaVigente } from "@/lib/datos/censo/exigir-captura";
import { ErrorImpreso } from "@/lib/servidor/censo-impreso";
import { generarHistoricoLabsImpreso } from "@/lib/servidor/historico-labs-impreso";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * PDF de la tabla del histórico de laboratorios de un internamiento (hoja «Histórico de
 * laboratorios» → Tabla → Imprimir). El servicio y la unidad salen de la sesión; del pedido solo
 * llega cuál internamiento, y la base (RLS y app.historico_laboratorios) no deja ver uno de otro
 * servicio. Nada se guarda en caché.
 */
export async function GET(peticion: Request) {
  await connection();
  const quien = await capturaVigente();
  if (quien === SIN_COMPROBAR) return fallo(503, TEXTO_SIN_COMPROBAR);
  if (!quien) return fallo(401, "Tu sesión terminó. Vuelve a entrar con tu enlace.");
  if (quien.captura.tipo === "dispositivo" && !quien.captura.personalId) {
    return fallo(403, "Elige tu nombre antes de imprimir.");
  }
  const estancia = new URL(peticion.url).searchParams.get("estancia") ?? "";
  if (!UUID.test(estancia)) return fallo(400, "Falta el internamiento.");
  try {
    const r = await generarHistoricoLabsImpreso(quien.cliente, estancia);
    return new Response(new Uint8Array(r.pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${r.archivo}"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    if (e instanceof ErrorImpreso) return fallo(e.estado, e.message);
    return fallo(500, "No se pudo generar la hoja. Vuelve a intentarlo.");
  }
}

function fallo(estado: number, mensaje: string): Response {
  return new Response(mensaje, {
    status: estado,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
