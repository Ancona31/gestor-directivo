/**
 * Definición de pantalla del embudo de INGRESO y de COMPLETAR PROTOCOLO (maqueta aprobada
 * docs/maquetas/embudos-ingreso.html, decisiones docs/decisiones/2026-11-29-embudos.md).
 *
 * La lógica pura (datos del embudo, reglas, lo que se prevé y la traducción a las operaciones del
 * servidor) vive en src/lib/dominio/censo/ingreso.ts para que también la use quien no tiene
 * pantalla; aquí se reexporta entera y solo queda lo que depende del tipo `DefinicionFlujo`.
 */
import type { DefinicionFlujo, EstadoFlujo } from "@/componentes/ui";
import { editarDesdeResumen, resumenDe } from "@/componentes/ui/embudo-flujo";
import { CONFIG_CENSO_FABRICA } from "@/lib/dominio/censo";
import {
  DEPENDENCIAS_INGRESO,
  operacionOk,
  pasosIngreso,
  pasosProtocolo,
  type DatosEmbudoIngreso,
  type DatosProtocolo,
  type FaltaProtocolo,
} from "@/lib/dominio/censo/ingreso";

export * from "@/lib/dominio/censo/ingreso";

export function definicionIngreso(cfg = CONFIG_CENSO_FABRICA): DefinicionFlujo<DatosEmbudoIngreso> {
  return { pasos: (d) => pasosIngreso(d, cfg), dependencias: DEPENDENCIAS_INGRESO };
}

export function definicionProtocolo(f: FaltaProtocolo): DefinicionFlujo<DatosProtocolo> {
  return {
    pasos: (p) => pasosProtocolo(f, p),
    dependencias: { pl: ["bateria"], vpo: ["vpoNota"], vpa: ["vpaNota"] },
  };
}

/**
 * Al retomar un borrador que quedó en el resumen: si trae la operación de la urgencia sin el
 * complemento obligatorio (borradores de antes de exigirlo), se vuelve a preguntar ese paso y, al
 * contestarlo, regresa al resumen. Si el borrador quedó antes, el paso se pregunta al llegar a él;
 * si quedó después, el resumen lo marca obligatorio y no deja ingresar sin él.
 */
export function flujoAlRetomar(
  def: DefinicionFlujo<DatosEmbudoIngreso>,
  d: DatosEmbudoIngreso,
  flujo: EstadoFlujo,
): EstadoFlujo {
  if (
    flujo.actual !== resumenDe(def, d) ||
    !d.operacion ||
    operacionOk(d) ||
    !def.pasos(d).includes("operacion")
  )
    return flujo;
  return editarDesdeResumen(def, d, flujo, "operacion");
}
