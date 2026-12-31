import type { FuentesDePedir, FuentesDeUsado } from "@/componentes/material";
import { SIN_CONEXION } from "@/componentes/material/fuentes";
import type { Resultado } from "@/lib/datos/material/comun";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import {
  buscarPiezas,
  buscarPiezasUsadas,
  buscarSistemasParaPedir,
  guardarComoSistema,
  guardarMaterialUsado,
  leerMaterialUsado,
  leerParaElPanel,
  sistemaParaPedir,
  sistemasParaPedir,
} from "./acciones";
import { conTope, soloLeer } from "@/lib/navegacion/fila";

/** Sin red, el panel lo dice en su lugar con lo escrito a la vista. */
const conRed =
  <A extends unknown[], T>(f: (...args: A) => Promise<Resultado<T>>) =>
  (...args: A): Promise<Resultado<T>> =>
    f(...args).catch(siFallaLaAccion(SIN_CONEXION));

const DE_MEDICO: FuentesDePedir = {
  alAbrir: conRed((que) => soloLeer(leerParaElPanel, { ...que, jefatura: false })),
  sistemas: conRed(conTope(sistemasParaPedir)),
  buscarSistemas: conRed(conTope(buscarSistemasParaPedir)),
  sistema: conRed(conTope(sistemaParaPedir)),
  piezas: conRed(conTope(buscarPiezas)),
};
const DE_JEFATURA: FuentesDePedir = {
  ...DE_MEDICO,
  alAbrir: conRed((que) => soloLeer(leerParaElPanel, { ...que, jefatura: true })),
  guardarComoSistema: conRed(guardarComoSistema),
};

/** Lo que el panel de pedir necesita del servidor; con lo de la jefatura solo si quien pide lo es. */
export const fuentesDePedir = (esJefe: boolean): FuentesDePedir =>
  esJefe ? DE_JEFATURA : DE_MEDICO;

export const fuentesDeUsado = (cirugiaId: string): FuentesDeUsado => ({
  leer: conRed(() => soloLeer(leerMaterialUsado, cirugiaId)),
  piezas: conRed(conTope(buscarPiezasUsadas)),
  guardar: (carga, version, clave, visto) =>
    guardarMaterialUsado(cirugiaId, carga, version, clave, visto).catch(
      siFallaLaAccion((): Resultado<never> => SIN_CONEXION()),
    ),
});
