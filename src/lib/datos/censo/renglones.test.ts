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
  prioritariosSueltos,
  quedanALaVista,
  SIN_SUELTOS,
  VIGENCIA_PAGINA_MS,
  yaLeidos,
  type RenglonesDelCenso,
  type Sueltos,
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
    /** Lo que avanzó la hora sin que nadie guarde. */
    minutos: 0,
    /** Cuál guardia cubre: cambia a quién le tocan los prioritarios del jefe, sin que cambie ningún paciente. */
    guardia: 0,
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
        return {
          generado_en: new Date(
            Date.parse(b.desde) + (b.tx + b.minutos * 60) * 1_000,
          ).toISOString(),
          activos: ids.flatMap((e) =>
            filas.get(e)!.pendientes.map((x, i) => ({
              id: x.id,
              pendiente_id: x.id,
              estancia_id: e,
              tipo: x.tipo,
              marcada_en: horasAntes(2),
              ronda: 1,
              puedo_actuar: (b.guardia + i) % 2 === 0,
              lo_tiene: b.guardia % 3 ? { ...por, desde: horasAntes(1) } : null,
            })),
          ),
          avisos: b.avisos,
        };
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
          modo: Number.parseInt(x.slice(-1), 16) % 2 ? "regresada" : "impresa",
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
  /** Con qué lista se pidió lo que la acepta; undefined es «todos». */
  const listas: (string[] | undefined)[] = [];
  const cliente = {
    schema: () => ({
      rpc: async (nombre: string, args: { p_estancias?: string[] } = {}) => {
        pedidas.push(nombre);
        if (["censo_del_dia", "piezas_del_censo", "novedades_del_pase"].includes(nombre))
          listas.push(args.p_estancias);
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
    listas,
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
  // 500 cambios en cinco tandas: cada una exige lo suyo, así que no importa cuáles corran ni en qué orden.
  it.each([7, 11, 13, 17, 19])(
    "100 cambios al azar (semilla %i), sin que corra el reloj: lo juntado es igual a la lectura completa, también con quien entra, sale o regresa",
    async (semilla) => {
      const b = base(20);
      const azar = dado(semilla);
      let pagina = await b.completo();
      let cursor = b.cursor();
      let sueltos = SIN_SUELTOS;
      /** Una página que empezó a leerse y llega después. */
      let enCamino: { pagina: CensoDelDia; cursor: string } | null = null;
      /** Los que salieron: pueden regresar, ya con otros datos. */
      const fuera = new Map<string, FilaCenso>();
      const veces = { cambia: 0, entra: 0, sale: 0, regresa: 0, guardia: 0, llegaTarde: 0 };
      for (let i = 0; i < 100; i++) {
        const suyos = [...b.filas.keys()];
        const estos = new Set(Array.from({ length: 1 + azar(3) }, () => suyos[azar(suyos.length)]));
        const que = azar(20);
        const cambiar = (e: string, f: FilaCenso) =>
          b.filas.set(e, { ...f, ...CAMBIOS[azar(CAMBIOS.length)](f, azar(1_000)) });
        const sale = (e: string) => {
          fuera.set(e, b.filas.get(e)!);
          b.filas.delete(e);
          veces.sale += 1;
        };
        b.tx += 1;
        if (que === 0) sale([...estos][0]);
        else if (que === 1 || que === 2) {
          // Entra uno y, a veces, a la vez sale otro.
          b.meter(100 + i);
          veces.entra += 1;
          if (que === 2) sale([...estos][0]);
          estos.add(id(100 + i));
        } else if ((que === 3 || que === 5) && fuera.size) {
          const [e, f] = [...fuera][azar(fuera.size)];
          fuera.delete(e);
          cambiar(e, f);
          estos.clear();
          estos.add(e);
          veces.regresa += 1;
        } else if (que === 4) {
          b.guardia += 1;
          estos.clear();
          veces.guardia += 1;
        } else {
          for (const e of estos) cambiar(e, b.filas.get(e)!);
          veces.cambia += 1;
        }
        sueltos = conRenglones(sueltos, (await b.solo(...estos))!, b.cursor(), estos);
        const ahora = await b.completo();
        expect(sinHora(juntarCenso(pagina, cursor, sueltos))).toEqual(sinHora(ahora));
        // Una lectura de la página que empezó antes de lo ya leído suelto no lo pisa al llegar.
        if (enCamino) {
          ({ pagina, cursor } = enCamino);
          expect(sinHora(juntarCenso(pagina, cursor, sueltos))).toEqual(sinHora(ahora));
          veces.llegaTarde += 1;
        }
        enCamino = azar(9) === 0 ? { pagina: ahora, cursor: b.cursor() } : null;
      }
      // En las cinco, más de diez de cada uno.
      for (const [que, n] of Object.entries(veces)) expect(n, que).toBeGreaterThanOrEqual(3);
    },
  );

  /** Lo que se ve tras leer a `pedidos`, con lo que ya se tenía. */
  const leer = async (b: ReturnType<typeof base>, s: Sueltos, ...pedidos: string[]) =>
    conRenglones(s, (await b.solo(...pedidos))!, b.cursor(), pedidos);
  const quienes = (c: CensoDelDia | null) => c && c.pacientes.map((p) => p.estancia_id).sort();

  it("quien regresó no se ve con lo de antes de irse", async () => {
    const b = base(3);
    const pagina = await b.completo();
    const cursor = b.cursor();
    const antes = b.filas.get(id(1))!;
    b.tx += 1;
    b.filas.set(id(1), { ...antes, grave: true });
    let s = await leer(b, SIN_SUELTOS, id(1));
    const viejo = { r: (await b.solo(id(1)))!, cursor: b.cursor() };
    b.tx += 1;
    b.filas.delete(id(1));
    s = await leer(b, s, id(1));
    expect(quienes(juntarCenso(pagina, cursor, s))).toEqual([id(2), id(3)]);
    expect(yaLeidos(s, new Set([id(1)]), { tx: ["12"], cursor })).toBe(true);
    // Lo leído antes de que se fuera llega tarde: no lo regresa.
    s = conRenglones(s, viejo.r, viejo.cursor, [id(1)]);
    expect(quienes(juntarCenso(pagina, cursor, s))).toEqual([id(2), id(3)]);
    // Regresa, y lo primero que llega es lo de otro paciente: no hay con qué pintarlo, ni con la página ni con lo suelto.
    b.tx += 1;
    b.filas.set(id(1), { ...antes, grave: false, cama: "330" });
    const otro = await leer(b, s, id(2));
    expect(juntarCenso(pagina, cursor, otro)).toBeNull();
    s = await leer(b, otro, id(1));
    expect(sinHora(juntarCenso(pagina, cursor, s))).toEqual(sinHora(await b.completo()));
  });

  it("si salió y quien preguntó lo hacía por otro, su renglón de antes tampoco vale al regresar", async () => {
    const b = base(3);
    const pagina = await b.completo();
    const cursor = b.cursor();
    const antes = b.filas.get(id(1))!;
    let s = await leer(b, SIN_SUELTOS, id(2));
    b.tx += 1;
    b.filas.delete(id(1));
    s = await leer(b, s, id(2));
    b.tx += 1;
    b.filas.set(id(1), { ...antes, grave: true });
    s = await leer(b, s, id(3));
    expect(juntarCenso(pagina, cursor, s)).toBeNull();
  });

  it("entraron dos y solo se preguntó por uno: falta un renglón y se lee la página", async () => {
    const b = base(3);
    const pagina = await b.completo();
    const cursor = b.cursor();
    b.tx += 1;
    b.meter(50);
    b.meter(51);
    const s = await leer(b, SIN_SUELTOS, id(50));
    expect(juntarCenso(pagina, cursor, s)).toBeNull();
    expect(sinHora(juntarCenso(pagina, cursor, await leer(b, s, id(51))))).toEqual(
      sinHora(await b.completo()),
    );
  });

  it("sin ningún renglón: ya se había leído algo y aun así se lee, y los prioritarios cambian en los de todos", async () => {
    const b = base(8);
    const pagina = await b.completo();
    const cursor = b.cursor();
    b.tx += 1;
    let s = await leer(b, SIN_SUELTOS, id(1));
    const ninguno = new Set<string>();
    expect(yaLeidos(s, ninguno, { tx: ["11"], cursor })).toBe(true);
    b.tx += 1;
    b.guardia += 1;
    expect(yaLeidos(s, ninguno, { tx: ["12"], cursor })).toBe(false);
    expect(yaLeidos(SIN_SUELTOS, ninguno, { tx: ["11"], cursor })).toBe(false);
    expect(bastanRenglones(cursor, ninguno, 0)).toBe(true);
    const r = (await b.solo())!;
    expect(r.pacientes).toEqual([]);
    s = conRenglones(s, r, b.cursor());
    const junto = sinHora(juntarCenso(pagina, cursor, s));
    expect(junto).toEqual(sinHora(await b.completo()));
    expect(junto).not.toEqual(sinHora(pagina));
  });

  it("los prioritarios del jefe son los últimos que se leyeron: ni una respuesta vieja ni la página de antes los cambian", async () => {
    const b = base(3);
    const cursor = b.cursor();
    const aviso = (n: number) => ({
      prioridad_id: id(n),
      clase: "nuevo",
      ronda: 0,
      claves: [{ prioridad_id: id(n), ronda: 0, desde: horasAntes(1) }],
    });
    const avisos = (c: string | null, s: Sueltos) =>
      prioritariosSueltos(c, s)?.avisos.map((a) => a.prioridadId) ?? null;
    expect(avisos(cursor, SIN_SUELTOS)).toBeNull();
    // Llega uno nuevo.
    b.tx += 1;
    b.avisos = [aviso(1)];
    const conAviso = { r: (await b.solo(id(1)))!, cursor: b.cursor() };
    let s = conRenglones(SIN_SUELTOS, conAviso.r, conAviso.cursor);
    expect(avisos(cursor, s)).toEqual([id(1)]);
    // «Enterado» en otro equipo, y luego llega tarde lo de antes.
    b.tx += 1;
    b.avisos = [];
    const sinAviso = { r: (await b.solo())!, cursor: b.cursor() };
    s = conRenglones(s, sinAviso.r, sinAviso.cursor);
    expect(avisos(cursor, conRenglones(s, conAviso.r, conAviso.cursor))).toEqual([]);
    // Otro nuevo: la respuesta sin aviso que llega tarde no lo tapa.
    b.tx += 1;
    b.avisos = [aviso(2)];
    s = conRenglones(s, (await b.solo())!, b.cursor());
    expect(avisos(cursor, conRenglones(s, sinAviso.r, sinAviso.cursor))).toEqual([id(2)]);
    // La página leída antes no los cambia; la de después, sí: trae los suyos.
    expect(avisos(conAviso.cursor, s)).toEqual([id(2)]);
    expect(avisos(b.cursor(), s)).toBeNull();
    expect(avisos(null, s)).toBeNull();
  });

  it("la alerta que sale con la hora, sin que nadie guarde: mismo cursor y otros avisos", async () => {
    const b = base(3);
    const pagina = b.cursor();
    const a60 = (ronda: number) => {
      b.minutos += 60;
      b.avisos = [
        {
          prioridad_id: id(1),
          clase: "realerta",
          ronda,
          claves: [{ prioridad_id: id(1), ronda, desde: horasAntes(1) }],
        },
      ];
    };
    const rondas = (s: Sueltos) => prioritariosSueltos(pagina, s)?.avisos.map((x) => x.ronda);
    // Contra la página: ganan los de ella, así que no se puede decir que ya se ven.
    a60(1);
    const uno = (await b.solo())!;
    const conUno = conRenglones(SIN_SUELTOS, uno, b.cursor());
    expect(quedanALaVista(pagina, conUno, uno.prioritarios)).toBe(false);
    // Alguien guarda y se lee suelto; después, otra hora: la misma lectura suelta ya no vale.
    b.tx += 1;
    const antes = (await b.solo(id(2)))!;
    let s = conRenglones(SIN_SUELTOS, antes, b.cursor());
    expect(rondas(s)).toEqual([1]);
    a60(2);
    const dos = (await b.solo())!;
    s = conRenglones(s, dos, b.cursor());
    expect(rondas(s)).toEqual([2]);
    expect(quedanALaVista(pagina, s, dos.prioritarios)).toBe(true);
    // La de antes de la hora llega después, con el mismo cursor: no la tapa, ni dice que se ve.
    const tarde = conRenglones(s, antes, b.cursor());
    expect(rondas(tarde)).toEqual([2]);
    expect(quedanALaVista(pagina, tarde, antes.prioritarios)).toBe(false);
  });

  it("la lectura del cursor nuevo que leyó los avisos antes de la hora no regresa los viejos", async () => {
    const b = base(3);
    const pagina = b.cursor();
    b.tx += 1;
    const deAntes = b.cursor();
    b.tx += 1;
    const nueva = { r: (await b.solo(id(2)))!, cursor: b.cursor() };
    b.minutos += 60;
    b.avisos = [
      {
        prioridad_id: id(1),
        clase: "realerta",
        ronda: 1,
        claves: [{ prioridad_id: id(1), ronda: 1, desde: horasAntes(1) }],
      },
    ];
    const conAlerta = (await b.solo())!;
    const s = conRenglones(SIN_SUELTOS, conAlerta, deAntes);
    expect(quedanALaVista(pagina, s, conAlerta.prioritarios)).toBe(true);
    const junto = conRenglones(s, nueva.r, nueva.cursor);
    expect(junto.ultimo!.cursor).toBe(nueva.cursor);
    expect(prioritariosSueltos(pagina, junto)).toBe(conAlerta.prioritarios);
    // Al revés: la del cursor viejo no entra, y no se dice que se ve.
    const alReves = conRenglones(
      conRenglones(SIN_SUELTOS, nueva.r, nueva.cursor),
      conAlerta,
      deAntes,
    );
    expect(quedanALaVista(pagina, alReves, conAlerta.prioritarios)).toBe(false);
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
    expect(bastanRenglones(null, new Set([id(1)]), 0)).toBe(false);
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

  it("no se lee por renglón si son muchos o si la página ya es vieja", () => {
    const cursor = base(1).cursor();
    const unos = (...n: number[]) => new Set(n.map(id));
    expect(bastanRenglones(cursor, unos(1, 99), 0)).toBe(true);
    expect(bastanRenglones(cursor, unos(1), VIGENCIA_PAGINA_MS + 1)).toBe(false);
    expect(bastanRenglones(cursor, unos(), VIGENCIA_PAGINA_MS + 1)).toBe(false);
    const muchos = Array.from({ length: MAXIMO_RENGLONES + 1 }, (_, i) => i + 1);
    expect(bastanRenglones(cursor, unos(...muchos), 0)).toBe(false);
  });

  it("el servidor no lee una lista que no vale", async () => {
    const b = base(3);
    for (const lista of [
      null,
      undefined,
      ["no-es-un-id"],
      [7],
      Array(MAXIMO_RENGLONES + 1).fill(id(1)),
    ])
      expect(await leerPorPaciente(b.cliente, lista, async () => null)).toBeNull();
    expect(b.pedidas).toEqual([]);
  });

  it("la lista vacía llega vacía a la base, nunca como «todos»", async () => {
    const b = base(3);
    const r = (await leerPorPaciente(b.cliente, [], async () => "lo demás"))!;
    expect([r.renglones.pacientes, r.renglones.orden.length, r.resto]).toEqual([[], 3, "lo demás"]);
    expect(b.listas).toEqual([[], []]);
    expect((await leerPasePorPaciente(b.cliente, []))!.renglones.pacientes).toEqual([]);
    expect(b.listas.every((l) => l?.length === 0)).toBe(true);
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
