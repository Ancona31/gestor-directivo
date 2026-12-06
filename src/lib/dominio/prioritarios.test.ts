import { describe, expect, it } from "vitest";
import {
  botonDe,
  colaDe,
  duracion,
  elQueSeMuestra,
  estadoCorto,
  estadoParaJefe,
  haceCuanto,
  leerPrioritarios,
  lineaAviso,
  textoCerrado,
  tituloAvisos,
  type Prioritario,
} from "./prioritarios";

/** Prioritarios del jefe (0380): reglas puras, con la hora fija. Datos ficticios. */
const AHORA = "2026-12-03T15:00:00.000Z";
const min = (m: number) => new Date(Date.parse(AHORA) - m * 60_000).toISOString();

function crudo(o: Record<string, unknown>) {
  return {
    id: "r1",
    pendiente_id: "p1",
    estancia_id: "e1",
    cama: "308",
    paciente: "Paciente Prueba Uno",
    tipo: "otro",
    descripcion: "Interconsulta a Hematología",
    datos: {},
    del_jefe: true,
    nota: null,
    marcada_en: min(30),
    marcada_por: { id: "j", nombre: "Jefe Prueba" },
    ronda: 0,
    para: null,
    para_mi: false,
    lo_tiene: null,
    lo_tengo: false,
    no_se_pudo: null,
    puedo_actuar: true,
    ...o,
  };
}

function lectura(activos: Record<string, unknown>[], extra: Record<string, unknown> = {}) {
  return leerPrioritarios({
    generado_en: AHORA,
    ajustes: { realerta_min: 60, sin_tomar_min: 15 },
    yo: "yo",
    soy_residente: true,
    activos: activos.map(crudo),
    avisos: [],
    ...extra,
  });
}

const p = (o: Record<string, unknown> = {}): Prioritario => lectura([o]).activos[0];

describe("lectura de la base", () => {
  it("descarta lo que no tiene forma y nunca falla", () => {
    expect(leerPrioritarios(null).activos).toEqual([]);
    expect(leerPrioritarios({ activos: [{ id: 1 }, "x"] }).activos).toEqual([]);
    const l = lectura([{}], {
      avisos: [
        {
          prioridad_id: "r1",
          clase: "nuevo",
          ronda: 0,
          claves: [{ prioridad_id: "r1", ronda: 0, desde: AHORA }],
        },
        { prioridad_id: "r2", clase: "otra" },
      ],
    });
    expect(l.activos[0]).toMatchObject({ id: "r1", pendienteId: "p1", soyResidente: true });
    expect(l.avisos).toHaveLength(1);
    expect(l.avisos[0].claves[0]).toEqual({ prioridad_id: "r1", ronda: 0, desde: AHORA });
  });
});

describe("cola y cuál se muestra", () => {
  const tres = [
    { id: "a", pendiente_id: "pa", marcada_en: min(50) },
    {
      id: "b",
      pendiente_id: "pb",
      marcada_en: min(40),
      lo_tiene: { id: "ku", nombre: "Pedro Ku Canché", grado: "R2", desde: min(5) },
    },
    { id: "c", pendiente_id: "pc", marcada_en: min(20) },
  ];
  it("sin repartir: el más antiguo primero; el botón grande en el primero libre", () => {
    const l = lectura(tres);
    expect(colaDe(l).map((x) => x.id)).toEqual(["a", "b", "c"]);
    const s = elQueSeMuestra(l)!;
    expect(s.p.id).toBe("a");
    expect(s).toMatchObject({ boton: "voy_yo", escalon: true });
  });
  it("si el primero ya lo tiene otro, al siguiente le toca el que sigue libre", () => {
    const l = lectura([
      { ...tres[0], lo_tiene: { id: "x", nombre: "Ana Pech May", desde: min(2) } },
      tres[2],
    ]);
    expect(elQueSeMuestra(l)!.p.id).toBe("c");
  });
  it("lo mío va primero (me lo asignaron o lo tengo), aunque sea más nuevo", () => {
    const l = lectura([
      tres[0],
      { ...tres[2], para: { id: "yo", nombre: "Yo Prueba Uno", desde: min(20) }, para_mi: true },
    ]);
    expect(colaDe(l)[0].id).toBe("c");
    expect(elQueSeMuestra(l)).toMatchObject({ boton: "voy_yo", escalon: true });
    const tengo = lectura([
      tres[0],
      { ...tres[2], lo_tengo: true, lo_tiene: { id: "yo", nombre: "Yo", desde: min(1) } },
    ]);
    expect(elQueSeMuestra(tengo)).toMatchObject({ boton: "hecho", escalon: true });
  });
  it("lo dirigido a otra persona no ocupa mi tarjeta: la franja informa", () => {
    const l = lectura([{ ...tres[0], para: { id: "ku", nombre: "Pedro Ku Canché", grado: "R2" } }]);
    const s = elQueSeMuestra(l)!;
    expect(s.escalon).toBe(false);
    expect(s.boton).toBeNull();
    expect(estadoCorto(s.p, AHORA)).toBe("Para R2 Ku");
  });
  it("el médico de base y el jefe solo ven (sin botón)", () => {
    const l = { ...lectura(tres), soyResidente: false };
    expect(elQueSeMuestra(l)).toMatchObject({ escalon: false, boton: null });
  });
  it("con «no se pudo» abierto nadie toma: decide el jefe", () => {
    const x = p({
      no_se_pudo: {
        motivo: "falta_material",
        nota: "sin gasas",
        en: min(3),
        por: { id: "ku", nombre: "Pedro Ku Canché" },
      },
    });
    expect(botonDe(x, true)).toBeNull();
    expect(estadoCorto(x, AHORA)).toBe(
      "No se pudo: falta material o insumo («sin gasas») · espera al jefe",
    );
  });
});

