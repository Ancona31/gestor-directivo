import { describe, expect, it, vi } from "vitest";
import { congelar } from "@/lib/dominio/guardado";
import {
  altaMedicoBase,
  altaResidente,
  anularSuplencia,
  cambiarGuardia,
  cambiarPeriodo,
  cambiarRotacion,
  crearGuardia,
  deshacerReactivacion,
  guardarDias,
  nombrarSuplente,
  reactivarRotacion,
  type SesionJefe,
} from "./operaciones";
import { CHOQUE } from "./comun";
import { resolverSolicitudes } from "./solicitudes";

/** Guardados de personas con la regla común: qué se manda, qué se devuelve y cómo llega un choque. */

type Error = { code?: string; message: string; hint?: string; details?: string };

function sesion(data: unknown, error: Error | null = null) {
  const rpc = vi.fn(async () => ({ data, error }));
  const cliente = { schema: vi.fn(() => ({ rpc })) };
  return { s: { cliente, jefe: {} } as unknown as SesionJefe, rpc };
}
const CHOCA = (dato: string, ahora: unknown): Error => ({
  code: "PT409",
  message: "x",
  hint: "dato_cambio",
  details: JSON.stringify({
    datos: [
      {
        dato,
        ahora,
        por: { nombre: "Ana Ficticia", tipo: "jefe", grado: null, tu: false },
        en: "2026-12-26T16:42:00Z",
      },
    ],
  }),
});

