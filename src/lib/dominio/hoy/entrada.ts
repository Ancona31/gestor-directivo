/**
 * La entrada a «Pendientes» del Resumen de piso (docs/especificacion/entrada-de-piso.md): cuántos
 * pacientes tienen pendientes, cuántos prioritarios faltan, cuál se enseña y a dónde lleva cada
 * toque. Se arma del censo del día y de los prioritarios ya leídos, y se cuenta con la regla de
 * «Pendientes» (`contarPendientes`): el número es el que se ve al entrar. Puro.
 */
import type { PendienteAbierto } from "../censo";
import { contarPendientes, type CuentaDePendientes, type FiltroDeHoy } from "../pendientes-de-hoy";
import {
  corto,
  elQueSeMuestra,
  estadoCorto,
  haceCuanto,
  textoDe,
  type BotonPrioritario,
  type LecturaPrioritarios,
  type Prioritario,
} from "../prioritarios";
import { RUTA_PENDIENTES_DE_HOY } from "@/lib/navegacion/bloques";
import type { Rol } from "./ahora";

export interface EntradaDePendientes extends CuentaDePendientes {
  /** Para residentes, en grande; para el jefe y los médicos de base, en dos líneas. */
  enGrande: boolean;
  /** El prioritario que se enseña y lo que puede hacer con él quien mira. */
  muestra: { p: Prioritario; boton: BotonPrioritario; escalon: boolean } | null;
  /** Todos los del piso. */
  hrefTodos: string;
  hrefPrioritarios: string;
}

const conFiltro = (f: FiltroDeHoy) => `${RUTA_PENDIENTES_DE_HOY}?filtro=${f}`;

export function entradaDePendientes(e: {
  rol: Rol;
  pacientes: readonly {
    estancia_id: string;
    pendientes: readonly Pick<PendienteAbierto, "id" | "prioritario" | "del_jefe">[];
  }[];
  prioritarios: Pick<LecturaPrioritarios, "activos" | "soyResidente">;
  /** Lo que se acaba de completar aquí y la lectura todavía trae abierto. */
  oculto?: (pendienteId: string) => boolean;
}): EntradaDePendientes {
  const oculto = e.oculto ?? (() => false);
  const enGrande = e.rol === "residente";
  const cuenta = contarPendientes(
    e.pacientes.flatMap((p) =>
      p.pendientes
        .filter((x) => !oculto(x.id))
        .map((x) => ({
          estanciaId: p.estancia_id,
          prioritario: x.prioritario,
          delJefe: x.del_jefe,
        })),
    ),
  );
  return {
    ...cuenta,
    enGrande,
    muestra: elQueSeMuestra({
      activos: e.prioritarios.activos.filter((x) => !oculto(x.pendienteId)),
      soyResidente: e.prioritarios.soyResidente && enGrande,
    }),
    // Al médico de base la lista le abre en «Míos»: aquí se le contaron todos.
    hrefTodos: e.rol === "medico_base" ? conFiltro("todos") : RUTA_PENDIENTES_DE_HOY,
    hrefPrioritarios: conFiltro("prioritarios"),
  };
}

// ── Textos ─────────────────────────────────────────────────────────────────────
/** «pacientes con pendientes», sin el número (va aparte, en grande). */
export const rotuloPacientes = (n: number) =>
  n === 0
    ? "Ningún paciente con pendientes"
    : n === 1
      ? "paciente con pendientes"
      : "pacientes con pendientes";

/** «9 pacientes con pendientes». */
export const textoPacientes = (n: number) =>
  n === 0 ? rotuloPacientes(0) : `${n} ${rotuloPacientes(n)}`;

/** «2 prioritarios por terminar» o «Sin prioritarios». */
export const textoPrioritarios = (n: number) =>
  n === 0 ? "Sin prioritarios" : `${n} ${n === 1 ? "prioritario" : "prioritarios"} por terminar`;

/** «Curación de la herida · 301»; sin cama, el paciente. */
export const quePrioritario = (p: Prioritario) => `${textoDe(p)} · ${p.cama ?? p.paciente}`;

/** «Lo tienes tú · hace 40 min · «nota del jefe»». */
export const comoVaElPrioritario = (p: Prioritario, ahora: string | Date) =>
  [
    estadoCorto(p, ahora),
    p.loTiene && !p.noSePudo ? null : haceCuanto(p.marcadaEn, ahora),
    p.nota ? `«${p.nota}»` : null,
  ]
    .filter(Boolean)
    .join(" · ");

/** «Curación de la herida · 301 · R2 Prueba»: qué, dónde y quién lo lleva, en una línea. */
export const prioritarioEnUnaLinea = (p: Prioritario, ahora: string | Date) =>
  `${quePrioritario(p)} · ${p.loTiene && !p.noSePudo ? corto(p.loTiene) : estadoCorto(p, ahora)}`;
