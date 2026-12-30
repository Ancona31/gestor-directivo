import { describe, expect, it, vi } from "vitest";
import type { SolicitudBandeja } from "@/lib/acceso/registro";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { SesionJefe } from "./comun";
import {
  leerAvisosAcceso,
  leerConfiguracion,
  leerMiMatricula,
  leerRol,
  leerTurnosDeHoy,
} from "./lecturas";

/**
 * Lectores de la jefatura sin Next (§6, punto 5) con un cliente falso: el servicio sale de la
 * sesión, los filtros llegan a la consulta y la forma del resultado es la de las pantallas. Datos
 * ficticios.
 */

type Respuesta = { data: unknown; error: { message: string } | null };

/** Cliente falso: cada tabla responde lo suyo (en turnos) y anota cada llamada de la cadena. */
function clienteFalso(
  tablas: Record<string, Respuesta[]> = {},
  rpcs: Record<string, Respuesta> = {},
) {
  const llamadas: { tabla: string; metodo: string; args: unknown[] }[] = [];
  const from = vi.fn((tabla: string) => {
    const respuesta = () => tablas[tabla]?.shift() ?? { data: [], error: null };
    const cadena: Record<string, unknown> = {};
    for (const m of ["select", "eq", "is", "not", "order", "limit", "lte", "gte", "or"])
      cadena[m] = vi.fn((...args: unknown[]) => {
        llamadas.push({ tabla, metodo: m, args });
        return cadena;
      });
    cadena.maybeSingle = vi.fn(async () => respuesta());
    cadena.then = (r: (v: Respuesta) => unknown, e?: (x: unknown) => unknown) =>
      Promise.resolve(respuesta()).then(r, e);
    return cadena;
  });
  const rpc = vi.fn(async (nombre: string) => rpcs[nombre] ?? { data: [], error: null });
  const cliente = { from, schema: vi.fn(() => ({ rpc })) } as unknown as ClienteSupabase;
  const s: SesionJefe = {
    cliente,
    jefe: {
      id: "j1",
      nombre: "Jefa Prueba",
      servicioId: "s1",
      unidadId: "u1",
      titular: true,
      zonaHoraria: "America/Tijuana",
    },
  };
  return { cliente, s, llamadas, rpc };
}

