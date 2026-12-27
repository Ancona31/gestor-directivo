import { describe, expect, it } from "vitest";
import { ENTREGA_HORA_INICIO } from "./censo";
import {
  concentradoDePendientes,
  corteDeLaEntrega,
  tiempoRestante,
  entregaAbierta,
  gruposDeAdjuntos,
  hastaElCambio,
  inicialesDe,
  lineaDeGrupo,
  textoPeriodoDelRelevo,
  textosPorRecibir,
  ventanaDeEntrega,
  type PacienteConPendientes,
} from "./entrega";

/**
 * Ronda de correcciones del 2 dic (datos ficticios). Reloj inyectado: ninguna prueba lee la hora
 * real. Relevo del 3 dic: las 07:00 de Mérida (UTC−6) son las 13:00 UTC.
 */
const CORTE_RELEVO = "2026-12-03T13:00:00Z"; // 07:00 de pared
const LIMITE_0900 = "2026-12-03T15:00:00Z"; // 09:00 de pared (una hora de corte que eligió el jefe)
const en = (iso: string) => new Date(iso);

describe("la otra entrega que le hicieron a su guardia (1403)", () => {
  it("dice quién la entregó, a qué hora y de qué guardia es", () => {
    const e = { corte: "2026-12-26", entrega: { nombre: "C" }, recibe: { nombre: "A" } };
    expect(textosPorRecibir({ ...e, tarde: true }, "05:30")).toEqual({
      titulo: "La Guardia C entregó tarde, a las 05:30",
      detalle: "Guardia C → Guardia A · guardia del 25 dic 07:00 al 26 dic 07:00",
    });
    expect(textosPorRecibir({ ...e, tarde: false }, "05:30").titulo).toBe(
      "La Guardia C entregó el piso a las 05:30",
    );
  });
});

describe("ventana del acceso a la entrega (punto 3)", () => {
  const v = ventanaDeEntrega(CORTE_RELEVO, LIMITE_0900)!;

  it("va de las 05:00 a la hora de corte del día del relevo", () => {
    expect(ENTREGA_HORA_INICIO).toBe("05:00");
    expect(v).toEqual({ inicio: "2026-12-03T11:00:00.000Z", fin: "2026-12-03T15:00:00.000Z" });
  });

  it("antes de las 05:00 no se ve", () => {
    expect(entregaAbierta(v, en("2026-12-03T10:59:59Z"))).toBe(false); // 04:59:59
    expect(entregaAbierta(v, en("2026-12-03T05:30:00Z"))).toBe(false); // 23:30 de la víspera
  });

  it("de las 05:00 a antes del corte se ve", () => {
    expect(entregaAbierta(v, en("2026-12-03T11:00:00Z"))).toBe(true); // 05:00 en punto
    expect(entregaAbierta(v, en("2026-12-03T13:30:00Z"))).toBe(true); // 07:30
    expect(entregaAbierta(v, en("2026-12-03T14:59:59Z"))).toBe(true); // 08:59:59
  });

  it("desde la hora de corte ya no se ve", () => {
    expect(entregaAbierta(v, en("2026-12-03T15:00:00Z"))).toBe(false); // 09:00
    expect(entregaAbierta(v, en("2026-12-03T20:00:00Z"))).toBe(false); // 14:00
  });

  it("respeta el corte que configuró la jefatura (12:00 y todo el relevo)", () => {
    const doce = ventanaDeEntrega(CORTE_RELEVO, "2026-12-03T18:00:00Z");
    expect(entregaAbierta(doce, en("2026-12-03T17:59:00Z"))).toBe(true); // 11:59
    expect(entregaAbierta(doce, en("2026-12-03T18:00:00Z"))).toBe(false);
    const relevo = ventanaDeEntrega(CORTE_RELEVO, "2026-12-04T01:00:00Z"); // 19:00
    expect(entregaAbierta(relevo, en("2026-12-04T00:30:00Z"))).toBe(true); // 18:30
    expect(entregaAbierta(relevo, en("2026-12-03T10:00:00Z"))).toBe(false); // 04:00
  });

  it("vale en cualquier zona: se cuenta desde el relevo que ya calculó la base", () => {
    // Una unidad en UTC−5: las 07:00 son las 12:00 UTC; las 05:00, las 10:00 UTC.
    const otra = ventanaDeEntrega("2026-12-03T12:00:00Z", "2026-12-03T14:00:00Z")!;
    expect(otra.inicio).toBe("2026-12-03T10:00:00.000Z");
    expect(entregaAbierta(otra, en("2026-12-03T09:59:00Z"))).toBe(false);
    expect(entregaAbierta(otra, en("2026-12-03T10:00:00Z"))).toBe(true);
  });

  it("con el inicio de la base (estado_entrega.inicio, 0330) abre cuando la base deja cerrar", () => {
    // La base dice 05:00 en la zona de la unidad; si su cálculo difiere del de pared, manda ella.
    const base = ventanaDeEntrega(CORTE_RELEVO, LIMITE_0900, "2026-12-03T11:00:00Z")!;
    expect(base).toEqual({ inicio: "2026-12-03T11:00:00.000Z", fin: "2026-12-03T15:00:00.000Z" });
    const otra = ventanaDeEntrega(CORTE_RELEVO, LIMITE_0900, "2026-12-03T11:30:00Z")!;
    expect(entregaAbierta(otra, en("2026-12-03T11:10:00Z"))).toBe(false);
    expect(entregaAbierta(otra, en("2026-12-03T11:30:00Z"))).toBe(true);
    expect(ventanaDeEntrega(CORTE_RELEVO, LIMITE_0900, null)?.inicio).toBe(v.inicio);
  });

  it("sin el fin leído, hasta las 07:00 siguientes; sin relevo no hay ventana", () => {
    // Desde 0592 se entrega (tardía, pasada la hora de corte) hasta que le toca a la siguiente.
    expect(ventanaDeEntrega(CORTE_RELEVO, null)?.fin).toBe("2026-12-04T13:00:00.000Z");
    expect(ventanaDeEntrega(null, LIMITE_0900)).toBeNull();
    expect(entregaAbierta(null, en("2026-12-03T13:00:00Z"))).toBe(false);
  });

  it("dice cuánto falta para abrir o cerrar (para volver a pintar)", () => {
    expect(hastaElCambio(v, Date.parse("2026-12-03T10:00:00Z"))).toBe(3_600_000);
    expect(hastaElCambio(v, Date.parse("2026-12-03T14:30:00Z"))).toBe(1_800_000);
    expect(hastaElCambio(v, Date.parse("2026-12-03T15:00:00Z"))).toBeNull();
  });
});

