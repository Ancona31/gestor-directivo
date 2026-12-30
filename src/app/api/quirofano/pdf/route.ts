import { headers } from "next/headers";
import { connection } from "next/server";
import { SIN_COMPROBAR, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { capturaVigente } from "@/lib/datos/censo/exigir-captura";
import { clienteServidor } from "@/lib/datos/servidor";
import { origenPublico } from "@/lib/servidor/origen";
import {
  ErrorImpresoQuirofano,
  generarActaColegiada,
  generarComprobante,
  generarHojaDeCirugia,
  generarHojaDelDia,
  generarHojasQuirurgicas,
  generarProgramacionOficial,
  normalizarPedidoQuirofano,
} from "@/lib/servidor/quirofano/impresos";
import { ErrorPaquete, generarPaqueteUrgencia } from "@/lib/servidor/quirofano/paquete-urgencia";

/**
 * PDF de los impresos de Quirófano (Q3A; plan técnico §4.1): un POST (o GET) por tipo, como
 * `api/formatos`. Cuerpo: `{ tipo: "hoja_dia" | "hoja_quirurgica", fecha: "AAAA-MM-DD",
 * programaciones?: uuid[] (solo hoja_quirurgica: «imprimir/reimprimir su hoja»), clave?: uuid }`,
 * `{ tipo: "hoja_quirurgica", cirugia: uuid }` (la hoja de una cirugía desde la ficha de Piso) o
 * `{ tipo: "paquete_urgencia",
 * cirugia: uuid }` (Q3C, plegado aquí en I4). La hoja de UNA cirugía la imprime todo el servicio
 * con su nombre, también la primera vez (0966, 0972); todas las del día o varias a la vez, el jefe o
 * su suplente (la base responde 403 con su mensaje en llano). Todo se normaliza contra
 * listas cerradas; el servicio y la unidad salen de la sesión (la base), nunca del cuerpo. Nada se
 * guarda en caché (`no-store`). `{ tipo: "acta", acta: uuid }` (E4C): el acta o un anexo de la
 * colegiada, tal como se guardó; `{ tipo: "programacion_oficial", dias: ["AAAA-MM-DD"…], version?, ver? }`
 * (1246): la programación oficial de esos días, o una versión de uno. Los dos, SOLO moderadores: lo comprueba la
 * base con la sesión (403 si no). `{ tipo: "comprobante", solicitud: uuid }` (1591): el papel que se lleva el paciente; lo
 * imprimen quien mandó la solicitud y la jefatura. Vale y concentrado llegan con sus paquetes.
 *
 * FRONTERA: hojas en papel que se entregan en mano. Nada se envía a ningún sistema.
 */
export async function POST(peticion: Request) {
  await connection();
  let cuerpo: unknown;
  try {
    const texto = await peticion.text();
    if (texto.length > 8_192) return fallo(413, "El pedido es demasiado grande.");
    cuerpo = texto ? JSON.parse(texto) : null;
  } catch {
    return fallo(400, "No se entendió qué imprimir.");
  }
  return imprimir(cuerpo);
}

/**
 * Lo mismo por GET (`?tipo=&fecha=&programaciones=a,b&clave=` o `?tipo=hoja_quirurgica&cirugia=`):
 * la vista previa de impresión de siempre (`HojaImprimirPDF`) pide su PDF así. Igual de cerrado que
 * el POST.
 */
export async function GET(peticion: Request) {
  await connection();
  const q = new URL(peticion.url).searchParams;
  const programaciones = q.get("programaciones");
  return imprimir({
    tipo: q.get("tipo"),
    fecha: q.get("fecha"),
    programaciones: programaciones ? programaciones.split(",") : null,
    clave: q.get("clave"),
    cirugia: q.get("cirugia"),
    acta: q.get("acta"),
    dias: q.get("dias"),
    version: q.get("version"),
    ver: q.get("ver"),
    solicitud: q.get("solicitud"),
  });
}

async function imprimir(cuerpo: unknown): Promise<Response> {
  const pedido = normalizarPedidoQuirofano(cuerpo);
  if (!pedido) return fallo(400, "No se entendió qué imprimir.");
  // E4C / P4: el acta y la programación oficial de la colegiada las imprimen SOLO los moderadores
  // (con o sin jefatura, sin captura de Piso): la base decide con la sesión (app.acta_colegiada
  // con «exportar», app.fn_mesa_papel_oficial) y responde 403 a los demás.
  if (pedido.tipo === "acta" || pedido.tipo === "programacion_oficial") {
    try {
      const cliente = await clienteServidor();
      return pdfDe(
        pedido.tipo === "acta"
          ? await generarActaColegiada(cliente, pedido.acta)
          : await generarProgramacionOficial(cliente, pedido),
      );
    } catch (e) {
      if (e instanceof ErrorImpresoQuirofano) return fallo(e.estado, e.message);
      return fallo(500, "No se pudo generar el documento. Vuelve a intentarlo.");
    }
  }
  const quien = await capturaVigente();
  if (quien === SIN_COMPROBAR) return fallo(503, TEXTO_SIN_COMPROBAR);
  if (!quien) return fallo(401, "Tu sesión terminó. Vuelve a entrar con tu enlace.");
  if (
    pedido.tipo === "paquete_urgencia" &&
    quien.captura.tipo === "dispositivo" &&
    !quien.captura.personalId
  )
    return fallo(403, "Elige tu nombre antes de imprimir.");
  try {
    const r =
      pedido.tipo === "paquete_urgencia"
        ? await generarPaqueteUrgencia(
            quien.cliente,
            pedido.cirugia,
            origenPublico(await headers()),
          )
        : pedido.tipo === "comprobante"
          ? await generarComprobante(
              quien.cliente,
              pedido.solicitud,
              origenPublico(await headers()),
            )
          : pedido.tipo === "hoja_de_cirugia"
            ? await generarHojaDeCirugia(
                quien.cliente,
                pedido.cirugia,
                origenPublico(await headers()),
              )
            : pedido.tipo === "hoja_dia"
              ? await generarHojaDelDia(quien.cliente, pedido.fecha, pedido.clave)
              : await generarHojasQuirurgicas(
                  quien.cliente,
                  pedido.fecha,
                  pedido.programaciones,
                  pedido.clave,
                  origenPublico(await headers()),
                );
    return pdfDe(r);
  } catch (e) {
    if (e instanceof ErrorImpresoQuirofano || e instanceof ErrorPaquete)
      return fallo(e.estado, e.message);
    return fallo(500, "No se pudo generar la hoja. Vuelve a intentarlo.");
  }
}

function pdfDe(r: { pdf: Buffer; archivo: string; hojas: number }): Response {
  return new Response(new Uint8Array(r.pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${r.archivo}"`,
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "X-Quirofano-Hojas": String(r.hojas),
    },
  });
}

function fallo(estado: number, mensaje: string): Response {
  return new Response(mensaje, {
    status: estado,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
