// Los sistemas sugeridos y juegos completos de fábrica (migración 1031) salen de los CSV de
// docs/referencias/catalogo-nacional/ con scripts/material/generar-sistemas.mjs: la del repo debe
// ser exactamente lo que genera el guion, y el guion debe ser determinista y detenerse ante datos
// rotos.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  SALIDA,
  comparable,
  generarDesdeRepo,
  generarMigracion,
  juegosDeCsv,
  sistemasDeCsv,
} from "./generar-sistemas.mjs";

const csv = (n) =>
  readFileSync(new URL(`../../docs/referencias/catalogo-nacional/${n}`, import.meta.url), "utf8");

describe("sistemas de osteosíntesis sugeridos", () => {
  const generada = generarDesdeRepo();

  it("la migración 1031 del repo coincide con lo que genera el guion", () => {
    expect(readFileSync(SALIDA, "utf8")).toBe(generada);
  });

  it("es determinista", () => {
    expect(generarDesdeRepo()).toBe(generada);
  });

  it("trae 140 sistemas, 614 renglones y 12 juegos, sembrados por servicio", () => {
    const juegos = juegosDeCsv(csv("juegos-completos.csv"));
    const sistemas = sistemasDeCsv(csv("sistemas-sugeridos.csv"), juegos);
    expect(juegos).toHaveLength(12);
    expect(juegos.flatMap((j) => j.claves)).toHaveLength(36);
    expect(sistemas).toHaveLength(140);
    expect(sistemas.flatMap((s) => s.renglones)).toHaveLength(614);
    expect(sistemas.filter((s) => s.porRevisar)).toHaveLength(47);
    expect(generada).toContain(
      "create or replace function app.sembrar_sistemas_material(p_servicio uuid)",
    );
    expect(generada).toContain("after insert on public.servicios");
    expect(generada).toMatch(/for s in select id from public\.servicios/);
    expect(generada).toContain("on conflict do nothing");
  });

  it("los desechables de artroscopia son complementos, nunca principales", () => {
    const juegos = juegosDeCsv(csv("juegos-completos.csv"));
    const renglones = sistemasDeCsv(csv("sistemas-sugeridos.csv"), juegos).flatMap(
      (s) => s.renglones,
    );
    const complementos = renglones.filter((r) => r.complemento);
    expect(complementos).toHaveLength(18);
    expect(complementos.every((r) => !r.principal && /^Desechable/.test(r.nota))).toBe(true);
  });

  it("un sistema de fábrica con su pieza principal y su juego", () => {
    const juegos = juegosDeCsv(csv("juegos-completos.csv"));
    const gancho = sistemasDeCsv(csv("sistemas-sugeridos.csv"), juegos).find(
      (s) => s.nombre === "Clavícula placa gancho",
    );
    expect(gancho).toMatchObject({ region: "clavícula y escápula", porRevisar: false });
    expect(gancho.renglones).toEqual([
      {
        tipo: "pieza",
        clave: "060.425.2932",
        juego: null,
        principal: true,
        complemento: false,
        nota: null,
      },
      {
        tipo: "juego",
        clave: null,
        juego: "Tornillería 3.5 completa",
        principal: false,
        complemento: false,
        nota: null,
      },
    ]);
  });

  it("compara nombres como la base: sin acentos, mayúsculas ni signos", () => {
    expect(comparable(" Clavícula, placa  GANCHO ")).toBe("clavicula placa gancho");
    expect(comparable("Tornillería 3,5 completa")).toBe(comparable("tornilleria 3.5 completa"));
    expect(comparable("Rodilla total con estabilizador")).not.toBe(
      comparable("Rodilla total sin estabilizador"),
    );
  });

  it("escapa comillas simples", () => {
    const juegos = "juego,clave,nombre_pieza\nJuego d'prueba,060.000.0001,Tornillo\n";
    const sistemas =
      "sistema,region,para,tipo_renglon,clave,juego,nombre_pieza,principal,seguro,nota\n" +
      "Placa d'Ángel,mano,uso,pieza,060.000.0002,,Placa,sí,sí,\n" +
      "Placa d'Ángel,mano,uso,juego,,Juego d'prueba,Juego,no,revisar,Nota con 'comillas'\n";
    const sql = generarMigracion(sistemas, juegos);
    expect(sql).toContain("('Juego d''prueba', '060.000.0001', 0)");
    expect(sql).toContain("('Placa d''Ángel', 'mano', 'uso', true)");
    expect(sql).toContain("'Nota con ''comillas'''");
  });

  it("se detiene ante datos rotos", () => {
    const encJ = "juego,clave,nombre_pieza\n";
    const encS =
      "sistema,region,para,tipo_renglon,clave,juego,nombre_pieza,principal,seguro,nota\n";
    const juego = encJ + "Juego,060.000.0001,T\n";
    const fila = (o = {}) => {
      const f = {
        sistema: "Sistema",
        region: "mano",
        para: "uso",
        tipo: "pieza",
        clave: "060.000.0002",
        juego: "",
        principal: "sí",
        seguro: "sí",
        nota: "",
        ...o,
      };
      return `${f.sistema},${f.region},${f.para},${f.tipo},${f.clave},${f.juego},P,${f.principal},${f.seguro},${f.nota}\n`;
    };
    expect(() => generarMigracion(encS + fila({ clave: "060.1.1" }), juego)).toThrow(/forma/);
    expect(() => generarMigracion(encS + fila({ principal: "no" }), juego)).toThrow(/principal/);
    expect(() => generarMigracion(encS + fila() + fila(), juego)).toThrow(/repetido/);
    expect(() =>
      generarMigracion(encS + fila({ tipo: "juego", clave: "", juego: "Otro" }), juego),
    ).toThrow(/juego desconocido/);
    expect(() => generarMigracion(encS + fila({ seguro: "quizá" }), juego)).toThrow(/seguro/);
    expect(() => generarMigracion(encS + fila({ tipo: "instrumental" }), juego)).toThrow(/tipo/);
    expect(() =>
      generarMigracion(
        encS + fila() + fila({ sistema: "SISTEMA", clave: "060.000.0003" }).replace("mano", "pie"),
        juego,
      ),
    ).toThrow(/otra región|repetido/);
    expect(() =>
      generarMigracion(
        encS +
          fila({ principal: "no", nota: "Desechable: complemento opcional" }) +
          fila({ clave: "060.000.0003" }),
        juego,
      ),
    ).not.toThrow();
    expect(() => generarMigracion(encS + fila(), juego, "clave,x\n060.000.0009,a\n")).toThrow(
      /fuera del catálogo/,
    );
  });
});
