import { comprobar, SIN_COMPROBAR, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { identidadLeida } from "@/lib/datos/acceso";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { codigoDeSqlstate } from "@/lib/datos/errores";

/**
 * El QR de la hoja quirúrgica y del paquete de urgencia: `/q/<código>`.
 *
 * Un solo QR por cirugía (0966): el código vive en `cirugias.codigo_qr` (64 hexadecimales al azar),
 * es el mismo en cada impresión y reimpresión y no cambia al reprogramar. Los QR impresos antes
 * (token con huella en `privado.tokens_recurso`) siguen sirviendo: la base los reconoce también.
 *  - lo canjea `app.cirugia_de_qr(p_codigo)` con la sesión de captura del MISMO servicio y unidad
 *    (jefe, suplente, médico de base, residente, con nombre): devuelve la cirugía;
 *  - si la cirugía ya se cerró, se suspendió o se canceló (o ya no tiene fecha), lo dice en llano
 *    (P0001, el estado en el hint). Una suspendida que se reprograma vuelve a servir con el mismo QR;
 *  - «no hay sesión» no es «no pude leerla»: si falló la lectura, no se pide el nombre ni se deja entrar; se dice y se
 *    reintenta con el mismo QR.
 */

const FORMA = /^[A-Za-z0-9_-]{16,128}$/;

export const esTokenConForma = (token: string) => FORMA.test(token);

/** Cómo terminó la cirugía de un QR que ya no acepta cierre. */
export const MOTIVOS_TERMINADA = ["realizada", "suspendida", "cancelada", "sin_fecha"] as const;
export type MotivoTerminada = (typeof MOTIVOS_TERMINADA)[number];

export type CanjeQr =
  | { resultado: "ok"; cirugiaId: string }
  /** Sin sesión de captura del servicio (o sin nombre): pedir nombre y PIN. */
  | { resultado: "identificarse" }
  /** Falló la lectura: volver a intentarlo. */
  | { resultado: typeof SIN_COMPROBAR; mensaje: string }
  | { resultado: MotivoTerminada | "no_sirve"; mensaje: string };

export async function canjearQr(cliente: ClienteSupabase, token: string): Promise<CanjeQr> {
  if (!esTokenConForma(token)) return { resultado: "no_sirve", mensaje: "Este QR no sirve." };
  const { data, error } = await cliente.schema("app").rpc("cirugia_de_qr", { p_codigo: token });
  if (!error && typeof data === "string") return { resultado: "ok", cirugiaId: data };
  // Vencida o mal firmada (PostgREST, antes de llegar a la base) es lo mismo que sin sesión.
  const codigo = error?.code === "PGRST301" ? "sin_permiso" : codigoDeSqlstate(error?.code);
  switch (codigo) {
    case "sin_permiso": {
      // Si el servicio de cuentas no contestó, la petición llega a la base como si no trajera sesión.
      const identidad = await comprobar(identidadLeida(cliente));
      if (identidad === SIN_COMPROBAR)
        return { resultado: SIN_COMPROBAR, mensaje: TEXTO_SIN_COMPROBAR };
      return { resultado: "identificarse" };
    }
    case "regla": {
      const motivo = (MOTIVOS_TERMINADA as readonly string[]).includes(error?.hint ?? "")
        ? (error?.hint as MotivoTerminada)
        : "realizada";
      return { resultado: motivo, mensaje: error?.message || "Esta cirugía ya se cerró." };
    }
    case "no_encontrado":
      return { resultado: "no_sirve", mensaje: "Este QR no es de tu servicio o ya no sirve." };
    default:
      console.error("no se pudo leer el QR de cierre", error?.code, error?.message);
      return { resultado: SIN_COMPROBAR, mensaje: TEXTO_SIN_COMPROBAR };
  }
}
