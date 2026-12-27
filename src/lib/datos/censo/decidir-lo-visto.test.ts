/** Se decide lo que se vio: si ya se decidió o la base tomaría otra, no se manda. */
import { describe, expect, it } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { decidirNoSePudo } from "./operaciones";

const VISTA = {
  orden: 5,
  tras_orden: 1,
  madre_id: "m",
  sobre: "no_se_pudo",
  decision: null,
  anulada_en: null,
  clave_idempotencia: null,
};
function cliente(vista: object | null, antes: object[] = [], error: object | null = null) {
  const mandadas: string[] = [];
  let lectura = 0;
  const from = () => {
    const r = lectura++ === 0 ? { data: vista, error } : { data: antes, error: null };
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq", "is", "gte", "limit", "lt", "gt", "maybeSingle"])
      q[m] = () => q;
    q.then = (ok: (x: unknown) => unknown, mal: (e: unknown) => unknown) =>
      Promise.resolve(r).then(ok, mal);
    return q;
  };
  const rpc = async (fn: string) => {
    mandadas.push(fn);
    return { data: { decision: { id: "d" } }, error: null };
  };
  return { c: { from, schema: () => ({ rpc }) } as unknown as ClienteSupabase, mandadas };
}
const decidir = async (x: ReturnType<typeof cliente>, id: string | null = "d1", clave = "k") => {
  const r = await decidirNoSePudo(x.c, "m", "otra_forma", clave, id).then(
    () => "mandada",
    (e: Error) => e.message,
  );
  expect(x.mandadas).toHaveLength(r === "mandada" ? 1 : 0);
  return r;
};

describe("decidirNoSePudo", () => {
  it("abierta y la que sigue: se manda", async () => {
    expect(await decidir(cliente(VISTA))).toBe("mandada");
    expect(await decidir(cliente(null), null)).toBe("mandada");
  });
  it("ya decidida, anulada, borrada o con otra antes: no", async () => {
    for (const x of [
      cliente({ ...VISTA, decision: "revalorar_asi" }),
      cliente({ ...VISTA, anulada_en: "2026-12-27" }),
      cliente(null),
      cliente(VISTA, [{ id: "d0" }]),
    ])
      expect(await decidir(x)).toMatch(/^Eso ya se decidió/);
  });
  it("repetir el mismo envío pasa: la base contesta lo que ya guardó", async () => {
    const v = { ...VISTA, decision: "otra_forma", clave_idempotencia: "k" };
    expect(await decidir(cliente(v))).toBe("mandada");
  });
  it("si no se pudo leer, no se manda", async () => {
    expect(await decidir(cliente(null, [], { code: "08006", message: "sin red" }))).not.toBe(
      "mandada",
    );
  });
});