describe("guardados de personas", () => {
  it("rotación: manda lo visto y la clave, y devuelve lo que había", async () => {
    const { s, rpc } = sesion({ rotante: false, fin: null, igual: false });
    const visto = congelar({ rotacion: { rotante: false, fin: null } });
    const r = await cambiarRotacion(s, "r1", true, "2027-02-05", { visto, clave: "c1" });
    expect(rpc).toHaveBeenCalledWith("fn_cambiar_rotacion", {
      p_residente: "r1",
      p_rotante: true,
      p_fin: "2027-02-05",
      p_visto: visto,
      p_clave: "c1",
    });
    expect(r).toEqual({
      resultado: { ok: true, valor: { rotante: false, fin: null, igual: false } },
      refrescar: true,
    });
  });

  it("rotación: una fecha mal escrita no llega a la base; quien no está se dice", async () => {
    const { s, rpc } = sesion(null, { code: "P0002", message: "x" });
    expect((await cambiarRotacion(s, "r1", true, "5 feb")).resultado).toEqual({
      ok: false,
      error: "Elige una fecha.",
    });
    expect(rpc).not.toHaveBeenCalled();
    expect((await cambiarRotacion(s, "r1", false, null)).resultado).toEqual({
      ok: false,
      error: "No se encontró al residente.",
    });
  });

  it("reactivar: manda el periodo, la guardia y lo visto; cada pista tiene su texto", async () => {
    const visto = congelar({
      rotacion: { rotante: true, inicio: null, fin: "2026-12-15" },
      guardia: null,
    });
    const lo = { visto, clave: "c1" };
    const alta = { inicio: "2027-01-05", fin: "2027-02-05", guardia: null };
    const { s, rpc } = sesion({ igual: false, anterior: "t1" });
    expect((await reactivarRotacion(s, "r1", alta, lo)).resultado).toEqual({
      ok: true,
      valor: { igual: false, anterior: "t1" },
    });
    expect(rpc).toHaveBeenCalledWith("fn_reactivar_rotacion", {
      p_residente: "r1",
      p_inicio: alta.inicio,
      p_fin: alta.fin,
      p_guardia: undefined,
      p_visto: visto,
      p_clave: "c1",
    });
    const contesta = async (hint: string | undefined, code: string) => {
      const e = sesion(null, { code, message: "x", hint });
      const r = (await reactivarRotacion(e.s, "r1", alta, lo)).resultado;
      return r.ok ? "" : r.error;
    };
    expect(await contesta("periodo", "22023")).toMatch(/primer y el último día/);
    expect(await contesta("guardia", "22023")).toMatch(/ya no está activa/);
    expect(await contesta("sigue_rotando", "22023")).toMatch(/todavía no termina/);
    expect(await contesta(undefined, "P0002")).toMatch(/ya no está activo/);
    expect((await deshacerReactivacion(s, "t1", lo)).resultado.ok).toBe(true);
    const choca = await deshacerReactivacion(sesion(null, CHOCA("guardia", "g2")).s, "t1", lo);
    expect(choca).toMatchObject({ refrescar: true, resultado: { ok: false, error: CHOQUE } });
  });

  it("la ficha guarda el periodo completo, contesta lo que había y dice por qué no se pudo", async () => {
    const visto = congelar({ rotacion: { rotante: false, inicio: null, fin: null } });
    const lo = { visto, clave: "c1" };
    const nuevo = { rotante: true, inicio: "2027-01-05", fin: "2027-02-05" };
    const { s, rpc } = sesion({ ...visto.rotacion, igual: false });
    expect((await cambiarPeriodo(s, "r1", nuevo, lo)).resultado).toEqual({
      ok: true,
      valor: { ...visto.rotacion, igual: false },
    });
    expect(rpc).toHaveBeenCalledWith("fn_cambiar_periodo", {
      p_residente: "r1",
      p_rotante: true,
      p_inicio: nuevo.inicio,
      p_fin: nuevo.fin,
      p_visto: visto,
      p_clave: "c1",
    });
    const falla = async (hint: string) => {
      const e = sesion(null, { code: "22023", message: "x", hint });
      const r = (await cambiarPeriodo(e.s, "r1", nuevo, lo)).resultado;
      return r.ok ? "" : r.error;
    };
    expect(await falla("ya_en_guardia")).toMatch(/Ya está en una guardia/);
    expect(await falla("periodo")).toMatch(/primer y el último día/);
    expect((await cambiarPeriodo(s, "r1", { ...nuevo, fin: "mal" }, lo)).resultado.ok).toBe(false);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("el choque llega a la pantalla con quién y cuándo, y se refresca lo que se ve", async () => {
    const casos = [
      await cambiarRotacion(sesion(null, CHOCA("rotacion", { fin: null })).s, "r1", true, null),
      await cambiarGuardia(sesion(null, CHOCA("guardia", "g2")).s, "r1", "g3"),
      await nombrarSuplente(
        sesion(null, CHOCA("suplencia", { desde: "2027-01-10", hasta: "2027-01-12" })).s,
        "m1",
        "2027-01-12",
        "2027-01-14",
      ),
      await resolverSolicitudes(sesion(null, CHOCA("s1", "rechazada")).s.cliente, {
        de: "jefatura",
        accion: "autorizar",
        ids: ["s1"],
        sinSesion: "Entra",
      }),
    ];
    for (const r of casos) {
      expect(r.refrescar).toBe(true);
      expect(r.resultado).toMatchObject({
        ok: false,
        choque: { tipo: "cambio", datos: [{ por: { nombre: "Ana Ficticia" } }] },
      });
    }
  });

  it("lo que ya se retiró: sin tarjeta, dice quién y cuándo, se refresca y se avisa que ya cambió", async () => {
    const yaNo = (details?: string): Error => ({
      code: "PT409",
      message: "x",
      hint: "conflicto_version",
      details,
    });
    const por = { nombre: "Beto Ficticio", tipo: "residente", grado: "R3", tu: false };
    const e = yaNo(JSON.stringify({ por, en: new Date(Date.now() - 120_000).toISOString() }));
    const residente = { nombre: "Nuevo Ficticio", grado: "R1", guardiaId: "g1" } as const;
    const casos = [
      await altaMedicoBase(sesion(null, e).s, { nombre: "Nuevo Ficticio", matricula: "1376001" }),
      await altaResidente(sesion(null, e).s, residente),
      await guardarDias(sesion(null, e).s, "m1", "quirofano", [1]),
      await nombrarSuplente(sesion(null, e).s, "m1", "2027-01-10", "2027-01-12"),
      await crearGuardia(sesion(null, e).s, "D", "c1"),
    ];
    for (const r of casos) {
      expect(r.refrescar).toBe(true);
      expect(r.resultado).toMatchObject({ ok: false, viejo: true });
      expect(!r.resultado.ok && r.resultado.error).toMatch(
        /^Alguien cambió esto al mismo tiempo \(R3 .*hace 2 min\)\. Se recargó/,
      );
    }
    const sinQuien = await altaResidente(sesion(null, yaNo("")).s, residente);
    expect(sinQuien.resultado).toEqual({ ok: false, error: CHOQUE, viejo: true });
  });

  it("días: una sola llamada; devuelve los que había y los que quedaron", async () => {
    const { s, rpc } = sesion({ anteriores: [1, 5], quedaron: [1, 2, 5] });
    const visto = congelar({ dias: [1] });
    const r = await guardarDias(s, "m1", "quirofano", [1, 2], { visto, clave: "c1" });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("fn_guardar_dias", {
      p_persona: "m1",
      p_actividad: "quirofano",
      p_dias: [1, 2],
      p_visto: visto,
      p_clave: "c1",
    });
    expect(r.resultado).toEqual({ ok: true, valor: { anteriores: [1, 5], quedaron: [1, 2, 5] } });
    expect((await guardarDias(s, "m1", "quirofano", [8])).resultado.ok).toBe(false);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("suplencia: manda lo visto y la clave, y dice si ya lo era", async () => {
    const { s, rpc } = sesion({ id: "x1", igual: true });
    const visto = congelar({ suplencias: ["x0"] });
    const r = await nombrarSuplente(s, "m1", "2027-01-10", "2027-01-12", { visto, clave: "c1" });
    expect(rpc).toHaveBeenCalledWith("fn_nombrar_suplente", {
      p_persona: "m1",
      p_desde: "2027-01-10",
      p_hasta: "2027-01-12",
      p_visto: visto,
      p_clave: "c1",
    });
    expect(r.resultado).toEqual({ ok: true, valor: { id: "x1", igual: true } });
    expect((await nombrarSuplente(s, "m1", "2027-01-12", "2027-01-10")).resultado.ok).toBe(false);
    expect(rpc).toHaveBeenCalledTimes(1);
    await anularSuplencia(s, "x1");
    expect(rpc).toHaveBeenLastCalledWith("fn_anular_suplencia", { p_id: "x1" });
  });

  it("altas: la clave llega a la base; sin ella, como antes", async () => {
    const { s, rpc } = sesion("p1");
    const residente = { nombre: "Ana Pérez López", grado: "R1", guardiaId: "g1" } as const;
    const medico = { nombre: "Ana Pérez López", matricula: "123456" };
    const altas: [string, (clave?: string) => Promise<unknown>][] = [
      ["fn_alta_residente", (clave) => altaResidente(s, residente, clave)],
      ["fn_alta_medico_base", (clave) => altaMedicoBase(s, medico, clave)],
    ];
    for (const [nombre, alta] of altas)
      for (const clave of ["c1", undefined]) {
        expect(await alta(clave)).toMatchObject({ resultado: { ok: true, valor: { id: "p1" } } });
        expect(rpc).toHaveBeenLastCalledWith(nombre, expect.objectContaining({ p_clave: clave }));
      }
  });

  it("solicitudes: cada quien con su función, y el permiso se dice", async () => {
    const nombres = [];
    for (const de of ["jefatura", "colegiada"] as const)
      for (const accion of ["autorizar", "rechazar"] as const) {
        const { s, rpc } = sesion(null, { code: "42501", message: "x" });
        const r = await resolverSolicitudes(s.cliente, {
          de,
          accion,
          ids: ["s1"],
          visto: congelar({ s1: "pendiente" }),
          sinSesion: "Entra",
        });
        expect(r.resultado).toEqual({ ok: false, error: "Entra" });
        const [nombre, datos] = rpc.mock.calls[0] as unknown as [string, unknown];
        nombres.push(nombre);
        expect(datos).toEqual({ p_ids: ["s1"], p_visto: { s1: "pendiente" } });
      }
    expect(nombres).toEqual([
      "fn_autorizar_solicitudes",
      "fn_rechazar_solicitudes",
      "fn_autorizar_solicitudes_colegiada",
      "fn_rechazar_solicitudes_colegiada",
    ]);
  });
});
