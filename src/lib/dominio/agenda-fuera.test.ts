import { describe, expect, it } from "vitest";
import {
  accionesDe,
  cuentaParaElPin,
  diasDeLaHoja,
  insigniasDe,
  leFaltaSuPin,
  textoSinCodigo,
} from "@/lib/acceso/accesos-jefatura";
import { mensajeParaCompartir } from "@/lib/acceso/mensaje-codigo";
import { periodoDeFuera } from "./agenda";
import { fueraListo, personasParaElegir, type PersonaCaptura } from "./agenda-captura";
import { ZONA_HORARIA } from "./fechas";

const HOY = "2026-12-20";
const dias = (desde: string, hasta: string) => ({ desde, hasta });

describe("suplente de fuera", () => {
  it("sus días: los de ahora, los que siguen o los últimos", () => {
    const antes = dias("2026-12-01", "2026-12-05");
    const ahora = dias("2026-12-20", "2026-12-22");
    const luego = dias("2026-12-28", "2027-01-05");
    expect(periodoDeFuera([], HOY)).toBeNull();
    expect(periodoDeFuera([luego, antes, ahora], HOY)).toMatchObject({ ...ahora, cuando: "ahora" });
    expect(periodoDeFuera([luego, antes], HOY)).toMatchObject({ ...luego, cuando: "despues" });
    expect(periodoDeFuera([dias("2026-11-01", "2026-11-02"), antes], HOY)).toMatchObject({
      ...antes,
      cuando: "antes",
    });
  });

  it("en Accesos dice sus fechas, y su código se da desde seis días antes", () => {
    const p = (
      desde: string,
      hasta: string,
      estado: "activo" | "falta_pin" | "termina_rotacion",
    ) => ({
      estado,
      fin: null,
      faltaFoto: false,
      fuera: periodoDeFuera([dias(desde, hasta)], HOY),
      codigo: null,
      equipos: 0,
      grupo: "medico_base" as const,
    });
    const dice = (x: ReturnType<typeof p>) => insigniasDe(x, 2026).map((i) => i.texto);
    const actual = p("2026-12-19", "2026-12-22", "termina_rotacion");
    expect(dice(actual)).toEqual(["De fuera, hasta el 22 dic"]);
    expect(accionesDe(actual, HOY)).toEqual(["codigo_pin", "telefono", "cerrar_equipos"]);

    const cerca = p("2026-12-26", "2026-12-28", "falta_pin");
    expect(dice(cerca)).toEqual(["Falta crear PIN", "De fuera, desde el 26 dic"]);
    expect(textoSinCodigo(cerca, HOY, 2026)).toBeNull();
    const lejos = p("2026-12-27", "2026-12-28", "falta_pin");
    expect(textoSinCodigo(lejos, HOY, 2026)).toBe("Su código se manda desde el 21 dic");
    expect(accionesDe(lejos, HOY)).toEqual(["telefono"]);

    const pasado = p("2026-12-01", "2026-12-05", "falta_pin");
    expect(dice(pasado)).toEqual(["De fuera, sin acceso"]);
    expect(accionesDe(pasado, HOY)).toEqual(["telefono"]);

    // Solo se reclama su PIN a quien hoy puede tener código, y solo cuenta en sus días.
    expect([actual, cerca, lejos, pasado].map((x) => leFaltaSuPin(x, HOY))).toEqual([
      false,
      true,
      false,
      false,
    ]);
    expect([actual, cerca, lejos, pasado].map(cuentaParaElPin)).toEqual([
      true,
      false,
      false,
      false,
    ]);
    // El código de PIN nuevo dura minutos: desde su primer día.
    const conPin = p("2026-12-26", "2026-12-28", "termina_rotacion");
    expect(accionesDe(conPin, HOY)).toEqual(["telefono", "cerrar_equipos"]);
    expect(textoSinCodigo(conPin, HOY, 2026)).toBe("Su código se manda desde el 26 dic");
    // La hoja impresa dice desde qué día entra.
    expect(diasDeLaHoja(cerca)).toEqual({ fin: "2026-12-28", desde: "2026-12-26" });
    expect(diasDeLaHoja(actual)).toEqual({ fin: "2026-12-22", desde: null });

    // Al del servicio no le cambia nada.
    expect(leFaltaSuPin({ estado: "falta_pin" }, HOY)).toBe(true);
    expect(cuentaParaElPin({})).toBe(true);
    expect(diasDeLaHoja({ fin: "2027-02-28" })).toEqual({ fin: "2027-02-28", desde: null });
    expect(textoSinCodigo({}, HOY)).toBeNull();
  });

  it("el mensaje de su código dice desde qué día sirve", () => {
    const m = mensajeParaCompartir({
      nombre: "Dr. Suplente Prueba",
      servicio: "Servicio Demo",
      direccion: "entrar.ejemplo.mx/h/demo",
      codigo: "0000",
      tipo: "alta",
      venceEn: "2026-12-27T18:00:00Z",
      desde: "2026-12-26",
      zona: ZONA_HORARIA,
      ahora: new Date("2026-12-20T18:00:00Z"),
    });
    expect(m).toContain("Sirve una vez desde el 26 dic y vence el 27 dic.");
  });

  it("pide nombre y matrícula, y no se ofrece como quien se ausenta", () => {
    expect(fueraListo({ nombre: " Dr. Prueba ", matricula: "7100-0001" })).toBe(true);
    expect(fueraListo({ nombre: "Dr", matricula: "71000001" })).toBe(false);
    expect(fueraListo({ nombre: "Dr. Prueba", matricula: "1234" })).toBe(false);
    const persona = (id: string, deFuera: boolean): PersonaCaptura => ({
      id,
      nombre: `Persona ${id}`,
      tipo: "medico_base",
      grado: null,
      deFuera,
    });
    const para = {
      personas: [persona("a", false), persona("b", true)],
      recientes: ["b"],
      vacaciones: [],
      quirofano: {},
    };
    for (const texto of ["", "persona"])
      expect(personasParaElegir(para, texto).flatMap((g) => g.personas.map((p) => p.id))).toEqual([
        "a",
      ]);
  });
});
