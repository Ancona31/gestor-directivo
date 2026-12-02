import { describe, expect, it } from "vitest";
import { esRutaPersonal } from "@/lib/acceso/canje";
import {
  BLOQUES,
  DESTINOS_CON_ATAJO,
  DESTINOS_CONFIGURACION,
  destinoActivo,
  nombreVista,
  padreDeRuta,
  RUTA_MAS,
  vistaDeRuta,
} from "./bloques";

describe("navegación por bloques", () => {
  it("hoy solo existe Piso; los bloques por construir quedan ocultos", () => {
    expect(BLOQUES.map((b) => b.etiqueta)).toEqual(["Piso"]);
    expect(BLOQUES[0].destinos.map((d) => d.etiqueta)).toEqual([
      "Hoy en el piso",
      "Censo",
      "Ingresar",
      "Entrega de guardia",
    ]);
    expect(BLOQUES[0].pestanas.map((d) => d.etiqueta)).toEqual(["Hoy", "Censo", "Ingresar", "Más"]);
  });

  it("cada ruta cae en su vista", () => {
    expect(vistaDeRuta("/jefatura").tipo).toBe("inicio");
    expect(vistaDeRuta("/jefatura?x=1").tipo).toBe("inicio");
    // La vista completa de pendientes antiguos se abre desde el tablero: es de Inicio.
    expect(vistaDeRuta("/jefatura/pendientes").tipo).toBe("inicio");
    expect(vistaDeRuta("/jefatura/pendientes?grupo=laboratorios").tipo).toBe("inicio");
    for (const r of [
      "/jefatura/configuracion",
      "/jefatura/plantilla/alta",
      "/jefatura/dispositivos",
    ])
      expect(vistaDeRuta(r).tipo).toBe("configuracion");
    for (const r of ["/hoy", "/hoy/entrega", "/censo", "/censo/abc/egreso", RUTA_MAS]) {
      const v = vistaDeRuta(r);
      expect(v.tipo === "bloque" && v.bloque.clave).toBe("piso");
    }
    expect(nombreVista(vistaDeRuta("/censo"))).toBe("Piso");
  });

  it("el destino elegido es el más específico", () => {
    const piso = BLOQUES[0].destinos;
    expect(destinoActivo(piso, "/censo/ingresar")).toBe("/censo/ingresar");
    expect(destinoActivo(piso, "/censo/123")).toBe("/censo");
    expect(destinoActivo(piso, "/hoy/entrega")).toBe("/hoy/entrega");
    expect(destinoActivo(DESTINOS_CONFIGURACION, "/jefatura/plantilla/alta")).toBe(
      "/jefatura/plantilla",
    );
    // Residentes y médicos de base son dos plantillas separadas, cada una con su alta.
    expect(destinoActivo(DESTINOS_CONFIGURACION, "/jefatura/residentes/alta")).toBe(
      "/jefatura/residentes",
    );
    expect(destinoActivo(DESTINOS_CONFIGURACION, "/jefatura/guardias")).toBe("/jefatura/guardias");
    expect(destinoActivo(piso, "/mas")).toBeNull();
  });

  it("atajos 1…4 a los destinos del piso y rutas del personal protegidas", () => {
    expect(DESTINOS_CON_ATAJO.map((d) => d.atajo)).toEqual([1, 2, 3, 4]);
    expect(esRutaPersonal(RUTA_MAS)).toBe(true);
  });
});

describe("padre lógico de cada pantalla (botón de volver, punto 34)", () => {
  it("las raíces de cada vista no tienen padre", () => {
    for (const r of ["/jefatura", "/jefatura/configuracion", "/hoy", "/censo", "/mas", "/"])
      expect(padreDeRuta(r)).toBeNull();
  });

  it("cada destino de Configuración vuelve a Configuración (solo en el teléfono)", () => {
    for (const d of DESTINOS_CONFIGURACION.filter((x) => x.href !== "/jefatura/configuracion")) {
      expect(padreDeRuta(d.href)).toEqual({
        href: "/jefatura/configuracion",
        etiqueta: "Configuración",
        soloTelefono: true,
      });
    }
    // Con consulta, barra final o ancla: la misma ruta.
    expect(padreDeRuta("/jefatura/residentes?persona=x")?.href).toBe("/jefatura/configuracion");
    expect(padreDeRuta("/jefatura/accesos/")?.href).toBe("/jefatura/configuracion");
  });

  it("lo que cuelga de un destino vuelve a ese destino, también en escritorio", () => {
    expect(padreDeRuta("/jefatura/residentes/alta")).toEqual({
      href: "/jefatura/residentes",
      etiqueta: "Residentes",
      soloTelefono: false,
    });
    expect(padreDeRuta("/jefatura/plantilla/abc/ausencia")?.etiqueta).toBe("Médicos de base");
  });

  it("pendientes más antiguos vuelve a Inicio; una ruta desconocida de la jefatura, a Configuración", () => {
    expect(padreDeRuta("/jefatura/pendientes?grupo=labs")).toEqual({
      href: "/jefatura",
      etiqueta: "Inicio",
      soloTelefono: true,
    });
    expect(padreDeRuta("/jefatura/otra-cosa")?.href).toBe("/jefatura/configuracion");
  });
});
