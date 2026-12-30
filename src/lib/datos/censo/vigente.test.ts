/** Lo que se compara antes de guardar: se lee entero o no se dice nada. */
import { describe, expect, it } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerEnvioAnterior, leerVigente } from "./vigente";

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
    for (const m of ["select", "eq", "in", "is", "order", "limit", "or"])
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

  describe("de «Completar protocolo»", () => {
    const lab = (id: string, x: object) => ({
      id,
      hb: null,
      tp: null,
      plaquetas: null,
      glucosa: null,
      tsh: null,
      ...x,
    });
    const TODO = {
      estancias: { data: FILA },
      valoraciones: {
        data: [
          { id: "v2", tipo: "vpo", resultado: "apto", nota: null },
          { id: "v1", tipo: "vpo", resultado: "no_apto", nota: "Tos" },
        ],
      },
      laboratorios: {
        data: [lab("l2", { hb: 12 }), lab("l1", { hb: 9, plaquetas: 200000 })],
      },
      pendientes: {
        data: [
          { id: "a", tipo: "ecg" },
          { id: "b", tipo: "labs_prequirurgicos" },
        ],
      },
      pendiente_solicitudes: { data: [{ pendiente_id: "b" }] },
    };
    it("lo último de cada cosa y lo que sigue pendiente", async () => {
      expect(await leerVigente(cliente(TODO).c, ID, null, true)).toMatchObject({
        vpo: { id: "v2", resultado: "apto", nota: null },
        vpa: null,
        labs: {
          valores: { hb: { id: "l2", valor: 12 }, plaquetas: { id: "l1", valor: 200000 } },
          pedido: "pedidos",
        },
        estudios: [{ id: "a", tipo: "ecg", pedido: false }],
      });
    });
    it("los demás embudos no lo leen", async () => {
      const { c, pedidas } = cliente(TODO);
      expect(await leerVigente(c, ID)).not.toHaveProperty("labs");
      expect(pedidas).not.toContain("laboratorios");
    });
    it.each(["valoraciones", "laboratorios", "pendiente_solicitudes"])(
      "si no se pudo leer %s, falla entera",
      async (tabla) => {
        const mal = { data: null, error: { code: "08006", message: "sin red" } };
        await expect(
          leerVigente(cliente({ ...TODO, [tabla]: mal }).c, ID, null, true),
        ).rejects.toThrow();
      },
    );
  });
});

describe("leerEnvioAnterior: ¿se guardó lo que quedó sin respuesta?", () => {
  /** `mia`: la fila con esa clave. `ultima`: la última que no está anulada. */
  const con = (mia: string | null, ultima: string | null, error: unknown = null) => {
    const from = () => {
      let porClave = false;
      const q: Record<string, unknown> = {};
      for (const m of ["select", "is", "order", "limit"]) q[m] = () => q;
      q.eq = (columna: string) => {
        porClave ||= columna === "clave_idempotencia";
        return q;
      };
      q.maybeSingle = () => q;
      q.then = (ok: (x: Respuesta) => unknown) => {
        const fila = (id: string | null) => (id ? { id } : null);
        const data = porClave ? fila(mia) : [fila(ultima)].filter(Boolean);
        return Promise.resolve({ data, error }).then(ok);
      };
      return q;
    };
    return leerEnvioAnterior({ from } as unknown as ClienteSupabase, ID, VPO);
  };
  it("sigue como quedó, después alguien actualizó otra vez (o se deshizo), o no llegó", async () => {
    expect(await con("a", "a")).toBe("vigente");
    expect(await con("a", "b")).toBe("cambio");
    expect(await con("a", null)).toBe("cambio");
    expect(await con(null, "b")).toBeNull();
  });
  it("si no se pudo leer, lanza: no se supone nada", async () => {
    await expect(con("a", "a", { code: "57014", message: "x" })).rejects.toThrow();
  });
});
