/**
 * Un registro hecho por error (1497): «Retirar por error» (el jefe) y «Anular ingreso» (quien ingresó, en sus primeros minutos)
 * sacan al paciente del censo sin egreso y, en el mismo guardado, cancelan la cirugía que se pidió en él. La que ya venía de
 * consulta externa solo se separa: conserva fecha, sala y material. Quién puede, hasta cuándo y qué se quita lo decide la base.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { conUnReintento } from "@/lib/datos/errores";
import type { CirugiaDeRegreso, CirugiaVista } from "@/lib/dominio/censo/egreso-con-cirugia";
import type { CirugiasDelRegistro, RegistroQuitado } from "@/lib/dominio/censo/registro-por-error";
import {
  abiertasDe,
  quitadasDe,
  regresadasDe,
  separadasDe,
  vistasParaLaBase,
  vistasValidas,
} from "./egreso-con-cirugia";
import { ErrorCenso, errorCenso } from "./errores";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MOTIVO_ANULADO = "Anulado desde el aviso del ingreso";

type Contestado = {
  registro?: string | null;
  quirofano?: unknown;
  se_deshace?: boolean;
  deshacer_min?: number;
};

const exigirPaciente = (estanciaId: string) => {
  if (!UUID.test(String(estanciaId)))
    throw new ErrorCenso("dato_invalido", "No se reconoce al paciente.");
};

/** Las que se cancelarían y las que solo se separan: para decirlo antes de confirmar. */
export async function leerCirugiasDelRegistro(
  cliente: ClienteSupabase,
  estanciaId: string,
): Promise<CirugiasDelRegistro> {
  exigirPaciente(estanciaId);
  const { data, error } = await cliente
    .schema("app")
    .rpc("cirugias_para_retirar", { p_estancia: estanciaId });
  if (error) throw errorCenso(error);
  return { cirugias: abiertasDe(data), separadas: separadasDe(data) };
}

/** Se cancelaría una que no se veía, o cambió: no se guardó nada; se contesta lo que hay ahora. */
async function quitar(
  cliente: ClienteSupabase,
  estanciaId: string,
  anular: boolean,
  guardar: () => PromiseLike<{
    data: unknown;
    error: { code: string; message: string; hint: string; details: string } | null;
  }>,
): Promise<RegistroQuitado> {
  const { data, error } = await conUnReintento(guardar);
  if (error?.hint === "cirugia_cambio")
    return { hecho: false, ...(await leerCirugiasDelRegistro(cliente, estanciaId)) };
  if (error) throw errorCenso(error);
  const r = data as Contestado | null;
  return {
    hecho: true,
    registro: r?.registro ?? null,
    quitadas: quitadasDe(r?.quirofano),
    separadas: separadasDe(r?.quirofano),
    // Al jefe la base siempre lo deja; a quien anuló se lo contesta.
    seDeshace: !anular || r?.se_deshace === true,
    minutos: r?.deshacer_min ?? null,
  };
}

/** Solo el jefe, con motivo: saca al paciente del censo «por error», sin egreso y fuera de toda estadística. */
export async function retirarDelCenso(
  cliente: ClienteSupabase,
  estanciaId: string,
  motivo: string,
  vistas: readonly CirugiaVista[] = [],
): Promise<RegistroQuitado> {
  exigirPaciente(estanciaId);
  const escrito = String(motivo ?? "").trim();
  if (!escrito) throw new ErrorCenso("dato_invalido", "Escribe el motivo.");
  return quitar(cliente, estanciaId, false, () =>
    cliente.schema("app").rpc("fn_retirar_del_censo", {
      p_estancia: estanciaId,
      p_motivo: escrito,
      p_cirugia: { vistas: vistasParaLaBase(vistasValidas(vistas)) },
    }),
  );
}

/**
 * Anula el ingreso en sus primeros minutos (`anular_ingreso_min`, 15 de fábrica): quien lo hizo o el jefe. Libera la cama, cancela
 * sus pendientes y devuelve el turno del rol si nadie lo usó después. Repetir no hace nada.
 */
export async function anularIngreso(
  cliente: ClienteSupabase,
  estanciaId: string,
  vistas: readonly CirugiaVista[] = [],
): Promise<RegistroQuitado> {
  exigirPaciente(estanciaId);
  return quitar(cliente, estanciaId, true, () =>
    cliente.schema("app").rpc("fn_anular_ingreso", {
      p_estancia: estanciaId,
      p_motivo: MOTIVO_ANULADO,
      p_cirugia: { vistas: vistasParaLaBase(vistasValidas(vistas)) },
    }),
  );
}

/**
 * Lo regresa al censo: el jefe siempre; quien lo anuló, lo suyo y en su plazo. `registro`: cuál se vio; si después se volvió a
 * retirar, la base no lo toca. Su cirugía regresa si su lugar sigue libre; si no, queda por programar.
 */
export async function deshacerRegistro(
  cliente: ClienteSupabase,
  estanciaId: string,
  registro: string | null,
): Promise<{ cama: string | null; cirugias: CirugiaDeRegreso[] }> {
  exigirPaciente(estanciaId);
  // Sin saber cuál, no se deshace a ciegas.
  if (!registro || Number.isNaN(Date.parse(registro)))
    throw new ErrorCenso(
      "dato_invalido",
      "No se sabe cuál registro deshacer. Búscalo en Jefatura.",
    );
  const { data, error } = await conUnReintento(() =>
    cliente
      .schema("app")
      .rpc("fn_deshacer_registro_error", { p_estancia: estanciaId, p_registro: registro }),
  );
  if (error) throw errorCenso(error);
  const r = data as { cama?: string | null; quirofano?: unknown } | null;
  return { cama: r?.cama ?? null, cirugias: regresadasDe(r?.quirofano) };
}
