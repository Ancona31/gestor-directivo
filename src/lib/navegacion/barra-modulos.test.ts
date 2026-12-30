import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { conPildora, marcoDeRuta, pildoraDeRuta, rutaDelMarco } from "./barra-modulos";
import { padreDeRuta } from "./bloques";

const RAIZ = new URL("../../app/(personal)/", import.meta.url);

/** Las páginas del personal, con su ruta (un parámetro, con un valor cualquiera). */
function paginas(): { ruta: string; codigo: string }[] {
  return readdirSync(RAIZ, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith("page.tsx"))
    .map((f) => ({
      ruta: `/${f.replace(/\/?page\.tsx$/, "").replace(/\[\w+\]/g, "x")}`,
      codigo: readFileSync(new URL(f, RAIZ), "utf8"),
    }));
}

describe("en qué pantallas van las barras", () => {
  it("la lista coincide con las páginas que usan el marco", () => {
    const todas = paginas();
    expect(todas.length).toBeGreaterThan(50);
    const fallas = todas
      .filter((p) => marcoDeRuta(p.ruta) !== "segun")
      // Las que solo redirigen no se ven.
      .filter((p) => /<\w/.test(p.codigo))
      .filter(
        (p) =>
          /<(MarcoPiso|MarcoJefatura|PaginaDelJefe)\b/.test(p.codigo) !==
          (marcoDeRuta(p.ruta) === "si"),
      )
      .map((p) => p.ruta);
    expect(fallas).toEqual([]);
  });

  it("no van en lo que ocupa toda la pantalla ni fuera de la app", () => {
    for (const r of [
      "/censo/ingresar",
      "/hoy/entrega",
      "/elige-nombre",
      "/tema",
      "/jefatura/plantilla/x/alta",
      "/",
      "/otra",
    ])
      expect(marcoDeRuta(r), r).toBe("no");
  });

  it("/colegiada depende de quién mira y, con jefatura, es la Colegiada de Quirófano", () => {
    expect(marcoDeRuta("/colegiada?x=1")).toBe("segun");
    expect(marcoDeRuta("/colegiada/tablero")).toBe("segun");
    expect(marcoDeRuta("/colegiadas")).toBe("no");
    expect(rutaDelMarco("/colegiada")).toBe("/quirofano/colegiada");
    expect(rutaDelMarco("/censo")).toBe("/censo");
  });
});

describe("la píldora del teléfono", () => {
  it("con jefatura, en las raíces de cada módulo; sin ella, en Quirófano y Administrativo", () => {
    for (const r of ["/jefatura", "/hoy", "/censo", "/mas", "/configuracion", "/hoy/?a=1"])
      expect(pildoraDeRuta(r), r).toBe("jefe");
    for (const r of [
      "/quirofano",
      "/quirofano/colegiada",
      "/quirofano/solicitudes",
      "/quirofano/mas",
      "/administrativo",
      "/administrativo/atencion",
    ])
      expect(pildoraDeRuta(r), r).toBe("todos");
  });

  it("donde va «‹ volver» no hay píldora: comparten el lugar", () => {
    for (const r of [
      "/hoy/pase",
      "/pendientes",
      "/hoy/pendientes",
      "/hoy/entregas",
      "/configuracion/piso",
      "/configuracion/personas/medicos/x",
      "/jefatura/mi-pin",
      "/jefatura/censos/2026/12",
      "/quirofano/solicitar",
      "/quirofano/mis-solicitudes",
      "/quirofano/urgencia",
      "/quirofano/cierre/x",
      "/quirofano/configuracion/vigencias",
      "/quirofano/colegiada/oficial",
      "/quirofano/anteriores",
      "/quirofano/anteriores/2027/01/12",
      "/quirofano/colegiada/anteriores",
      "/quirofano/colegiada/anteriores/x",
      "/censo/ingresar",
    ])
      expect(pildoraDeRuta(r), r).toBeNull();
    // La única con las dos cosas posibles es la Colegiada, que es una pestaña: gana la píldora.
    for (const { ruta } of paginas())
      if (pildoraDeRuta(ruta) && ruta !== "/quirofano/colegiada")
        expect(padreDeRuta(ruta), ruta).toBeNull();
  });

  it("sin saber quién mira, no se pinta", () => {
    expect(conPildora("todos", null)).toBe(false);
    expect(conPildora("jefe", null)).toBe(false);
    expect(conPildora("todos", false)).toBe(true);
    expect(conPildora("jefe", false)).toBe(false);
    expect(conPildora("jefe", true)).toBe(true);
    expect(conPildora(null, true)).toBe(false);
  });
});
