import { describe, expect, it, vi } from "vitest";
import { instalarCuenta } from "./credenciales";

/**
 * instalarCuenta (segunda auditoría de arranque, punto 4): en cada rama el motivo dice la verdad
 * sobre el enlace, y una cuenta nueva que no llega a ligarse se borra (sin huérfanas). Cliente
 * privilegiado simulado: solo lo que la función usa.
 */

type Respuesta = { data: unknown; error: { code?: string; message: string } | null };

function cliente(op: {
  vigente?: Respuesta;
  consumir?: Respuesta;
  ligar?: Respuesta;
  crear?: Respuesta;
  cambiar?: Respuesta;
  lanzarEn?: "ligar" | "consumir";
  /** Lo que responde instalacion_vigente la SEGUNDA vez (tras un consumo sin respuesta). */
  vigenteDespues?: Respuesta;
}) {
  const borrados: string[] = [];
  const llamadas: string[] = [];
  const rpc = vi.fn(async (nombre: string) => {
    llamadas.push(nombre);
    if (nombre === "instalacion_vigente") {
      const segunda = llamadas.filter((l) => l === nombre).length > 1;
      if (segunda && op.vigenteDespues) return op.vigenteDespues;
      return op.vigente ?? { data: [{ nombre: "Ana", restablecer: false }], error: null };
    }
    if (nombre === "consumir_instalacion_cuenta") {
      if (op.lanzarEn === "consumir") throw new Error("red");
      return (
        op.consumir ?? {
          data: [{ personal_id: "p1", nombre: "Ana", auth_user_id: null }],
          error: null,
        }
      );
    }
    if (nombre === "ligar_cuenta") {
      if (op.lanzarEn === "ligar") throw new Error("red");
      return op.ligar ?? { data: null, error: null };
    }
    throw new Error(nombre);
  });
  const c = {
    schema: () => ({ rpc }),
    auth: {
      admin: {
        createUser: vi.fn(async () => {
          llamadas.push("createUser");
          return op.crear ?? { data: { user: { id: "u-nuevo" } }, error: null };
        }),
        deleteUser: vi.fn(async (id: string) => {
          borrados.push(id);
          return { data: null, error: null };
        }),
        updateUserById: vi.fn(async () => {
          llamadas.push("updateUserById");
          return op.cambiar ?? { data: { user: { email: "ana@ejemplo.test" } }, error: null };
        }),
      },
    },
  };
  return { c: c as unknown as Parameters<typeof instalarCuenta>[3], borrados, llamadas };
}

const correo = "ana@ejemplo.test";

