import type { FuentesMaterial } from "@/componentes/quirofano/PanelMaterial";
import {
  buscarClavesMaterialAccion,
  sistemaMaterialAccion,
  sistemasMaterialAccion,
} from "@/lib/servidor/quirofano/material";

/** El catálogo de Material para el panel del pedido (acciones del servidor, sin precios). */
export const FUENTES_MATERIAL: FuentesMaterial = {
  sistemas: sistemasMaterialAccion,
  sistema: sistemaMaterialAccion,
  claves: buscarClavesMaterialAccion,
};
