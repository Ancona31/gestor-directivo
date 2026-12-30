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

/** Cliente falso: anota los guardados; `filas`: lo que contesta cada tabla; `rechaza`: el guardado al que la base dice que no. */
function clienteFalso(filas: Record<string, unknown[]> = {}, rechaza?: string) {
  const guardados: string[] = [];
  const vistos: unknown[] = [];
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
      rpc: async (nombre: string, a: { p_visto?: unknown }) => {
        vistos.push(a.p_visto);
        if (nombre === rechaza)
          return {
            data: null,
            error: {
              code: "PT409",
              message: "Otra persona cambió algo",
              hint: "dato_cambio",
              details: JSON.stringify({ datos: [{ dato: "vpo", ahora: null }] }),
            },
          };
        guardados.push(nombre);
        return { data: {}, error: null };
      },
    }),
  } as unknown as ClienteSupabase;
  return { cliente, guardados, vistos };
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

  it("cada guardado lleva lo que se vio: la base compara otra vez (1502)", async () => {
    hay();
    const { cliente, guardados, vistos } = clienteFalso({ pendientes: [{ id: "ecg1" }] });
    expect(await guardar(cliente, { vpo: "apto", ecg: true })).toMatchObject({ ok: true });
    expect(guardados).toEqual(["fn_decidir_pendiente", "fn_capturar_valoracion"]);
    const visto = {
      vpo: null,
      vpa: null,
      labs: { valores: { hb: { id: "hb1" } }, pedido: "por_pedir" },
      estudios: [{ id: "ecg1" }],
    };
    expect(vistos).toEqual([visto, visto]);
  });

  it("si cambió después de releerlo, lo dice la base; con una parte ya guardada, también se dice", async () => {
    hay();
    const nada = clienteFalso({}, "fn_capturar_valoracion");
    const r = await guardar(nada.cliente);
    expect(r).toMatchObject({ ok: false, codigo: "regla", cambio: true });
    expect(r).not.toHaveProperty("enParte");
    const parte = clienteFalso({ pendientes: [{ id: "ecg1" }] }, "fn_capturar_valoracion");
    const p = await guardar(parte.cliente, { vpo: "apto", ecg: true });
    expect(p).toMatchObject({ ok: false, codigo: "regla", cambio: true, enParte: true });
    expect(!p.ok && p.error).toContain("Una parte sí se guardó");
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
