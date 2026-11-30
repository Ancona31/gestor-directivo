import { afterEach, describe, expect, it, vi } from "vitest";
import { AHORA, pasosFuera, pasosRegreso, planFuera } from "./flujo-fuera";
import { OTRA, faltaContestar, parrafosEntrega, textoRespuesta } from "./flujo-salidas";

const merida = (pared: string) => new Date(`${pared}:00-06:00`);
const ahora = merida("2026-11-30T14:32");

describe("Sale de la unidad", () => {
  it("con lista del jefe: unidad, a qué va y hora; sin «Sin anotar»", () => {
    const pasos = pasosFuera({}, ["HGZ de prueba 1", "UMAE de prueba"], ahora);
    expect(pasos.map((p) => p.id)).toEqual(["ud", "fm", "fh"]);
    expect(pasos[0].despues).toBeUndefined();
    expect(pasos[0].opciones?.map((o) => o.titulo)).toEqual([
      "HGZ de prueba 1",
      "UMAE de prueba",
      "Otra unidad",
    ]);
    expect(pasos[1].opciones?.map((o) => o.titulo)).toEqual([
      "Estudio",
      "Interconsulta",
      "Procedimiento",
      "Otro",
    ]);
    // "Ahora" muestra la hora y es la sugerida; no guarda sola (hay resumen).
    const hora = pasos[2].opciones?.[0];
    expect(hora).toMatchObject({
      valor: AHORA,
      titulo: "Ahora",
      descripcion: "14:32",
      sugerida: true,
    });
    expect(hora?.inmediata).toBeFalsy();
  });

  it("sin lista se escribe la unidad; «Otra» y «Otro» abren su campo", () => {
    expect(pasosFuera({}, [], ahora)[0].entrada?.tipo).toBe("texto");
    const a = { ud: OTRA, fm: OTRA, fh: OTRA };
    expect(pasosFuera(a, ["X"], ahora).map((p) => p.id)).toEqual([
      "ud",
      "ud_txt",
      "fm",
      "fm_txt",
      "fh",
      "fh_txt",
    ]);
  });

  it("el plan: ahora = null (lo pone la base) y otra hora = la más reciente no futura", () => {
    const a = { ud: "HGZ de prueba 1", fm: "estudio", fh: AHORA };
    expect(faltaContestar(pasosFuera(a, ["HGZ de prueba 1"], ahora), a)).toBeNull();
    expect(planFuera(a, ahora)).toEqual({
      destino: "HGZ de prueba 1",
      motivo: "estudio",
      motivoTexto: undefined,
      salioEn: null,
    });
    const b = {
      ud: OTRA,
      ud_txt: " Clínica de prueba ",
      fm: OTRA,
      fm_txt: " Hemodiálisis ",
      fh: OTRA,
      fh_txt: "23:40",
    };
    expect(planFuera(b, merida("2026-12-01T00:10"))).toEqual({
      destino: "Clínica de prueba",
      motivo: "otro",
      motivoTexto: "Hemodiálisis",
      salioEn: merida("2026-11-30T23:40").toISOString(),
    });
    const pasos = pasosFuera(b, [], ahora);
    expect(
      textoRespuesta(
        pasos.find((p) => p.id === "fh")!,
        b,
      ),
    ).toBe("23:40");
    expect(
      textoRespuesta(
        pasos.find((p) => p.id === "fm")!,
        b,
      ),
    ).toBe("Hemodiálisis");
  });

  it("sin contestar no llega al resumen", () => {
    expect(faltaContestar(pasosFuera({}, ["X"], ahora), {})?.id).toBe("ud");
    const a = { ud: "X", fm: OTRA };
    expect(faltaContestar(pasosFuera(a, ["X"], ahora), a)?.id).toBe("fm_txt");
  });
});

describe("Regresó a otra hora", () => {
  it("«Ahora» guarda en ese toque; dice a qué hora salió", () => {
    const pasos = pasosRegreso({}, ahora, merida("2026-11-30T10:30").toISOString());
    expect(pasos[0].ayuda).toBe("Salió 10:30.");
    expect(pasos[0].opciones?.[0].inmediata).toBe(true);
    expect(pasosRegreso({ rh: OTRA }, ahora, ahora.toISOString()).map((p) => p.id)).toEqual([
      "rh",
      "rh_txt",
    ]);
  });
});

describe("entrega de guardia", () => {
  afterEach(() => vi.useRealTimers());
  it("dice primero que está fuera, con motivo, destino y hora (también de ayer)", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(merida("2026-12-01T00:10"));
    const fila = (salio: string) =>
      ({
        paciente: { sexo: "M", edad: 40 },
        diagnostico: { descripcion: "Fractura de tibia", texto: null, lado: null },
        pendientes: [],
        fuera: {
          destino: "HGZ de prueba 1",
          motivo: "estudio",
          motivo_texto: null,
          salio_en: merida(salio).toISOString(),
        },
      }) as unknown as Parameters<typeof parrafosEntrega>[0];
    expect(parrafosEntrega(fila("2026-12-01T00:05"), "altas")[1]).toBe(
      "Está fuera de la unidad: estudio en HGZ de prueba 1, desde las 00:05.",
    );
    expect(parrafosEntrega(fila("2026-11-30T23:40"), "altas")[1]).toBe(
      "Está fuera de la unidad: estudio en HGZ de prueba 1, desde ayer 23:40.",
    );
  });
});
