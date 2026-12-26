import { codigoDeSqlstate, type ErrorDeBase } from "@/lib/datos/errores";
import { choqueDeError, type Visto } from "@/lib/dominio/guardado";
import {
  materialUsadoDe,
  type CargaUsado,
  type MaterialUsadoVista,
  type PiezaParaUsar,
  type UsadoVisto,
} from "@/lib/material/usado";
import type { Json } from "@/tipos/bd";
import {
  DATOS,
  escrito,
  esId,
  esVersion,
  fallo,
  lectura,
  mal,
  type ClienteSupabase,
  type ResultadoConChoque,
  type Salida,
} from "./comun";
import { buscarPiezas } from "./pedido";

/**
 * El material usado en una cirugía (1288), con la sesión de quien captura: la base saca de ahí el
 * servicio y la unidad. Aquí nunca salen precios, contratos ni proveedores: se congelan en la base y
 * solo los lee la jefatura (public.material_usado_costos).
 */
const NO_LEYO = "No se pudo leer el material usado. Vuelve a intentarlo.";

function mensaje(error: ErrorDeBase, otro: string): string {
  switch (codigoDeSqlstate(error.code)) {
    case "sin_permiso":
      return "Tu sesión no puede hacer esto. Vuelve a entrar.";
    case "conflicto_version":
      return "Alguien más registró el material de esta cirugía. Vuelve a abrirlo.";
    case "no_encontrado":
      return "Esa cirugía ya no está aquí. Vuelve a cargar.";
    case "dato_invalido":
    case "regla":
      return error.message ? `${error.message.replace(/\.$/, "")}.` : otro;
    default:
      return otro;
  }
}

export async function leerMaterialUsado(
  cliente: ClienteSupabase,
  cirugiaId: unknown,
): Promise<Salida<MaterialUsadoVista>> {
  if (!esId(cirugiaId)) return mal(DATOS);
  const { data, error } = await cliente
    .schema("app")
    .rpc("material_usado_de", { p_cirugia: cirugiaId });
  if (error) return fallo(error, mensaje(error, NO_LEYO));
  return lectura({ ok: true, valor: materialUsadoDe(data) });
}

/**
 * Guarda lo usado, completo o no. `version`: la leída (null la primera vez). `visto`: lo anotado al abrir;
 * con él se guarda pieza por pieza y solo choca la misma pieza (1455).
 */
export async function guardarMaterialUsado(
  cliente: ClienteSupabase,
  cirugiaId: unknown,
  carga: CargaUsado,
  version: number | null,
  clave: string,
  visto?: Visto<UsadoVisto> | null,
): Promise<{ resultado: ResultadoConChoque<MaterialUsadoVista>; refrescar: boolean }> {
  if (!esId(cirugiaId) || !esId(clave) || !carga || (version !== null && !esVersion(version)))
    return mal(DATOS);
  const { data, error } = await cliente.schema("app").rpc("fn_guardar_material_usado", {
    p_cirugia: cirugiaId,
    p_datos: carga as unknown as Json,
    p_version: version ?? undefined,
    p_clave: clave,
    p_visto: (visto ?? undefined) as Json | undefined,
  });
  const choque = error && choqueDeError(error);
  if (choque)
    return {
      resultado: { ok: false, error: "Alguien más ya anotó lo mismo.", choque },
      refrescar: false,
    };
  if (error) return fallo(error, mensaje(error, "No se pudo guardar. Vuelve a intentarlo."));
  return escrito({ ok: true, valor: materialUsadoDe(data) });
}

export interface FaltaMaterialUsado {
  cirugiaId: string;
  paciente: string;
  procedimiento: string;
  dia: string;
  falta: string[];
}

/** «Falta material usado»: las cirugías cerradas del servicio que quedaron pendientes. */
export async function leerFaltaMaterialUsado(
  cliente: ClienteSupabase,
): Promise<Salida<FaltaMaterialUsado[]>> {
  const { data, error } = await cliente.schema("app").rpc("material_usado_pendiente");
  if (error) return fallo(error, mensaje(error, NO_LEYO));
  return lectura({
    ok: true,
    valor: (data ?? []).map((f) => ({
      cirugiaId: f.cirugia_id,
      paciente: f.paciente,
      procedimiento: f.procedimiento,
      dia: f.dia,
      falta: f.falta,
    })),
  });
}

/** «Agregar del catálogo», con qué medida se anota de cada pieza (1287). */
export async function buscarPiezasUsadas(
  cliente: ClienteSupabase,
  texto: unknown,
): Promise<Salida<PiezaParaUsar[]>> {
  const s = await buscarPiezas(cliente, texto);
  if (!s.resultado.ok) return { ...s, resultado: s.resultado };
  const piezas = s.resultado.valor;
  if (!piezas.length) return lectura({ ok: true, valor: [] });
  const { data, error } = await cliente
    .from("claves_material_nacional")
    .select("clave, pide_medida, medida_min, medida_max")
    .in(
      "clave",
      piezas.map((p) => p.clave),
    );
  if (error) return fallo(error, mensaje(error, "No se pudo buscar."));
  const medidas = new Map(data.map((m) => [m.clave, m]));
  return lectura({
    ok: true,
    valor: piezas.map((p) => {
      const m = medidas.get(p.clave);
      return {
        clave: p.clave,
        nombre: p.nombreCorto,
        medida: null,
        pide: m?.pide_medida === "mm" || m?.pide_medida === "orificios" ? m.pide_medida : null,
        min: m?.medida_min ?? null,
        max: m?.medida_max ?? null,
      };
    }),
  });
}
