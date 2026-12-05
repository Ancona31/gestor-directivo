/**
 * Junta una ráfaga de avisos en una sola lectura: espera `calma` ms sin avisos nuevos, pero nunca
 * más de `tope` ms desde el primero (si el jefe marca 10 cosas seguidas, los demás no esperan a
 * que termine para ver la primera).
 */
export interface Rafaga {
  avisar: () => void;
  cancelar: () => void;
}

export function crearRafaga(hacer: () => void, calma = 400, tope = 1500): Rafaga {
  let espera: ReturnType<typeof setTimeout> | null = null;
  let primero = 0;
  const disparar = () => {
    espera = null;
    primero = 0;
    hacer();
  };
  return {
    avisar() {
      const ahora = Date.now();
      if (!primero) primero = ahora;
      if (espera) clearTimeout(espera);
      espera = setTimeout(disparar, Math.max(0, Math.min(calma, primero + tope - ahora)));
    },
    cancelar() {
      if (espera) clearTimeout(espera);
      espera = null;
      primero = 0;
    },
  };
}
