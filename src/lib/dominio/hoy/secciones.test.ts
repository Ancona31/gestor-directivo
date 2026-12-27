import { afterEach, describe, expect, it, vi } from "vitest";
import { AHORA, filaPrueba, horasAntes } from "../censo/fixtura.test-util";
import type { PendienteAbierto, ProgramarCirugia } from "../censo/fila";
import { tiempoDe } from "../censo/ciclo";
import type { VigenciaLabs } from "../censo/vigencia";
import { lesFaltaAlgo, listosParaProgramar, programadosPorDia } from "./programacion";
import {
  ABIERTAS_DE_FABRICA,
  PARTES_EN_LINEA,
  SECCIONES_PLEGABLES,
  altaDetenidaEnRojo,
  cambiarPreferencia,
  claveAlmacenPlegado,
  cuantosMios,
  difiereDeFabrica,
  escribirPreferencia,
  estaAbierta,
  esUrgenteSinPedir,
  leerPreferencia,
  lineaDe,
  mananaEnRojo,
  pasoElCorte,
  programadoEnRojo,
  renglonesDeAtencion,
  renglonesLesFalta,
  resumenAtencion,
  ingresoSinCama,
  resumenGuardia,
  totalDeCirugias,
  resumenLesFalta,
  resumenListos,
  resumenManana,
  resumenPendientes,
  resumenPiso,
  resumenProgramados,
  resumenSalidas,
  type CirugiaDeManana,
  type EntradaAtencion,
  type ResumenSeccion,
} from "./secciones";
import { cifrasPaseGuardia } from "@/lib/dominio/pase/pase";

/**
 * Las líneas de resumen son lógica nueva y el lugar más probable de un error tonto («dice 4 graves
 * y adentro hay 3»). Cada prueba arma el CONTENIDO de la sección con las mismas funciones que usa
 * la pantalla y compara contra él la cuenta, cada número de la línea y el rojo.
 */

const ISO = AHORA.toISOString();

/** El número con que empieza una parte de la línea («4 graves» → 4). */
const numero = (parte: string) => Number(/^(\d+)/.exec(parte)?.[1] ?? Number.NaN);
const parteQue = (r: ResumenSeccion, re: RegExp) => r.partes.find((p) => re.test(p));

/** Invariantes de cualquier título plegado. */
function comprobarForma(r: ResumenSeccion) {
  expect(r.partes.length).toBeGreaterThan(0);
  expect(r.partes.length).toBeLessThanOrEqual(PARTES_EN_LINEA);
  if (r.vacia) {
    expect(r.rojo).toBe(false);
    expect(r.cuenta).toBeNull();
  }
}

/** Generador fijo (las pruebas «al azar» siempre son las mismas). */
function azar(semilla: number) {
  let s = semilla;
  return (max: number) => {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    return s % (max + 1);
  };
}

function programar(c: Partial<ProgramarCirugia> = {}): ProgramarCirugia {
  return {
    pendiente_id: "pp-1",
    desde: horasAntes(200),
    condicion: "listo",
    motivos: [],
    ahora: { cumple: true, motivos: [] },
    listo_desde: null,
    le_falta_desde: null,
    detenciones: [],
    ...c,
  };
}

function vigencia(restantes: number, vencidos: VigenciaLabs["vencidos"] = []): VigenciaLabs {
  return {
    aplica: true,
    dias: 30,
    labs: {},
    vence_el: "2026-12-01",
    restantes,
    vencidos,
  };
}

function pendiente(c: Partial<PendienteAbierto> = {}): PendienteAbierto {
  return {
    id: "pe-1",
    tipo: "interconsulta",
    descripcion: null,
    origen: "manual",
    datos: {},
    creado_en: horasAntes(40),
    anterior_id: null,
    ...c,
  } as PendienteAbierto;
}

const solicitud = (horas: number) => ({
  modo: "impresa" as const,
  folio: 12,
  formato: null,
  formatoEmitidoId: null,
  desde: horasAntes(horas),
  por: null,
});

afterEach(() => {
  vi.useRealTimers();
});

// ── Lo que se recuerda en el aparato ──────────────────────────────────────────

