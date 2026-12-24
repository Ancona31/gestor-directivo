/**
 * Corre una tarea por elemento, a lo más `tope` a la vez, y devuelve los resultados en el orden de
 * los elementos. Si una falla, falla el conjunto: quien necesite seguir con las demás atrapa dentro
 * de su tarea.
 */
export async function conTope<T, R>(
  elementos: readonly T[],
  tope: number,
  tarea: (elemento: T) => Promise<R>,
): Promise<R[]> {
  const resultados = new Array<R>(elementos.length);
  let siguiente = 0;
  const trabajador = async () => {
    while (siguiente < elementos.length) {
      const i = siguiente++;
      resultados[i] = await tarea(elementos[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(tope, elementos.length) }, trabajador));
  return resultados;
}
