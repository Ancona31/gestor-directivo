/** Lo escrito sin guardar en unos campos, con lo que se veía al empezar a escribir cada uno. Puro; ver `useAMedias`. */
export interface AMedias {
  texto: string;
  visto: string;
}

export function crearAMedias<K extends string>(alCambiar: () => void) {
  let todo: Partial<Record<K, AMedias>> = {};
  const poner = (k: K, x: AMedias | undefined) => {
    todo = { ...todo, [k]: x };
    alCambiar();
  };
  return {
    de: (k: K): AMedias | undefined => todo[k],
    escribir: (k: K, texto: string, guardado: string) =>
      poner(k, { texto, visto: todo[k]?.visto ?? guardado }),
    soltar: (k: K) => poner(k, undefined),
    /** «Dejar…»: sale lo escrito y se ve lo de la otra persona, mientras llega la relectura. */
    dejar: (k: K, ahora: string) => poner(k, { texto: ahora, visto: ahora }),
    /** Quedó `que`: sale lo que se había escrito, salvo lo que se haya cambiado mientras tanto. */
    quedo: (k: K, escrito: string | undefined, que: string) => {
      const y = todo[k];
      poner(k, !y || y.texto === escrito ? undefined : { ...y, visto: que });
    },
  };
}
