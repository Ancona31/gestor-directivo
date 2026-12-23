import { grupoMaterial, RUTA_PARTE } from "@/lib/navegacion/configuracion";

/** Rutas de Configuración › Material (sus nombres y su orden: `navegacion/configuracion.ts`). */
export const RUTA_MATERIAL = RUTA_PARTE.material;
export const RUTA_CLAVES = grupoMaterial("claves").href;
export const RUTA_SISTEMAS = grupoMaterial("sistemas").href;
export const RUTA_PROVEEDORES = grupoMaterial("proveedores").href;
