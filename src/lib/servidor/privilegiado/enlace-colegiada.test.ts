import { describe, expect, it, vi } from "vitest";
import { NO_SE_PUDO_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { congelar } from "@/lib/dominio/guardado";
import { TOKEN_ENLACE } from "@/lib/dominio/quirofano/acta-colegiada";

const llamada = vi.fn();
vi.mock("./cliente", () => ({
  clientePrivilegiado: () => {
    llamada();
    throw new Error("No debió usar la clave");
  },
}));

const { enlaceDelModerador, hashDeToken, leerProgramacionPublica, tokenDeEnlace, urlDeEnlace } =
  await import("./enlace-colegiada");

describe("enlace público de la colegiada (E4C)", () => {
  const pimienta = Buffer.alloc(32, 7);
  it("el token es largo, con forma fija, distinto por enlace y por clave del servidor", () => {
    const a = tokenDeEnlace("11111111-1111-4111-8111-111111111111", pimienta);
    const b = tokenDeEnlace("22222222-2222-4222-8222-222222222222", pimienta);
    const c = tokenDeEnlace("11111111-1111-4111-8111-111111111111", Buffer.alloc(32, 8));
    expect(TOKEN_ENLACE.test(a)).toBe(true);
    expect(new Set([a, b, c]).size).toBe(3);
    // La base solo guarda su sha256 (32 bytes).
    expect(hashDeToken(a)).toHaveLength(32);
    expect(urlDeEnlace("https://ejemplo.mx/", a)).toBe(`https://ejemplo.mx/programacion/${a}`);
  });

  it("un token con otra forma ni llega a la base (no se usa la clave)", async () => {
    for (const t of ["", "corto", `${"a".repeat(42)}/`, "a".repeat(44), "../../etc"])
      expect(await leerProgramacionPublica(t, "198.51.100.7")).toEqual({ estado: "no_disponible" });
    expect(llamada).not.toHaveBeenCalled();
  });
});

describe("el enlace del moderador: primero se comprueba quién es", () => {
  const CICLO = "33333333-3333-4333-8333-333333333333";
  const fila = {
    ciclo_id: CICLO,
    cerrada: true,
    caducado: false,
    caduca_en: "2026-12-31",
    envio_automatico: false,
    destinatarios: 2,
    enlace: null,
  };
  function clienteDe(modera: boolean | "falla") {
    const rpc = vi.fn(async (nombre: string) => {
      if (nombre !== "es_moderador") return { data: fila, error: null };
      return modera === "falla"
        ? { data: null, error: { message: "sin respuesta", code: "" } }
        : { data: modera, error: null };
    });
    const claims = { sub: CICLO, session_id: CICLO, is_anonymous: false };
    const cliente = {
      auth: { getClaims: async () => ({ data: { claims }, error: null }) },
      schema: () => ({ rpc }),
    } as unknown as ClienteSupabase;
    return { cliente, hechas: () => rpc.mock.calls.map(([n]) => n) };
  }
  const leer = (c: ClienteSupabase) => enlaceDelModerador(c, CICLO, "leer", "https://ejemplo.mx");

  it("modera: lee el enlace", async () => {
    const c = clienteDe(true);
    expect(await leer(c.cliente)).toMatchObject({ ok: true, enlace: { cicloId: CICLO } });
    expect(c.hechas()).toHaveLength(2);
  });

  it("apagar: manda el enlace que se veía y la clave; si ya es otro, llega el choque", async () => {
    const visto = congelar({ enlace: CICLO });
    const rpc = vi.fn(async (nombre: string) =>
      nombre === "es_moderador"
        ? { data: true, error: null }
        : {
            data: null,
            error: {
              code: "PT409",
              message: "Alguien lo cambió",
              hint: "dato_cambio",
              details: JSON.stringify({ datos: [{ dato: "enlace", ahora: "otro" }] }),
            },
          },
    );
    const cliente = {
      ...clienteDe(true).cliente,
      schema: () => ({ rpc }),
    } as unknown as ClienteSupabase;
    const r = await enlaceDelModerador(cliente, CICLO, "apagar", "https://ejemplo.mx", {
      visto,
      clave: CICLO,
    });
    expect(rpc).toHaveBeenLastCalledWith("fn_enlace_publico", {
      p_accion: "apagar",
      p_ciclo: CICLO,
      p_visto: visto,
      p_clave: CICLO,
    });
    expect(!r.ok && r.choque).toMatchObject({ datos: [{ dato: "enlace", ahora: "otro" }] });
  });

  it("no modera: se le dice que no puede y no se lee nada", async () => {
    const c = clienteDe(false);
    expect(await leer(c.cliente)).toMatchObject({ ok: false, codigo: "sin_permiso" });
    expect(c.hechas()).toEqual(["es_moderador"]);
  });

  it("no se pudo comprobar: se dice eso, no «sin permiso», y tampoco se lee nada", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => undefined);
    const c = clienteDe("falla");
    expect(await leer(c.cliente)).toEqual(NO_SE_PUDO_COMPROBAR);
    expect(c.hechas()).toEqual(["es_moderador"]);
  });
});
