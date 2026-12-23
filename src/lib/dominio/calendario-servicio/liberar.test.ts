import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerPorLiberar } from "@/lib/datos/tablero-servicio";
import type { DiaOficial, LecturaOficial } from "../quirofano/mesa/oficial";
import { filaDePrueba } from "../quirofano/mesa/oficial-de-prueba";
import { decisionLiberar, porLiberarOficial } from "./liberar";

/**
 * Datos ficticios. Las lecturas son las que da `app.mesa_oficial` en cada momento (su regla de
 * ventana, hora y festivos la prueba supabase/tests/1245): `hasta` es hasta qué día se puede
 * liberar ya. Enero de 2027: jueves 14, viernes 15, lunes 18.
 */
const sumar = (f: string, n: number) =>
  new Date(Date.parse(`${f}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

function lectura(e: {
  hoy: string;
  hasta: string;
  paquete: string[];
  cx?: Record<string, number>;
  liberados?: string[];
  zona?: string;
  ahora?: string;
}): LecturaOficial {
  const desde = sumar(e.hoy, -1);
  const dias: DiaOficial[] = [];
  for (let f = desde; f <= e.paquete[e.paquete.length - 1]; f = sumar(f, 1)) {
    const ya = e.liberados?.includes(f) ?? false;
    dias.push({
      fecha: f,
      festivo: null,
      liberable: !ya && f >= e.hoy && f <= e.hasta,
      filas: Array.from({ length: e.cx?.[f] ?? 0 }, (_, i) =>
        filaDePrueba({ programacionId: `${f}#${i + 1}` }),
      ),
      versiones: ya
        ? [{ version: 1, en: `${e.hoy}T20:00:00Z`, por: "Dra. Ejemplo", cambios: 0 }]
        : [],
      cambios: [],
    });
  }
  return {
    hospital: "Hospital de Prueba",
    zona: e.zona ?? "America/Mexico_City",
    ahora: e.ahora ?? `${e.hoy}T20:00:00Z`,
    hoy: e.hoy,
    dia: e.paquete[0],
    horaDeLiberar: "14:00",
    yaEsHora: e.hasta > e.hoy,
    paquete: e.paquete,
    jornada: e.paquete,
    anestesiologos: [],
    dias,
  };
}
const JUE = "2027-01-14";
const VIE = "2027-01-15";
const SAB = "2027-01-16";
const DOM = "2027-01-17";
const LUN = "2027-01-18";
const MAR = "2027-01-19";

const renglon = (l: LecturaOficial, cirugias: Parameters<typeof decisionLiberar>[1] = []) =>
  decisionLiberar(porLiberarOficial(l), cirugias)[0] ?? null;

