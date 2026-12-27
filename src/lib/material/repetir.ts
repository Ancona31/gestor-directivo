import type { Choque, Visto } from "@/lib/dominio/guardado";

/**
 * Lo que distingue un guardado de otro, para su clave contra repetidos (`clave` de `useVisto`): lo que se manda y lo que se
 * vio (nulo al crear). Repetir lo mismo por mala señal lleva la misma clave; guardar después de ver otra cosa ya es otro guardado. `choque`:
 * el que se acaba de enseñar al elegir «Poner lo mío»; cuenta aparte porque alguien pudo regresar el dato a lo que se vio al
 * abrir.
 */
export const loQueSeManda = <T extends object>(
  envio: unknown,
  visto: Visto<T> | null,
  choque: Choque | null = null,
) => ({ envio, visto, choque });
