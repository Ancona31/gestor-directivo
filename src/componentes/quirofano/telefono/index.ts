/**
 * Piezas del bloque Quirófano en el teléfono, comunes a Mi servicio y a la colegiada. No conocen a
 * ninguna de las dos: reciben datos, textos y las marcas del arrastre (`useArrastreMs`).
 */
export { CalendarioTelefono, type PropsCalendarioTelefono } from "./CalendarioTelefono";
export { Tarjeta } from "./Tarjeta";
export { TiraDias } from "./TiraDias";
export { MesTelefono } from "./MesTelefono";
export {
  BarraToma,
  BotonIcono,
  CabeceraTelefono,
  PieTelefono,
  RenglonDia,
  type VistaCal,
} from "./Marco";
export * from "./logica";
export type * from "./tipos";
