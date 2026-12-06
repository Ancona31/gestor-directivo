/**
 * Lo que la captura de cada hoja hace con el contenido al tocar algo (m2). Se separó de
 * `HojaSolicitud.tsx` para probar que el orden nuevo de la pantalla escribe EXACTAMENTE el mismo
 * contenido que antes (y, por tanto, el mismo PDF): solo cambió cómo se ve.
 */
import { REGIONES_RX, type RenglonMaterial } from "@/lib/dominio/formatos";

/** Marca o desmarca un elemento (estudios, regiones, proyecciones), al final si es nuevo. */
export const alternar = <T>(lista: readonly T[], x: T): T[] =>
  lista.includes(x) ? lista.filter((y) => y !== x) : [...lista, x];

/**
 * «Transfusiones previas»: antes dos pastillas «Sí»/«No»; ahora un interruptor. Encendido escribe
 * "si" y apagado "no", lo mismo que tocar «Sí» o «No».
 */
export const previasDeInterruptor = (encendido: boolean): "si" | "no" => (encendido ? "si" : "no");

/** Los renglones del vale con uno vacío al final para seguir escribiendo (hasta el máximo). */
export const conRenglonVacio = (filas: RenglonMaterial[], maximo: number): RenglonMaterial[] =>
  filas.length < maximo ? [...filas, { descripcion: "" }] : filas;

/** Cambia un campo de un renglón del vale y descarta los que quedan sin clave ni descripción. */
export function cambiarRenglon(
  con: RenglonMaterial[],
  i: number,
  campo: "clave" | "descripcion" | "cantidad",
  valor: string,
): RenglonMaterial[] {
  return Object.assign([...con], { [i]: { ...con[i], [campo]: valor } }).filter(
    (x) => x.descripcion || x.clave,
  );
}

/** Las regiones elegidas, en el orden del original, como se leen en el renglón. */
export function textoRegiones(claves: readonly string[]): string {
  return REGIONES_RX.filter((r) => claves.includes(r.clave))
    .map((r) => r.etiqueta)
    .join(", ");
}
