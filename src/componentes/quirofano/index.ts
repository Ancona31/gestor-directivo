/**
 * Componentes del tablero del servicio de Quirófano (Q2T). Reciben sus datos por propiedades con
 * los tipos de vista de `@/lib/dominio/quirofano/tablero/tipos`.
 */
export {
  TableroServicio,
  type AccionesTablero,
  type PropsTableroServicio,
} from "./TableroServicio";
export {
  BarraCalendario,
  useEsTelefono,
  type PropsBarraCalendario,
  type VistaTablero,
} from "./BarraCalendario";
export {
  TableroDia,
  TableroSemana,
  TableroMes,
  RenglonColegiada,
  type PropsVistaTablero,
} from "./Tableros";
export {
  TarjetaCirugia,
  IconosCirugia,
  ContenidoCopia,
  type PropsTarjetaCirugia,
} from "./TarjetaCirugia";
export {
  ColaPorProgramar,
  vistaDeCola,
  pacienteMovible,
  type PropsColaPorProgramar,
} from "./ColaPorProgramar";
export { BurbujaDetalle, type PropsBurbujaDetalle } from "./BurbujaDetalle";
export { DetalleCirugia, DetallePaciente } from "./Detalles";
export { HojaProgramar, type PropsHojaProgramar } from "./HojaProgramar";
export { Desplazable, type PropsDesplazable } from "./Desplazable";
export { useArrastre, type OpcionesArrastre } from "./arrastre";
export { PanelMaterial, type FuentesMaterial, type PropsPanelMaterial } from "./PanelMaterial";
export {
  HojaPedidoMaterial,
  VistaPedido,
  type AccionesPedidoMaterial,
  type PropsHojaPedidoMaterial,
} from "./HojaPedidoMaterial";
