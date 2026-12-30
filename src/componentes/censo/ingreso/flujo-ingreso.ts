/**
 * Definición de pantalla del embudo de INGRESO y de COMPLETAR PROTOCOLO (maqueta aprobada
 * docs/maquetas/embudos-ingreso.html, decisiones docs/decisiones/2026-11-29-embudos.md).
 *
 * La lógica pura (datos del embudo, reglas, lo que se prevé y la traducción a las operaciones del
 * servidor) vive en src/lib/dominio/censo/ingreso.ts para que también la use quien no tiene
 * pantalla; aquí se reexporta entera y solo queda lo que depende del tipo `DefinicionFlujo`.
 */
import type { DefinicionFlujo, EstadoFlujo } from "@/componentes/ui";
import { desmarcar, editarDesdeResumen, irA, resumenDe } from "@/componentes/ui/embudo-flujo";
import { CONFIG_CENSO_FABRICA } from "@/lib/dominio/censo";
import {
  DEPENDENCIAS_INGRESO,
  operacionOk,
  pasosIngreso,
  pasosProtocolo,
  razonDelBaseOk,
  tratanteOk,
  type DatosEmbudoIngreso,
  type DatosProtocolo,
  type FaltaProtocolo,
} from "@/lib/dominio/censo/ingreso";

export * from "@/lib/dominio/censo/ingreso";

export function definicionIngreso(cfg = CONFIG_CENSO_FABRICA): DefinicionFlujo<DatosEmbudoIngreso> {
  return { pasos: (d) => pasosIngreso(d, cfg), dependencias: DEPENDENCIAS_INGRESO };
}

/** `falta`: lo que falta con lo contestado hasta ahí. */
export function definicionProtocolo(
  falta: (p: DatosProtocolo) => FaltaProtocolo,
): DefinicionFlujo<DatosProtocolo> {
  return {
    pasos: (p) => pasosProtocolo(falta(p), p),
    dependencias: { pl: ["bateria"], vpo: ["vpoNota"], vpa: ["vpaNota"] },
  };
}

/**
 * Al retomar un borrador:
 *  - Sin código CIE-10 (borradores de antes de 1137, cuando había «Después»): si ya pasó el paso
 *    del diagnóstico, se vuelve a él y se borra su marca de «Después». Desde el resumen, al
 *    contestarlo regresa al resumen; a la mitad del embudo, sigue de ahí. Si el borrador quedó
 *    antes del diagnóstico, el paso se pregunta al llegar a él.
 *  - Con la operación de la urgencia sin el complemento obligatorio (borradores de antes de
 *    exigirlo): desde el resumen se vuelve a preguntar ese paso y, al contestarlo, regresa al
 *    resumen. Si el borrador quedó antes, el paso se pregunta al llegar a él; si quedó después, el
 *    resumen lo marca obligatorio y no deja ingresar sin él.
 *  - Sin el tratante que hay que elegir porque quien operó no puede serlo (borradores de antes de
 *    1242): igual, desde el resumen se pregunta y se regresa al resumen.
 *  - En evolución por petición del médico de base y sin la razón: igual.
 */
export function flujoAlRetomar(
  def: DefinicionFlujo<DatosEmbudoIngreso>,
  d: DatosEmbudoIngreso,
  flujo: EstadoFlujo,
): EstadoFlujo {
  if (!d.dx) {
    const pasos = def.pasos(d);
    const resumen = resumenDe(def, d);
    const enResumen = flujo.actual === resumen;
    const yaPaso =
      enResumen ||
      flujo.marcas.dx !== undefined ||
      (pasos.includes(flujo.actual) && pasos.indexOf(flujo.actual) > pasos.indexOf("dx"));
    if (yaPaso && flujo.actual !== "dx") {
      const limpio = desmarcar(flujo, ["dx"]);
      return enResumen ? editarDesdeResumen(def, d, limpio, "dx") : irA(def, d, limpio, "dx");
    }
    return flujo;
  }
  if (flujo.actual !== resumenDe(def, d)) return flujo;
  if (d.operacion && !operacionOk(d) && def.pasos(d).includes("operacion"))
    return editarDesdeResumen(def, d, flujo, "operacion");
  if (!tratanteOk(d)) return editarDesdeResumen(def, d, flujo, "med");
  if (!razonDelBaseOk(d)) return editarDesdeResumen(def, d, flujo, "motivoEvol");
  return flujo;
}
