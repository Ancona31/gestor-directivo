import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { ProtocoloVisto } from "@/lib/dominio/censo";
import { protocoloEnBlanco, type DatosProtocolo } from "@/lib/dominio/censo/ingreso";
import { guardarProtocoloCompleto } from "./ingreso-completo";
import { sesionDeCaptura } from "./sesion";
import { leerVigente } from "./vigente";

vi.mock("./vigente", () => ({ leerVigente: vi.fn() }));
vi.mock("./sesion", () => ({ sesionDeCaptura: vi.fn() }));

/** «Completar protocolo» sin pantalla: quien llama dice qué vio, y si otra persona lo cambió no se guarda nada. */
const uuid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const claves = { labs: uuid(1), vpo: uuid(2), vpa: uuid(3) };
const FALTA = { labs: [], ecg: true, rxLesion: false, tele: false, vpo: true, vpa: true };
const VISTO: ProtocoloVisto = {
  vpo: null,
  vpa: null,
  labs: { valores: { hb: { id: "hb1", valor: 12 } }, pedido: "por_pedir" },
  estudios: [{ id: "ecg1", tipo: "ecg" }],
};
const AJENA = { id: "v9", resultado: "no_apto", nota: "Tos de prueba" } as const;

/** Cliente falso: anota los guardados; `filas`: lo que contesta cada tabla. */
function clienteFalso(filas: Record<string, unknown[]> = {}) {
  const guardados: string[] = [];
  const cliente = {
    from: (tabla: string) => {
      const data = filas[tabla] ?? [];
      const q: Record<string, unknown> = {
        maybeSingle: async () => ({ data: data[0] ?? null, error: null }),
        then: (listo: (r: unknown) => unknown) =>
          Promise.resolve({ data, error: null }).then(listo),
      };
      for (const m of ["select", "eq", "in", "is", "limit"]) q[m] = () => q;
      return q;
    },
    schema: () => ({
      rpc: async (nombre: string) => {
        guardados.push(nombre);
        return { data: {}, error: null };
      },
    }),
  } as unknown as ClienteSupabase;
  return { cliente, guardados };
}
const guardar = (
  cliente: ClienteSupabase,
  datos: Partial<DatosProtocolo> = { vpo: "apto" },
  mas: object = {},
) =>
  guardarProtocoloCompleto(cliente, {
    estanciaId: uuid(9),
    falta: FALTA,
    datos: { ...protocoloEnBlanco(), ...datos },
    claves,
    pendientes: { vpo: uuid(4), vpa: null },
    visto: VISTO,
    ...mas,
  } as Parameters<typeof guardarProtocoloCompleto>[1]);
const hay = (x: Partial<ProtocoloVisto> = {}) =>
  vi.mocked(leerVigente).mockResolvedValue({ ...VISTO, ...x } as never);

beforeEach(() => {
  vi.mocked(sesionDeCaptura).mockResolvedValue({ personalId: "yo" } as never);
});

describe("completar protocolo sin pantalla", () => {
  it("si nadie cambió nada, guarda; el orden en que venga lo visto no importa", async () => {
    hay();
    const { cliente, guardados } = clienteFalso();
    const visto = Object.fromEntries(Object.entries(VISTO).reverse());
    expect(await guardar(cliente, undefined, { visto })).toMatchObject({ ok: true });
    expect(guardados).toEqual(["fn_capturar_valoracion"]);
  });

  it.each<[string, Partial<ProtocoloVisto>, string]>([
    ["la VPO", { vpo: AJENA }, "la VPO"],
    ["la VPA", { vpa: AJENA }, "la VPA"],
    [
      "un laboratorio",
      { labs: { valores: { hb: { id: "hb2", valor: 9 } }, pedido: "por_pedir" } },
      "los laboratorios",
    ],
    ["que ya se pidieron", { labs: { ...VISTO.labs, pedido: "pedidos" } }, "los laboratorios"],
    ["un estudio", { estudios: [] }, "los estudios"],
  ])("si otra persona cambió %s, no guarda nada y dice qué", async (_, cambio, que) => {
    hay(cambio);
    const { cliente, guardados } = clienteFalso();
    const r = await guardar(cliente, { vpo: "apto", ecg: true });
    expect(r).toMatchObject({ ok: false, codigo: "regla", cambio: true });
    expect(!r.ok && r.error).toContain(que);
    expect(guardados).toEqual([]);
  });

  it("repetir lo que ya había quedado no es un cambio ajeno, ni cierra lo que apenas se anotó", async () => {
    hay({
      vpo: { id: "v1", resultado: "apto", nota: null },
      labs: { ...VISTO.labs, pedido: "pedidos" },
      estudios: [],
    });
    const { cliente, guardados } = clienteFalso({
      valoraciones: [{ id: "v1" }],
      pendientes: [{ id: "ecg1" }],
      pendiente_solicitudes: [{ id: "s1" }],
    });
    const r = await guardar(cliente, { vpo: "apto", labsModo: "tomados" });
    expect(r).toMatchObject({ ok: true });
    expect(guardados).toEqual(["fn_capturar_valoracion"]);
  });

  it("si además de lo suyo hay algo de otra persona, sí lo es", async () => {
    hay({ vpo: { id: "v1", resultado: "apto", nota: null }, vpa: AJENA });
    const { cliente, guardados } = clienteFalso({ valoraciones: [{ id: "v1" }] });
    const r = await guardar(cliente);
    expect(r).toMatchObject({ ok: false, cambio: true });
    expect(!r.ok && r.error).toContain("la VPA");
    expect(guardados).toEqual([]);
  });

  it.each([
    ["qué vio", { visto: undefined }],
    ["qué vio, entero", { visto: { vpo: null } }],
    ["qué pendiente cierra", { pendientes: undefined }],
  ])("si no dice %s, no guarda", async (_, mas) => {
    hay();
    const { cliente, guardados } = clienteFalso();
    expect(await guardar(cliente, undefined, mas)).toMatchObject({ ok: false, codigo: "dato" });
    expect(guardados).toEqual([]);
  });

  it("si no se pudo leer cómo está, no guarda", async () => {
    vi.mocked(leerVigente).mockRejectedValue(new Error("sin red"));
    const { cliente, guardados } = clienteFalso();
    expect(await guardar(cliente)).toMatchObject({ ok: false, cambio: false });
    expect(guardados).toEqual([]);
  });
});
