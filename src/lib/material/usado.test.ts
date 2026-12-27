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
  choqueDeUsado,
  conOpcionVigente,
  dejarLoDeAhora,
  usadoVisto,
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
      terminacion: "",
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

describe("medidas del catálogo en la base (1287)", () => {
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

describe("dos personas anotan lo usado (1387)", () => {
  const registrada = materialUsadoDe({
    cirugia_id: "c",
    version: 2,
    opcion_id: "o1",
    opciones: [
      { id: "o1", orden: 1, nombre: "A", piezas: [placa, tornillo] },
      { id: "o2", orden: 2, nombre: "B", confirmada: true, piezas: [rondana] },
    ],
    renglones: [
      { ...placa, medidas: [{ valor: 8, cantidad: 1 }] },
      { ...rondana, cantidad: 2 },
    ],
  });
  const [P, T, R] = [placa, tornillo, rondana].map((x) => `${x.clave}|`);
  const cambio = (dato: string, ahora: unknown) => ({ dato, ahora, por: null, en: null });

  it("si su opción ya no está en el pedido, propone la de ahora y conserva lo anotado", () => {
    const b = borradorDeUsado({ ...registrada, opcionId: "anulada" });
    expect(b.opcionId).toBe("o2");
    expect(cargaDeUsado(b)).toEqual({
      opcion_id: "o2",
      no_se_uso: false,
      renglones: [
        { clave: rondana.clave, medida: null, cantidad: 2 },
        { clave: placa.clave, medida: null, medidas: [{ valor: 8, cantidad: 1 }] },
      ],
    });
    const sin = { ...registrada, opcionId: "anulada", opciones: [] };
    expect(borradorDeUsado(sin).opcionId).toBeNull();
  });

  it("con la hoja abierta, si su opción sale del pedido propone la vigente con todas sus piezas", () => {
    const b = cambiarUsada(borradorDeUsado(registrada), T, {
      usada: true,
      medidas: [{ valor: 36, cantidad: 2 }],
    });
    expect(conOpcionVigente(registrada, b)).toBeNull();
    const [, vigente] = registrada.opciones;
    const r = conOpcionVigente({ ...registrada, opciones: [vigente] }, b);
    expect(r?.opcion?.nombre).toBe("B");
    expect(r?.borrador.opcionId).toBe("o2");
    expect(
      cargaDeUsado(r!.borrador)
        .renglones.map((x) => x.clave)
        .sort(),
    ).toEqual([placa.clave, rondana.clave, tornillo.clave].sort());
    // Sin ninguna que proponer, las piezas siguen, sin opción.
    const sin = conOpcionVigente({ ...registrada, opciones: [] }, b);
    expect(sin).toMatchObject({ opcion: null, borrador: { opcionId: null } });
    expect(cargaDeUsado(sin!.borrador).renglones).toHaveLength(3);
  });

  it("lo visto, pieza por pieza; sin registro, nada", () => {
    expect(usadoVisto(registrada)).toEqual({
      [P]: { medidas: [{ valor: 8, cantidad: 1 }] },
      [R]: { cantidad: 2 },
      opcion: "o1",
      no_se_uso: false,
    });
    expect(usadoVisto(VISTA)).toEqual({ opcion: null, no_se_uso: null });
  });

  it("dice las dos cuentas de la misma pieza, y al dejar la de ahora conserva lo demás", () => {
    let b = borradorDeUsado(registrada);
    b = cambiarUsada(b, P, { medidas: [{ valor: 6, cantidad: 1 }] });
    b = cambiarUsada(b, T, { usada: true, medidas: [{ valor: 36, cantidad: 2 }] });
    const choque = {
      tipo: "cambio" as const,
      datos: [cambio(P, { medidas: [{ valor: 10, cantidad: 1 }] })],
    };
    const r = choqueDeUsado(registrada, b, choque);
    expect(r.choque).toMatchObject({ datos: [{ ahora: "Placa DCP 3.5: 10 orif. ×1" }] });
    expect(r.tuyo).toBe("Placa DCP 3.5: 6 orif. ×1");
    expect(cargaDeUsado(dejarLoDeAhora(registrada, b, choque)).renglones).toEqual([
      { clave: placa.clave, medida: null, medidas: [{ valor: 10, cantidad: 1 }] },
      { clave: tornillo.clave, medida: null, medidas: [{ valor: 36, cantidad: 2 }] },
      { clave: rondana.clave, medida: null, cantidad: 2 },
    ]);
  });

  it("«No se usó» contra piezas anotadas: al dejar lo de ahora vuelven", () => {
    const choque = {
      tipo: "cambio" as const,
      datos: [cambio(R, { cantidad: 3 }), cambio(P, null)],
    };
    expect(choqueDeUsado(registrada, noSeUso(), choque).tuyo).toBe(
      "Rondana: no se usó\nPlaca DCP 3.5: no se usó",
    );
    const b = dejarLoDeAhora(registrada, noSeUso(), choque);
    expect(b.noSeUso).toBe(false);
    expect(cargaDeUsado(b).renglones).toEqual([
      { clave: rondana.clave, medida: null, cantidad: 3 },
    ]);
  });
});
