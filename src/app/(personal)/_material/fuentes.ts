import type { FuentesDePedir, FuentesDeUsado } from "@/componentes/material";
import {
  buscarPiezas,
  buscarPiezasUsadas,
  buscarSistemasParaPedir,
  guardarComoSistema,
  guardarMaterialUsado,
  leerParaElPanel,
  sistemaParaPedir,
  sistemasParaPedir,
} from "./acciones";

const DE_MEDICO: FuentesDePedir = {
  alAbrir: (que) => leerParaElPanel({ ...que, jefatura: false }),
  sistemas: sistemasParaPedir,
  buscarSistemas: buscarSistemasParaPedir,
  sistema: sistemaParaPedir,
  piezas: buscarPiezas,
};
const DE_JEFATURA: FuentesDePedir = {
  ...DE_MEDICO,
  alAbrir: (que) => leerParaElPanel({ ...que, jefatura: true }),
  guardarComoSistema,
};

/** Lo que el panel de pedir necesita del servidor; con lo de la jefatura solo si quien pide lo es. */
export const fuentesDePedir = (esJefe: boolean): FuentesDePedir =>
  esJefe ? DE_JEFATURA : DE_MEDICO;

export const fuentesDeUsado = (cirugiaId: string): FuentesDeUsado => ({
  piezas: buscarPiezasUsadas,
  guardar: (carga, version, clave) => guardarMaterialUsado(cirugiaId, carga, version, clave),
});