describe("instalarCuenta", () => {
  it("cuenta nueva: crea antes de gastar el enlace, liga y no borra nada", async () => {
    const { c, borrados, llamadas } = cliente({});
    const r = await instalarCuenta("t", correo, "una-contraseña-larga", c);
    expect(r).toEqual({ ok: true, personaId: "p1", nombre: "Ana", usuario: "u-nuevo", correo });
    expect(llamadas).toEqual([
      "instalacion_vigente",
      "createUser",
      "consumir_instalacion_cuenta",
      "ligar_cuenta",
    ]);
    expect(borrados).toEqual([]);
  });

  it("correo repetido: el enlace no se gasta", async () => {
    const { c, llamadas } = cliente({
      crear: { data: { user: null }, error: { code: "email_exists", message: "x" } },
    });
    expect(await instalarCuenta("t", correo, "x", c)).toEqual({
      ok: false,
      motivo: "correo_en_uso",
    });
    expect(llamadas).not.toContain("consumir_instalacion_cuenta");
  });

  it("Auth falla al crear: enlace intacto", async () => {
    const { c, llamadas } = cliente({
      crear: { data: { user: null }, error: { message: "caído" } },
    });
    expect((await instalarCuenta("t", correo, "x", c)).ok).toBe(false);
    expect(await instalarCuenta("t", correo, "x", c)).toEqual({
      ok: false,
      motivo: "fallo_enlace_intacto",
    });
    expect(llamadas).not.toContain("consumir_instalacion_cuenta");
  });

  it("el enlace ya no sirve al consumir: la cuenta recién creada se borra", async () => {
    const { c, borrados } = cliente({ consumir: { data: [], error: null } });
    expect(await instalarCuenta("t", correo, "x", c)).toEqual({
      ok: false,
      motivo: "enlace_no_sirve",
    });
    expect(borrados).toEqual(["u-nuevo"]);
  });

  it("ligar falla tras gastar el enlace: se dice que hay que pedir otro y no queda huérfana", async () => {
    const { c, borrados } = cliente({ ligar: { data: null, error: { message: "x" } } });
    expect(await instalarCuenta("t", correo, "x", c)).toEqual({
      ok: false,
      motivo: "fallo_enlace_gastado",
    });
    expect(borrados).toEqual(["u-nuevo"]);
  });

  it("un error inesperado tras gastar el enlace: lo mismo", async () => {
    const { c, borrados } = cliente({ lanzarEn: "ligar" });
    expect(await instalarCuenta("t", correo, "x", c)).toEqual({
      ok: false,
      motivo: "fallo_enlace_gastado",
    });
    expect(borrados).toEqual(["u-nuevo"]);
  });

  it("restablecer: no crea cuenta; si la contraseña no se puede poner, el enlace ya se usó", async () => {
    const op = {
      vigente: { data: [{ nombre: "Ana", restablecer: true }], error: null },
      consumir: {
        data: [{ personal_id: "p1", nombre: "Ana", auth_user_id: "u-viejo" }],
        error: null,
      },
    };
    const bien = cliente(op);
    expect(await instalarCuenta("t", null, "x", bien.c)).toEqual({
      ok: true,
      personaId: "p1",
      nombre: "Ana",
      usuario: "u-viejo",
      correo,
    });
    expect(bien.llamadas).not.toContain("createUser");
    const mal = cliente({ ...op, cambiar: { data: { user: null }, error: { message: "x" } } });
    expect(await instalarCuenta("t", null, "x", mal.c)).toEqual({
      ok: false,
      motivo: "fallo_enlace_gastado",
    });
    expect(mal.borrados).toEqual([]);
  });

  it("no se pudo leer el enlace: intacto, sin crear nada", async () => {
    const { c, llamadas } = cliente({ vigente: { data: null, error: { message: "x" } } });
    expect(await instalarCuenta("t", correo, "x", c)).toEqual({
      ok: false,
      motivo: "fallo_enlace_intacto",
    });
    expect(llamadas).toEqual(["instalacion_vigente"]);
  });

  // Tercera auditoría (I): la respuesta del consumo se perdió; se vuelve a preguntar por el enlace.
  it("el consumo no respondió pero sí se aplicó: el enlace ya se usó y la cuenta se borra", async () => {
    const { c, borrados, llamadas } = cliente({
      consumir: { data: null, error: { message: "fetch failed" } },
      vigenteDespues: { data: [], error: null },
    });
    expect(await instalarCuenta("t", correo, "x", c)).toEqual({
      ok: false,
      motivo: "fallo_enlace_gastado",
    });
    expect(borrados).toEqual(["u-nuevo"]);
    expect(llamadas.filter((l) => l === "instalacion_vigente")).toHaveLength(2);
  });

  it("el consumo no respondió y no se aplicó: el enlace sigue sirviendo", async () => {
    const { c, borrados } = cliente({
      consumir: { data: null, error: { message: "fetch failed" } },
    });
    expect(await instalarCuenta("t", correo, "x", c)).toEqual({
      ok: false,
      motivo: "fallo_enlace_intacto",
    });
    expect(borrados).toEqual(["u-nuevo"]);
  });

  it("el consumo lanzó y la segunda consulta tampoco responde: se pide otro enlace", async () => {
    const { c, borrados } = cliente({
      lanzarEn: "consumir",
      vigenteDespues: { data: null, error: { message: "fetch failed" } },
    });
    expect(await instalarCuenta("t", correo, "x", c)).toEqual({
      ok: false,
      motivo: "fallo_enlace_gastado",
    });
    expect(borrados).toEqual(["u-nuevo"]);
  });
});
