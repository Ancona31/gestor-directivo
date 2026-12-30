import { connection } from "next/server";
import { SIN_COMPROBAR, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { CABECERA_DEL_VALE } from "@/lib/material/pedido";
import { capturaVigente } from "@/lib/datos/censo/exigir-captura";
import { respuestaPDF } from "@/lib/pdf/respuesta";
import { generarVale } from "@/lib/servidor/material/vale";

/**
 * El vale de material en PDF: `?cirugia=<id>` o `?estancia=<id>`. El servicio y la unidad salen de la
 * sesión (la base), nunca de la ruta. Sin caché.
 *
 * FRONTERA: hoja en papel que se entrega en mano. Nada se envía a ningún sistema.
 */
export async function GET(peticion: Request) {
  await connection();
  const q = new URL(peticion.url).searchParams;
  const cirugia = q.get("cirugia");
  const estancia = q.get("estancia");
  if ((cirugia === null) === (estancia === null)) return fallo(400, "No se entendió qué imprimir.");
  const quien = await capturaVigente();
  if (quien === SIN_COMPROBAR) return fallo(503, TEXTO_SIN_COMPROBAR);
  if (!quien) return fallo(401, "Tu sesión terminó. Vuelve a entrar.");
  try {
    const r = await generarVale(
      quien.cliente,
      cirugia !== null ? { cirugiaId: cirugia } : { estanciaId: estancia ?? "" },
    );
    if (!r.ok) return fallo(409, r.error);
    const respuesta = respuestaPDF(r.pdf, r.archivo);
    // A nombre de quién salió esta hoja: al imprimirla se compara con quien toca (1516).
    respuesta.headers.set(CABECERA_DEL_VALE, r.persona ?? "");
    return respuesta;
  } catch {
    return fallo(500, "No se pudo generar el vale. Vuelve a intentarlo.");
  }
}

function fallo(estado: number, mensaje: string): Response {
  return new Response(mensaje, {
    status: estado,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