describe("lectores de la jefatura", () => {
  it("la configuración se filtra por el servicio de la sesión", async () => {
    const fila = { servicio_id: "s1", version: 3 };
    const { s, llamadas } = clienteFalso({
      configuracion_servicio: [{ data: fila, error: null }],
    });
    expect(await leerConfiguracion(s)).toEqual(fila);
    expect(llamadas).toContainEqual({
      tabla: "configuracion_servicio",
      metodo: "eq",
      args: ["servicio_id", "s1"],
    });
  });

  it("turnos de hoy: sin jornada, vacío; con jornada, en la forma de la pantalla", async () => {
    const sinJornada = clienteFalso({ turnos_jornadas: [{ data: null, error: null }] });
    expect(await leerTurnosDeHoy(sinJornada.s)).toEqual([]);
    expect(sinJornada.cliente.from).not.toHaveBeenCalledWith("turnos");

    const { s, llamadas } = clienteFalso({
      turnos_jornadas: [{ data: { id: "jr1" }, error: null }],
      turnos: [
        {
          data: [
            {
              id: "t1",
              numero: 1,
              nombre: "Paciente Ficticio",
              motivo: "duda",
              canal: "piso",
              fuera_de_cupo: false,
              tomado_en: "2026-12-17T15:00:00Z",
              cerrado_en: null,
            },
          ],
          error: null,
        },
      ],
    });
    expect(await leerTurnosDeHoy(s)).toEqual([
      {
        id: "t1",
        numero: 1,
        nombre: "Paciente Ficticio",
        motivo: "duda",
        canal: "piso",
        fueraDeCupo: false,
        tomado: "2026-12-17T15:00:00Z",
        cerrado: false,
      },
    ]);
    expect(llamadas).toContainEqual({
      tabla: "turnos_jornadas",
      metodo: "eq",
      args: ["servicio_id", "s1"],
    });
    expect(llamadas).toContainEqual({ tabla: "turnos", metodo: "eq", args: ["jornada_id", "jr1"] });
  });

  it("el rol que no se puede leer lanza el error", async () => {
    const { cliente } = clienteFalso(
      {},
      { rol_del_servicio: { data: null, error: { message: "x" } } },
    );
    await expect(leerRol(cliente)).rejects.toThrow("No se pudo leer el rol: x");
  });

  it("avisos de acceso: un botón por PIN bloqueado, la bandeja pasada y la cuenta total", async () => {
    const aviso = (id: string, tipo: string, recursoId: string | null) => ({
      id,
      tipo,
      severidad: "aviso",
      titulo: tipo,
      cuerpo: null,
      creado_en: "2026-12-17T10:00:00Z",
      recurso_tipo: null,
      recurso_id: recursoId,
    });
    const { cliente } = clienteFalso(
      {
        notificaciones: [
          {
            data: [
              aviso("a1", "pin_bloqueado", "p1"),
              aviso("a2", "pin_bloqueado", "p1"),
              aviso("a3", "dispositivo_nuevo", null),
              aviso("a4", "egreso_alta", null),
              aviso("a5", "cirugia_egreso", null),
              aviso("a6", "externa_completa", "c1"),
            ],
            error: null,
          },
        ],
        personal: [{ data: [{ id: "p1", nombre_completo: "Residente Ficticio" }], error: null }],
      },
      {
        pines_bloqueados: {
          data: [
            { personal_id: "p1", bloqueado_hasta: "2026-12-17T12:00:00Z" },
            { personal_id: "p2", bloqueado_hasta: "2026-12-17T13:00:00Z" },
          ],
          error: null,
        },
      },
    );
    const bandeja = [
      { id: "x1", estado: "pendiente" },
      { id: "x2", estado: "no_autorizada" },
    ] as unknown as SolicitudBandeja[];
    const r = await leerAvisosAcceso(cliente, async () => bandeja);
    expect(r.avisos.map((a) => [a.id, a.accion])).toEqual([
      ["a1", { tipo: "desbloquear", personaId: "p1", nombre: "Residente Ficticio" }],
      ["a2", null],
      ["a3", { tipo: "revisar", href: "/jefatura/dispositivos" }],
    ]);
    expect(r.otros.map((a) => [a.id, a.accion])).toEqual([["a4", null]]);
    expect(r.cirugias.map((a) => a.id)).toEqual(["a5"]);
    expect(r.completas.map((a) => [a.id, a.accion])).toEqual([
      ["a6", { tipo: "revisar", href: "/quirofano?programar=c1" }],
    ]);
    expect(r.pinesSinAviso).toEqual([
      { personaId: "p2", nombre: "Alguien del servicio", hasta: "2026-12-17T13:00:00Z" },
    ]);
    expect(r.solicitudes.map((x) => x.id)).toEqual(["x1"]);
    expect(r.total).toBe(3 + 1 + 1);
    expect(r.pinesBloqueados).toBe(2);
    expect(r.dispositivosNuevos).toBe(1);
  });
});

describe("leerMiMatricula", () => {
  const leer = (titular: boolean, tabla: string, data: unknown) => {
    const { s } = clienteFalso({ [tabla]: [{ data, error: null }] });
    return leerMiMatricula({ ...s, jefe: { ...s.jefe, titular } });
  };
  it("la del titular sale de `jefes`; sin renglón todavía no la escribe", async () => {
    expect(await leer(true, "jefes", { matricula: "990101" })).toBe("990101");
    expect(await leer(true, "jefes", null)).toBeNull();
  });
  it("la del suplente es la de médico de base; si su ficha no se lee aquí, no se enseña", async () => {
    expect(await leer(false, "medicos_base", { matricula: "990202" })).toBe("990202");
    expect(await leer(false, "medicos_base", { matricula: null })).toBeNull();
    expect(await leer(false, "medicos_base", null)).toBeUndefined();
  });
});
