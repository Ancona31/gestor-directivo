import { describe, expect, it } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerDatosParaIngreso } from "./ingreso";

/** Lo que responde app.datos_para_ingreso: sin el jefe, solo médicos de base en `medicos`. */
const BASE = {
  yo: null,
  siguiente_rol: null,
  medicos: [{ id: "m1", nombre: "Dr. Prueba Uno", en_rol: true, ausente: false }],
  camas_libres: [],
  camas_ocupadas: [],
  cirugias: [],
  diagnosticos_frecuentes: [],
  config: {},
};

function clienteFalso(
  personal: { data: unknown; error: unknown },
  errorBase: unknown = null,
  base: object = BASE,
) {
  const consulta: unknown[][] = [];
  const cadena = {
    select: (...a: unknown[]) => (consulta.push(["select", ...a]), cadena),
    eq: (...a: unknown[]) => (consulta.push(["eq", ...a]), cadena),
    order: async () => personal,
  };
  const cliente = {
    schema: () => ({
      rpc: async () => ({ data: errorBase ? null : base, error: errorBase }),
    }),
    from: (tabla: string) => (consulta.push(["from", tabla]), cadena),
  } as unknown as ClienteSupabase;
  return { cliente, consulta };
}

describe("datos del ingreso: el jefe, aparte de los médicos", () => {
  it("trae al jefe activo en `jefes`; `medicos` sigue siendo solo médicos de base", async () => {
    const { cliente, consulta } = clienteFalso({
      data: [{ id: "j1", nombre_completo: "Jefe Prueba" }],
      error: null,
    });
    const d = await leerDatosParaIngreso(cliente);
    expect(d.jefes).toEqual([{ id: "j1", nombre: "Jefe Prueba" }]);
    expect(d.medicos.map((m) => m.id)).toEqual(["m1"]);
    expect(consulta).toEqual([
      ["from", "personal"],
      ["select", "id, nombre_completo"],
      ["eq", "tipo", "jefe"],
      ["eq", "activo", true],
    ]);
  });
  it("si el dato no viene, se ingresa igual, sin ofrecer al jefe", async () => {
    const { cliente } = clienteFalso({ data: null, error: { code: "XX000", message: "falla" } });
    expect((await leerDatosParaIngreso(cliente)).jefes).toEqual([]);
  });
  it("si falla lo principal, sigue siendo un error", async () => {
    const { cliente } = clienteFalso(
      { data: [], error: null },
      { code: "XX000", message: "falla" },
    );
    await expect(leerDatosParaIngreso(cliente)).rejects.toThrow();
  });
});

describe("datos del ingreso: los cirujanos de fuera (1501)", () => {
  const sinJefe = { data: [], error: null };
  it("pasan como los manda la base, sin entrar en `medicos`", async () => {
    const cirujanos_de_fuera = [{ id: "f1", nombre: "Dr. Prueba De Fuera", termino: true }];
    const { cliente } = clienteFalso(sinJefe, null, { ...BASE, cirujanos_de_fuera });
    const d = await leerDatosParaIngreso(cliente);
    expect(d.cirujanosDeFuera).toEqual(cirujanos_de_fuera);
    expect(d.medicos.map((m) => m.id)).toEqual(["m1"]);
  });
  it("con la función de antes, que no los trae, la lista va vacía", async () => {
    const { cliente } = clienteFalso(sinJefe);
    expect((await leerDatosParaIngreso(cliente)).cirujanosDeFuera).toEqual([]);
  });
});
