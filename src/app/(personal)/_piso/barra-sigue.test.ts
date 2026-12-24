import { describe, expect, it, vi } from "vitest";
import { anotarRuta, cerrarSigue, hayRutaPrevia, mostrarSigue, textoSigue } from "./barra-sigue";

describe("barra «Sigue»", () => {
  it("el botón dice lo siguiente, sin repetir «Resolver:»", () => {
    expect(
      textoSigue({
        accion: "resolver_pendientes",
        texto: "Resolver: Electrocardiograma",
        detalle: null,
        accionable: true,
      }),
    ).toBe("Sigue: Electrocardiograma");
    expect(
      textoSigue({ accion: "egresar", texto: "Egresar", detalle: null, accionable: true }),
    ).toBe("Sigue: Egresar");
    expect(
      textoSigue({
        accion: "completar_protocolo",
        texto: "Completar protocolo · faltan 3",
        detalle: null,
        accionable: true,
      }),
    ).toBe("Sigue: Completar protocolo · faltan 3");
  });

  it("cerrar con el id de un aviso viejo no cierra el nuevo", () => {
    mostrarSigue({ titulo: "Uno" });
    mostrarSigue({ titulo: "Dos" });
    expect(() => cerrarSigue(-1)).not.toThrow();
  });

  it("regresar solo si se llegó desde otra pantalla de la app", () => {
    anotarRuta("/censo/abc/egreso");
    expect(hayRutaPrevia()).toBe(false);
    anotarRuta("/censo/abc/egreso");
    expect(hayRutaPrevia()).toBe(false);
    anotarRuta("/censo");
    expect(hayRutaPrevia()).toBe(true);
    // Tras el desbloqueo, la anterior no es a dónde regresar.
    anotarRuta("/desbloquear");
    anotarRuta("/censo/abc/egreso");
    expect(hayRutaPrevia()).toBe(false);
  });
});

describe("desbloquear sin armar dos veces la pantalla", () => {
  it("solo si este documento no enseñó nada antes del desbloqueo", async () => {
    vi.resetModules();
    const { anotarRuta: anotar, soloSeVioElDesbloqueo } = await import("./barra-sigue");
    expect(soloSeVioElDesbloqueo()).toBe(false);
    anotar("/desbloquear");
    expect(soloSeVioElDesbloqueo()).toBe(true);
    // Se bloqueó a media navegación, sin recargar: en memoria hay pantallas de antes.
    anotar("/censo");
    anotar("/desbloquear");
    expect(soloSeVioElDesbloqueo()).toBe(false);
  });
});