describe("abiertas de fábrica y lo que se recuerda", () => {
  it("de fábrica solo «El piso ahora» (los prioritarios y «Ahora» no son secciones)", () => {
    expect([...ABIERTAS_DE_FABRICA]).toEqual(["piso"]);
    expect(SECCIONES_PLEGABLES.filter((c) => estaAbierta({}, c))).toEqual(["piso"]);
    expect(SECCIONES_PLEGABLES).toHaveLength(9);
  });
  it("una clave por persona; sin persona no se recuerda", () => {
    expect(claveAlmacenPlegado("personal:abc")).toBe("gd:hoy-secciones:personal:abc");
    expect(claveAlmacenPlegado("jefe:xyz")).not.toBe(claveAlmacenPlegado("personal:xyz"));
    expect(claveAlmacenPlegado(null)).toBeNull();
  });
  it("abrir, cerrar y volver: lo igual a fábrica no se guarda", () => {
    let p = cambiarPreferencia({}, "listos", true);
    expect(p).toEqual({ listos: true });
    p = cambiarPreferencia(p, "piso", false);
    expect(estaAbierta(p, "piso")).toBe(false);
    expect(difiereDeFabrica(p)).toBe(true);
    const guardado = escribirPreferencia(p);
    expect(leerPreferencia(guardado)).toEqual(p);
    p = cambiarPreferencia(cambiarPreferencia(p, "listos", false), "piso", true);
    expect(p).toEqual({});
    expect(difiereDeFabrica(p)).toBe(false);
    expect(escribirPreferencia(p)).toBeNull();
  });
  it("lo raro o de otra versión se ignora (vuelve de fábrica)", () => {
    expect(leerPreferencia(null)).toEqual({});
    expect(leerPreferencia("{no es json")).toEqual({});
    expect(leerPreferencia(JSON.stringify({ v: 99, abiertas: { listos: true } }))).toEqual({});
    expect(
      leerPreferencia(
        JSON.stringify({ v: 1, abiertas: { listos: true, vieja: true, salidas: 1 } }),
      ),
    ).toEqual({ listos: true });
  });
});

// ── El piso ahora ─────────────────────────────────────────────────────────────

describe("El piso ahora", () => {
  const base = {
    pacientes: 38,
    enPiso: 34,
    camas: 36,
    esperanCama: 3,
    enOtroServicio: 1,
    fuera: 0,
    esperanMucho: [],
    umbralEspera: 12,
    ahora: ISO,
  };
  it("«34 de 36 camas · 3 esperan cama», cuenta = la cifra grande", () => {
    const r = resumenPiso(base);
    comprobarForma(r);
    expect(r.cuenta).toBe("38");
    expect(r.partes).toEqual(["34 de 36 camas", "3 esperan cama", "1 en otro servicio"]);
    expect(r.rojo).toBe(false);
  });
  it("rojo si alguien espera cama más del umbral, y la línea empieza por eso", () => {
    const r = resumenPiso({ ...base, esperanMucho: [{ desde: horasAntes(14) }] });
    expect(r.rojo).toBe(true);
    expect(lineaDe(r)).toBe("1 espera cama hace 14 h · 34 de 36 camas · 3 esperan cama");
    const dos = resumenPiso({
      ...base,
      esperanMucho: [{ desde: horasAntes(20) }, { desde: horasAntes(13) }],
    });
    expect(dos.partes[0]).toBe("2 esperan cama más de 12 h");
  });
  it("el tiempo es el de la lectura, no el reloj del aparato", () => {
    const e = { ...base, esperanMucho: [{ desde: horasAntes(14) }] };
    const antes = resumenPiso(e);
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-03-01T03:00:00Z"));
    expect(resumenPiso(e)).toEqual(antes);
  });
});

// ── Requiere atención ─────────────────────────────────────────────────────────

const NADA: EntradaAtencion = {
  entrega: null,
  graves: 0,
  caderas: 0,
  caderasPasadas: 0,
  horasMetaCadera: 48,
  esperanMucho: 0,
  umbralEspera: 12,
  fueraMucho: 0,
  umbralFuera: 4,
  faltan: 0,
  sinAyuno: 0,
  nuevos: 0,
  delJefe: 0,
  sinActualizar: 0,
};

