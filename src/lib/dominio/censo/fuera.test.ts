import { describe, expect, it } from "vitest";
import {
  cuentaFuera,
  duracionSalida,
  fueraSinCama,
  liberacionDeshacible,
  textoCamaFuera,
  fueraPasaDelUmbral,
  horaCorta,
  instanteDeHoraPasada,
  motivoDeSalida,
  textoFuera,
  textoHistorialSalida,
  UMBRAL_FUERA_FABRICA,
  type SalidaDeUnidad,
} from "./fuera";

// Mérida = UTC−6 sin horario de verano.
const merida = (pared: string) => new Date(`${pared}:00-06:00`);

const salida = (o: Partial<SalidaDeUnidad> = {}): SalidaDeUnidad => ({
  id: "s1",
  destino: "HGZ de prueba 1",
  motivo: "estudio",
  motivo_texto: null,
  salio_en: merida("2026-11-30T10:30").toISOString(),
  creado_en: merida("2026-11-30T10:31").toISOString(),
  cierre: null,
  cerrada_en: null,
  cierre_registrado_en: null,
  creado_por: { id: "p1", nombre: "Residente Prueba" },
  cerrada_por: null,
  ...o,
});

describe("fuera de la unidad", () => {
  it("la marca dice motivo, destino y la hora de salida", () => {
    const ahora = merida("2026-11-30T13:00");
    expect(textoFuera(salida(), ahora)).toBe("Fuera · Estudio en HGZ de prueba 1 · desde 10:30");
    expect(
      textoFuera(salida({ motivo: "otro", motivo_texto: "Hemodiálisis", destino: "UMAE" }), ahora),
    ).toBe("Fuera · Hemodiálisis en UMAE · desde 10:30");
    expect(motivoDeSalida({ motivo: "otro", motivo_texto: null })).toBe("Otro");
    expect(motivoDeSalida({ motivo: "interconsulta", motivo_texto: null })).toBe("Interconsulta");
  });

  it("la hora de una salida de ayer o de otro día lo dice (cruce de medianoche y de mes)", () => {
    expect(horaCorta(merida("2026-11-30T23:40"), merida("2026-12-01T00:10"))).toBe("ayer 23:40");
    expect(horaCorta(merida("2026-11-28T23:40"), merida("2026-12-01T00:10"))).toBe("28 nov 23:40");
    expect(horaCorta(merida("2026-12-01T00:05"), merida("2026-12-01T00:10"))).toBe("00:05");
  });

  it("el umbral es estrictamente MÁS de N horas desde la salida", () => {
    const s = salida();
    const salio = Date.parse(s.salio_en);
    expect(UMBRAL_FUERA_FABRICA).toBe(8);
    expect(fueraPasaDelUmbral(s, 8, new Date(salio + 8 * 3_600_000))).toBe(false);
    expect(fueraPasaDelUmbral(s, 8, new Date(salio + 8 * 3_600_000 + 1))).toBe(true);
    expect(fueraPasaDelUmbral(s, 12, new Date(salio + 9 * 3_600_000))).toBe(false);
    // Umbral inválido: el de fábrica.
    expect(fueraPasaDelUmbral(s, 0, new Date(salio + 9 * 3_600_000))).toBe(true);
    expect(fueraPasaDelUmbral(null, 8)).toBe(false);
    // Reloj atrasado respecto a la salida: nunca alerta.
    expect(fueraPasaDelUmbral(s, 8, new Date(salio - 3_600_000))).toBe(false);
  });

  it("una hora escrita es la más reciente que no sea futura (07:05, 00:10 y fin de mes)", () => {
    expect(instanteDeHoraPasada("07:00", merida("2026-11-30T07:05"))).toBe(
      merida("2026-11-30T07:00").toISOString(),
    );
    // Un minuto de holgura: "07:06" a las 07:05 es hoy; "07:07" ya sería futuro → ayer.
    expect(instanteDeHoraPasada("07:06", merida("2026-11-30T07:05"))).toBe(
      merida("2026-11-30T07:06").toISOString(),
    );
    expect(instanteDeHoraPasada("07:07", merida("2026-11-30T07:05"))).toBe(
      merida("2026-11-29T07:07").toISOString(),
    );
    expect(instanteDeHoraPasada("23:40", merida("2026-12-01T00:10"))).toBe(
      merida("2026-11-30T23:40").toISOString(),
    );
    expect(instanteDeHoraPasada("23:40", merida("2026-11-30T23:50"))).toBe(
      merida("2026-11-30T23:40").toISOString(),
    );
    expect(instanteDeHoraPasada("9:05", merida("2026-11-30T23:50"))).toBe(
      merida("2026-11-30T09:05").toISOString(),
    );
    expect(instanteDeHoraPasada("24:00", merida("2026-11-30T23:50"))).toBeNull();
    expect(instanteDeHoraPasada("abc")).toBeNull();
  });

  it("el historial dice el tramo y cuánto estuvo fuera", () => {
    const ahora = merida("2026-11-30T15:00");
    const s = salida({
      cierre: "regreso",
      cerrada_en: merida("2026-11-30T12:45").toISOString(),
    });
    expect(duracionSalida(s)).toBe("2 h");
    expect(textoHistorialSalida(s, ahora)).toBe("10:30 a 12:45 · fuera 2 h");
    expect(duracionSalida(salida())).toBe("");
    expect(
      textoHistorialSalida(
        salida({ cierre: "egreso", cerrada_en: merida("2026-11-30T11:00").toISOString() }),
        ahora,
      ),
    ).toBe("10:30 a 11:00 · fuera 30 min · egresó estando fuera");
    // Entrevista 4: pasar a cama de otro servicio estando fuera cierra la salida (0179).
    expect(
      textoHistorialSalida(
        salida({ cierre: "otro_servicio", cerrada_en: merida("2026-11-30T11:15").toISOString() }),
        ahora,
      ),
    ).toBe("10:30 a 11:15 · fuera 45 min · pasó a otro servicio estando fuera");
  });
});

