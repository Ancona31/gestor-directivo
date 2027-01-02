"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import {
  contestarCaso,
  darPaso,
  descartarQueja,
  guardarAnuncio,
  guardarHorario,
  guardarListaEnTele,
  guardarRespuestas,
  guardarTextos,
  moverPagina,
  pasarTurno,
  quitarTurno,
  type ContestarCaso,
  type RespuestasDelJefe,
  type ResultadoDelHorario,
  type TextosDelJefe,
} from "@/lib/datos/atencion";
import { comprobarJefe, type Resultado, type SesionJefe } from "@/lib/datos/jefatura/comun";
import { clienteServidor } from "@/lib/datos/servidor";
import type {
  AccionTele,
  DescartarQueja,
  CambioDeAnuncio,
  CambioDeLista,
  CambioDePagina,
  EnlaceDeLaTele,
  EnlaceDelPaciente,
  ParteDelHorario,
  PasoDelTurno,
  Quejas,
} from "@/lib/dominio/atencion";
import { enlaceDeLaTele, enlaceDelPaciente, quejasDeOtroMes } from "@/lib/servidor/atencion";
import { origenPublico } from "@/lib/servidor/origen";

/** Atención a pacientes: cada acción arma la sesión del jefe, llama a su operación y refresca si hace falta. */
async function conJefe<R extends Resultado<unknown>>(
  hacer: (s: SesionJefe) => Promise<{ resultado: R; refrescar: boolean }>,
): Promise<R | { ok: false; error: string }> {
  const s = await comprobarJefe(await clienteServidor());
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: "Tu sesión de jefe terminó. Vuelve a entrar." };
  const r = await hacer(s);
  if (r.refrescar) refresh();
  return r.resultado;
}

export async function llamarTurno(
  turno: string | null,
  visto: string | null,
  clave: string,
): Promise<Resultado<{ ahora: string | null }>> {
  return conJefe((s) => pasarTurno(s, turno, visto, clave));
}

export async function darPasoDelTurno(
  turno: string,
  paso: PasoDelTurno,
  clave: string,
): Promise<Resultado> {
  return conJefe((s) => darPaso(s, turno, paso, clave));
}

export async function quitarElTurno(
  turno: string,
  quitar: boolean,
  clave: string,
): Promise<Resultado> {
  return conJefe((s) => quitarTurno(s, turno, quitar, clave));
}

export async function guardarHorarioDeTurnos(
  partes: ParteDelHorario[],
): Promise<ResultadoDelHorario> {
  return conJefe((s) => guardarHorario(s, partes));
}

export async function direccionDeLaTele(
  accion: AccionTele,
  visto: string | null,
): Promise<Resultado<EnlaceDeLaTele>> {
  const origen = origenPublico(await headers());
  return conJefe((s) => enlaceDeLaTele(s, accion, visto, origen));
}

export async function direccionDelPaciente(
  accion: AccionTele,
  visto: string | null,
): Promise<Resultado<EnlaceDelPaciente>> {
  const origen = origenPublico(await headers());
  return conJefe((s) => enlaceDelPaciente(s, accion, visto, origen));
}

export async function cambiarPagina(c: CambioDePagina): Promise<Resultado> {
  return conJefe((s) => moverPagina(s, c));
}

export async function quejasDe(mes: string): Promise<Resultado<Quejas>> {
  return conJefe((s) => quejasDeOtroMes(s, mes));
}

export async function descartar(d: DescartarQueja): Promise<Resultado> {
  return conJefe((s) => descartarQueja(s, d));
}

export async function contestarPaciente(c: ContestarCaso): Promise<Resultado> {
  return conJefe((s) => contestarCaso(s, c));
}

export async function guardarMisRespuestas(r: RespuestasDelJefe): Promise<Resultado> {
  return conJefe((s) => guardarRespuestas(s, r));
}

export async function guardarTextosDeIncapacidad(t: TextosDelJefe): Promise<Resultado> {
  return conJefe((s) => guardarTextos(s, t));
}

export async function cambiarAnuncio(a: CambioDeAnuncio): Promise<Resultado> {
  return conJefe((s) => guardarAnuncio(s, a));
}

export async function cambiarListaEnTele(c: CambioDeLista): Promise<Resultado> {
  return conJefe((s) => guardarListaEnTele(s, c));
}