describe("Requiere atención", () => {
  it("vacía: se apaga y lo dice", () => {
    const r = resumenAtencion(renglonesDeAtencion(NADA));
    comprobarForma(r);
    expect(r).toMatchObject({ vacia: true, rojo: false, partes: ["Nada requiere atención"] });
  });
  it("la entrega tardía por recibir (1403) es un renglón, después de «toca entregar», y no va en rojo", () => {
    const filas = renglonesDeAtencion({ ...NADA, entrega: { vencida: false }, porRecibir: true });
    expect(filas.map((f) => f.clave)).toEqual(["entrega", "por-recibir"]);
    expect(resumenAtencion(filas)).toMatchObject({ cuenta: "2", rojo: false });
  });
  it("«4 graves · 3 caderas pasan de 48 h»: la cuenta son los renglones de la lista", () => {
    const filas = renglonesDeAtencion({
      ...NADA,
      graves: 4,
      caderas: 3,
      caderasPasadas: 3,
      sinAyuno: 1,
      faltan: 2,
    });
    // Lo que pinta la lista: graves, caderas, dos que faltan, sin ayuno = 5 renglones.
    expect(filas.map((f) => f.clave)).toEqual(["graves", "caderas", "falta", "ayuno"]);
    const r = resumenAtencion(filas);
    expect(r.cuenta).toBe("5");
    expect(r.rojo).toBe(true);
    expect(lineaDe(r)).toBe("4 graves · 3 caderas pasan de 48 h · 2 faltan en la guardia");
  });
  it("suspendidas o canceladas hoy: un renglón por cirugía, en gris (informa, no apura)", () => {
    const filas = renglonesDeAtencion({ ...NADA, suspendidas: 2, faltan: 1 });
    expect(filas.map((f) => f.clave)).toEqual(["suspendidas", "falta"]);
    const r = resumenAtencion(filas);
    expect(r.cuenta).toBe("3");
    expect(r.rojo).toBe(false);
    expect(lineaDe(r)).toBe("2 cirugías suspendidas o canceladas · 1 falta en la guardia");
  });
  it("ingresos por completar: un renglón, en gris y después de los que esperan cama", () => {
    const filas = renglonesDeAtencion({ ...NADA, porCompletar: 2, esperanMucho: 1, sinAyuno: 1 });
    expect(filas.map((f) => f.clave)).toEqual(["espera", "por-completar", "ayuno"]);
    expect(filas[1]).toMatchObject({ parte: "2 ingresos por completar", rojo: false });
    expect(renglonesDeAtencion({ ...NADA, porCompletar: 1 })[0].parte).toBe(
      "1 ingreso por completar",
    );
  });
  it("lo urgente va primero aunque en la lista esté abajo", () => {
    const r = resumenAtencion(
      renglonesDeAtencion({ ...NADA, sinActualizar: 5, nuevos: 2, fueraMucho: 1 }),
    );
    expect(r.partes[0]).toBe("1 fuera de la unidad más de 4 h");
    expect(r.rojo).toBe(true);
  });
  it("caderas sin pasar la meta: en gris; entrega vencida: en rojo", () => {
    const c = resumenAtencion(renglonesDeAtencion({ ...NADA, caderas: 2 }));
    expect(c).toMatchObject({ rojo: false, partes: ["2 caderas esperan cirugía"] });
    const e = resumenAtencion(renglonesDeAtencion({ ...NADA, entrega: { vencida: true } }));
    expect(e).toMatchObject({ rojo: true, partes: ["entrega de guardia vencida"] });
    expect(lineaDe(e)).toBe("Entrega de guardia vencida");
    const t = resumenAtencion(renglonesDeAtencion({ ...NADA, entrega: { vencida: false } }));
    expect(t.rojo).toBe(false);
  });
  it("médico de base: «· N son tus pacientes» al final, sin pasar de tres partes", () => {
    const filas = renglonesDeAtencion({ ...NADA, graves: 2, caderas: 1, sinAyuno: 1, nuevos: 3 });
    const r = resumenAtencion(filas, 2);
    expect(r.partes).toEqual(["2 graves", "1 cadera espera cirugía", "2 son tus pacientes"]);
    expect(resumenAtencion(filas, 1).partes.at(-1)).toBe("1 es tu paciente");
  });
  it("al azar: cuenta, números y rojo coinciden SIEMPRE con la lista", () => {
    const n = azar(7);
    for (let i = 0; i < 400; i++) {
      const caderas = n(4);
      const e: EntradaAtencion = {
        ...NADA,
        entrega: n(2) === 0 ? { vencida: n(1) === 1 } : null,
        graves: n(3),
        caderas,
        caderasPasadas: Math.min(caderas, n(3)),
        esperanMucho: n(2),
        fueraMucho: n(2),
        faltan: n(2),
        sinAyuno: n(3),
        nuevos: n(4),
        delJefe: n(2),
        sinActualizar: n(5),
      };
      const filas = renglonesDeAtencion(e);
      const r = resumenAtencion(filas);
      comprobarForma(r);
      // Presentes exactamente los que tienen algo.
      expect(filas.some((f) => f.clave === "graves")).toBe(e.graves > 0);
      expect(filas.some((f) => f.clave === "caderas")).toBe(e.caderas > 0);
      expect(filas.some((f) => f.clave === "espera")).toBe(e.esperanMucho > 0);
      expect(filas.some((f) => f.clave === "fuera")).toBe(e.fueraMucho > 0);
      expect(filas.some((f) => f.clave === "ayuno")).toBe(e.sinAyuno > 0);
      expect(filas.some((f) => f.clave === "nuevos")).toBe(e.nuevos + e.delJefe > 0);
      expect(filas.some((f) => f.clave === "sin-actualizar")).toBe(e.sinActualizar > 0);
      expect(filas.some((f) => f.clave === "entrega")).toBe(e.entrega !== null);
      // Cuenta = renglones pintados.
      const pintados =
        (e.entrega ? 1 : 0) +
        (e.graves ? 1 : 0) +
        (e.caderas ? 1 : 0) +
        (e.esperanMucho ? 1 : 0) +
        (e.fueraMucho ? 1 : 0) +
        e.faltan +
        (e.sinAyuno ? 1 : 0) +
        (e.nuevos + e.delJefe ? 1 : 0) +
        (e.sinActualizar ? 1 : 0);
      expect(r.cuenta).toBe(pintados ? String(pintados) : null);
      // Todo renglón rojo pinta de rojo el título, y la línea empieza por lo urgente.
      const rojos = filas.filter((f) => f.rojo);
      expect(r.rojo).toBe(rojos.length > 0);
      if (rojos.length) expect(r.partes[0]).toBe(rojos[0].parte);
      // Cada parte es un renglón de la lista, con su número.
      for (const p of r.partes) expect(filas.map((f) => f.parte)).toContain(p);
      const graves = parteQue(r, /grave/);
      if (graves) expect(numero(graves)).toBe(e.graves);
      const ayuno = parteQue(r, /ayuno/);
      if (ayuno) expect(numero(ayuno)).toBe(e.sinAyuno);
      const sinAct = parteQue(r, /sin actualizar/);
      if (sinAct) expect(numero(sinAct)).toBe(e.sinActualizar);
      const pasadas = parteQue(r, /pasan? de 48 h/);
      if (pasadas) expect(numero(pasadas)).toBe(e.caderasPasadas);
    }
  });
});

