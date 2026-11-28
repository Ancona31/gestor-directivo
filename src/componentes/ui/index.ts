/**
 * Sistema de diseño de Gestor Directivo. Importa desde aquí:
 *   import { Boton, Tabla, Semaforo } from "@/componentes/ui";
 * Tokens y su documentación: src/app/globals.css.
 */
export { clases, type Tono } from "./clases";
export { Icono, type NombreIcono, type PropsIcono } from "./Icono";
export { Boton, clasesBoton, type PropsBoton, type VarianteBoton, type TamanoBoton, type AnchoBoton } from "./Boton";
export { Campo, clasesControl, type PropsCampo } from "./Campo";
export { Selector, type PropsSelector, type OpcionSelector } from "./Selector";
export { Casilla, type PropsCasilla } from "./Casilla";
export { GrupoOpciones, type PropsGrupoOpciones, type OpcionGrupo } from "./GrupoOpciones";
export { Semaforo, textosSemaforo, type EstadoSemaforo, type PropsSemaforo } from "./Semaforo";
export { Insignia, type PropsInsignia } from "./Insignia";
export { Burbuja, type PropsBurbuja } from "./Burbuja";
export { Tarjeta, type PropsTarjeta } from "./Tarjeta";
export { Modal, type PropsModal } from "./Modal";
export { Aviso, type PropsAviso, type TonoAviso } from "./Aviso";
export { EstadoVacio, type PropsEstadoVacio } from "./EstadoVacio";
export { Esqueleto, type PropsEsqueleto } from "./Esqueleto";
export { AlertaClinica, type PropsAlertaClinica, type TipoAlertaClinica } from "./AlertaClinica";
export { Tabla, type ColumnaTabla, type PropsTabla } from "./Tabla";
export { ordenarFilas, siguienteOrden, compararValores, alternarColumna, type Orden, type Direccion, type ValorOrdenable } from "./tabla-orden";
export { Embudo, type PropsEmbudo } from "./Embudo";
export type { PasoEmbudo, Respuestas, ValorRespuesta, OpcionPaso } from "./embudo-logica";
