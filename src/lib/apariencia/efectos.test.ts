import { describe, expect, it } from "vitest";
import {
  guionEfectos,
  leerMedicion,
  nivelDeclarado,
  nivelInferior,
  resolverNivel,
  type SenalesEquipo,
} from "./efectos";

/** Corre el guion del <head> con un navegador falso y devuelve el data-efectos que puso. */
function correrGuion(
  almacen: Record<string, string>,
  s: SenalesEquipo,
  o: { sinAlmacen?: boolean; sinCSS?: boolean } = {},
) {
  const atributos = new Map<string, string>();
  const documento = {
    documentElement: { setAttribute: (n: string, v: string) => void atributos.set(n, v) },
  };
  const ventana = {
    get localStorage() {
      if (o.sinAlmacen) throw new Error("bloqueado");
      return { getItem: (k: string) => almacen[k] ?? null };
    },
    matchMedia: (q: string) => ({
      matches: q.includes("reduced-transparency") && s.menosTransparencia === true,
    }),
  };
  const navegador = {
    deviceMemory: s.memoriaGB,
    connection: s.ahorroDatos === undefined ? undefined : { saveData: s.ahorroDatos },
  };
  const css = o.sinCSS ? undefined : { supports: () => !s.sinDesenfoque };
  new Function("document", "window", "navigator", "CSS", guionEfectos())(
    documento,
    ventana,
    navegador,
    css,
  );
  return atributos.get("data-efectos");
}

const casos: [string, Record<string, string>, SenalesEquipo, string][] = [
  ["equipo bueno sin señales", {}, {}, "completo"],
  ["Safari/Firefox: sin deviceMemory no se asume nada", {}, { memoriaGB: undefined }, "completo"],
  ["8 GB", {}, { memoriaGB: 8 }, "completo"],
  ["4 GB → ligero", {}, { memoriaGB: 4 }, "ligero"],
  ["2 GB → mínimo", {}, { memoriaGB: 2 }, "minimo"],
  ["ahorro de datos → ligero", {}, { ahorroDatos: true }, "ligero"],
  ["menos transparencia → ligero", {}, { menosTransparencia: true }, "ligero"],
  ["sin backdrop-filter → ligero", {}, { sinDesenfoque: true }, "ligero"],
  ["la medición baja el nivel", { gd_efectos_medido: "v1:ligero" }, {}, "ligero"],
  [
    "la medición no sube lo declarado",
    { gd_efectos_medido: "v1:completo" },
    { memoriaGB: 2 },
    "minimo",
  ],
  ["medición de otra versión se ignora", { gd_efectos_medido: "v0:minimo" }, {}, "completo"],
  ["manual manda sobre la detección", { gd_efectos: "completo" }, { memoriaGB: 1 }, "completo"],
  ["manual mínimo", { gd_efectos: "minimo" }, {}, "minimo"],
  ["automático explícito", { gd_efectos: "automatico" }, { memoriaGB: 4 }, "ligero"],
  ["valor desconocido = automático", { gd_efectos: "turbo" }, {}, "completo"],
];

describe("nivel de efectos", () => {
  it.each(casos)("%s", (_n, almacen, senales, esperado) => {
    expect(resolverNivel(almacen.gd_efectos, senales, almacen.gd_efectos_medido)).toBe(esperado);
    // El guion del <head> decide lo mismo que resolverNivel.
    expect(correrGuion(almacen, senales)).toBe(esperado);
  });

  it("almacenamiento bloqueado o sin CSS.supports: no se rompe", () => {
    expect(correrGuion({}, {}, { sinAlmacen: true })).toBe("completo");
    expect(correrGuion({}, { memoriaGB: 4 }, { sinCSS: true })).toBe("ligero");
  });

  it("piezas", () => {
    expect(nivelDeclarado({ memoriaGB: 0 })).toBe("completo");
    expect(leerMedicion("v1:minimo")).toBe("minimo");
    expect(leerMedicion("basura")).toBeNull();
    expect(nivelInferior("completo")).toBe("ligero");
    expect(nivelInferior("minimo")).toBe("minimo");
  });
});