// ── Listos para programar ─────────────────────────────────────────────────────

describe("Listos para programar", () => {
  const filas = [
    filaPrueba({
      estancia_id: "a",
      programar: programar({ pendiente_id: "pa" }),
      vigencia_labs: vigencia(2),
    }),
    filaPrueba({
      estancia_id: "b",
      programar: programar({ pendiente_id: "pb" }),
      valoraciones: {
        vpo: {
          valoracion_id: "v",
          resultado: "apto_con_recomendaciones",
          fecha: "2026-11-28",
          riesgo: null,
          nota: "Reservar paquetes",
        },
        vpa: null,
      },
    }),
    filaPrueba({ estancia_id: "c", programar: programar({ pendiente_id: "pc" }) }),
    // No listo: no está adentro, no cuenta.
    filaPrueba({ estancia_id: "d", programar: programar({ condicion: "le_falta" }) }),
  ];
  it("cuenta y números iguales a la lista; rojo por los labs por vencer (el chip de adentro)", () => {
    const listos = listosParaProgramar(filas, ISO);
    const r = resumenListos(listos);
    comprobarForma(r);
    expect(r.cuenta).toBe(String(listos.length));
    expect(r.rojo).toBe(listos.some((l) => l.avisoLabs));
    expect(lineaDe(r)).toBe("1 con laboratorios por vencer · 3 sin fecha · 1 con recomendaciones");
    expect(numero(r.partes[0])).toBe(listos.filter((l) => l.avisoLabs).length);
    expect(numero(r.partes[1])).toBe(listos.length);
    expect(numero(r.partes[2])).toBe(listos.filter((l) => l.recomendaciones.length).length);
  });
  it("sin labs por vencer: gris, «6 sin fecha · 2 con recomendaciones»", () => {
    const listos = listosParaProgramar(filas.slice(1), ISO);
    const r = resumenListos(listos);
    expect(r.rojo).toBe(false);
    expect(r.partes).toEqual(["2 sin fecha", "1 con recomendaciones"]);
  });
  it("vacía y médico de base", () => {
    expect(resumenListos([])).toMatchObject({ vacia: true, partes: ["Nadie espera fecha"] });
    const listos = listosParaProgramar(filas, ISO);
    const mios = new Set(["a", "c", "zz"]);
    const r = resumenListos(
      listos,
      cuantosMios(
        listos.map((l) => l.estanciaId),
        mios,
      ),
    );
    expect(r.partes.at(-1)).toBe("2 son tus pacientes");
    expect(r.partes).toHaveLength(3);
  });
});

// ── Les falta algo ────────────────────────────────────────────────────────────

