import { connection } from "next/server";
import { SIN_COMPROBAR, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { capturaVigente } from "@/lib/datos/censo/exigir-captura";
import { ErrorImpreso, generarCensoImpreso } from "@/lib/servidor/censo-impreso";

/**
 * PDF del censo del servicio de la sesión (botón «Imprimir» del censo). Sin parámetros: el
 * servicio y la unidad salen de la sesión (la RLS), nunca del pedido. Nada se guarda en caché.
 * Con cacheComponents la ruta corre en Node por omisión y no admite `runtime`.
 */
export async function GET() {
  return imprimir(null);
}

/**
 * Imprimir = lo que está en pantalla (ronda del 2 dic, punto 18): el cuerpo trae la pestaña
 * abierta, sus filtros y (en «Mi vista») sus columnas, y las opciones del modal de impresión
 * (`opciones`: estilo, color, tamaño, columnas, filtros; puntos 34–37), cada una de una lista
 * cerrada. Solo presentación, normalizada: quita filas y acomoda columnas de lo que se lee con la
 * sesión; nada del cuerpo elige servicio, unidad ni pacientes. Es también la vista previa del
 * modal: cada PDF que sale queda en la bitácora.
 */
export async function POST(peticion: Request) {
  let cuerpo: unknown = null;
  try {
    const texto = await peticion.text();
    if (texto.length > 32_768) return fallo(413, "La vista es demasiado grande para imprimir.");
    cuerpo = texto ? JSON.parse(texto) : null;
  } catch {
    return fallo(400, "No se entendió la vista a imprimir.");
  }
  return imprimir(cuerpo);
}

async function imprimir(presentacion: unknown): Promise<Response> {
  await connection();
  const quien = await capturaVigente();
  if (quien === SIN_COMPROBAR) return fallo(503, TEXTO_SIN_COMPROBAR);
  if (!quien) return fallo(401, "Tu sesión terminó. Vuelve a entrar con tu enlace.");
  if (quien.captura.tipo === "dispositivo" && !quien.captura.personalId) {
    return fallo(403, "Elige tu nombre antes de imprimir el censo.");
  }
  try {
    // «Mis pacientes»: quien imprime sale de la sesión, nunca del cuerpo del pedido.
    const r = await generarCensoImpreso(
      quien.cliente,
      undefined,
      new Date(),
      presentacion,
      quien.captura.personalId,
    );
    const t = r.tiempos;
    return new Response(new Uint8Array(r.pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${r.archivo}"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
        "Server-Timing": `lectura;dur=${t.lectura}, censo;dur=${t.censo}, registro;dur=${t.registro}, pdf;dur=${t.render}`,
        // Lo que dice el modal: «8 de 30 · filtrado» y cuántas hojas.
        "X-Censo-Pacientes": String(r.pacientes),
        "X-Censo-Total": String(r.total),
        "X-Censo-Hojas": String(r.hojas),
      },
    });
  } catch (e) {
    if (e instanceof ErrorImpreso) return fallo(e.estado, e.message);
    return fallo(500, "No se pudo generar el censo. Vuelve a intentarlo.");
  }
}

function fallo(estado: number, mensaje: string): Response {
  return new Response(mensaje, {
    status: estado,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
