import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { rangoDeLongitud, rangoDeOrificios } from "./rangos";
import {
  agregarUsada,
  avisoFueraDeRango,
  borradorDeUsado,
  cambiarMedida,
  cambiarUsada,
  cargaDeUsado,
  elegirOpcion,
  faltaDeUsado,
  materialUsadoDe,
  noSeUso,
  seDijo,
  sumarMedidas,
} from "./usado";

const placa = {
  clave: "060.725.1642",
  nombre: "Placa DCP 3.5",
  pide: "orificios",
  min: 2,
  max: 12,
};
const tornillo = { clave: "060.899.0305", nombre: "Cortical 3.5", pide: "mm", min: 10, max: 110 };
const rondana = { clave: "060.798.0208", nombre: "Rondana", pedida: 2 };
const VISTA = materialUsadoDe({
  cirugia_id: "c",
  version: null,
  opciones: [
    { id: "o1", orden: 1, nombre: "A", piezas: [placa, tornillo, tornillo, rondana] },
    { id: "o2", orden: 2, nombre: "B", confirmada: true, piezas: [placa] },
  ],
});

describe("material usado", () => {
  it("arranca en la opción confirmada y no repite piezas", () => {
    expect(borradorDeUsado(VISTA).opcionId).toBe("o2");
    expect(elegirOpcion(noSeUso(), VISTA.opciones[0]).piezas).toHaveLength(3);
  });

  it("suma lo tecleado, varias a la vez, y descarta lo que no es medida", () => {
    expect(sumarMedidas([{ valor: 36, cantidad: 1 }], "36 40 36,5 x 0", "mm")).toEqual([
      { valor: 36, cantidad: 2 },
      { valor: 36.5, cantidad: 1 },
      { valor: 40, cantidad: 1 },
    ]);
    expect(sumarMedidas([], "6 6.5", "orificios")).toEqual([{ valor: 6, cantidad: 1 }]);
    expect(cambiarMedida([{ valor: 6, cantidad: 1 }], 6, 0)).toEqual([]);
  });

  it("dice exactamente qué falta y no impide guardar", () => {
    let b = elegirOpcion(borradorDeUsado(VISTA), VISTA.opciones[0]);
    expect(seDijo(b)).toBe(false);
    b = cambiarUsada(b, b.piezas[0].uid, { usada: true });
    b = cambiarUsada(b, b.piezas[1].uid, { usada: true, medidas: [{ valor: 400, cantidad: 1 }] });
    expect(faltaDeUsado(b)).toEqual(["orificios de Placa DCP 3.5"]);
    expect(avisoFueraDeRango(b.piezas[1])).toBe(
      "400 mm: en el catálogo va de 10 a 110. Revisa, o déjalo así.",
    );
    expect(cargaDeUsado(b)).toEqual({
      opcion_id: "o1",
      no_se_uso: false,
      renglones: [
        { clave: placa.clave, medida: null, medidas: [] },
        { clave: tornillo.clave, medida: null, medidas: [{ valor: 400, cantidad: 1 }] },
      ],
    });
  });

  it("cambiar de opción conserva lo anotado en común y lo agregado a mano", () => {
    let b = borradorDeUsado(VISTA);
    b = cambiarUsada(b, b.piezas[0].uid, { usada: true, medidas: [{ valor: 6, cantidad: 1 }] });
    b = agregarUsada(b, {
      clave: "x",
      nombre: "Extra",
      medida: null,
      pide: null,
      min: null,
      max: null,
    });
    const c = elegirOpcion(b, VISTA.opciones[0]);
    expect(c.piezas.filter((p) => p.usada).map((p) => p.clave)).toEqual([placa.clave, "x"]);
    expect(c.piezas[0].medidas).toEqual([{ valor: 6, cantidad: 1 }]);
  });

  it("«No se usó» es completo", () => {
    expect(faltaDeUsado(noSeUso())).toEqual([]);
    expect(cargaDeUsado(noSeUso())).toEqual({ opcion_id: null, no_se_uso: true, renglones: [] });
  });
});

describe("medidas del catálogo en la base (1344)", () => {
  const dir = "supabase/migrations";
  const lee = (nombre: string) =>
    readFileSync(`${dir}/${readdirSync(dir).find((f) => f.endsWith(nombre))}`, "utf8");
  it("dicen lo mismo que las reglas de rangos.ts", () => {
    const filas = [
      ...lee("_material_medidas_del_catalogo.sql").matchAll(
        /\('([\d.]+)', '(mm|orificios)', ([\d.]+|null)(?:::numeric)?, ([\d.]+|null)/g,
      ),
    ];
    expect(filas).toHaveLength(148);
    const csv = readFileSync("docs/referencias/catalogo-nacional/catalogo-ortopedia.csv", "utf8");
    // 060.900.0450: la descripción trae la longitud en otra forma; se puso a mano, como la maqueta.
    for (const [, clave, pide, min, max] of filas.filter((f) => f[1] !== "060.900.0450")) {
      const linea = csv.split("\n").find((l) => l.includes(clave));
      if (!linea || min === "null") continue;
      const r = pide === "mm" ? rangoDeLongitud(linea) : rangoDeOrificios(linea);
      expect([clave, r?.min, r?.max]).toEqual([clave, Number(min), Number(max)]);
    }
  });
});
