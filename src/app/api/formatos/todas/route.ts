import { connection } from "next/server";
import { SIN_COMPROBAR, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { capturaVigente } from "@/lib/datos/censo/exigir-captura";
import {
  ErrorFormato,
  generarOriginales,
  generarSolicitudesJuntas,
  normalizarHojasPedidas,
  normalizarSolicitudesJuntas,
} from "@/lib/servidor/formatos";

/**
 * «Imprimir todas» de Pendientes (p9): UN PDF con la hoja de cada solicitud que falta imprimir. El
 * cuerpo trae solo los pendientes y la clave de cada impresión (`{ pendientes: [{ pendienteId,
 * clave }] }`); todo se busca con la sesión de quien pide, dentro de su servicio. Servicio, unidad y
 * persona salen de la sesión, nunca del cuerpo. Responde el PDF y, en `X-Formatos-Emitidos`, las
 * hojas registradas (`id` separados por coma, en el orden del PDF) para marcarlas impresas cuando
 * salgan. Con `{ hojas: [id] }`, las hojas ya registradas otra vez, con su folio y sin registrar nada
 * («No se imprimió» vuelve a abrir la impresión). Las que ya no dicen lo de hoy van aparte, en
 * `X-Formatos-Por-Revisar`, y no en el PDF, salvo con `{ hojas, ver: true }`, que las trae para mirarlas; si
 * todas quedaron por revisar, responde 204.
 *
 * FRONTERA: hojas en papel que se entregan en mano. Nada se envía a ningún sistema.
 */
export async function POST(peticion: Request) {
  await connection();
  let cuerpo: unknown;
  try {
    const texto = await peticion.text();
    if (texto.length > 16_384) return fallo(413, "El pedido es demasiado grande.");
    cuerpo = texto ? JSON.parse(texto) : null;
  } catch {
    return fallo(400, "No se entendió qué imprimir.");
  }
  const quien = await capturaVigente();
  if (quien === SIN_COMPROBAR) return fallo(503, TEXTO_SIN_COMPROBAR);
  if (!quien) return fallo(401, "Tu sesión terminó. Vuelve a entrar con tu enlace.");
  if (quien.captura.tipo === "dispositivo" && !quien.captura.personalId) {
    return fallo(403, "Elige tu nombre antes de imprimir.");
  }
  try {
    const hojas = normalizarHojasPedidas(cuerpo);
    const r = hojas
      ? await generarOriginales(quien.cliente, hojas.ids, { ver: hojas.ver })
      : await generarSolicitudesJuntas(quien.cliente, normalizarSolicitudesJuntas(cuerpo));
    const comunes = {
      "Cache-Control": "private, no-store, max-age=0",
      "X-Formatos-Omitidos": String(r.omitidas.length),
      // En el mismo orden: la hoja, su pendiente, su folio y qué cambió («motivo+diagnostico»).
      "X-Formatos-Por-Revisar": r.porRevisar.map((x) => x.id).join(","),
      "X-Formatos-Por-Revisar-De": r.porRevisar.map((x) => x.pendienteId).join(","),
      "X-Formatos-Por-Revisar-Folios": r.porRevisar.map((x) => x.folio).join(","),
      "X-Formatos-Cambio": r.porRevisar.map((x) => x.cambio.join("+")).join(","),
      // De eso, lo que se puso a mano; «no» si nada, para que cada una quede en su lugar.
      "X-Formatos-A-Mano": r.porRevisar.map((x) => x.aMano.join("+") || "no").join(","),
    };
    if (!r.pdf) return new Response(null, { status: 204, headers: comunes });
    return new Response(new Uint8Array(r.pdf), {
      headers: {
        ...comunes,
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${r.archivo}"`,
        "X-Content-Type-Options": "nosniff",
        "X-Formato-Hojas": String(r.hojas),
        "X-Formatos-Emitidos": r.emitidas.map((e) => e.id).join(","),
        // El pendiente de cada hoja, en el mismo orden: para decir cuál no se pudo marcar.
        "X-Formatos-Pendientes": r.emitidas.map((e) => e.pendienteId).join(","),
        "X-Formatos-Folios": r.emitidas.map((e) => e.folio).join(","),
      },
    });
  } catch (e) {
    if (e instanceof ErrorFormato) return fallo(e.estado, e.message);
    return fallo(500, "No se pudieron generar las solicitudes. Vuelve a intentarlo.");
  }
}

function fallo(estado: number, mensaje: string): Response {
  return new Response(mensaje, {
    status: estado,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
