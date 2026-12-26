import { describe, expect, it, vi } from "vitest";
import { congelar } from "@/lib/dominio/guardado";
import {
  activarGuardia,
  altaMedicoBase,
  crearGuardia,
  editarPersona,
  fijarRotacion,
  guardarConfiguracion,
  iniciarGuardias,
  ordenarRol,
  ordenarRotacion,
  renombrarGuardia,
  sesionDeJefe,
  type SesionJefe,
} from "./operaciones";

/**
 * Casos de uso de la jefatura con un cliente falso: la validación no llega a la base, la RPC
 * recibe sus parámetros, el error se traduce y el choque marca «refrescar» aunque falle.
 */

type ErrorFalso = { code?: string; message: string; hint?: string; details?: string };
type Respuesta = { data: unknown; error: ErrorFalso | null };

const CLAVE = "00000000-0000-4000-8000-000000000001";

/** Cliente falso: `rpc` responde lo que se le diga; `from` encadena y resuelve por turnos. */
function sesionFalsa(opciones: { rpc?: Respuesta; filas?: Respuesta[] } = {}) {
  const rpc = vi.fn<(...args: unknown[]) => Promise<Respuesta>>(
    async () => opciones.rpc ?? { data: null, error: null },
  );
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
    expect(await crearGuardia(s, "  Delta ", CLAVE)).toEqual({
      resultado: { ok: true, valor: { id: "g9" } },
      refrescar: true,
    });
    expect(cliente.schema).toHaveBeenCalledWith("app");
    expect(rpc).toHaveBeenCalledWith("fn_guardia_crear", { p_nombre: "Delta", p_clave: CLAVE });
  });

  it("traduce el error de la base sin refrescar", async () => {
    const { s } = sesionFalsa({ rpc: { data: null, error: { code: "23505", message: "dup" } } });
    expect(await crearGuardia(s, "A", CLAVE)).toEqual({
      resultado: { ok: false, error: "Ya hay una guardia con ese nombre." },
      refrescar: false,
    });
  });

  it("los datos de un jefe los cambia un titular; el suplente, los del personal", async () => {
    const editar = async (tipo: string, titular: boolean) => {
      const { s, from } = sesionFalsa({
        filas: [
          { data: { tipo, nombre_completo: "Ana Pérez" }, error: null },
          { data: { version: 2 }, error: null },
        ],
      });
      s.jefe.titular = titular;
      const { resultado } = await editarPersona(s, "p1", 1, "nombre_completo", "Ana Pérez López");
      return { resultado, consultas: from.mock.calls.length };
    };
    const bien = { ok: true, valor: { anterior: "Ana Pérez", version: 2 } };
    expect(await editar("jefe", false)).toEqual({
      resultado: { ok: false, error: "Los datos de un jefe los cambia un jefe titular." },
      consultas: 1,
    });
    expect((await editar("jefe", true)).resultado).toEqual(bien);
    expect((await editar("medico_base", false)).resultado).toEqual(bien);
    expect((await editar("residente", false)).resultado).toEqual(bien);
  });

  it("el error al ordenar el rol pide refrescar", async () => {
    const { s, rpc } = sesionFalsa({ rpc: { data: null, error: { code: "22023", message: "x" } } });
    const visto = congelar({ orden: ["b", "a"] });
    expect(await ordenarRol(s, ["a", "b"], { visto, clave: CLAVE })).toEqual({
      resultado: {
        ok: false,
        error: "El rol cambió mientras lo editabas. Se recargó: vuelve a intentarlo.",
      },
      refrescar: true,
    });
    expect(rpc).toHaveBeenCalledWith("fn_ordenar_rol", {
      orden: ["a", "b"],
      p_visto: { orden: ["b", "a"] },
      p_clave: CLAVE,
    });
  });

  it("rol y guardias mandan lo visto y la clave", async () => {
    const { s, rpc } = sesionFalsa({ rpc: { data: ["x"], error: null } });
    const con = <T extends object>(x: T) => ({ visto: congelar(x), clave: CLAVE });
    const rotacion = { ancla: "2026-12-01", orden: ["a", "b"] };
    await iniciarGuardias(s, 2, con({ guardias: [] }));
    await renombrarGuardia(s, "g", " B ", con({ nombre: "A" }));
    await activarGuardia(s, "g", false, con({ activa: true }));
    await fijarRotacion(s, "2026-12-02", ["b", "a"], con({ rotacion }));
    await fijarRotacion(s, "2026-12-02", ["b", "a"], con({ rotacion: null }));
    await ordenarRotacion(s, ["b", "a"], con({ orden: ["a", "b"] }));
    const fija = { p_desde: "2026-12-02", p_orden: ["b", "a"], p_clave: CLAVE };
    expect(rpc.mock.calls).toEqual([
      ["fn_guardias_iniciar", { nombres: ["A", "B"], p_visto: { guardias: [] }, p_clave: CLAVE }],
      [
        "fn_guardia_renombrar",
        { p_guardia: "g", p_nombre: "B", p_visto: { nombre: "A" }, p_clave: CLAVE },
      ],
      [
        "fn_guardia_activa",
        { p_guardia: "g", p_activa: false, p_visto: { activa: true }, p_clave: CLAVE },
      ],
      ["fn_fijar_rotacion", { ...fija, p_visto: { rotacion } }],
      ["fn_fijar_rotacion", { ...fija, p_visto: { rotacion: null } }],
      [
        "fn_ordenar_rotacion",
        { p_orden: ["b", "a"], p_visto: { orden: ["a", "b"] }, p_clave: CLAVE },
      ],
    ]);
  });

  it("si otra persona cambió el mismo dato, entrega el choque y pide refrescar", async () => {
    const por = { nombre: "Beto Ficticio", tipo: "medico_base", grado: null, tu: false };
    const dato = { dato: "orden", ahora: ["b", "a", "c"], por, en: "2026-12-26T10:00:00+00:00" };
    const { s } = sesionFalsa({
      rpc: {
        data: null,
        error: {
          code: "PT409",
          message: "x",
          hint: "dato_cambio",
          details: JSON.stringify({ datos: [dato] }),
        },
      },
    });
    const lo = { visto: congelar({ orden: ["a", "b"] }), clave: CLAVE };
    const choca = {
      resultado: {
        ok: false,
        error: "Alguien cambió esto al mismo tiempo. Se recargó: revisa y vuelve a intentarlo.",
        choque: { tipo: "cambio", datos: [dato] },
      },
      refrescar: true,
    };
    expect(await ordenarRol(s, ["b", "a"], lo)).toEqual(choca);
    expect(await ordenarRotacion(s, ["b", "a"], lo)).toEqual(choca);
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