describe("«Falta liberar la programación…»", () => {
  it("jueves: a las 13:59 no sale; a las 14:00, la de mañana con su día en el botón", () => {
    const base = { hoy: JUE, paquete: [VIE], cx: { [JUE]: 2, [VIE]: 3 }, liberados: [JUE] };
    // 13:59: la base solo deja liberar hasta hoy.
    expect(renglon(lectura({ ...base, hasta: JUE }))).toBeNull();
    expect(renglon(lectura({ ...base, hasta: VIE }))).toEqual({
      clave: `liberar:${VIE}`,
      tipo: "liberar",
      bloque: "quirofano",
      tono: "hoy",
      desde: null,
      cuando: "viernes 15",
      titulo: "Falta liberar la programación de mañana",
      detalle: "3 cirugías",
      accion: {
        texto: "Revisar y liberar",
        href: "/quirofano/colegiada/oficial?dia=2027-01-15",
      },
    });
  });

  it("viernes: sábado a lunes juntos, aunque solo un día tenga cirugías", () => {
    const base = { hoy: VIE, paquete: [SAB, DOM, LUN], cx: { [LUN]: 1 } };
    expect(renglon(lectura({ ...base, hasta: VIE }))).toBeNull();
    expect(renglon(lectura({ ...base, hasta: LUN }))).toMatchObject({
      titulo: "Falta liberar la programación del sábado al lunes",
      cuando: "sáb 16 – lun 18 ene",
      detalle: "1 cirugía",
      accion: { href: "/quirofano/colegiada/oficial?dia=2027-01-16" },
    });
  });

  it("fin de semana: lo que el viernes quedó sin liberar, desde hoy y a cualquier hora", () => {
    const cx = { [SAB]: 1, [DOM]: 1, [LUN]: 4 };
    expect(renglon(lectura({ hoy: SAB, hasta: LUN, paquete: [SAB, DOM, LUN], cx }))).toMatchObject({
      titulo: "Falta liberar la programación de hoy al lunes",
      detalle: "6 cirugías",
    });
    expect(renglon(lectura({ hoy: DOM, hasta: LUN, paquete: [DOM, LUN], cx }))?.titulo).toBe(
      "Falta liberar la programación de hoy y mañana",
    );
  });

  it("víspera de festivo: hasta el siguiente día hábil", () => {
    // Lunes festivo: el viernes cubre hasta el martes.
    const puente = { hoy: VIE, hasta: MAR, paquete: [SAB, DOM, LUN, MAR], cx: { [MAR]: 2 } };
    expect(renglon(lectura(puente))?.titulo).toBe(
      "Falta liberar la programación del sábado al martes",
    );
    // Miércoles, con el jueves festivo.
    const jueves = { hoy: "2027-01-13", hasta: VIE, paquete: [JUE, VIE], cx: { [VIE]: 2 } };
    expect(renglon(lectura(jueves))?.titulo).toBe(
      "Falta liberar la programación del jueves y el viernes",
    );
    // Un puente de más de una semana dice la fecha.
    const paquete = Array.from({ length: 9 }, (_, i) => sumar("2026-12-26", i));
    expect(
      renglon(lectura({ hoy: "2026-12-25", hasta: paquete[8], paquete, cx: { [paquete[8]]: 1 } }))
        ?.titulo,
    ).toBe("Falta liberar la programación del sábado 26 de diciembre al domingo 3 de enero");
  });

  it("sin cirugías o ya liberado, nada; a medias, solo lo que falta", () => {
    const base = { hoy: VIE, hasta: LUN, paquete: [SAB, DOM, LUN] };
    const cx = { [SAB]: 1, [DOM]: 2, [LUN]: 3 };
    expect(renglon(lectura(base))).toBeNull();
    expect(renglon(lectura({ ...base, cx, liberados: [SAB, DOM, LUN] }))).toBeNull();
    expect(renglon(lectura({ ...base, cx, liberados: [SAB] }))).toMatchObject({
      titulo: "Falta liberar la programación del domingo y el lunes",
      detalle: "5 cirugías",
      accion: { href: "/quirofano/colegiada/oficial?dia=2027-01-17" },
    });
    expect(renglon(lectura({ ...base, cx, liberados: [DOM] }))?.titulo).toBe(
      "Falta liberar la programación del sábado y el lunes",
    );
    expect(renglon(lectura({ ...base, cx, liberados: [SAB, DOM] }))?.titulo).toBe(
      "Falta liberar la programación del lunes",
    );
    // Lo que falta no tiene cirugías.
    expect(renglon(lectura({ ...base, cx: { [SAB]: 1 }, liberados: [SAB] }))).toBeNull();
  });

  it("día hábil a las 08:00: la de hoy, si sigue sin liberar y tiene cirugías", () => {
    // Antes de las 14:00 la base deja liberar hasta hoy; lo de mañana todavía no.
    const base = { hoy: JUE, hasta: JUE, paquete: [VIE], ahora: `${JUE}T14:00:00Z` };
    const cx = { [JUE]: 2, [VIE]: 3 };
    expect(renglon(lectura({ ...base, cx }))).toMatchObject({
      titulo: "Falta liberar la programación de hoy",
      cuando: "jueves 14",
      detalle: "2 cirugías",
      accion: {
        texto: "Revisar y liberar",
        href: "/quirofano/colegiada/oficial?dia=2027-01-14",
      },
    });
    expect(renglon(lectura({ ...base, cx, liberados: [JUE] }))).toBeNull();
    expect(renglon(lectura({ ...base, cx: { [VIE]: 3 } }))).toBeNull();
  });

  it("desde las 14:00 con hoy y mañana pendientes: un renglón, con lo que libera el toque", () => {
    const base = { hoy: JUE, hasta: VIE, paquete: [VIE], cx: { [JUE]: 2, [VIE]: 3 } };
    const l = lectura(base);
    expect(decisionLiberar(porLiberarOficial(l), [])).toHaveLength(1);
    expect(renglon(l)).toMatchObject({
      titulo: "Falta liberar la programación de mañana",
      detalle: "3 cirugías · la de hoy también falta y se libera aparte",
      accion: { href: "/quirofano/colegiada/oficial?dia=2027-01-15" },
    });
    // Liberado lo de mañana, queda la de hoy.
    expect(renglon(lectura({ ...base, liberados: [VIE] }))).toMatchObject({
      titulo: "Falta liberar la programación de hoy",
      detalle: "2 cirugías",
      accion: { href: "/quirofano/colegiada/oficial?dia=2027-01-14" },
    });
  });

  it("lunes, si el viernes no se liberó nada: solo la de hoy (lo que ya pasó no se libera)", () => {
    const cx = { [DOM]: 1, [LUN]: 4, [MAR]: 2 };
    expect(renglon(lectura({ hoy: LUN, hasta: LUN, paquete: [MAR], cx }))).toMatchObject({
      titulo: "Falta liberar la programación de hoy",
      detalle: "4 cirugías",
      accion: { href: "/quirofano/colegiada/oficial?dia=2027-01-18" },
    });
  });

  it("dice cuántas del servicio llevan material sin existencia, solo de lo que se libera", () => {
    const l = lectura({ hoy: JUE, hasta: VIE, paquete: [VIE], cx: { [VIE]: 3 } });
    const sin = { nombre: "Clavo de prueba", estado: "sin_existencia" };
    expect(
      renglon(l, [
        { id: `${VIE}#1`, material: sin },
        { id: `${VIE}#2`, material: { ...sin, estado: "confirmado" } },
        { id: "otro-dia", material: sin },
      ])?.detalle,
    ).toBe("3 cirugías · 1 de tu servicio con material sin existencia (Clavo de prueba)");
  });
});

