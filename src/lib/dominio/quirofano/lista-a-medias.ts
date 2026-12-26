/**
 * «Poner lo mío» en una lista que otra persona ya cambió (1380): a lo que hay ahora se le aplica solo lo que esta persona
 * puso y quitó; lo demás que cambió la otra se queda. Puro.
 */
export function conLoMio<T>(
  alAbrir: readonly T[],
  mio: readonly T[],
  ahora: readonly T[],
  idDe: (x: T) => string = String,
): T[] {
  const ids = (l: readonly T[]) => new Set(l.map(idDe));
  const [abria, quiero, hay] = [ids(alAbrir), ids(mio), ids(ahora)];
  return [
    ...ahora.filter((x) => quiero.has(idDe(x)) || !abria.has(idDe(x))),
    ...mio.filter((x) => !abria.has(idDe(x)) && !hay.has(idDe(x))),
  ];
}
