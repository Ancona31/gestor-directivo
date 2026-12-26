import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  bateriaEnBlanco,
  entradaDeBateria,
  fechaDeAtajo,
  instanteDeHoraPasada,
  problemaBateria,
  textoDia,
} from "./censo";
import { diasDelEgreso, egresoDeclarado, fechasProximas, OTRA } from "./censo/salidas";
import { diaDeGuardiaEn } from "./corte-guardia";
import { fechaEnZona, ZONA_HORARIA } from "./fechas";
import {
  ahoraDelServidor,
  empezarPregunta,
  horaEnDuda,
  olvidarHoraDelServidor,
  ponerHoraDelServidor,
} from "./reloj";

const MIN = 60_000;
const HORA = 60 * MIN;
const DIA = 24 * HORA;
const MERIDA = ZONA_HORARIA; // UTC−6
const TIJUANA = "America/Tijuana"; // UTC−8 en diciembre
/** 00:05 del 10 de diciembre en Mérida. */
const SERVIDOR = "2026-12-10T06:05:00.000Z";
const atajos = (zona: string | null) =>
  (["hoy", "ayer", "antier"] as const).map((a) => fechaDeAtajo(a, undefined, zona));

/** Reloj del aparato y tiempo corrido, cada uno por su lado. */
let aparato = 0;
let corrido = 0;
const pasa = (ms: number) => {
  aparato += ms;
  corrido += ms;
};