describe("la lectura para el tablero", () => {
  const rpc = vi.fn();
  const cliente = { schema: () => ({ rpc }) } as unknown as ClienteSupabase;
  beforeEach(() => rpc.mockReset());
  afterEach(() => vi.useRealTimers());

  it("quien no modera, sin colegiada o con la lectura caída: nada, sin tronar", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "42501" } });
    expect(await leerPorLiberar(cliente)).toBeNull();
    rpc.mockRejectedValueOnce(new Error("sin red"));
    expect(await leerPorLiberar(cliente)).toBeNull();
    rpc.mockResolvedValueOnce({ data: { dias: [] }, error: null });
    expect(await leerPorLiberar(cliente)).toBeNull();
    expect(decisionLiberar(null, [])).toEqual([]);
  });

  it("la hora es la de la unidad: en el mismo instante, una ya libera y la otra no", async () => {
    // 20:30 UTC del jueves: 14:30 en el centro, 12:30 en Tijuana. El reloj del servidor no cuenta.
    vi.useFakeTimers({ now: new Date("2030-05-05T05:05:00Z") });
    const base = { hoy: JUE, ahora: `${JUE}T20:30:00Z`, paquete: [VIE], cx: { [VIE]: 1 } };
    rpc.mockResolvedValueOnce({ data: lectura({ ...base, hasta: VIE }), error: null });
    expect(await leerPorLiberar(cliente)).toMatchObject({ hoy: JUE, dias: [VIE] });
    rpc.mockResolvedValueOnce({
      data: lectura({ ...base, hasta: JUE, zona: "America/Tijuana" }),
      error: null,
    });
    expect(await leerPorLiberar(cliente)).toBeNull();
    expect(rpc.mock.calls).toEqual([
      ["mesa_oficial", {}],
      ["mesa_oficial", {}],
    ]);
  });
});
