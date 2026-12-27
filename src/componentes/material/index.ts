/** Material de osteosíntesis: piezas aisladas. Cómo se conecta cada una: plan técnico de Material §12. */
export { PanelPedirMaterial, type PropsPanelPedirMaterial } from "./PanelPedirMaterial";
export {
  rutaDelVale,
  TarjetaMaterial,
  VerPedido,
  type PropsTarjetaMaterial,
} from "./TarjetaMaterial";
export {
  InsigniaFaltaUsado,
  InsigniaMaterial,
  MarcaFaltaUsado,
  MarcaMaterial,
  textoDeMarca,
  type PropsInsigniaMaterial,
} from "./InsigniaMaterial";
export { ChoqueDeMaterial } from "./ChoqueDeMaterial";
export { ChoqueNoRequiere } from "./ChoqueNoRequiere";
export { ValeDeMaterial } from "./ValeDeMaterial";
export { ImprimirVale, useImprimirVale, type FuentesDeVale } from "./ImprimirVale";
export { RequisitoMaterial } from "./RequisitoMaterial";
export { CapturaMaterialUsado, HojaMaterialUsado } from "./MaterialUsado";
export type { FuentesDePedir, FuentesDeUsado, GuardarPedido, MarcarOpcion } from "./fuentes";
