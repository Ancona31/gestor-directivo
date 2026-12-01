import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AHORA,
  ESPERA,
  GUARDA,
  LIBERA,
  destinoDeRegreso,
  pasosFuera,
  pasosRegreso,
  planFuera,
  textoCamaAlSalir,
} from "./flujo-fuera";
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
      guardaCama: null,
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
      guardaCama: null,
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

describe("entrega: sección «Fuera de la unidad»", () => {
  afterEach(() => vi.useRealTimers());
  it("cuánto lleva fuera y lo que salió y regresó en la guardia", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(merida("2026-11-30T14:00"));
    const fila = {
      paciente: { sexo: "F", edad: 70 },
      diagnostico: { descripcion: "Fractura de cadera", texto: null, lado: null },
      pendientes: [],
      fuera: null,
      salidas_guardia: [
        {
          destino: "UMAE de prueba",
          motivo: "interconsulta",
          motivo_texto: null,
          salio_en: merida("2026-11-30T09:30").toISOString(),
          cerrada_en: merida("2026-11-30T11:45").toISOString(),
        },
      ],
    } as unknown as Parameters<typeof parrafosEntrega>[0];
    expect(parrafosEntrega(fila, "fuera")).toEqual([
      "Femenino de 70 años.",
      "Fractura de cadera.",
      "Salió a interconsulta en UMAE de prueba de 09:30 a 11:45 (2 h).",
    ]);
    const fuera = {
      ...fila,
      salidas_guardia: [],
      fuera: {
        destino: "HGZ de prueba 1",
        motivo: "estudio",
        motivo_texto: null,
        salio_en: merida("2026-11-30T05:00").toISOString(),
      },
    } as unknown as Parameters<typeof parrafosEntrega>[0];
    expect(parrafosEntrega(fuera, "fuera")).toEqual([
      "Femenino de 70 años.",
      "Está fuera de la unidad: estudio en HGZ de prueba 1, desde las 05:00.",
      "Fractura de cadera.",
      "Lleva fuera 9 h; su cama sigue apartada.",
    ]);
  });
});

describe("¿Se guarda su cama? (0180)", () => {
  const base = { ud: "HGZ de prueba 1", fm: "estudio", fh: AHORA };

  it("con cama propia se pregunta al final, sin opción preseleccionada", () => {
    const pasos = pasosFuera({}, ["HGZ de prueba 1"], ahora, "104");
    expect(pasos.map((p) => p.id)).toEqual(["ud", "fm", "fh", "fc"]);
    const fc = pasos[3];
    expect(fc.pregunta).toBe("¿Se guarda su cama?");
    expect(fc.opciones?.map((o) => o.titulo)).toEqual(["Se guarda", "Se libera"]);
    expect(fc.opciones?.some((o) => o.sugerida || o.inmediata)).toBe(false);
    // Sin contestar no llega al resumen.
    expect(faltaContestar(pasosFuera(base, ["HGZ de prueba 1"], ahora, "104"), base)?.id).toBe(
      "fc",
    );
  });

  it("sin cama propia (en espera) no se pregunta", () => {
    expect(pasosFuera({}, ["X"], ahora, null).map((p) => p.id)).toEqual(["ud", "fm", "fh"]);
  });

  it("el plan lleva la respuesta y el resumen dice lo que corresponde", () => {
    expect(planFuera({ ...base, fc: GUARDA }, ahora).guardaCama).toBe(true);
    expect(planFuera({ ...base, fc: LIBERA }, ahora).guardaCama).toBe(false);
    const fc = pasosFuera(base, ["X"], ahora, "104").find((p) => p.id === "fc")!;
    expect(textoRespuesta(fc, { ...base, fc: LIBERA })).toBe("Se libera la 104");
    expect(textoRespuesta(fc, { ...base, fc: GUARDA })).toBe("Se guarda la 104");
    expect(textoCamaAlSalir("104", true)).toBe("Su cama 104 queda apartada");
    expect(textoCamaAlSalir("104", false)).toBe("Su cama 104 queda libre para otro paciente");
    expect(textoCamaAlSalir(null, null)).toBeNull();
  });
});

describe("Regresó sin cama (0180)", () => {
  const salio = merida("2026-11-30T10:30").toISOString();

  it("ofrece primero la que tenía si sigue libre (un toque), luego las libres y en espera", () => {
    const pasos = pasosRegreso({ rh: AHORA }, ahora, salio, {
      liberada: "104",
      libres: ["102", "104"],
    });
    expect(pasos.map((p) => p.id)).toEqual(["rh", "rc"]);
    // "Ahora" ya no guarda solo: falta la cama.
    expect(pasos[0].opciones?.[0].inmediata).toBeFalsy();
    const rc = pasos[1];
    expect(rc.opciones?.map((o) => o.valor)).toEqual(["104", "102", ESPERA]);
    expect(rc.opciones?.[0]).toMatchObject({
      titulo: "104 · su cama",
      sugerida: true,
      inmediata: true,
    });
    expect(rc.ayuda).toBe("Su cama 104 se liberó y sigue libre.");
  });

  it("si su cama ya la ocupa otro, lo dice y ofrece las libres", () => {
    const rc = pasosRegreso({}, ahora, salio, { liberada: "104", libres: ["102"] })[1];
    expect(rc.ayuda).toBe("Su cama 104 se liberó y ya la ocupa otro.");
    expect(rc.opciones?.map((o) => o.valor)).toEqual(["102", ESPERA]);
  });

  it("sin camas libres lo dice claro y solo queda en espera (no inventa camas)", () => {
    const rc = pasosRegreso({}, ahora, salio, { liberada: "104", libres: [] })[1];
    expect(rc.ayuda).toMatch(/^No hay camas libres/);
    expect(rc.rejilla).toBe(false);
    expect(rc.opciones?.map((o) => o.valor)).toEqual([ESPERA]);
    expect(rc.opciones?.[0].titulo).toBe("Sin cama · espera en Urgencias");
  });

  it("lo elegido: la cama o en espera", () => {
    expect(destinoDeRegreso({ rc: "104" })).toEqual({ cama: "104" });
    expect(destinoDeRegreso({ rc: ESPERA })).toEqual({ enEspera: true });
    expect(destinoDeRegreso({}, { valor: "102" })).toEqual({ cama: "102" });
    expect(destinoDeRegreso({})).toBeNull();
  });

  it("sin cama que pedir, «Regresó antes» sigue siendo de un toque", () => {
    const pasos = pasosRegreso({}, ahora, salio);
    expect(pasos.map((p) => p.id)).toEqual(["rh"]);
    expect(pasos[0].opciones?.[0].inmediata).toBe(true);
  });
});
