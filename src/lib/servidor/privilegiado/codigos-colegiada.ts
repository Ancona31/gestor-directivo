import { generarCodigo, type TipoCodigo } from "@/lib/acceso/codigos";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { esModerador } from "@/lib/datos/acceso";
import { comoBytea, huellaCodigo, pimientaActual } from "./pimienta";

/**
 * Códigos de un solo uso que da el moderador de la colegiada (0810; plan técnico de Acceso §8): el
 * de la hoja (alta, 8 caracteres, 7 días; también en el alta en bloque) y el de PIN olvidado (6,
 * 10 minutos, con la huella del moderador confirmada hace menos de 5 min). Como los de la
 * jefatura (pimienta.ts::codigosParaJefatura): sin ids libres, PRIMERO comprueba que la sesión es
 * la de un moderador vigente (app.es_moderador(), con su segundo factor) y solo entonces genera
 * los códigos y sus huellas con la pimienta. La base nunca ve un código en claro y vuelve a
 * comprobar al moderador, a cada persona (de SU colegiada) y la huella reciente.
 */
export interface CodigoGenerado {
  codigo: string;
  /** bytea para PostgREST («\\x…»): fn_nuevo_codigo_alta y fn_dar_codigo_pin. */
  huella: string;
  /** 64 hex: el campo «huella» de cada elemento de fn_alta_colegiada_en_bloque. */
  huellaHex: string;
}

/** Null si quien llama no modera ahora (o se pidió un número fuera de 1–200). */
export async function codigosParaModerador(
  cliente: ClienteSupabase,
  tipo: TipoCodigo,
  cuantos = 1,
): Promise<CodigoGenerado[] | null> {
  if (!Number.isInteger(cuantos) || cuantos < 1 || cuantos > 200) return null;
  if (!(await esModerador(cliente).catch(() => false))) return null;
  const pimienta = pimientaActual();
  return Array.from({ length: cuantos }, () => {
    const codigo = generarCodigo(tipo);
    const bytes = huellaCodigo(pimienta, codigo);
    return { codigo, huella: comoBytea(bytes), huellaHex: bytes.toString("hex") };
  });
}
