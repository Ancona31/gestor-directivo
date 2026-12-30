/**
 * Al deshacer, la base abre el pendiente con otro id (lo cerrado no se reabre). Hasta que llega la lectura con el
 * nuevo, la pantalla aún trae el viejo, y la base no completa el que ya se deshizo. Aquí se recuerda cuál es el de
 * ahora; `null`: se deshizo y todavía no se sabe. Puro.
 */
export type Reabiertos = ReadonlyMap<string, string | null>;

/** El de ahora: él mismo si no se ha deshecho; `null` si aún no se sabe. */
export function elDeAhora(reabiertos: Reabiertos, id: string): string | null {
  let ahora = id;
  for (const vistos = new Set<string>(); !vistos.has(ahora);) {
    vistos.add(ahora);
    const sigue = reabiertos.get(ahora);
    if (sigue === undefined) return ahora;
    if (sigue === null) return null;
    ahora = sigue;
  }
  return ahora;
}

/** Con qué id está en la pantalla `ahora`: hasta que llegue la lectura, con el de antes de deshacer. */
export function elQueSeVe(
  reabiertos: Reabiertos,
  ahora: string,
  enPantalla: Pick<ReadonlySet<string>, "has">,
): string {
  if (enPantalla.has(ahora)) return ahora;
  const antes = [...reabiertos.keys()].find(
    (id) => enPantalla.has(id) && elDeAhora(reabiertos, id) === ahora,
  );
  return antes ?? ahora;
}

/** `nuevo`: el que contestó la base; el mismo id si no se cerró nada. */
export function alReabrir(
  reabiertos: Reabiertos,
  id: string,
  nuevo: string | null | undefined,
): Reabiertos {
  if (nuevo === id) return reabiertos;
  return new Map(reabiertos).set(id, nuevo ?? null);
}

/** Llegó otra lectura: los que no se sabían ya vienen en ella. */
export function alLeerDeNuevo(reabiertos: Reabiertos): Reabiertos {
  if (![...reabiertos.values()].includes(null)) return reabiertos;
  return new Map([...reabiertos].filter(([, nuevo]) => nuevo !== null));
}
