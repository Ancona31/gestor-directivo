/** Lo que pasó al tocar «Compartir» el enlace de la programación. */
export type ResultadoCompartirEnlace = "compartido" | "cancelado" | "copiado" | "fallo";

/** Lo del navegador que se usa (se pasa para poder probarlo). */
export interface NavegadorCompartir {
  share?: (datos: { title?: string; url?: string }) => Promise<void>;
  canShare?: (datos: { title?: string; url?: string }) => boolean;
}

/**
 * La hoja nativa de compartir del dispositivo con título y dirección; donde no existe (o falla por
 * algo que no es que la persona la cerró), copia el enlace con `copiar`.
 */
export async function compartirEnlace(
  datos: { titulo: string; url: string },
  nav: NavegadorCompartir | null,
  copiar: (texto: string) => Promise<boolean>,
): Promise<ResultadoCompartirEnlace> {
  const d = { title: datos.titulo, url: datos.url };
  if (nav?.share && (!nav.canShare || nav.canShare(d))) {
    try {
      await nav.share(d);
      return "compartido";
    } catch (e) {
      if ((e as { name?: string })?.name === "AbortError") return "cancelado";
    }
  }
  return (await copiar(datos.url)) ? "copiado" : "fallo";
}
