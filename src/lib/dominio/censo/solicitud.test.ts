import { describe, expect, it } from "vitest";
import { armarCenso } from "@/lib/datos/censo/lectura";
import { ETIQUETA_PENDIENTE, textoPendiente } from "./etiquetas";
import { AHORA, filaPrueba } from "./fixtura.test-util";
import type { CensoCrudo } from "./index";
import {
  asignacionesPorPendiente,
  leyendaPendiente,
  nombreCorto,
  residenteCorto,
  solicitantePendiente,
  type AsignacionPendiente,
} from "./solicitud";

const pidio = { solicitado_por: { id: "m1", nombre: "Dra. Ana Cámara Ruiz" } };
const aTun: AsignacionPendiente = {
  a: { id: "r2", nombre: "Luis Felipe Tun Cauich", grado: "R2" },
  por: { id: "m1", nombre: "Dra. Ana Cámara Ruiz" },
  paraMi: false,
};
const TELE = ETIQUETA_PENDIENTE.rx_torax;

describe("pendientes que pide el médico de base (0352)", () => {
  it("la leyenda sale de datos.solicitado_por; sin él, el texto de siempre", () => {
    expect(solicitantePendiente(pidio)).toEqual({ id: "m1", nombre: "Dra. Ana Cámara Ruiz" });
    expect(solicitantePendiente({})).toBeNull();
    expect(solicitantePendiente({ solicitado_por: { id: 1, nombre: "x" } })).toBeNull();
    expect(solicitantePendiente(null)).toBeNull();
    expect(textoPendiente({ tipo: "rx_torax", descripcion: null, datos: pidio })).toBe(
      `${TELE} · Solicitado por Dra. Cámara`,
    );
    expect(textoPendiente({ tipo: "rx_torax", descripcion: null, datos: {} })).toBe(TELE);
    expect(textoPendiente({ tipo: "rx_torax", descripcion: null })).toBe(TELE);
    expect(
      textoPendiente({ tipo: "otro", descripcion: "Interconsulta a Hematología", datos: pidio }),
    ).toBe("Interconsulta a Hematología · Solicitado por Dra. Cámara");
  });

  it("asignado: el residente lee «Para ti»; los demás, a quién", () => {
    expect(leyendaPendiente({ datos: pidio, asignacion: aTun })).toBe(
      "Solicitado por Dra. Cámara · para R2 Tun",
    );
    expect(leyendaPendiente({ datos: pidio, asignacion: { ...aTun, paraMi: true } })).toBe(
      "Para ti · lo pidió Dra. Cámara",
    );
    // Asignado sobre un pendiente que ya existía (sin leyenda propia): lo pidió quien asignó.
    expect(leyendaPendiente({ datos: {}, asignacion: { ...aTun, paraMi: true } })).toBe(
      "Para ti · lo pidió Dra. Cámara",
    );
    expect(leyendaPendiente({ datos: {}, asignacion: null })).toBeNull();
  });

  it("nombres cortos: «Dr./Dra. Apellido» y «R2 Apellido»", () => {
    expect(nombreCorto("Dra. Ana Cámara Ruiz")).toBe("Dra. Cámara");
    expect(nombreCorto("Dr. Juan de la Cruz Pérez")).toBe("Dr. de la Cruz");
    expect(residenteCorto(aTun.a)).toBe("R2 Tun");
    expect(residenteCorto({ ...aTun.a, grado: null })).toBe("Tun");
  });

  it("las asignaciones de la base, por pendiente; lo mal formado se descarta", () => {
    const m = asignacionesPorPendiente([
      {
        pendiente_id: "p1",
        asignada_a: { id: "r2", nombre: "Luis Felipe Tun Cauich", grado: "R2" },
        asignada_por: { id: "m1", nombre: "Dra. Ana Cámara Ruiz" },
        para_mi: true,
      },
      { pendiente_id: "p2", asignada_a: null },
      "x",
    ]);
    expect([...m.keys()]).toEqual(["p1"]);
    expect(m.get("p1")).toEqual({ ...aTun, paraMi: true, porMi: false, vistaHora: null });
    expect(asignacionesPorPendiente({}).size).toBe(0);
  });

  it("visto (0602): a quien asignó se le dice a qué hora lo vio el residente; a nadie más", () => {
    const m = asignacionesPorPendiente([
      {
        pendiente_id: "p1",
        asignada_a: { id: "r2", nombre: "Luis Felipe Tun Cauich", grado: "R2" },
        asignada_por: { id: "m1", nombre: "Dra. Ana Cámara Ruiz" },
        para_mi: false,
        por_mi: true,
        vista_hora: "14:32",
      },
      {
        pendiente_id: "p2",
        asignada_a: { id: "r2", nombre: "Luis Felipe Tun Cauich", grado: "R2" },
        asignada_por: { id: "m1", nombre: "Dra. Ana Cámara Ruiz" },
        por_mi: true,
        vista_hora: "2026-12-06T14:32",
      },
    ]);
    expect(m.get("p1")).toMatchObject({ porMi: true, vistaHora: "14:32" });
    expect(m.get("p2")!.vistaHora).toBeNull();
    expect(leyendaPendiente({ datos: pidio, asignacion: m.get("p1") })).toBe(
      "Solicitado por Dra. Cámara · para R2 Tun · visto 14:32",
    );
    // Sin ver todavía: igual que antes.
    expect(leyendaPendiente({ datos: pidio, asignacion: m.get("p2") })).toBe(
      "Solicitado por Dra. Cámara · para R2 Tun",
    );
    // Los demás (otro residente, el jefe) no ven el «visto».
    expect(leyendaPendiente({ datos: pidio, asignacion: { ...m.get("p1")!, porMi: false } })).toBe(
      "Solicitado por Dra. Cámara · para R2 Tun",
    );
    // El residente mismo sigue leyendo «Para ti».
    expect(leyendaPendiente({ datos: pidio, asignacion: { ...m.get("p1")!, paraMi: true } })).toBe(
      "Para ti · lo pidió Dra. Cámara",
    );
  });

  it("el censo junta la asignación con su pendiente y la pinta en el texto", () => {
    const base = filaPrueba();
    const pendiente = {
      id: "p1",
      tipo: "rx_torax" as const,
      descripcion: null,
      origen: "manual" as const,
      datos: pidio,
      creado_en: AHORA.toISOString(),
      anterior_id: null,
    };
    const crudo = {
      fecha_bitacora: "2026-11-29",
      desde: "2026-11-29T13:00:00Z",
      hasta: "2026-11-30T13:00:00Z",
      generado_en: AHORA.toISOString(),
      servicio: { id: "s", nombre: "Ortopedia Prueba" },
      config: {},
      ocupacion: { estancias_activas: 1, en_cama_ajena: 0, camas_censables: 30, porcentaje: null },
      contadores_base: { ingresos: 0, egresos: 0, cirugias_realizadas: 0 },
      pacientes: [{ ...base, pendientes: [pendiente] }],
      egresos_del_dia: [],
      cirugias_dia_previo: [],
    } as unknown as CensoCrudo;
    const sin = armarCenso(crudo, AHORA).pacientes[0];
    expect(sin.pendientesTexto).toEqual([`${TELE} · Solicitado por Dra. Cámara`]);
    const con = armarCenso(crudo, AHORA, new Map([["p1", { ...aTun, paraMi: true }]])).pacientes[0];
    expect(con.pendientesTexto).toEqual([`${TELE} · Para ti · lo pidió Dra. Cámara`]);
    expect(con.pendientes[0].asignacion?.a.id).toBe("r2");
  });
});