beforeEach(() => {
  olvidarHoraDelServidor();
  corrido = 1_000;
  vi.stubGlobal("window", {});
  vi.spyOn(Date, "now").mockImplementation(() => aparato);
  vi.spyOn(performance, "now").mockImplementation(() => corrido);
});
afterEach(() => {
  olvidarHoraDelServidor();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("el día es el del servidor, no el del aparato", () => {
  for (const [caso, corre] of [
    ["atrasado 2 h", -2 * HORA],
    ["atrasado 3 días", -3 * DIA],
    ["adelantado 5 h", 5 * HORA],
    ["adelantado 2 días", 2 * DIA],
    ["en hora", 0],
  ] as const)
    it(`${caso}: hoy, ayer y antier`, () => {
      aparato = Date.parse(SERVIDOR) + corre;
      ponerHoraDelServidor(SERVIDOR);
      expect(atajos(MERIDA)).toEqual(["2026-12-10", "2026-12-09", "2026-12-08"]);
      expect(textoDia("2026-12-09", undefined, MERIDA)).toBe("Ayer");
    });

  it("lo que se guarda: laboratorios, egreso y «desde qué hora»", () => {
    aparato = Date.parse(SERVIDOR) - 2 * HORA;
    ponerHoraDelServidor(SERVIDOR);
    const b = {
      ...bateriaEnBlanco(),
      atajo: "antier" as const,
      fecha: fechaDeAtajo("antier", undefined, MERIDA),
      valores: { hb: "12" },
    };
    expect(entradaDeBateria(b, { zona: MERIDA }).tomadoEn).toBe("2026-12-08T14:00:00.000Z");
    // «Hoy» no es una fecha futura aunque el aparato siga en el día anterior.
    const hoy = { ...b, atajo: "hoy" as const, fecha: "2026-12-10" };
    expect(problemaBateria(hoy, new Date("2026-12-01"), undefined, undefined, MERIDA)).toBeNull();
    expect(diasDelEgreso(ahoraDelServidor(), undefined, MERIDA).map((d) => d.valor)).toEqual([
      "2026-12-10",
      "2026-12-09",
      "2026-12-08",
    ]);
    // 23:50 es la de ayer; con el reloj del aparato (22:05) habría sido la de antier.
    expect(instanteDeHoraPasada("23:50", undefined, MERIDA)).toBe("2026-12-10T05:50:00.000Z");
    expect(fechasProximas(ahoraDelServidor(), MERIDA)[0].valor).toBe("2026-12-10");
  });

  it("la pantalla abierta desde antes de la medianoche avanza de día", () => {
    const antes = "2026-12-10T05:58:00.000Z"; // 23:58 del 9
    aparato = Date.parse(antes) - 3 * HORA;
    ponerHoraDelServidor(antes);
    expect(atajos(MERIDA)[0]).toBe("2026-12-09");
    pasa(3 * MIN);
    expect(atajos(MERIDA)).toEqual(["2026-12-10", "2026-12-09", "2026-12-08"]);
    // El día ya elegido no se mueve: el que era «Hoy» se lee «Ayer».
    expect(textoDia("2026-12-09", undefined, MERIDA)).toBe("Ayer");
  });

  it("dos hospitales con zonas distintas, en el mismo instante", () => {
    aparato = Date.parse(SERVIDOR) - DIA;
    ponerHoraDelServidor(SERVIDOR);
    expect(atajos(MERIDA)).toEqual(["2026-12-10", "2026-12-09", "2026-12-08"]);
    expect(atajos(TIJUANA)).toEqual(["2026-12-09", "2026-12-08", "2026-12-07"]);
    // La hora escrita también es la de cada hospital.
    const a = { hora: OTRA, hora_dia: "2026-12-08", hora_txt: "12:00" };
    expect(egresoDeclarado(a, ahoraDelServidor(), MERIDA)).toBe("2026-12-08T18:00:00.000Z");
    expect(egresoDeclarado(a, ahoraDelServidor(), TIJUANA)).toBe("2026-12-08T20:00:00.000Z");
  });

  it("el día de guardia sigue cambiando a las 07:00", () => {
    const antes = "2026-12-10T12:59:00.000Z"; // 06:59
    aparato = Date.parse(antes) - 2 * HORA;
    ponerHoraDelServidor(antes);
    expect(diaDeGuardiaEn(ahoraDelServidor(), MERIDA)).toBe("2026-12-09");
    // El calendario ya cambió: «Hoy» en una captura es el 10.
    expect(fechaEnZona(ahoraDelServidor(), MERIDA)).toBe("2026-12-10");
    pasa(2 * MIN);
    expect(diaDeGuardiaEn(ahoraDelServidor(), MERIDA)).toBe("2026-12-10");
  });
});

describe("la hora que se lleva", () => {
  beforeEach(() => {
    aparato = Date.parse(SERVIDOR) - 2 * HORA;
    ponerHoraDelServidor(SERVIDOR);
  });
  const lleva = () => ahoraDelServidor().getTime() - Date.parse(SERVIDOR);

  it("una pantalla guardada que se vuelve a pintar no la atrasa", () => {
    pasa(10 * MIN);
    ponerHoraDelServidor(SERVIDOR);
    ponerHoraDelServidor("2026-12-10T06:01:00.000Z");
    expect(lleva()).toBe(10 * MIN);
  });
  it("una lectura que tardó en llegar no la atrasa", () => {
    pasa(10 * MIN);
    ponerHoraDelServidor(new Date(Date.parse(SERVIDOR) + 10 * MIN - 8_000).toISOString());
    expect(lleva()).toBe(10 * MIN);
  });
  it("con el teléfono dormido (el tiempo corrido se detiene) sigue contando", () => {
    aparato += 3 * HORA;
    expect(lleva()).toBe(3 * HORA);
  });
  it("si le atrasan la hora con la pantalla abierta, no retrocede", () => {
    pasa(5 * MIN);
    aparato -= DIA;
    expect(lleva()).toBe(5 * MIN);
  });
  for (const [caso, mueve] of [
    ["adelantan", DIA],
    ["atrasan", -DIA],
  ] as const)
    it(`si le ${caso} la hora, queda en duda hasta que el servidor la confirma`, () => {
      pasa(5 * MIN);
      expect(horaEnDuda()).toBe(false);
      aparato += mueve;
      expect(horaEnDuda()).toBe(true);
      const recibir = empezarPregunta();
      expect(recibir(new Date(Date.parse(SERVIDOR) + 5 * MIN).toISOString())).toBe(true);
      expect(horaEnDuda()).toBe(false);
      expect(lleva()).toBe(5 * MIN);
    });
  it("tras dormir, la pantalla que venía en camino no quita la duda", () => {
    aparato += 3 * HORA;
    ponerHoraDelServidor(new Date(Date.parse(SERVIDOR) + MIN).toISOString());
    expect(horaEnDuda()).toBe(true);
    expect(lleva()).toBe(3 * HORA);
  });
  it("si el aparato salta a media pregunta, esa respuesta no vale", () => {
    aparato += HORA;
    const recibir = empezarPregunta();
    aparato += HORA;
    expect(recibir(new Date(Date.parse(SERVIDOR) + MIN).toISOString())).toBe(false);
    expect(horaEnDuda()).toBe(true);
  });
  it("dormido y con la hora atrasada lo mismo: no se nota, y al volver la pregunta lo corrige", () => {
    expect(horaEnDuda()).toBe(false);
    const real = Date.parse(SERVIDOR) + 2 * HORA;
    expect(empezarPregunta()(new Date(real).toISOString())).toBe(true);
    expect(lleva()).toBe(2 * HORA);
  });
  it("una respuesta sin hora no confirma nada", () => {
    aparato += HORA;
    for (const x of [undefined, null, "", "ayer", 5]) expect(empezarPregunta()(x)).toBe(false);
    expect(horaEnDuda()).toBe(true);
  });
  it("una hora ilegible no cambia nada", () => {
    ponerHoraDelServidor("");
    ponerHoraDelServidor("ayer");
    expect(lleva()).toBe(0);
  });
});

it("en el servidor no se guarda nada: su reloj manda", () => {
  vi.stubGlobal("window", undefined);
  aparato = Date.parse(SERVIDOR);
  ponerHoraDelServidor("2030-01-01T00:00:00Z");
  expect(ahoraDelServidor().toISOString()).toBe(SERVIDOR);
});