describe("Les falta algo", () => {
  const filas = [
    // Un solo paso, con una interconsulta impresa hace 14 h sin recabar (rojo).
    filaPrueba({
      estancia_id: "a",
      programar: programar({
        pendiente_id: "pa",
        condicion: "le_falta",
        ahora: { cumple: false, motivos: ["Falta VPO"] },
        le_falta_desde: horasAntes(30),
      }),
      pendientes: [pendiente({ id: "x1", solicitud: solicitud(14) })],
    }),
    // Dos cosas; su solicitud apenas lleva 3 h.
    filaPrueba({
      estancia_id: "b",
      programar: programar({
        pendiente_id: "pb",
        condicion: "le_falta",
        ahora: { cumple: false, motivos: ["Falta VPO", "Faltan laboratorios actualizados"] },
        le_falta_desde: horasAntes(20),
      }),
      pendientes: [pendiente({ id: "x2", solicitud: solicitud(3) })],
    }),
    // Por pedir (sin solicitud) hace mucho: no es «sin recabar».
    filaPrueba({
      estancia_id: "c",
      programar: programar({
        pendiente_id: "pc",
        condicion: "le_falta",
        ahora: { cumple: false, motivos: ["Falta VPA"] },
        le_falta_desde: horasAntes(10),
      }),
      pendientes: [pendiente({ id: "x3", creado_en: horasAntes(90) })],
    }),
    // Listo: va en «Listos», no aquí.
    filaPrueba({ estancia_id: "d", programar: programar({ pendiente_id: "pd" }) }),
  ];
  const porId = new Map(filas.map((f) => [f.estancia_id, f]));
  it("cuenta = renglones; «a un solo paso» y el rojo salen de los renglones de la lista", () => {
    const lista = lesFaltaAlgo(filas, ISO);
    const renglones = renglonesLesFalta(lista, (id) => porId.get(id), ISO);
    expect(renglones).toHaveLength(lista.length);
    expect(renglones.map((r) => [r.pasos, r.atorada])).toEqual([
      [1, true],
      [2, false],
      [1, false],
    ]);
    const r = resumenLesFalta(renglones, 12);
    comprobarForma(r);
    expect(r.cuenta).toBe("3");
    expect(r.rojo).toBe(true);
    expect(lineaDe(r)).toBe("1 sin recabar hace más de 12 h · 2 a un solo paso");
    // Lo que cada renglón dice adentro («Falta: …») tiene tantas cosas como sus pasos.
    lista.forEach((x, i) => expect(x.falta.split(" · ").length).toBe(renglones[i].pasos));
  });
  it("sin nada atorado: gris; sin un paso ni alerta, «N aún no listos»", () => {
    const r = resumenLesFalta([{ pasos: 3, atorada: false, enAlerta: false }], 12);
    expect(r).toMatchObject({ rojo: false, partes: ["1 aún no listo"] });
    const a = resumenLesFalta([{ pasos: 2, atorada: false, enAlerta: true }], 12);
    expect(a.partes).toEqual(["1 pasa del límite"]);
    expect(resumenLesFalta([], 12).partes).toEqual(["A nadie le falta nada"]);
  });
  it("entrega 6: lo que espera decisión de jefatura va primero en la línea", () => {
    const r = resumenLesFalta(
      [
        { pasos: 1, atorada: false, enAlerta: false, pelota: "jefatura" },
        { pasos: 1, atorada: false, enAlerta: false, pelota: "interconsultante" },
      ],
      12,
    );
    expect(r.partes).toEqual(["1 espera decisión de jefatura", "2 a un solo paso"]);
  });
});

// ── Preparar para mañana ──────────────────────────────────────────────────────

