/**
 * La lógica pura de la Tabla vive en src/lib/dominio/tabla-orden.ts (src/lib no depende de las
 * pantallas). Se reexporta aquí para que los componentes no cambien.
 */
export {
  alternarColumna,
  compararValores,
  ordenarFilas,
  siguienteOrden,
  type Direccion,
  type Orden,
  type ValorOrdenable,
} from "@/lib/dominio/tabla-orden";
