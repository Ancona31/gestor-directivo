import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  alCorriente,
  altaAlDia,
  altasDesdeBase,
  avisoAlta,
  avisoSigueDeAlta,
  bloqueosDelAlta,
  detalleParaCuando,
  diasHasta,
  fechaCortaAlta,
  hoyEnZona,
  motivoFechaAlta,
  OPCIONES_PARA_CUANDO,
  sumarDias,
  textoParaCuando,
  tituloAltaIniciada,
} from "./alta";

const SQL = readFileSync(
  path.join(process.cwd(), "supabase/migrations/0530_dar_de_alta_al_corriente.sql"),
  "utf8",
);

// El paciente de la 230: fractura de C6 estable, en evolución, todo hecho.
const alCorrienteBase = {
  estado: "en_evolucion" as const,
  pendientes: [] as { tipo: string }[],
  cirugia: null as { estado: string } | null,
  fuera: null as unknown,
};

describe("la regla «al corriente» (espejo de app.alta_bloqueos)", () => {
  it("en evolución, sin nada abierto, sin cirugía por hacer y en la unidad: al corriente", () => {
    expect(bloqueosDelAlta(alCorrienteBase)).toEqual([]);
    expect(alCorriente(alCorrienteBase)).toBe(true);
    // Operado y ya en evolución: la cirugía realizada no estorba.
    expect(alCorriente({ ...alCorrienteBase, cirugia: { estado: "realizada" } })).toBe(true);
  });

  it("cualquier pendiente abierto lo impide (si se agrega uno, el botón desaparece)", () => {
    const f = { ...alCorrienteBase, pendientes: [{ tipo: "curacion" }] };
    expect(bloqueosDelAlta(f)).toEqual([{ clave: "pendientes", n: 1 }]);
    expect(alCorriente(f)).toBe(false);
    // Valoración viva, protocolo, programar cirugía, a cargo de otro servicio: todos son pendientes.
    for (const tipo of ["vpo", "labs_prequirurgicos", "programar_cirugia", "a_cargo_otro_servicio"])
      expect(alCorriente({ ...alCorrienteBase, pendientes: [{ tipo }] })).toBe(false);
  });

  it("la vuelta de un pendiente que se repite no lo impide (0599: termina al egreso)", () => {
    const vuelta = { tipo: "curacion", datos: { serie: { id: "s1", frecuencia: "diario" } } };
    expect(alCorriente({ ...alCorrienteBase, pendientes: [vuelta] })).toBe(true);
    expect(bloqueosDelAlta({ ...alCorrienteBase, pendientes: [vuelta, { tipo: "ecg" }] })).toEqual([
      { clave: "pendientes", n: 1 },
    ]);
  });

  it("una cirugía en cola o programada, estar fuera de la unidad u otro estado lo impiden", () => {
    expect(bloqueosDelAlta({ ...alCorrienteBase, cirugia: { estado: "programada" } })).toEqual([
      { clave: "cirugia" },
    ]);
    expect(alCorriente({ ...alCorrienteBase, cirugia: { estado: "en_cola" } })).toBe(false);
    expect(alCorriente({ ...alCorrienteBase, fuera: { salio_en: "x" } })).toBe(false);
    for (const estado of [
      "recien_ingresado",
      "listo_para_programar",
      "programado",
      "prealta",
      "listo_para_alta",
      "alta_demorada",
    ] as const)
      expect(bloqueosDelAlta({ ...alCorrienteBase, estado })).toEqual([
        { clave: "estado", estado },
      ]);
  });

  it("la base revisa lo mismo", () => {
    for (const clave of ["estado", "pendientes", "cirugia", "fuera"])
      expect(SQL).toContain(`jsonb_build_object('clave', '${clave}'`);
    expect(SQL).toContain("e.estado <> 'en_evolucion'");
    expect(SQL).toContain("c.estado in ('en_cola', 'programada')");
    expect(SQL).toContain("p.estado = 'abierto'");
  });
});

