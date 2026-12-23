/**
 * Lo que hay puesto en cada grupo de Configuración › Quirófano, en un renglón (maqueta de celular,
 * 23-dic): «2 propias · 2 de la colegiada», «Próximo: viernes 25 de diciembre, Navidad»…
 */
import { fechaLarga } from "./dia";
import { nombreDiaIso, type Junta } from "./ciclo";
import type { SalaConfigurada } from "./mesa/configuracion";
import { renglonesDeFestivos, type CambioFestivoPantalla } from "./pantalla-configuracion";
import type { VigenciasMeses } from "./vigencias";

export function resumenSalas(salas: readonly Pick<SalaConfigurada, "admite" | "permitidos">[]) {
  if (!salas.length) return "Aún no hay salas";
  const propias = salas.filter((s) => s.admite === "lista" && s.permitidos.length === 1).length;
  const resto = salas.length - propias;
  return [
    propias ? `${propias} ${propias === 1 ? "propia" : "propias"}` : null,
    resto ? `${resto} de la colegiada` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function resumenServicios(servicios: readonly { opera: boolean; quitado: boolean }[]) {
  const vivos = servicios.filter((s) => !s.quitado);
  const operan = vivos.filter((s) => s.opera).length;
  return `${operan} ${operan === 1 ? "opera" : "operan"} · ${vivos.length - operan} de apoyo`;
}

/** El siguiente festivo vigente desde hoy (también si ya es del año que entra). */
export function resumenFestivos(hoy: string, cambios: readonly CambioFestivoPantalla[]) {
  const anio = Number(hoy.slice(0, 4));
  const proximo = [anio, anio + 1]
    .flatMap((a) => {
      const { fabrica, agregados } = renglonesDeFestivos(a, cambios);
      return [...fabrica, ...agregados];
    })
    .filter((f) => f.vigente && f.fecha >= hoy)
    .sort((a, b) => a.fecha.localeCompare(b.fecha))[0];
  return proximo ? `Próximo: ${fechaLarga(proximo.fecha)}, ${proximo.nombre}` : "Ninguno próximo";
}

export function resumenVigencias(v: VigenciasMeses) {
  return `Lab. ${v.laboratorios} · VPO ${v.vpo} · VPA ${v.vpa} meses`;
}

export function resumenJunta(juntas: readonly Pick<Junta, "dia" | "hora">[], pausa: boolean) {
  if (pausa) return "En pausa";
  if (!juntas.length) return "Sin juntas";
  return juntas
    .map((j, i) => `${i ? "los" : "Junta los"} ${nombreDiaIso(j.dia)}, ${j.hora}`)
    .join(" · ");
}
