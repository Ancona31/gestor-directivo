/** Se decide lo que se vio (1459): va con el guardado, y si la base ya no lo guarda se dice como los demás cambios. */
import { describe, expect, it } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { cambioLoVisto } from "@/lib/dominio/censo";
import type { ErrorCenso } from "./errores";
import { decidirNoCandidato, decidirNoSePudo } from "./operaciones";

function cliente(error: object | null = null) {
  const mandado: Record<string, unknown>[] = [];
  const rpc = async (_: string, args: Record<string, unknown>) => {
    mandado.push(args);
    return error ? { data: null, error } : { data: { decision_id: "d1" }, error: null };
  };
  return { c: { schema: () => ({ rpc }) } as unknown as ClienteSupabase, mandado };
}
const las = [
  [
    "no se pudo",
    (c: ClienteSupabase, id?: string | null) => decidirNoSePudo(c, "m", "otra_forma", "k", id),
  ],
  [
    "no es candidato",
    (c: ClienteSupabase, id?: string | null) =>
      decidirNoCandidato(c, "m", { decision: "otra_opinion", clave: "k", decisionId: id }),
  ],
] as const;

describe.each(las)("decidir «%s»", (_, decidir) => {
  it("manda la que se vio; sin ella, como antes", async () => {
    const { c, mandado } = cliente();
    await decidir(c, "d1");
    await decidir(c, null);
    await decidir(c);
    expect(mandado.map((x) => x.p_decision_vista)).toEqual(["d1", undefined, undefined]);
    expect("p_decision_vista" in mandado[1]!).toBe(false);
  });
  it("si ya se decidió, es un cambio de lo que se veía", async () => {
    const { c } = cliente({
      code: "PT409",
      hint: "dato_cambio",
      message: "Alguien lo cambió mientras lo veías. Revísalo antes de guardar",
      details: JSON.stringify({
        datos: [
          {
            dato: "decisiones",
            ahora: { id: "d1", tipo: "vpo", decision: "otra_forma" },
            por: { nombre: "Beto Ficticio", tu: false },
            en: "2026-12-27T10:00:00Z",
          },
        ],
      }),
    });
    const e = await decidir(c, "d1").then(
      () => null,
      (x: ErrorCenso) => x,
    );
    expect(cambioLoVisto(e?.choque)).toBe(true);
  });
});
