import { describe, expect, it, vi } from "vitest";
import { congelar } from "@/lib/dominio/guardado";
import {
  activarGuardia,
  altaMedicoBase,
  cambiarActivo,
  crearGuardia,
  editarPersona,
  fijarRotacion,
  guardarConfiguracion,
  iniciarGuardias,
  ordenarRol,
  ordenarRotacion,
  renombrarGuardia,
  sesionDeJefe,
  turnoFueraDeCupo,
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

  describe("editar un dato de la ficha", () => {
    const lo = { visto: congelar({ nombre_completo: "Ana Pérez" }), clave: CLAVE };
    const falla = (error: ErrorFalso) => sesionFalsa({ rpc: { data: null, error } }).s;

    it("manda el dato limpio, lo visto y la clave, en un solo viaje", async () => {
      const { s, rpc, from } = sesionFalsa({ rpc: { data: { igual: false }, error: null } });
      expect(await editarPersona(s, "p1", "nombre_completo", "  Ana   Pérez López ", lo)).toEqual({
        resultado: { ok: true, valor: { igual: false, valor: "Ana Pérez López" } },
        refrescar: true,
      });
      expect(rpc.mock.calls).toEqual([
        [
          "fn_editar_persona",
          {
            p_persona: "p1",
            p_campo: "nombre_completo",
            p_valor: "Ana Pérez López",
            p_visto: { nombre_completo: "Ana Pérez" },
            p_clave: CLAVE,
          },
        ],
      ]);
      expect(from).not.toHaveBeenCalled();
    });

    it("avisa si con su turno el suplente de fuera quedó como médico de base", async () => {
      const { s } = sesionFalsa({ rpc: { data: { igual: false, a_base: true }, error: null } });
      expect((await editarPersona(s, "p1", "turno", "matutino", lo)).resultado).toEqual({
        ok: true,
        valor: { igual: false, valor: "matutino", aBase: true },
      });
    });

    it("la validación corta antes de tocar la base", async () => {
      const { s, rpc } = sesionFalsa();
      const error = async (...a: [Parameters<typeof editarPersona>[2], string | null]) =>
        (await editarPersona(s, "p1", ...a, lo)).resultado;
      expect(await error("nombre_completo", " x ")).toMatchObject({ ok: false });
      expect(await error("matricula", "12")).toMatchObject({ ok: false });
      expect(await error("grado", "R9")).toMatchObject({ ok: false });
      expect(await error("telegram_usuario", "x".repeat(65))).toMatchObject({ ok: false });
      expect(rpc).not.toHaveBeenCalled();
    });

    it("dice con las palabras de siempre lo que la base no deja", async () => {
      const casos: [ErrorFalso, string][] = [
        [
          { code: "42501", message: "x", hint: "solo_titular" },
          "Los datos de un jefe los cambia un jefe titular.",
        ],
        [{ code: "42501", message: "x" }, "No tienes permiso para este cambio."],
        [{ code: "P0002", message: "x" }, "No se encontró a la persona."],
        [
          { code: "23505", message: "Ya hay alguien con esa matrícula en la unidad (matricula)" },
          "Ya hay alguien con esa matrícula en la unidad.",
        ],
        [
          {
            code: "23505",
            message: "Esa matrícula es de un suplente de fuera (matricula)",
            hint: "matricula_de_suplente",
            details: "Dr. Prueba Uno",
          },
          "Esa matrícula es de Dr. Prueba Uno, suplente de fuera. En Personas y acceso abre su ficha y ponle turno: queda como médico de base con su historial.",
        ],
        [
          { code: "22023", message: "El médico de base lleva matrícula" },
          "El médico de base lleva matrícula.",
        ],
      ];
      for (const [base, texto] of casos)
        expect(await editarPersona(falla(base), "p1", "nombre_completo", "Ana Dos", lo)).toEqual({
          resultado: { ok: false, error: texto },
          refrescar: false,
        });
    });

    it("con la protección apagada, el choque se dice como siempre, sin tarjeta", async () => {
      const s = falla({ code: "PT409", message: "x", hint: "conflicto_version" });
      expect(await editarPersona(s, "p1", "nombre_completo", "Ana Dos", lo)).toEqual({
        resultado: {
          ok: false,
          error: "Alguien cambió esto al mismo tiempo. Se recargó: revisa y vuelve a intentarlo.",
          viejo: true,
        },
        refrescar: true,
      });
    });

    it("en un choque de Telegram, el completo se lee aparte; si no se puede, va sin tarjeta", async () => {
      const dato = { dato: "telegram_usuario", ahora: "···· ario", por: null, en: null };
      const choque = {
        code: "PT409",
        message: "x",
        hint: "dato_cambio",
        details: JSON.stringify({ datos: [dato] }),
      };
      const visto = congelar({ telegram_usuario: null });
      const con = async (lectura: Respuesta) => {
        const { s, rpc } = sesionFalsa();
        rpc.mockResolvedValueOnce({ data: null, error: choque }).mockResolvedValueOnce(lectura);
        return (await editarPersona(s, "p1", "telegram_usuario", "@mio", { visto, clave: CLAVE }))
          .resultado;
      };
      const filas = [{ personal_id: "p1", telegram_usuario: "@usuario" }];
      expect(await con({ data: filas, error: null })).toMatchObject({
        choque: { datos: [{ ahora: "@usuario" }] },
      });
      expect(await con({ data: null, error: { code: "42501", message: "x" } })).not.toHaveProperty(
        "choque",
      );
    });
  });

  describe("baja y reactivar", () => {
    const con = (tipo: string | null, rpc?: Respuesta) =>
      sesionFalsa({ filas: [{ data: tipo && { tipo }, error: null }], rpc });

    it("cada una es un solo paso; deshacer la baja manda el lugar del rol", async () => {
      const baja = con("medico_base", {
        data: { igual: false, lugar: 3, cambio: 41 },
        error: null,
      });
      expect(await cambiarActivo(baja.s, "p1", false, CLAVE)).toEqual({
        resultado: { ok: true, valor: { igual: false, lugarPrevio: 3, cambio: 41 } },
        refrescar: true,
      });
      expect(baja.rpc.mock.calls).toEqual([
        ["fn_baja_persona", { p_persona: "p1", p_clave: CLAVE }],
      ]);
      const vuelta = con("medico_base", {
        data: { igual: false, lugar: 3, cambio: 41 },
        error: null,
      });
      expect((await cambiarActivo(vuelta.s, "p1", true, CLAVE, 3, 40)).resultado).toEqual({
        ok: true,
        valor: { igual: false, lugarPrevio: null, cambio: 41 },
      });
      expect(vuelta.rpc.mock.calls).toEqual([
        ["fn_reactivar_persona", { p_persona: "p1", p_lugar: 3, p_clave: CLAVE, p_cambio: 40 }],
      ]);
    });

    it("si otra persona la cambió después, deshacer no la pisa: se dice y se refresca", async () => {
      const { s } = con("medico_base", { data: null, error: { code: "PT409", message: "x" } });
      const r = await cambiarActivo(s, "p1", true, CLAVE, 3, 40);
      expect(r.refrescar).toBe(true);
      expect(r.resultado).toMatchObject({
        ok: false,
        error: expect.stringContaining("Alguien cambió"),
      });
    });

    it("la cuenta de un jefe no se da de baja desde aquí", async () => {
      const { s, rpc } = con("jefe");
      expect((await cambiarActivo(s, "p1", false, CLAVE)).resultado).toEqual({
        ok: false,
        error: "La cuenta del jefe no se da de baja desde aquí.",
      });
      expect(rpc).not.toHaveBeenCalled();
    });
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
    await activarGuardia(s, "g", true, con({ activa: false }), true);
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
      [
        "fn_guardia_activa",
        {
          p_guardia: "g",
          p_activa: true,
          p_visto: { activa: false },
          p_clave: CLAVE,
          p_a_su_lugar: true,
        },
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

  it("la configuración manda solo lo que se tocó, con lo visto, y dice qué reemplazó", async () => {
    const hecho = { igual: false, antes: { camas: 30 } };
    const { s, rpc, from } = sesionFalsa({ rpc: { data: hecho, error: null } });
    const lo = { visto: congelar({ camas: 30 }), clave: CLAVE };
    expect(await guardarConfiguracion(s, { camas: 32 }, lo)).toEqual({
      resultado: { ok: true, valor: hecho },
      refrescar: true,
    });
    expect(rpc.mock.calls).toEqual([
      [
        "fn_configurar_servicio",
        { p_nuevo: { camas: 32 }, p_visto: { camas: 30 }, p_clave: CLAVE },
      ],
    ]);
    expect((await guardarConfiguracion(s, { camas: 0 }, lo)).resultado.ok).toBe(false);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(from).not.toHaveBeenCalled();
  });

  it("si otra persona cambió ese dato, la configuración trae el choque o, sin dato, lo dice", async () => {
    const lo = { visto: congelar({ camas: 30 }), clave: CLAVE };
    const dato = { dato: "camas", ahora: 28, por: null, en: "2026-12-26T10:00:00Z" };
    const choca = (hint: string, details: string) =>
      guardarConfiguracion(
        sesionFalsa({ rpc: { data: null, error: { code: "PT409", message: "x", hint, details } } })
          .s,
        { camas: 32 },
        lo,
      );
    const error = "Alguien cambió esto al mismo tiempo. Se recargó: revisa y vuelve a intentarlo.";
    expect(await choca("dato_cambio", JSON.stringify({ datos: [dato] }))).toEqual({
      resultado: { ok: false, error, choque: { tipo: "cambio", datos: [dato] } },
      refrescar: true,
    });
    expect(await choca("conflicto_version", "")).toEqual({
      resultado: { ok: false, error, viejo: true },
      refrescar: true,
    });
  });

  it("el turno fuera de cupo lleva el nombre limpio y su clave", async () => {
    const { s, rpc } = sesionFalsa({
      rpc: { data: { numero: 7, fuera_de_cupo: true }, error: null },
    });
    expect((await turnoFueraDeCupo(s, " Paciente  de Prueba ", "duda", CLAVE)).resultado).toEqual({
      ok: true,
      valor: { numero: 7, fueraDeCupo: true },
    });
    expect(rpc).toHaveBeenCalledWith("fn_turno_jefe", {
      p_nombre: "Paciente de Prueba",
      p_motivo: "duda",
      p_clave: CLAVE,
    });
  });

  it("sesionDeJefe devuelve null si la cuenta no se pudo leer", async () => {
    const cliente = { auth: { getClaims: vi.fn(async () => Promise.reject(new Error("red"))) } };
    expect(await sesionDeJefe(cliente as never)).toBeNull();
  });
});
