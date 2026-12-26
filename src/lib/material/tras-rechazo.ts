/**
 * Con la protección de guardados apagada la base solo dice que otra persona ya lo cambió, sin decir qué: hay que releer. Aquí,
 * cómo se junta lo escrito con lo que se releyó, dato por dato. Puro.
 */

/**
 * La versión que se manda: la de ahora solo si lo que se vio sigue siendo lo que hay. Si no, una pasada: con la protección apagada
 * la base mira nada más la versión, y así se rechaza y se enseña lo de ahora en vez de pisarlo. Encendida, manda lo visto.
 */
export function versionDeLoVisto<T extends object>(visto: T, ahora: T, version: number): number {
  const igual = (Object.keys(ahora) as (keyof T)[]).every(
    (k) => JSON.stringify(visto[k]) === JSON.stringify(ahora[k]),
  );
  return igual ? version : Math.max(version - 1, 0);
}

/**
 * Donde hay algo distinto de lo que se vio, queda lo de ahora; lo demás que se escribió se queda. `despues`: lo que se escribió
 * mientras llegaba la relectura (ya no es lo `mandado`) sobre un dato que cambió: también se queda, sin haber visto lo de ahora.
 */
export function conLoDeAhora<T extends object>(
  escrito: T,
  visto: T,
  ahora: T,
  mandado: T,
): { datos: T; despues: (keyof T)[] } {
  const datos = { ...escrito };
  const despues: (keyof T)[] = [];
  for (const k of Object.keys(escrito) as (keyof T)[]) {
    if (ahora[k] === visto[k] || escrito[k] === ahora[k]) continue;
    if (escrito[k] !== mandado[k] && escrito[k] !== visto[k]) despues.push(k);
    else datos[k] = ahora[k];
  }
  return { datos, despues };
}

/** Lo visto pasa a ser lo de ahora, menos en `cuales`: ahí sigue lo que se vio, para que al guardar no se pise. */
export const conLoVistoAntes = <T extends object>(
  ahora: T,
  visto: T,
  cuales: readonly (keyof T)[],
): T => ({ ...ahora, ...Object.fromEntries(cuales.map((k) => [k, visto[k]])) });

/** El nombre corto escrito y sin guardar, con el que se vio al escribirlo (nulo = el de fábrica) y su versión. */
export interface NombreSinGuardar {
  nombre_corto: string | null;
  version: number;
}
/**
 * Llega la ficha de la clave (se releyó o se guardó algo): ¿lo que hay en el campo sigue sin guardar? Nulo: el campo pasa a
 * enseñar el nombre de ahora. `mandado` es lo que se mandó guardar o lo que la app puso ahí, y nulo si no fue el nombre: si el
 * campo ya dice otra cosa, se escribió mientras tanto y se queda.
 */
export function nombreAlReleer({
  escrito,
  mandado,
  guardo = false,
  visto,
  ahora,
}: {
  escrito: string;
  mandado: string | null;
  /** `mandado` sí se guardó. */
  guardo?: boolean;
  visto: NombreSinGuardar;
  ahora: NombreSinGuardar & { texto: string };
}): NombreSinGuardar | null {
  const igual = visto.nombre_corto === ahora.nombre_corto;
  if (escrito.trim() === ahora.texto || (escrito === mandado && (guardo || !igual))) return null;
  return { nombre_corto: visto.nombre_corto, version: igual ? ahora.version : visto.version };
}