describe("¿Para cuándo?", () => {
  it("las opciones de un toque son las de Ángel", () => {
    expect(OPCIONES_PARA_CUANDO.map((o) => o.titulo)).toEqual([
      "Hoy",
      "Mañana",
      "En 2 días",
      "En 3 días",
    ]);
    expect(OPCIONES_PARA_CUANDO.map((o) => o.dias)).toEqual([0, 1, 2, 3]);
  });

  it("hoy en la zona de la unidad, sin depender de la del aparato", () => {
    // 4 dic 2026, 23:30 en Mérida (UTC-6) = 5 dic 05:30 UTC.
    expect(hoyEnZona(new Date("2026-12-05T05:30:00Z"), "America/Mexico_City")).toBe("2026-12-04");
    expect(hoyEnZona(new Date("2026-12-05T05:30:00Z"), "UTC")).toBe("2026-12-05");
  });

  it("días, fechas y textos", () => {
    expect(sumarDias("2026-12-31", 1)).toBe("2027-01-01");
    expect(diasHasta("2026-12-04", "2026-12-11")).toBe(7);
    expect(fechaCortaAlta("2026-12-11")).toBe("vie 11/12");
    expect(textoParaCuando(0, "2026-12-04")).toBe("hoy");
    expect(textoParaCuando(1, "2026-12-05")).toBe("mañana");
    expect(textoParaCuando(3, "2026-12-07")).toBe("en 3 días");
    expect(textoParaCuando(7, "2026-12-11")).toBe("el vie 11/12");
    expect(detalleParaCuando(0)).toBe("Queda listo para alta");
    expect(detalleParaCuando(1, "2026-12-05")).toBe("Prealta · altas del sáb 05/12");
    expect(tituloAltaIniciada({ dias: 1, fecha: "2026-12-05" })).toBe("Alta para mañana");
    expect(tituloAltaIniciada({ dias: 0, fecha: "2026-12-04" })).toBe("Alta para hoy");
    expect(tituloAltaIniciada({ dias: 2, fecha: "2026-12-06" })).toBe("Alta en 2 días");
    expect(tituloAltaIniciada({ dias: 7, fecha: "2026-12-11" })).toBe("Alta el vie 11/12");
    expect(avisoAlta(0, "2026-12-04")).toBe("Listo para alta");
    expect(avisoAlta(2, "2026-12-06")).toBe("Prealta · se va en 2 días");
  });

  it("otra fecha: desde hoy y hasta 30 días (como la base)", () => {
    expect(motivoFechaAlta("2026-12-04", "2026-12-04")).toBeNull();
    expect(motivoFechaAlta("2027-01-03", "2026-12-04")).toBeNull();
    expect(motivoFechaAlta("2027-01-04", "2026-12-04")).toMatch(/30 días/);
    expect(motivoFechaAlta("2026-12-03", "2026-12-04")).toMatch(/ya pasó/);
    expect(motivoFechaAlta("", "2026-12-04")).toMatch(/Elige/);
    expect(SQL).toContain("v > p_hoy + 30");
  });
});

describe("la lectura de las altas iniciadas", () => {
  it("por estancia; lo que no se entiende se omite", () => {
    const m = altasDesdeBase([
      {
        alta_id: "a1",
        estancia_id: "e1",
        fecha: "2026-12-05",
        dias: 1,
        iniciada_en: "2026-12-04T15:00:00Z",
        por: { id: "p", nombre: "Residente Prueba" },
      },
      { alta_id: 3 },
      null,
    ]);
    expect([...m.keys()]).toEqual(["e1"]);
    expect(m.get("e1")).toEqual({
      altaId: "a1",
      estanciaId: "e1",
      fecha: "2026-12-05",
      dias: 1,
      iniciadaEn: "2026-12-04T15:00:00Z",
      por: "Residente Prueba",
    });
    expect(altasDesdeBase(null).size).toBe(0);
  });
});

it("«Alta para mañana» pasa a «Alta para hoy» al cambiar el día, sin otra lectura", () => {
  const leida = {
    altaId: "a",
    estanciaId: "e",
    fecha: "2026-12-26",
    dias: 1,
    iniciadaEn: "2026-12-25T18:00:00Z",
    por: null,
  };
  expect(tituloAltaIniciada(altaAlDia(leida, "2026-12-25"))).toBe("Alta para mañana");
  expect(tituloAltaIniciada(altaAlDia(leida, "2026-12-26"))).toBe("Alta para hoy");
});

it("al deshacer «Diferir alta» se dice si el grave quedó como lo dejó alguien más", () => {
  expect(avisoSigueDeAlta(null)).toBe("Sigue de alta");
  expect(avisoSigueDeAlta(true)).toBe("Sigue de alta · Sigue grave");
  expect(avisoSigueDeAlta(false)).toBe("Sigue de alta · Ya no está grave");
});
