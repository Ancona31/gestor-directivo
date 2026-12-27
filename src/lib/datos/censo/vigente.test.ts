/** Lo que se compara antes de guardar: se lee entero o no se dice nada. */
import { describe, expect, it } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerVigente } from "./vigente";

const ID = "11111111-1111-4111-8111-111111111111";
const VPO = "22222222-2222-4222-8222-222222222222";
type Respuesta = { data: unknown; error: unknown };

function cliente(tablas: Record<string, Partial<Respuesta>>) {
  const pedidas: string[] = [];
  const filtros: string[] = [];
  const from = (tabla: string) => {
    pedidas.push(tabla);
    const r: Respuesta = { data: null, error: null, ...tablas[tabla] };
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq", "is", "order", "limit", "or"])
      q[m] = (...a: unknown[]) => {
        if (m === "or" || m === "is") filtros.push(`${tabla}: ${a.join(" ")}`);
        return q;
      };
    q.maybeSingle = () => q;
    q.then = (ok: (x: Respuesta) => unknown, mal: (e: unknown) => unknown) =>
      Promise.resolve(r).then(ok, mal);
    return q;
  };
  return { c: { from } as unknown as ClienteSupabase, pedidas, filtros };
}
const FILA = {
  cama: "301",
  cama_ajena: null,
  estado: "en_evolucion",
  estado_motivo: "Fiebre",
  grave: null,
  grave_motivo: null,
  requiere_protocolo: false,
  requiere_material: null,
};

describe("leerVigente", () => {
  it("junta cama, estado, grave, pendientes, lo de hoy y la valoración que se contesta", async () => {
    const { c, filtros } = cliente({
      estancias: { data: FILA },
      pendientes: {
        data: [
          { id: "a", tipo: "preguntar_cirugia" },
          { id: "b", tipo: "material_osteosintesis" },
        ],
      },
      pendiente_actualizaciones: { data: [{ id: "h", valor: "empeoro", texto: null }] },
      valoracion_vueltas: { data: [{ id: "v", quien: null, respuesta: "no_apto", motivo: "x" }] },
      valoracion_decisiones: {
        data: [
          { id: "d2", tipo: "vpo", decision: null, a_jefatura: true },
          { id: "d1", tipo: "vpo", decision: "otra_forma", a_jefatura: false },
        ],
      },
    });
    expect(await leerVigente(c, ID, VPO)).toEqual({
      cama: { cama: "301", ajena: false },
      estado: { estado: "en_evolucion", motivo: "Fiebre" },
      grave: { grave: false, motivo: null },
      // La pregunta abierta es «sin contestar»; el pendiente de material, un «Sí».
      cirugia: null,
      material: true,
      pendientes: ["a", "b"],
      hoy: { id: "h", valor: "empeoro", texto: null },
      valoracion: { id: "v", quien: null, respuesta: "no_apto", motivo: "x" },
      decisiones: [
        { id: "d2", tipo: "vpo", decision: "jefe" },
        { id: "d1", tipo: "vpo", decision: "otra_forma" },
      ],
    });
    // Lo anulado no cuenta.
    expect(filtros).toContain("pendiente_actualizaciones: anulada_en ");
    expect(filtros).toContain("valoracion_vueltas: anulada_en ");
  });
  it("sin valoración que contestar (o con un id que no lo es) no la busca", async () => {
    for (const v of [null, "x),id.eq.1"]) {
      const { c, pedidas } = cliente({ estancias: { data: FILA } });
      expect((await leerVigente(c, ID, v))?.valoracion).toBeNull();
      expect(pedidas).not.toContain("valoracion_vueltas");
    }
  });
  it("si ya no está en el censo, null", async () => {
    expect(await leerVigente(cliente({}).c, ID)).toBeNull();
    expect(await leerVigente(cliente({}).c, "otra-cosa")).toBeNull();
  });
  it.each([
    "estancias",
    "pendientes",
    "pendiente_actualizaciones",
    "valoracion_vueltas",
    "valoracion_decisiones",
  ])("si no se pudo leer %s, falla entera", async (tabla) => {
    const { c } = cliente({
      estancias: { data: FILA },
      [tabla]: { data: null, error: { code: "08006", message: "sin red" } },
    });
    await expect(leerVigente(c, ID, VPO)).rejects.toThrow();
  });
});
