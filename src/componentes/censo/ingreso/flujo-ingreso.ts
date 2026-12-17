/**
 * Definición de pantalla del embudo de INGRESO y de COMPLETAR PROTOCOLO (maqueta aprobada
 * docs/maquetas/embudos-ingreso.html, decisiones docs/decisiones/2026-11-29-embudos.md).
 *
 * La lógica pura (datos del embudo, reglas, lo que se prevé y la traducción a las operaciones del
 * servidor) vive en src/lib/dominio/censo/ingreso.ts para que también la use quien no tiene
 * pantalla; aquí se reexporta entera y solo queda lo que depende del tipo `DefinicionFlujo`.
 */
import type { DefinicionFlujo } from "@/componentes/ui";
import { CONFIG_CENSO_FABRICA } from "@/lib/dominio/censo";
import {
  DEPENDENCIAS_INGRESO,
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
