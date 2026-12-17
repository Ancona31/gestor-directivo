import { describe, expect, it, vi } from "vitest";
import {
  altaMedicoBase,
  crearGuardia,
  guardarConfiguracion,
  ordenarRol,
  sesionDeJefe,
  type SesionJefe,
} from "./operaciones";

/**
 * Casos de uso de la jefatura con un cliente falso: la validación no llega a la base, la RPC
 * recibe sus parámetros, el error se traduce y el choque marca «refrescar» aunque falle.
 */

type Respuesta = { data: unknown; error: { code?: string; message: string } | null };

/** Cliente falso: `rpc` responde lo que se le diga; `from` encadena y resuelve por turnos. */
function sesionFalsa(opciones: { rpc?: Respuesta; filas?: Respuesta[] } = {}) {
  const rpc = vi.fn(async () => opciones.rpc ?? { data: null, error: null });
  const filas = [...(opciones.filas ?? [])];
  const from = vi.fn(() => {
    const cadena: Record<string, unknown> = {};
    for (const m of ["select", "update", "insert", "eq", "is", "in", "not"])
      cadena[m] = vi.fn(() => cadena);
    cadena.maybeSingle = vi.fn(async () => filas.shift() ?? { data: null, error: null });
    return cadena;
  });
  const cliente = { schema: vi.fn(() => ({ rpc })), from };
  const s = {
    cliente,
    jefe: { id: "j1", nombre: "Jefa", servicioId: "s1", unidadId: "u1", titular: true },
  } as unknown as SesionJefe;
  return { s, rpc, from, cliente };
}

describe("casos de uso de la jefatura", () => {
  it("la validación corta antes de tocar la base y no refresca", async () => {
    const { s, rpc, cliente } = sesionFalsa();
    expect(await altaMedicoBase(s, { nombre: "Ana Pérez López", matricula: "12" })).toEqual({
      resultado: { ok: false, error: "La matrícula lleva de 5 a 12 dígitos." },
      refrescar: false,
    });
    expect(cliente.schema).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("la RPC recibe sus parámetros y el éxito refresca", async () => {
    const { s, rpc, cliente } = sesionFalsa({ rpc: { data: "g9", error: null } });
    expect(await crearGuardia(s, "  Delta ")).toEqual({
      resultado: { ok: true, valor: { id: "g9" } },
      refrescar: true,
    });
    expect(cliente.schema).toHaveBeenCalledWith("app");
    expect(rpc).toHaveBeenCalledWith("fn_guardia_crear", { p_nombre: "Delta" });
  });

  it("traduce el error de la base sin refrescar", async () => {
    const { s } = sesionFalsa({ rpc: { data: null, error: { code: "23505", message: "dup" } } });
    expect(await crearGuardia(s, "A")).toEqual({
      resultado: { ok: false, error: "Ya hay una guardia con ese nombre." },
      refrescar: false,
    });
  });

  it("el error al ordenar el rol pide refrescar", async () => {
    const { s, rpc } = sesionFalsa({ rpc: { data: null, error: { code: "22023", message: "x" } } });
    expect(await ordenarRol(s, ["a", "b"], ["b", "a"])).toEqual({
      resultado: {
        ok: false,
        error: "El rol cambió mientras lo editabas. Se recargó: vuelve a intentarlo.",
      },
      refrescar: true,
    });
    expect(rpc).toHaveBeenCalledWith("fn_ordenar_rol", { orden: ["a", "b"] });
  });

  it("el choque de versión de la configuración falla y pide refrescar", async () => {
    const { s, from } = sesionFalsa({
      filas: [
        { data: { umbrales: {}, turnos_atencion: {}, camas_censables: 30 }, error: null },
        { data: null, error: null },
      ],
    });
    const r = await guardarConfiguracion(s, 4, { tipo: "camas", valor: 32 });
    expect(r.refrescar).toBe(true);
    expect(r.resultado).toEqual({
      ok: false,
      error: "Alguien cambió esto al mismo tiempo. Se recargó: revisa y vuelve a intentarlo.",
    });
    expect(from).toHaveBeenCalledWith("configuracion_servicio");
  });

  it("sesionDeJefe devuelve null si la cuenta no se pudo leer", async () => {
    const cliente = { auth: { getClaims: vi.fn(async () => Promise.reject(new Error("red"))) } };
    expect(await sesionDeJefe(cliente as never)).toBeNull();
  });
});
