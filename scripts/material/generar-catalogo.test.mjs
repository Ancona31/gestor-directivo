// El catálogo nacional de claves (migración 1021) sale de los CSV de
// docs/referencias/catalogo-nacional/ con scripts/material/generar-catalogo.mjs: la del repo debe
// ser exactamente lo que genera el guion, y el guion debe ser determinista y detenerse ante datos
// rotos.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CATEGORIAS,
  SALIDA,
  categoriaDeSeccion,
  filasDelCatalogo,
  generarDesdeRepo,
  generarMigracion,
  leerCsv,
} from "./generar-catalogo.mjs";

describe("catálogo nacional de claves de material", () => {
  const generada = generarDesdeRepo();

  it("la migración 1021 del repo coincide con lo que genera el guion", () => {
    expect(readFileSync(SALIDA, "utf8")).toBe(generada);
  });

  it("es determinista", () => {
    expect(generarDesdeRepo()).toBe(generada);
  });

  it("trae las 548 claves, cada una con su categoría de la maqueta", () => {
    const m = generada.match(/^ {2}\('\d{3}\.\d{3}\.\d{4}'/gm) ?? [];
    expect(m).toHaveLength(548);
    for (const c of CATEGORIAS) expect(generada).toContain(`'${c}'`);
    expect(generada).toContain("on conflict (clave) do update");
    expect(generada).toMatch(/Tornillos y rondanas: 18/);
    expect(generada).toMatch(/Fijadores externos: 84/);
  });

  it("une el catálogo y los nombres cortos (seguro → por_revisar)", () => {
    const csv = (n) =>
      readFileSync(
        new URL(`../../docs/referencias/catalogo-nacional/${n}`, import.meta.url),
        "utf8",
      );
    const filas = filasDelCatalogo(csv("catalogo-ortopedia.csv"), csv("nombres-cortos.csv"));
    expect(filas).toHaveLength(548);
    const cortical = filas.find((f) => f.clave === "060.899.1808");
    expect(cortical).toMatchObject({
      nombre_corto: "Tornillo cortical 4.5",
      categoria: "Tornillos y rondanas",
      tornilleria: "4.5",
      por_revisar: false,
    });
    expect(cortical.otros_nombres).toContain("tornillo 4.5");
    expect(filas.filter((f) => f.por_revisar)).toHaveLength(36);
    expect(new Set(filas.map((f) => f.nombre_corto.toLowerCase())).size).toBe(548);
  });

  it("escapa comillas simples y escribe arreglos vacíos como '{}'", () => {
    const catalogo =
      "clave,seccion,subgrupo,descripcion,descripcion_completa,unidad,pagina,revisar,nota\n" +
      '060.000.0001,Placas,,"Placa con ""comillas"" y l\'apóstrofo","Placa, completa",Pieza,7,no,\n';
    const nombres =
      "clave,nombre_corto,otros_nombres,region,tipo,tornilleria,seguro,nota\n" +
      "060.000.0001,Placa d'prueba,,general,placa,,revisar,\n";
    const sql = generarMigracion(catalogo, nombres);
    expect(sql).toContain("'Placa con \"comillas\" y l''apóstrofo'");
    expect(sql).toContain("'Placa d''prueba'");
    expect(sql).toContain("'{}'::text[]");
    expect(sql).toContain("true, null, null, date '2025-12-30')");
  });

  it("se detiene ante datos rotos", () => {
    const enc =
      "clave,seccion,subgrupo,descripcion,descripcion_completa,unidad,pagina,revisar,nota\n";
    const encN = "clave,nombre_corto,otros_nombres,region,tipo,tornilleria,seguro,nota\n";
    const fila = (clave, seccion = "Placas") => `${clave},${seccion},,d,d,Pieza,4,no,\n`;
    const nom = (clave, corto = "Placa", seguro = "sí") =>
      `${clave},${corto},,general,placa,,${seguro},\n`;
    expect(() => generarMigracion(enc + fila("060.1.1"), encN + nom("060.1.1"))).toThrow(/forma/);
    expect(() => generarMigracion(enc + fila("060.000.0001"), encN)).toThrow(/sin nombre corto/);
    expect(() =>
      generarMigracion(enc + fila("060.000.0001", "Cardiología"), encN + nom("060.000.0001")),
    ).toThrow(/sin categoría/);
    expect(() =>
      generarMigracion(
        enc + fila("060.000.0001") + fila("060.000.0002"),
        encN + nom("060.000.0001") + nom("060.000.0002"),
      ),
    ).toThrow(/repetido/);
    expect(() =>
      generarMigracion(enc + fila("060.000.0001"), encN + nom("060.000.0001", "Placa", "quizá")),
    ).toThrow(/seguro/);
    expect(() => leerCsv('a,b\n"1,2\n')).toThrow(/comillas/);
  });

  it("agrupa cada sección del cuadro básico como la maqueta", () => {
    expect(categoriaDeSeccion("Rondanas")).toBe("Tornillos y rondanas");
    expect(categoriaDeSeccion("Prótesis de cadera no cementada en aleación de titanio")).toBe(
      "Prótesis de cadera",
    );
    expect(categoriaDeSeccion("Sistema de prótesis de rodilla (patelofemoral)")).toBe(
      "Prótesis de rodilla",
    );
    expect(
      categoriaDeSeccion(
        "Fijación posterior para columna vertebral de titanio o aleación de titanio",
      ),
    ).toBe("Columna");
    expect(categoriaDeSeccion("Hojas para sierra")).toBe("Brocas, fresas y guías");
  });
});