const p = (
  estancia_id: string,
  cama: string | null,
  nombre: string,
  pendientes: PacienteConPendientes["pendientes"],
): PacienteConPendientes => ({ estancia_id, cama, paciente: { nombre }, pendientes });

describe("hora de corte a la vista durante la entrega (D7)", () => {
  const t = (iso: string) => Date.parse(iso);

  it("al entrar y en cada pantalla: la hora de corte y cuánto queda", () => {
    expect(corteDeLaEntrega(LIMITE_0900, "09:00", t("2026-12-03T14:20:00Z"))).toEqual({
      vencida: false,
      tarde: false,
      texto: "Corte 09:00 · quedan 40 min",
    });
    expect(corteDeLaEntrega(LIMITE_0900, "09:00", t("2026-12-03T12:30:00Z"))?.texto).toBe(
      "Corte 09:00 · quedan 2 h 30 min",
    );
    expect(corteDeLaEntrega(LIMITE_0900, "09:00", t("2026-12-03T14:59:30Z"))?.texto).toBe(
      "Corte 09:00 · quedan 1 min",
    );
  });

  it("pasó el corte: todavía se entrega, como tardía (Ángel, 5 dic)", () => {
    expect(corteDeLaEntrega(LIMITE_0900, "09:00", t("2026-12-03T15:00:00Z"))).toEqual({
      vencida: false,
      tarde: true,
      texto: "Corte 09:00 · ya pasó: tardía",
    });
    expect(corteDeLaEntrega(LIMITE_0900, "09:00", t("2026-12-04T12:59:00Z"))?.tarde).toBe(true);
  });

  it("solo la base dice cuándo ya no (le toca a la siguiente)", () => {
    // El aparato dice 06:30, pero la base ya la da por vencida (el caso de la mesa).
    expect(corteDeLaEntrega(LIMITE_0900, "09:00", t("2026-12-03T12:30:00Z"), true)).toEqual({
      vencida: true,
      tarde: false,
      texto: "Corte 09:00 · ya pasó",
    });
    expect(corteDeLaEntrega(null, "09:00", 0)).toBeNull();
  });

  it("tiempo restante legible", () => {
    expect(tiempoRestante(60 * 60_000)).toBe("1 h");
    expect(tiempoRestante(65 * 60_000)).toBe("1 h 5 min");
    expect(tiempoRestante(10_000)).toBe("1 min");
    expect(tiempoRestante((8 * 60 + 7) * 60_000)).toBe("8 h");
  });
});