describe("textos", () => {
  it("«desde hace» y duración", () => {
    expect(haceCuanto(min(0), AHORA)).toBe("hace un momento");
    expect(haceCuanto(min(12), AHORA)).toBe("hace 12 min");
    expect(haceCuanto(min(72), AHORA)).toBe("hace 1 h 12 min");
    expect(haceCuanto(min(120), AHORA)).toBe("hace 2 h");
    expect(duracion(min(42), AHORA)).toBe("42 min");
  });
  it("aviso por ronda: nuevo, asignado y realerta; varios en una hoja", () => {
    const a0 = { prioridadId: "r1", clase: "nuevo" as const, ronda: 0, claves: [] };
    const a1 = { ...a0, clase: "realerta" as const, ronda: 1 };
    const asig = { ...a0, clase: "asignado" as const };
    expect(tituloAvisos([a0])).toBe("El jefe marcó un pendiente como prioritario");
    expect(tituloAvisos([asig])).toBe("El jefe asignó un pendiente prioritario");
    expect(tituloAvisos([a1])).toBe("Este pendiente prioritario sigue sin resolver");
    expect(tituloAvisos([a1, { ...a1, prioridadId: "r2" }])).toBe(
      "2 prioritarios siguen sin resolver",
    );
    expect(tituloAvisos([a0, a1])).toBe("2 pendientes prioritarios del jefe");
    const x = p({
      marcada_en: min(75),
      para: { id: "ku", nombre: "Pedro Ku Canché", grado: "R2" },
    });
    expect(lineaAviso(asig, x, "Interconsulta", AHORA)).toEqual({
      titulo: "Interconsulta · 308 · Paciente Prueba Uno",
      detalle: "El jefe lo asignó a R2 Ku",
    });
    expect(lineaAviso(a1, x, "Interconsulta", AHORA).detalle).toBe(
      "Lleva 1 h 15 min sin resolverse · Para R2 Ku",
    );
  });
});

describe("lo que ve el jefe", () => {
  it("sin tomar se destaca a los 15 min; tomado; no se pudo", () => {
    expect(estadoParaJefe(p({ marcada_en: min(5) }), AHORA).sinTomar).toBe(false);
    const tarde = estadoParaJefe(
      p({ marcada_en: min(16), vistos: { n: 0, total: 3, sin_ver: [] } }),
      AHORA,
    );
    expect(tarde).toMatchObject({
      sinTomar: true,
      tono: "naranja",
      texto: "Sin tomar · hace 16 min · sin ver",
    });
    const visto = estadoParaJefe(
      p({ marcada_en: min(5), vistos: { n: 2, total: 3, sin_ver: ["X"] } }),
      AHORA,
    );
    expect(visto.texto).toBe("Sin tomar aún · visto por 2 de 3");
    const tomado = estadoParaJefe(
      p({ lo_tiene: { id: "ku", nombre: "Pedro Ku Canché", grado: "R2", desde: min(9) } }),
      AHORA,
    );
    expect(tomado.texto).toBe("Lo tomó R2 Ku hace 9 min");
    const nsp = estadoParaJefe(
      p({
        no_se_pudo: {
          motivo: "paciente_no_disponible",
          nota: null,
          en: min(1),
          por: { id: "ku", nombre: "Pedro Ku Canché", grado: "R2" },
        },
      }),
      AHORA,
    );
    expect(nsp).toMatchObject({
      tono: "rojo",
      texto: "No se pudo · R2 Ku: el paciente no está disponible",
    });
  });
  it("hechos del día con cuánto tardó; egresó sin resolverse", () => {
    const base = {
      id: "r",
      pendienteId: "p",
      estanciaId: "e",
      cama: "308",
      paciente: "P",
      tipo: "otro" as const,
      descripcion: "x",
      datos: {},
      marcadaEn: min(50),
      cerradoEn: min(8),
      egreso: false,
      egresoTipo: null,
      cerradoPor: { id: "ku", nombre: "Pedro Ku Canché", grado: "R2" },
      primeraToma: min(45),
    };
    expect(textoCerrado({ ...base, estado: "resuelto" })).toBe("Hecho por R2 Ku en 42 min");
    expect(textoCerrado({ ...base, estado: "cancelado", egreso: true })).toBe(
      "Egresó sin resolverse",
    );
    // 0593: con un prioritario abierto solo se sale por defunción o retiro por error.
    expect(
      textoCerrado({ ...base, estado: "cancelado", egreso: true, egresoTipo: "defuncion" }),
    ).toBe("Ya no aplica: falleció");
    expect(
      textoCerrado({ ...base, estado: "cancelado", egreso: true, egresoTipo: "registro_invalido" }),
    ).toBe("Ya no aplica: registro retirado");
    // 0602: alta voluntaria y traslado a otra unidad también salen; el pendiente no se completó.
    expect(
      textoCerrado({ ...base, estado: "cancelado", egreso: true, egresoTipo: "alta_voluntaria" }),
    ).toBe("No se completó: alta voluntaria");
    expect(
      textoCerrado({ ...base, estado: "cancelado", egreso: true, egresoTipo: "traslado" }),
    ).toBe("No se completó: traslado a otra unidad");
  });
});
