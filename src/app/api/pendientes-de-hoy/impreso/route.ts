import { connection } from "next/server";
import { SIN_COMPROBAR, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { capturaVigente } from "@/lib/datos/censo/exigir-captura";
import { ErrorImpreso } from "@/lib/servidor/censo-impreso";
import { generarPendientesDeHoyImpreso } from "@/lib/servidor/pendientes-de-hoy-impreso";

/**
 * PDF de «Pendientes de hoy» del servicio de la sesión (botón «Imprimir» de la vista). El servicio
 * y la unidad salen de la sesión (la RLS y la función de la base), nunca del pedido; `?filtro=mios`
 * solo deja los pacientes de quien imprime (también de la sesión). Nada se guarda en caché.
 */
export async function GET(peticion: Request) {
  await connection();
  const quien = await capturaVigente();
  if (quien === SIN_COMPROBAR) return fallo(503, TEXTO_SIN_COMPROBAR);
  if (!quien) return fallo(401, "Tu sesión terminó. Vuelve a entrar con tu enlace.");
  if (quien.captura.tipo === "dispositivo" && !quien.captura.personalId) {
    return fallo(403, "Elige tu nombre antes de imprimir.");
  }
  const pedido = new URL(peticion.url).searchParams.get("filtro");
  const filtro = pedido === "mios" || pedido === "prioritarios" ? pedido : "todos";
  try {
    const r = await generarPendientesDeHoyImpreso(
      quien.cliente,
      filtro,
      quien.captura.tipo === "jefe" ? null : (quien.captura.personalId ?? null),
    );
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
