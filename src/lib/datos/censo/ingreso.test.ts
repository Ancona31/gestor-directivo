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

function clienteFalso(personal: { data: unknown; error: unknown }, errorBase: unknown = null) {
  const consulta: unknown[][] = [];
  const cadena = {
    select: (...a: unknown[]) => (consulta.push(["select", ...a]), cadena),
    eq: (...a: unknown[]) => (consulta.push(["eq", ...a]), cadena),
    order: async () => personal,
  };
  const cliente = {
    schema: () => ({
      rpc: async () => ({ data: errorBase ? null : BASE, error: errorBase }),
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