describe("Preparar para mañana", () => {
  const c = (aplican: number, hechas: number, ayunoIndicado: boolean): CirugiaDeManana => ({
    aplican,
    hechas,
    ayunoIndicado,
  });
  const cirugias = [c(3, 3, true), c(3, 1, false), c(4, 3, true), c(3, 2, true), c(3, 3, true)];
  it("antes del corte: gris, «5 se operan mañana · 1 sin ayuno indicado»", () => {
    const r = resumenManana(cirugias, false);
    comprobarForma(r);
    expect(r.rojo).toBe(false);
    expect(lineaDe(r)).toBe(
      "5 se operan mañana · 1 sin ayuno indicado · 2 con preparación incompleta",
    );
    expect(cirugias.filter((x) => mananaEnRojo(x, false))).toHaveLength(0);
  });
  it("pasado el corte: rojo, lo que falta primero y cuadra con las tarjetas en rojo", () => {
    const r = resumenManana(cirugias, true);
    expect(r.rojo).toBe(true);
    expect(r.partes[0]).toBe("1 sin ayuno indicado");
    const enRojo = cirugias.filter((x) => mananaEnRojo(x, true)).length;
    const rojas = r.partes.filter((p) => /sin ayuno|incompleta/.test(p));
    expect(rojas.reduce((s, p) => s + numero(p), 0)).toBe(enRojo);
    expect(r.cuenta).toBe(String(cirugias.length));
  });
  it("completa: aun pasado el corte no se pone roja", () => {
    expect(resumenManana([c(3, 3, true)], true).rojo).toBe(false);
    expect(resumenManana([], true)).toMatchObject({ vacia: true, rojo: false });
  });
  it("la hora de corte (18:00 de fábrica) es la de la lectura en la zona del servicio", () => {
    // AHORA = 12:00 en Mérida.
    expect(pasoElCorte(ISO)).toBe(false);
    expect(pasoElCorte("2026-11-30T00:30:00Z")).toBe(true); // 18:30
    expect(pasoElCorte("2026-11-29T23:59:00Z")).toBe(false); // 17:59
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-30T03:00:00Z"));
    expect(pasoElCorte(ISO)).toBe(false);
  });
  it("al azar: los números rojos suman las tarjetas en rojo", () => {
    const n = azar(11);
    for (let i = 0; i < 300; i++) {
      const lista = Array.from({ length: n(6) }, () => {
        const aplican = 3 + n(1);
        return c(aplican, n(aplican), n(2) > 0);
      });
      const corte = n(1) === 1;
      const r = resumenManana(lista, corte);
      comprobarForma(r);
      const enRojo = lista.filter((x) => mananaEnRojo(x, corte)).length;
      expect(r.rojo).toBe(enRojo > 0);
      if (!lista.length) continue;
      const total = parteQue(r, /se opera/);
      if (total) expect(numero(total)).toBe(lista.length);
      if (r.rojo)
        expect(
          r.partes.filter((p) => /sin ayuno|incompleta/.test(p)).reduce((s, p) => s + numero(p), 0),
        ).toBe(enRojo);
    }
  });
});

// ── Programados ───────────────────────────────────────────────────────────────

describe("Programados", () => {
  const cx = (fecha: string) => ({
    id: `cx-${fecha}`,
    estado: "programada" as const,
    entrada_quirofano: null,
    salida_quirofano: null,
    sangrado_ml: null,
    procedimiento: "RAFI de fémur",
    fecha_programada: fecha,
    salida: null,
  });
  const recomendacion = {
    vpo: {
      valoracion_id: "v",
      resultado: "apto_con_recomendaciones" as const,
      fecha: "2026-11-28",
      riesgo: null,
      nota: "Ayuno de 8 h",
    },
    vpa: null,
  };
  const filas = [
    filaPrueba({
      estancia_id: "1",
      cirugia: cx("2026-11-29"),
      vigencia_labs: vigencia(-1, ["hb"]),
    }),
    filaPrueba({ estancia_id: "2", cirugia: cx("2026-11-29"), valoraciones: recomendacion }),
    filaPrueba({
      estancia_id: "3",
      cirugia: cx("2026-11-30"),
      vigencia_labs: vigencia(-2, ["tp"]),
    }),
    filaPrueba({ estancia_id: "4", cirugia: cx("2026-11-30") }),
    filaPrueba({ estancia_id: "5", cirugia: cx("2026-11-30"), valoraciones: recomendacion }),
    // Pasado mañana con labs vencidos: aún no es rojo (solo hoy y mañana).
    filaPrueba({
      estancia_id: "6",
      cirugia: cx("2026-12-01"),
      vigencia_labs: vigencia(-1, ["hb"]),
    }),
  ];
  it("«2 con laboratorios vencidos · 2 hoy · 3 mañana»: todo sale de los días de adentro", () => {
    const p = programadosPorDia(filas, ISO);
    const r = resumenProgramados(p.dias);
    comprobarForma(r);
    expect(r.cuenta).toBe(String(p.total));
    expect(r.rojo).toBe(true);
    expect(r.partes).toEqual(["2 con laboratorios vencidos", "2 hoy", "3 mañana"]);
    const enRojoAdentro = p.dias.flatMap((d) =>
      d.pacientes.filter((x) => programadoEnRojo(d.enDias, x)),
    ).length;
    expect(numero(r.partes[0])).toBe(enRojoAdentro);
    expect(numero(r.partes[1])).toBe(p.dias.find((d) => d.enDias === 0)!.pacientes.length);
    expect(numero(r.partes[2])).toBe(p.dias.find((d) => d.enDias === 1)!.pacientes.length);
  });
  it("sin vencidos: gris, con recomendaciones si caben", () => {
    const p = programadosPorDia([filas[1], filas[3], filas[4]], ISO);
    expect(resumenProgramados(p.dias)).toMatchObject({
      rojo: false,
      partes: ["1 hoy", "2 mañana", "2 con recomendaciones"],
    });
    expect(resumenProgramados([]).partes).toEqual(["Sin programados"]);
  });
});

