import { describe, expect, it, vi } from "vitest";
import { congelar } from "@/lib/dominio/guardado";
import { guardarHorario, moverPagina, pasarTurno, quitarTurno } from "./atencion";
import type { SesionJefe } from "./jefatura/comun";

function sesion(respuestas: Record<string, unknown>) {
  const rpc = vi.fn(async (nombre: string, args?: Record<string, unknown>) => {
    void args;
    return respuestas[nombre] ?? { data: {}, error: null };
  });
  return { s: { cliente: { schema: () => ({ rpc }) } } as unknown as SesionJefe, rpc };
}
const CLAVE = "11111111-1111-4111-8111-111111111111";

describe("pasar al siguiente", () => {
  it("manda a quién se veía con el jefe", async () => {
    const { s, rpc } = sesion({ fn_pasar_turno: { data: { ahora: "b" }, error: null } });
    expect(await pasarTurno(s, null, "a", CLAVE)).toEqual({
      resultado: { ok: true, valor: { ahora: "b" } },
      refrescar: true,
    });
    expect(rpc).toHaveBeenCalledWith("fn_pasar_turno", {
      p_turno: undefined,
      p_visto: "a",
      p_clave: CLAVE,
    });
  });

  it("si otro ya los movió, lo dice y recarga", async () => {
    const { s } = sesion({ fn_pasar_turno: { data: { choque: true }, error: null } });
    const r = await pasarTurno(s, "c", null, CLAVE);
    expect(r.refrescar).toBe(true);
    expect(r.resultado).toMatchObject({ ok: false, error: expect.stringMatching("Alguien más") });
  });
});

describe("quitar un turno (1568)", () => {
  it("quita o regresa el que se tocó", async () => {
    const { s, rpc } = sesion({ fn_quitar_turno: { data: { listo: true }, error: null } });
    expect(await quitarTurno(s, "t", true, CLAVE)).toMatchObject({
      resultado: { ok: true },
      refrescar: true,
    });
    expect(rpc).toHaveBeenCalledWith("fn_quitar_turno", {
      p_turno: "t",
      p_quitar: true,
      p_clave: CLAVE,
    });
  });

  it("si otro ya lo movió, lo dice y recarga", async () => {
    const { s } = sesion({ fn_quitar_turno: { data: { choque: true }, error: null } });
    expect(await quitarTurno(s, "t", false, CLAVE)).toMatchObject({
      resultado: { ok: false, error: expect.stringMatching("Alguien más") },
      refrescar: true,
    });
  });
});

describe("apagar la página de los pacientes (1526)", () => {
  const c = { encendida: false, visto: 3, clave: CLAVE };
  it("manda lo que se quiere y lo que se veía", async () => {
    const { s, rpc } = sesion({});
    expect(await moverPagina(s, c)).toMatchObject({ resultado: { ok: true }, refrescar: true });
    expect(rpc).toHaveBeenCalledWith("fn_pagina_de_pacientes", {
      p_encendida: false,
      p_visto: 3,
      p_clave: CLAVE,
    });
  });
  it("si otro la movió, lo dice y recarga", async () => {
    const error = { code: "PT409", message: "", hint: "conflicto_version" };
    const { s } = sesion({ fn_pagina_de_pacientes: { data: null, error } });
    expect(await moverPagina(s, c)).toMatchObject({
      resultado: { ok: false, error: expect.stringMatching("Alguien cambió esto") },
      refrescar: true,
    });
  });
});

describe("guardar el horario", () => {
  const dia = {
    que: "dia" as const,
    fecha: "2026-12-29",
    nuevo: { cupo: null },
    visto: congelar({ cupo: 5 }),
    clave: CLAVE,
  };
  const mensaje = {
    que: "mensaje" as const,
    nuevo: { mensaje: "Regrese mañana." },
    visto: congelar({ mensaje: null }),
    clave: CLAVE,
  };

  it("guarda cada parte", async () => {
    const { s, rpc } = sesion({});
    expect((await guardarHorario(s, [dia, mensaje])).resultado.ok).toBe(true);
    expect(rpc.mock.calls.map(([n, a]) => [n, a?.p_visto])).toEqual([
      ["fn_limite_de_turnos", { cupo: 5 }],
      ["fn_mensaje_de_turnos", { mensaje: null }],
    ]);
  });

  it("se detiene en la que choca y dice cuál fue", async () => {
    const error = {
      code: "PT409",
      message: "",
      hint: "dato_cambio",
      details: JSON.stringify({ datos: [{ dato: "mensaje", ahora: "Otro", por: null, en: null }] }),
    };
    const { s, rpc } = sesion({ fn_mensaje_de_turnos: { data: null, error } });
    const r = await guardarHorario(s, [dia, mensaje, dia]);
    expect(r).toMatchObject({
      refrescar: true,
      resultado: { ok: false, parte: 1, choque: { tipo: "cambio", datos: [{ ahora: "Otro" }] } },
    });
    expect(rpc).toHaveBeenCalledTimes(2);
  });
});
