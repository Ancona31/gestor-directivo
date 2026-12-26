import { describe, expect, it, vi } from "vitest";
import { congelar } from "@/lib/dominio/guardado";
import { asignarGuardia, cambiarRotacion, guardarDias, type SesionJefe } from "./operaciones";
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

  it("el choque llega a la pantalla con quién y cuándo, y se refresca lo que se ve", async () => {
    const casos = [
      await cambiarRotacion(sesion(null, CHOCA("rotacion", { fin: null })).s, "r1", true, null),
      await asignarGuardia(sesion(null, CHOCA("guardia", "g2")).s, "r1", "g3"),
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