// ── Salidas ───────────────────────────────────────────────────────────────────

describe("Salidas", () => {
  const det = (d: number | null) => ({ dias_cama_perdidos: d });
  it("«2 por egresar hoy · 1 alta detenida · 3 prealtas»", () => {
    const r = resumenSalidas({ porEgresar: 2, altasDetenidas: [det(0.5)], prealtas: 3 });
    comprobarForma(r);
    expect(r).toMatchObject({
      cuenta: "6",
      rojo: false,
      partes: ["2 por egresar hoy", "1 alta detenida", "3 prealtas"],
    });
  });
  it("rojo con un alta detenida de más de un día, y la línea empieza por ella", () => {
    const detenidas = [det(2.4), det(0.3)];
    const r = resumenSalidas({ porEgresar: 2, altasDetenidas: detenidas, prealtas: 0 });
    expect(r.rojo).toBe(true);
    expect(lineaDe(r)).toBe(
      "1 alta detenida hace 2 días · 2 por egresar hoy · 1 alta detenida más",
    );
    expect(detenidas.filter(altaDetenidaEnRojo)).toHaveLength(1);
    const dos = resumenSalidas({ porEgresar: 0, altasDetenidas: [det(3), det(1.5)], prealtas: 0 });
    expect(dos.partes).toEqual(["2 altas detenidas hace más de un día"]);
    expect(resumenSalidas({ porEgresar: 0, altasDetenidas: [det(1)], prealtas: 0 }).rojo).toBe(
      false,
    );
  });
  it("vacía", () => {
    expect(resumenSalidas({ porEgresar: 0, altasDetenidas: [], prealtas: 0 })).toMatchObject({
      vacia: true,
      partes: ["Sin salidas por ahora"],
    });
  });
});

// ── Pendientes del piso ───────────────────────────────────────────────────────

describe("Pendientes del piso", () => {
  const conTiempo = (tipo: PendienteAbierto["tipo"], horas: number | null) => ({
    tipo,
    tiempo: tiempoDe({ tipo, solicitud: horas === null ? null : solicitud(horas) }),
  });
  const grupos = [
    {
      grupo: "laboratorios",
      conteo: 3,
      pacientes: [
        conTiempo("labs_prequirurgicos", null),
        conTiempo("labs_prequirurgicos", 5),
        conTiempo("actualizar_labs", 30),
      ],
    },
    { grupo: "otro", conteo: 2, pacientes: [conTiempo("otro", null), conTiempo("otro", null)] },
  ];
  it("cuenta = suma de los tipos que se ven; por pedir, por recabar y antigüedad EN GRIS", () => {
    const r = resumenPendientes(grupos, { enAlerta: 6, umbralHoras: 72 });
    comprobarForma(r);
    expect(r.cuenta).toBe("5");
    expect(r.rojo).toBe(false);
    expect(lineaDe(r)).toBe("1 por pedir · 2 por recabar · 6 pasan de 72 h");
  });
  it("no se pone rojo por antigüedad, solo por un tipo urgente que nadie ha pedido", () => {
    expect(resumenPendientes(grupos, { enAlerta: 40, umbralHoras: 72 }).rojo).toBe(false);
    const conSangre = [
      ...grupos,
      {
        grupo: "sangre",
        conteo: 2,
        pacientes: [conTiempo("transfundir", null), conTiempo("transfundir", 2)],
      },
    ];
    const r = resumenPendientes(conSangre, null);
    expect(r.rojo).toBe(true);
    expect(r.partes[0]).toBe("1 transfusión sin pedir");
    // Lo mismo que el mosaico de adentro marca en rojo.
    expect(conSangre.flatMap((g) => g.pacientes).filter(esUrgenteSinPedir)).toHaveLength(1);
    // Ya pedida (en «recabar»): sin rojo.
    expect(
      resumenPendientes([{ conteo: 1, pacientes: [conTiempo("transfundir", 1)] }], null).rojo,
    ).toBe(false);
  });
  it("sin tiempos (sin solicitudes): «N abiertos»; vacía", () => {
    expect(resumenPendientes([grupos[1]], null).partes).toEqual(["2 abiertos"]);
    expect(resumenPendientes([], null)).toMatchObject({
      vacia: true,
      partes: ["Sin pendientes abiertos"],
    });
  });
});