describe("se guarda o se libera su cama (0180)", () => {
  it("fuera sin cama: fuera, sin cama propia ni de otro servicio", () => {
    const f = salida();
    expect(fueraSinCama({ fuera: f, cama: null, via_ingreso: "urgencias" })).toBe(true);
    expect(fueraSinCama({ fuera: f, cama: "104", via_ingreso: "urgencias" })).toBe(false);
    expect(fueraSinCama({ fuera: null, cama: null, via_ingreso: "urgencias" })).toBe(false);
    expect(fueraSinCama({ fuera: f, cama: null, cama_ajena: true, via_ingreso: "urgencias" })).toBe(
      false,
    );
    expect(
      cuentaFuera([
        { fuera: f, cama: null, via_ingreso: "urgencias" },
        { fuera: f, cama: "102", via_ingreso: "urgencias" },
        { fuera: null, cama: null, via_ingreso: "urgencias" },
      ]),
    ).toEqual({ total: 2, sinCama: 1 });
  });

  it("la marca y la ficha dicen qué pasó con su cama", () => {
    const ahora = merida("2026-11-30T12:00");
    expect(textoFuera(salida(), ahora, true)).toBe(
      "Fuera · Estudio en HGZ de prueba 1 · desde 10:30 · sin cama",
    );
    expect(textoCamaFuera(salida(), "104")).toBe("cama 104 apartada");
    expect(textoCamaFuera(salida({ cama_liberada: "104" }), null)).toBe("su cama 104 se liberó");
    expect(textoCamaFuera(salida(), null)).toBe("sin cama");
  });

  it("el historial dice qué cama se liberó y a cuál regresó", () => {
    const s = salida({
      cierre: "regreso",
      cerrada_en: merida("2026-11-30T12:45").toISOString(),
      cama_liberada: "104",
      cama_liberada_en: merida("2026-11-30T10:30").toISOString(),
      cama_al_regresar: "102",
    });
    expect(textoHistorialSalida(s, merida("2026-11-30T13:00"))).toBe(
      "10:30 a 12:45 · fuera 2 h · cama 104 liberada 10:30, regresó a la 102",
    );
  });

  it("deshacer la liberación: 10 minutos y solo mientras sigue fuera", () => {
    const en = merida("2026-11-30T10:30").toISOString();
    const s = salida({ cama_liberada: "104", cama_liberada_en: en });
    expect(liberacionDeshacible(s, merida("2026-11-30T10:39"))).toBe(true);
    expect(liberacionDeshacible(s, merida("2026-11-30T10:41"))).toBe(false);
    expect(liberacionDeshacible({ ...s, cierre: "regreso" }, merida("2026-11-30T10:31"))).toBe(
      false,
    );
    expect(liberacionDeshacible(salida(), merida("2026-11-30T10:31"))).toBe(false);
  });
});
