import { describe, expect, it } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { CensoCrudo, FilaCenso } from "@/lib/dominio/censo";
import { AHORA, filaPrueba, horasAntes } from "@/lib/dominio/censo/fixtura.test-util";
import { leerCensoDelDia, type CensoDelDia } from "./lectura";
import { leerPasePorPaciente } from "@/lib/datos/piso";
import { leerPorPaciente } from "./leer-renglones";
import {
  bastanRenglones,
  conRenglones,
  juntarCenso,
  MAXIMO_RENGLONES,
  SIN_SUELTOS,
  VIGENCIA_PAGINA_MS,
  yaLeidos,
  type RenglonesDelCenso,
} from "./renglones";

const id = (n: number) => `0b0e0a0c-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** El censo del servicio, de mentira: los renglones, lo que cuenta la base y el número de su último guardado. */
function base(cuantos: number) {
  const filas = new Map<string, FilaCenso>();
  const meter = (n: number) =>
    filas.set(
      id(n),
      filaPrueba({
        estancia_id: id(n),
        cama: n % 5 ? String(100 + n) : null,
        ingreso_en: horasAntes(n),
        paciente: { ...filaPrueba().paciente, id: id(n), nombre: `Paciente ${n}` },
      }),
    );
  for (let n = 1; n <= cuantos; n++) meter(n);
  const b = {
    filas,
    meter,
    tx: 10,
    desde: "2026-11-29T13:00:00Z",
    avisos: [] as unknown[],
    falla: "",
    pendientes: () => [...filas.values()].flatMap((f) => f.pendientes.map((x) => x.id)),
    cursor: () => `${"a".repeat(16)}.${b.tx + 1}:${b.tx + 1}:`,
    /** El orden de la base: cama (sin cama, al final), ingreso e id. */
    orden: () =>
      [...filas.values()]
        .sort(
          (x, y) =>
            (x.cama ?? "~").localeCompare(y.cama ?? "~") ||
            x.ingreso_en.localeCompare(y.ingreso_en) ||
            x.estancia_id.localeCompare(y.estancia_id),
        )
        .map((f) => f.estancia_id),
    crudo(lista?: string[]): CensoCrudo {
      const orden = b.orden();
      const todos = orden.map((e) => filas.get(e)!);
      const camas = Map.groupBy(
        todos.filter((f) => f.cama),
        (f) => f.cama!,
      );
      return {
        fecha_bitacora: "2026-11-29",
        desde: b.desde,
        hasta: "2026-11-30T13:00:00Z",
        generado_en: new Date(AHORA.getTime() + b.tx).toISOString(),
        servicio: { id: "s", nombre: "Ortopedia de prueba" },
        config: { glucosa_no_operable: 180 },
        ocupacion: {
          estancias_activas: todos.length,
          en_cama_ajena: 0,
          camas_censables: 30,
          porcentaje: 10,
        },
        camas_por_aclarar: Object.fromEntries(
          [...camas.values()].flatMap((g) =>
            g.length > 1 ? [[g[0].estancia_id, g.slice(1).map((f) => f.estancia_id)]] : [],
          ),
        ),
        contadores_base: { ingresos: b.tx % 7, egresos: b.tx % 3, cirugias_realizadas: 1 },
        pacientes: lista ? todos.filter((f) => lista.includes(f.estancia_id)) : todos,
        egresos_del_dia: [],
        cirugias_dia_previo: orden.slice(0, 2).map((e) => ({
          cirugia_id: `c-${e}`,
          estancia_id: e,
          sangrado_ml: 900,
          mayor: true,
          entrada_quirofano: horasAntes(20),
          salida_quirofano: horasAntes(18),
        })) as never,
      };
    },
  };
  /** Cuántas veces se guardó algo, al ver por primera vez ese renglón. */
  const veces = new WeakMap<FilaCenso, number>();
  let guardados = 0;
  const vez = (e: string) => {
    const f = filas.get(e)!;
    if (!veces.has(f)) veces.set(f, ++guardados);
    return veces.get(f)!;
  };
  /** Lo que se lee aparte: cada función con algo de cada paciente, que cambia con cada guardado suyo. */
  const aparte = (nombre: string): unknown => {
    const ids = b.orden();
    const unos = ids.filter((e) => vez(e) % 3 === 0);
    const por = { id: id(900), nombre: "Dra. Prueba" };
    switch (nombre) {
      case "prioritarios":
        return { generado_en: "", activos: [], avisos: b.avisos, historial: [] };
      case "orden_del_censo":
        return ids;
      case "altas_iniciadas_vigentes":
        return unos.map((e) => ({ alta_id: e, estancia_id: e, fecha: "2026-12-01", dias: 2, por }));
      case "demoras_de_alta":
        return ids.map((e) => ({ estancia_id: e, motivo: `Prueba ${vez(e)}`, por }));
      case "antecedentes_sin_contestar":
        return Object.fromEntries(unos.map((e) => [e, ["cronicas", "anticoagulante"]]));
      case "ingresos_por_completar":
        return {
          por_completar: unos.map((e) => ({ estancia_id: e, faltan: ["lado", "tratante"] })),
        };
      case "donadores_de_pacientes":
        return unos.map((e) => ({ estancia_id: e, llegaron: 1, pedidos: 2, abiertos: {} }));
      case "hilos_de_valoracion":
        return {
          recomendaciones: unos.map((e) => ({
            estancia_id: e,
            tipo: "vpo",
            quien: "Cardiología",
            texto: `Prueba ${vez(e)}`,
            vuelta_id: e,
          })),
        };
      case "asignaciones_de_pendientes":
        return b.pendientes().map((x) => ({ pendiente_id: x, asignada_a: por, asignada_por: por }));
      case "solicitudes_de_pendientes":
        return b.pendientes().map((x) => ({
          pendiente_id: x,
          modo: "regresada",
          formato_emitido_id: x,
          formato: "laboratorio",
          desde: horasAntes(1),
        }));
      case "novedades_del_pase":
        return Object.fromEntries(unos.map((e) => [e, vez(e)]));
    }
    return [];
  };
  const PIEZAS = {
    asignaciones: "asignaciones_de_pendientes",
    prioritarios: "prioritarios",
    solicitudes: "solicitudes_de_pendientes",
    hilos: "hilos_de_valoracion",
    altas: "altas_iniciadas_vigentes",
    demoras: "demoras_de_alta",
    por_completar: "ingresos_por_completar",
    sin_contestar: "antecedentes_sin_contestar",
    donadores: "donadores_de_pacientes",
    orden: "orden_del_censo",
  };
  const pedidas: string[] = [];
  const cliente = {
    schema: () => ({
      rpc: async (nombre: string, args: { p_estancias?: string[] } = {}) => {
        pedidas.push(nombre);
        if (nombre === "censo_del_dia")
          return { data: structuredClone(b.crudo(args.p_estancias)), error: null };
        if (nombre === b.falla) return { data: null, error: { code: "42501", message: "Prueba" } };
        const data =
          nombre === "piezas_del_censo"
            ? Object.fromEntries(Object.entries(PIEZAS).map(([k, f]) => [k, aparte(f)]))
            : aparte(nombre);
        return { data: structuredClone(data), error: null };
      },
    }),
  } as unknown as ClienteSupabase;
  return Object.assign(b, {
    cliente,
    pedidas,
    completo: () => leerCensoDelDia(cliente, AHORA),
    /** Como llega al navegador. */
    async solo(...lista: string[]) {
      const r = await leerPorPaciente(cliente, lista, async () => null, AHORA);
      return r && (JSON.parse(JSON.stringify(r.renglones)) as RenglonesDelCenso);
    },
  });
}

/** Sin la hora a la que se leyó cada uno. */
const sinHora = (c: CensoDelDia | null) =>
  c && {
    ...c,
    pacientes: c.pacientes.map((p) => {
      const q = { ...p };
      delete q.leidoEn;
      return q;
    }),
  };

/** Azar que se repite igual en cada corrida. */
function dado(semilla: number) {
  let s = semilla;
  return (n: number) => {
    s = (s * 48271) % 2147483647;
    return s % n;
  };
}

const CAMBIOS: ((f: FilaCenso, n: number) => Partial<FilaCenso>)[] = [
  (_, n) => ({ cama: n % 6 ? String(100 + (n % 25)) : null }),
  (f) => ({ grave: !f.grave, grave_motivo: f.grave ? null : "Prueba" }),
  (_, n) => ({
    estado: (["en_protocolo", "listo_para_programar", "listo_para_alta"] as const)[n % 3] as never,
    estado_motivo: n % 2 ? "A mano" : null,
  }),
  (_, n) => ({ estado: "prealta" as never, prealta_hasta: horasAntes((n % 9) - 4) }),
  (f, n) => ({
    labs: { ...f.labs, hb: { valor: 6 + (n % 9), tomado_en: horasAntes(n % 30) } as never },
  }),
  (f, n) => ({
    pendientes: [
      ...f.pendientes.slice(-2),
      { id: id(5_000 + n), tipo: "otro", descripcion: `Pendiente ${n}`, creado_en: horasAntes(1) },
    ] as never,
  }),
  (f, n) => ({ paciente: { ...f.paciente, nombre: `Otro nombre ${n}` } }),
  (_, n) => ({ dias_estancia: n % 20 }),
];

describe("el censo por partes", () => {
  it("500 cambios al azar, sin que corra el reloj: lo juntado es igual a la lectura completa", async () => {
    const b = base(20);
    const azar = dado(7);
    let pagina = await b.completo();
    let cursor = b.cursor();
    let sueltos = SIN_SUELTOS;
    /** Una página que empezó a leerse y llega después. */
    let enCamino: { pagina: CensoDelDia; cursor: string } | null = null;
    let porPartes = 0;
    let enteras = 0;
    for (let i = 0; i < 500; i++) {
      const suyos = [...b.filas.keys()];
      const estos = new Set(Array.from({ length: 1 + azar(3) }, () => suyos[azar(suyos.length)]));
      const que = azar(40);
      b.tx += 1;
      if (que === 0) b.filas.delete([...estos][0]);
      else if (que === 1) b.meter(100 + i);
      else
        for (const e of estos) {
          const f = b.filas.get(e)!;
          b.filas.set(e, { ...f, ...CAMBIOS[azar(CAMBIOS.length)](f, azar(1_000)) });
        }
      const leidos = await b.solo(...estos);
      const con = conRenglones(sueltos, leidos!, b.cursor());
      if (que <= 1) {
        // Entró o salió alguien: no cuadra, y la página se lee entera.
        expect(juntarCenso(pagina, cursor, con)).toBeNull();
        pagina = await b.completo();
        cursor = b.cursor();
        enteras += 1;
      } else {
        sueltos = con;
        porPartes += 1;
      }
      const ahora = await b.completo();
      expect(sinHora(juntarCenso(pagina, cursor, sueltos))).toEqual(sinHora(ahora));
      // Una lectura de la página que empezó antes de lo ya leído suelto no lo pisa al llegar.
      if (enCamino && que > 1 && enCamino.pagina.pacientes.length === ahora.pacientes.length) {
        ({ pagina, cursor } = enCamino);
        expect(sinHora(juntarCenso(pagina, cursor, sueltos))).toEqual(sinHora(ahora));
      }
      enCamino = que > 1 && azar(9) === 0 ? { pagina: ahora, cursor: b.cursor() } : null;
    }
    expect(porPartes).toBeGreaterThan(400);
    expect(enteras).toBeGreaterThan(5);
  });

  it("lo que la página ya trae no se pinta con lo suelto, y el renglón dice cuándo se leyó", async () => {
    const b = base(3);
    const pagina = await b.completo();
    const cursor = b.cursor();
    b.tx += 1;
    b.filas.set(id(1), { ...b.filas.get(id(1))!, grave: true });
    const leidos = (await b.solo(id(1)))!;
    const s = conRenglones(SIN_SUELTOS, leidos, b.cursor());
    const junto = juntarCenso(pagina, cursor, s)!;
    expect(junto.graves).toEqual([id(1)]);
    expect(junto.contadores.graves).toBe(1);
    const de = (c: CensoDelDia, n: number) => c.pacientes.find((p) => p.estancia_id === id(n))!;
    expect(de(junto, 1).leidoEn).toBe(leidos.servicio.generadoEn);
    expect(de(junto, 2).leidoEn).toBeUndefined();
    const hasta = (tx: string, cursor: string | null = null) => ({ tx: [tx], cursor });
    expect(yaLeidos(s, new Set([id(1)]), hasta("11", b.cursor()))).toBe(true);
    expect(yaLeidos(s, new Set([id(1)]), hasta("12"))).toBe(false);
    expect(yaLeidos(s, new Set([id(1), id(2)]), hasta("11"))).toBe(false);
    const nueva = await b.completo();
    expect(juntarCenso(nueva, b.cursor(), s)).toBe(nueva);
    expect(juntarCenso(pagina, cursor, SIN_SUELTOS)).toBe(pagina);
  });

  it("200 respuestas en desorden: una vieja que llega tarde no regresa nada", async () => {
    const b = base(12);
    const azar = dado(11);
    const pagina = await b.completo();
    const cursor = b.cursor();
    let sueltos = SIN_SUELTOS;
    const tarde: { r: RenglonesDelCenso; cursor: string }[] = [];
    for (let i = 0; i < 200; i++) {
      const e = id(1 + azar(12));
      b.tx += 1;
      const f = b.filas.get(e)!;
      b.filas.set(e, { ...f, ...CAMBIOS[azar(CAMBIOS.length)](f, azar(1_000)) });
      const llego = { r: (await b.solo(e))!, cursor: b.cursor() };
      sueltos = conRenglones(sueltos, llego.r, llego.cursor);
      const ahora = sinHora(await b.completo());
      expect(sinHora(juntarCenso(pagina, cursor, sueltos))).toEqual(ahora);
      if (azar(3) === 0) tarde.push(llego);
      if (tarde.length && azar(4) === 0) {
        const vieja = tarde.splice(azar(tarde.length), 1)[0];
        sueltos = conRenglones(sueltos, vieja.r, vieja.cursor);
        expect(sinHora(juntarCenso(pagina, cursor, sueltos))).toEqual(ahora);
      }
    }
  });

  it("si no se sabe cuál se leyó después, vale la página: se apagó el registro o se reinició", async () => {
    const b = base(3);
    b.tx += 1;
    const s = conRenglones(SIN_SUELTOS, (await b.solo(id(1)))!, b.cursor());
    b.filas.set(id(1), { ...b.filas.get(id(1))!, grave: true });
    const nueva = await b.completo();
    expect(juntarCenso(nueva, null, s)).toBe(nueva);
    expect(bastanRenglones(nueva, null, new Set([id(1)]), 0)).toBe(false);
    const otro = `${"f".repeat(16)}.${b.cursor().split(".")[1]}`;
    expect(juntarCenso(nueva, otro, s)).toBeNull();
    // Ya con la libreta nueva, un renglón de la anterior no cuenta.
    const s2 = conRenglones(s, (await b.solo(id(2)))!, otro.replace(/:\d+:/, ":99:"));
    expect(sinHora(juntarCenso(nueva, otro, s2))).toEqual(sinHora(nueva));
  });

  it("empezó otro día de la bitácora: se lee todo", async () => {
    const b = base(3);
    const pagina = await b.completo();
    const cursor = b.cursor();
    b.tx += 1;
    b.desde = "2026-11-30T13:00:00Z";
    const s = conRenglones(SIN_SUELTOS, (await b.solo(id(1)))!, b.cursor());
    expect(juntarCenso(pagina, cursor, s)).toBeNull();
  });

  it("no se lee por renglón si son muchos, si alguien no estaba o si la página ya es vieja", async () => {
    const b = base(20);
    const pagina = await b.completo();
    const cursor = b.cursor();
    const unos = (...n: number[]) => new Set(n.map(id));
    expect(bastanRenglones(pagina, cursor, unos(1, 2), 0)).toBe(true);
    expect(bastanRenglones(pagina, cursor, unos(1, 99), 0)).toBe(false);
    expect(bastanRenglones(pagina, cursor, unos(1), VIGENCIA_PAGINA_MS + 1)).toBe(false);
    const muchos = Array.from({ length: MAXIMO_RENGLONES + 1 }, (_, i) => i + 1);
    expect(bastanRenglones(pagina, cursor, unos(...muchos), 0)).toBe(false);
  });

  it("con un aviso del jefe por enseñar se lee la página, que es quien lo trae", async () => {
    const b = base(3);
    expect(await b.solo(id(1))).not.toBeNull();
    b.avisos = [{ prioridad_id: "p", clase: "nuevo", ronda: 1, claves: [] }];
    expect(await b.solo(id(1))).toBeNull();
  });

  it("el servidor no lee una lista que no vale", async () => {
    const b = base(3);
    for (const lista of [null, [], ["no-es-un-id"], [7], Array(MAXIMO_RENGLONES + 1).fill(id(1))])
      expect(await leerPorPaciente(b.cliente, lista, async () => null)).toBeNull();
    expect(b.pedidas).toEqual([]);
  });

  it("lo de varias funciones llega en una consulta, y si falla se lee la página", async () => {
    const b = base(3);
    await b.solo(id(1));
    expect(b.pedidas.sort()).toEqual(["censo_del_dia", "piezas_del_censo"]);
    b.falla = "piezas_del_censo";
    await expect(b.solo(id(1))).rejects.toThrow();
  });

  it("en el pase, lo nuevo desde el último pase se lee solo de quien cambió y va en su renglón", async () => {
    const b = base(6);
    const r = (await leerPasePorPaciente(b.cliente, [id(1), id(2)]))!;
    // En la de mentira tiene algo nuevo uno de cada tres.
    expect(r.renglones.pacientes.map((p) => [p.estancia_id, p.novedades])).toEqual([
      [id(1), 0],
      [id(2), 3],
    ]);
    expect(r.resto).not.toHaveProperty("novedades");
    b.falla = "novedades_del_pase";
    await expect(leerPasePorPaciente(b.cliente, [id(1)])).rejects.toThrow();
  });
});