describe("concentrado de pendientes (puntos 28 y 29)", () => {
  const pacientes = [
    p("e1", "312", "López Ruiz Ana", [
      { id: "a", tipo: "labs_prequirurgicos", descripcion: null },
      { id: "b", tipo: "ecg", descripcion: null },
    ]),
    p("e2", "305", "Pérez Gómez Luis", [
      { id: "c", tipo: "actualizar_labs", descripcion: null },
      { id: "d", tipo: "otro", descripcion: "Ecocardiograma" },
    ]),
    p("e3", null, "Sosa Paz Eva", [{ id: "e", tipo: "tomar_tsh", descripcion: null }]),
    // El mismo paciente en otra sección: no se cuenta dos veces.
    p("e1", "312", "López Ruiz Ana", [{ id: "a", tipo: "labs_prequirurgicos", descripcion: null }]),
    p("e4", "1001", "Díaz Mar Iris", []),
  ];
  const c = concentradoDePendientes(pacientes);

  it("cuenta todos los pendientes una sola vez («Pendientes: N»)", () => {
    expect(c.total).toBe(5);
  });

  it("agrupa por tipo con su conteo; el tipo con más, primero", () => {
    expect(c.grupos.map((g) => [g.etiqueta, g.conteo])).toEqual([
      ["Laboratorios", 3],
      ["Electrocardiograma", 1],
      ["Otros", 1],
    ]);
  });

  it("dentro de cada tipo, cama y nombre en orden de cama (sin cama al final)", () => {
    const labs = c.grupos[0];
    expect(labs.renglones.map((r) => `${r.cama} ${r.nombre}`)).toEqual([
      "305 Pérez Gómez Luis",
      "312 López Ruiz Ana",
      "null Sosa Paz Eva",
    ]);
    expect(lineaDeGrupo(labs)).toBe(
      "Laboratorios 3 → 305 Pérez Gómez Luis, 312 López Ruiz Ana, Sin cama Sosa Paz Eva",
    );
    expect(c.grupos[2].renglones[0].textos).toEqual(["Ecocardiograma"]);
  });

  it("sin pendientes: cero y sin grupos", () => {
    expect(concentradoDePendientes([p("e9", "301", "X", [])])).toEqual({ total: 0, grupos: [] });
  });
});

describe("iniciales de la franja de guardias (punto 30)", () => {
  it("toma las dos primeras iniciales, sin títulos ni partículas", () => {
    expect(inicialesDe("Ana López Pérez")).toBe("AL");
    expect(inicialesDe("Dra. María de la Cruz")).toBe("MC");
    expect(inicialesDe("  luis  ")).toBe("L");
    expect(inicialesDe("")).toBe("?");
  });
});

describe("fotos, documentos y radiografías de la tarjeta (punto 27)", () => {
  const a = (
    id: string,
    tipo: "estudio" | "documento",
    extra: Partial<{
      modalidad: string;
      anulado_en: string;
      pendiente_id: string;
      bateria_id: string;
    }> = {},
  ) => ({ id, tipo, modalidad: null, anulado_en: null, ...extra });

  it("agrupa todo lo adjunto: radiografías, fotos de lugar fijo y documentos", () => {
    const g = gruposDeAdjuntos([
      a("rx1", "estudio", { modalidad: "rx" }),
      a("vpo", "documento", { pendiente_id: "p1" }),
      a("hoja", "documento", { bateria_id: "b1" }),
      a("pdf", "documento"),
      a("rx2", "estudio", { modalidad: "rx" }),
      a("viejo", "documento", { anulado_en: "2026-12-01T10:00:00Z" }),
    ]);
    expect(g.map((x) => [x.etiqueta, x.adjuntos.map((y) => y.id)])).toEqual([
      ["Radiografías", ["rx1", "rx2"]],
      ["Fotos", ["vpo", "hoja"]],
      ["Documentos", ["pdf"]],
    ]);
  });

  it("con TAC o RM, «Estudios de imagen»; sin nada, sin grupos", () => {
    expect(gruposDeAdjuntos([a("t", "estudio", { modalidad: "tac" })])[0].etiqueta).toBe(
      "Estudios de imagen",
    );
    expect(gruposDeAdjuntos([])).toEqual([]);
  });
});

describe("textoPeriodoDelRelevo (0331)", () => {
  it("de las 07:00 del día anterior al corte a las 07:00 del corte, también al cambiar de mes y año", () => {
    expect(textoPeriodoDelRelevo("2026-12-02")).toBe("Guardia del 1 dic 07:00 al 2 dic 07:00");
    expect(textoPeriodoDelRelevo("2027-01-01")).toBe("Guardia del 31 dic 07:00 al 1 ene 07:00");
    expect(textoPeriodoDelRelevo("2026-03-01")).toBe("Guardia del 28 feb 07:00 al 1 mar 07:00");
    expect(textoPeriodoDelRelevo(null)).toBe("");
  });
});