// ── Cómo va la guardia ────────────────────────────────────────────────────────

describe("Cómo va la guardia", () => {
  it("el total es realizadas más por operar; las suspendidas no entran (1312)", () => {
    // El caso del 23 dic: una hecha que no estaba programada para ese día.
    const c = { programadas: 0, realizadas: 1, suspendidas: 2, por_operar: 0 };
    expect(totalDeCirugias(c)).toBe(1);
    const cirugias = { total: totalDeCirugias(c), realizadas: 1, porOperar: 0 };
    expect(resumenGuardia({ letra: "B", ingresos: 0, cirugias, noSeEntrego: null }).partes).toEqual(
      ["sin ingresos", "1 de 1 cirugía realizada"],
    );
  });
  it("«sin cama» es lo que dice la base; sin el dato, como antes", () => {
    const i = { cama: null, cama_ajena: false, egresado: false };
    expect(ingresoSinCama({ ...i, sin_cama: false })).toBe(false); // fuera de la unidad
    expect(ingresoSinCama({ ...i, sin_cama: true })).toBe(true);
    expect(ingresoSinCama(i)).toBe(true);
    expect(ingresoSinCama({ ...i, cama: "301" })).toBe(false);
  });
  const g = {
    letra: "B",
    ingresos: 3,
    cirugias: { total: 5, realizadas: 2, porOperar: 3 },
    noSeEntrego: null,
  };
  it("la cuenta es la letra; ingresos y cirugías como adentro", () => {
    const r = resumenGuardia(g);
    comprobarForma(r);
    expect(r).toMatchObject({
      cuenta: "B",
      rojo: false,
      partes: ["3 ingresos", "2 de 5 cirugías realizadas", "3 por operar"],
    });
    expect(
      resumenGuardia({
        ...g,
        letra: null,
        ingresos: 0,
        cirugias: { total: 0, realizadas: 0, porOperar: 0 },
      }).partes,
    ).toEqual(["sin ingresos", "sin cirugías hoy"]);
  });
  it("los egresos de la guardia (0969) entran después de las cirugías; sin egresos, nada", () => {
    const sinCirugias = { total: 0, realizadas: 0, porOperar: 0 };
    expect(resumenGuardia({ ...g, cirugias: sinCirugias, egresos: 1 }).partes).toEqual([
      "3 ingresos",
      "sin cirugías hoy",
      "1 egreso",
    ]);
    expect(resumenGuardia({ ...g, egresos: 0 }).partes).toEqual(resumenGuardia(g).partes);
  });
  it("con la línea del pase (jefe, p2): sus cifras, las mismas que la línea de adentro", () => {
    const lectura = { vistos_servicio: 3, agregados_servicio: 2 };
    const pacientes = [{}, {}, {}, {}];
    const c = cifrasPaseGuardia(lectura, pacientes);
    const r = resumenGuardia({ ...g, pase: c });
    comprobarForma(r);
    expect(r.partes).toEqual(["3 ingresos", "2 de 5 cirugías realizadas", "pase 3 de 4 vistos"]);
    expect(resumenGuardia({ ...g, pase: null }).partes).toEqual(resumenGuardia(g).partes);
  });
  it("rojo si la entrega no se hizo (solo quien la puede ver)", () => {
    const r = resumenGuardia({ ...g, noSeEntrego: { guardia: "A" } });
    expect(r.rojo).toBe(true);
    expect(lineaDe(r)).toBe("No se entregó la guardia A · 3 ingresos · 2 de 5 cirugías realizadas");
  });
  it("la guardia pasada sin entregar (0581): rojo para todos; sin «hoy» y cabe el pase", () => {
    const r = resumenGuardia({ ...g, sinEntregar: { guardia: "A" } });
    expect(r.rojo).toBe(true);
    expect(r.partes[0]).toBe("no se ha entregado la guardia A");
    const sinCx = resumenGuardia({
      ...g,
      cirugias: { total: 0, realizadas: 0, porOperar: 0 },
      sinEntregar: { guardia: null },
      pase: { vistos: 1, total: 4 },
    });
    expect(lineaDe(sinCx)).toBe("No se ha entregado la guardia · 3 ingresos · pase 1 de 4 vistos");
  });
});

describe("cuántos son míos", () => {
  it("por estancia, sin repetir; sin conjunto, cero", () => {
    expect(cuantosMios(["a", "a", "b", null, "c"], new Set(["a", "c"]))).toBe(2);
    expect(cuantosMios(["a"], null)).toBe(0);
  });
});
