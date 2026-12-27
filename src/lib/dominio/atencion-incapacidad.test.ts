import { describe, expect, it } from "vitest";
import { aQueViene, filtroDe, type Caso } from "./atencion";
import {
  armarHoja,
  COMPROBANTE_VACIO,
  conLosDeFabrica,
  errorDelComprobante,
  errorDeTexto,
  folioDeComprobante,
  leerComprobantes,
  leerTextosGuardados,
  limpiarTexto,
  LARGO_DONDE,
  LARGO_LLEVA,
  LARGO_OBLIGATORIO,
  largoDeMas,
  OPCIONES,
  resumenDeTexto,
  TEXTOS_DE_FABRICA,
} from "./atencion-incapacidad";

const lleno = {
  medico: "m",
  detalle: "Dice 3 y debe decir 5",
  empresa: "Empresa de Prueba",
  de: "2026-12-01",
  a: "2026-12-03",
};

describe("los textos de Incapacidad", () => {
  it("los de fábrica caben y se pueden guardar tal cual", () => {
    for (const o of OPCIONES) {
      const t = limpiarTexto(o, TEXTOS_DE_FABRICA[o]);
      expect(t).toEqual(TEXTOS_DE_FABRICA[o]);
      expect(errorDeTexto(o, t)).toBeNull();
      expect(t.donde.length).toBeLessThanOrEqual(LARGO_DONDE);
      expect(t.mas.length).toBeLessThanOrEqual(largoDeMas(o));
      expect(t.lleva.length).toBeLessThanOrEqual(LARGO_LLEVA);
      expect((t.obligatorio ?? "").length).toBeLessThanOrEqual(LARGO_OBLIGATORIO);
      expect("obligatorio" in t).toBe(o === "st2");
    }
  });

  it("lo que cambió el jefe manda; lo demás, de fábrica", () => {
    const textos = conLosDeFabrica(
      leerTextosGuardados({ error: { donde: "Consultorio 4", mas: "", lleva: "" } }),
    );
    expect(textos.error).toEqual({ donde: "Consultorio 4", mas: "", lleva: "" });
    expect(textos.dias).toBe(TEXTOS_DE_FABRICA.dias);
    expect(resumenDeTexto(textos.error)).toBe("Consultorio 4");
    expect(resumenDeTexto(textos.dias)).toMatch(/ · lleva 3 cosas$/);
    expect(resumenDeTexto(textos.st2)).toMatch(/ · lleva 2 cosas$/);
    expect(resumenDeTexto({ donde: "Ventanilla", mas: "", lleva: "Su hoja" })).toBe(
      "Ventanilla · lleva 1 cosa",
    );
  });

  it("quita renglones vacíos y pide a dónde ir y lo obligatorio", () => {
    const t = limpiarTexto("st2", {
      donde: " Aquí ",
      mas: "",
      lleva: "a\n\n b ",
      obligatorio: " ",
    });
    expect(t).toEqual({ donde: "Aquí", mas: "", lleva: "a\nb", obligatorio: "" });
    expect(errorDeTexto("st2", t)).toMatch(/obligatorio/);
    expect(errorDeTexto("dias", { ...t, donde: "" })).toMatch(/a dónde ir/);
  });
});

describe("el comprobante", () => {
  it("cada uno pide lo suyo, y dice qué falta", () => {
    for (const tipo of ["error", "dias", "st2"] as const) {
      expect(errorDelComprobante(tipo, lleno)).toBeNull();
      expect(errorDelComprobante(tipo, COMPROBANTE_VACIO)?.campo).toBe("medico");
    }
    const solo = { ...COMPROBANTE_VACIO, medico: "m" };
    expect(errorDelComprobante("st2", solo)).toBeNull();
    expect(errorDelComprobante("error", solo)?.campo).toBe("detalle");
    expect(errorDelComprobante("dias", solo)?.campo).toBe("de");
    expect(errorDelComprobante("dias", { ...lleno, a: "2026-11-30" })?.campo).toBe("a");
    expect(errorDelComprobante("dias", { ...lleno, de: "2026-13-41" })?.campo).toBe("de");
    expect(errorDelComprobante("error", { ...lleno, empresa: " " })?.campo).toBe("empresa");
  });

  it("los suyos, con su dirección; el que ya no se puede armar no sale", () => {
    const datos = [
      { id: "a", tipo: "st2", version_clave: 1, medico: "m", secreto: "x" },
      { id: "b", tipo: "dias", version_clave: 9, medico: "m" },
    ];
    expect(leerComprobantes(datos, (id, v) => (v === 1 ? `t-${id}` : null))).toEqual([
      { ...COMPROBANTE_VACIO, tipo: "st2", token: "t-a", medico: "m" },
    ]);
  });
});

describe("la hoja", () => {
  const qr = { lado: 1, d: "M0 0" };
  const documento = {
    tipo: "dias",
    anio: 2026,
    numero: 7,
    fecha: "2026-12-28",
    vence: "2027-01-27",
    medico: "Dr. Prueba Uno",
    paciente: "María Prueba Sol",
    nss: "0000000014",
    agregado: "1F1980OR",
    detalle: null,
    empresa: "Empresa de Prueba",
    de: "2026-12-01",
    a: "2026-12-03",
  };
  const identidad = { unidad: "Hospital", servicio: "Servicio", instituciones: ["Uno", "Dos"] };
  const abrir = (d: object = {}) => {
    const la = armarHoja(
      {
        estado: "abierta",
        documento: { ...documento, ...d },
        identidad: { ...identidad, logo: "r" },
      },
      qr,
    );
    if (la.estado !== "abierta") throw new Error("cerrada");
    return la.hoja;
  };
  const suyos = (d: object = {}) => {
    const { cuerpo } = abrir(d);
    return "datos" in cuerpo ? cuerpo.datos : [];
  };

  it("dice lo que pidió, con su folio y hasta cuándo sirve", () => {
    const h = abrir();
    expect(h).toMatchObject({
      institucion: "Uno · Dos",
      folio: "INC-2026-007",
      fecha: "28 de diciembre de 2026",
      vence: "27 de enero de 2027",
      afiliacion: "0000 00 0014 1F1980OR",
      logos: { principal: true, secundario: false },
    });
    expect(suyos().map((d) => d.valor)).toEqual([
      "Del 1 de diciembre de 2026 al 3 de diciembre de 2026",
      "Empresa de Prueba",
      expect.stringContaining("3 incapacidades"),
    ]);
    expect(suyos({ a: "2026-12-01" })[0].valor).toBe("El 1 de diciembre de 2026");
    const st2 = suyos({ tipo: "st2", empresa: null, de: null, a: null });
    expect(st2.map((d) => d.rotulo)).toEqual(["Presenta, obligatorio"]);
    expect(folioDeComprobante(2027, 1234)).toBe("INC-2027-1234");
  });

  it("la solicitud de cambio lleva el folio de su queja y por qué, sin la queja", () => {
    const h = abrir({
      tipo: "cambio",
      numero: 118,
      clave: "K7QX",
      detalle: "Quiero otra opinión.",
      queja: "x",
    });
    expect(h).toMatchObject({
      titulo: "Solicitud de cambio de médico tratante",
      folio: "2026-118-K7QX",
      medico: "Dr. Prueba Uno",
    });
    expect(h.cuerpo).toEqual({ motivo: "Quiero otra opinión." });
  });

  it("cerrada no dice nada más", () => {
    expect(armarHoja({ estado: "no_disponible", documento }, qr)).toEqual({
      estado: "no_disponible",
    });
    expect(armarHoja({ estado: "espera" }, qr)).toEqual({ estado: "espera" });
    expect(armarHoja(null, qr)).toEqual({ estado: "no_disponible" });
  });
});

it("en la lista del jefe, a qué viene y en qué filtro cae", () => {
  expect(aQueViene("incapacidad", { opcion: "st2" } as Caso)).toBe("No me dieron mi formato ST-2");
  expect(aQueViene("conflicto", { queja: { medico: "Dr. Prueba" } } as Caso)).toBe(
    "Queja con Dr. Prueba",
  );
  expect(aQueViene("piso", null)).toBeTruthy();
  expect((["incapacidad", "piso", "otro", "conflicto"] as const).map(filtroDe)).toEqual([
    "incapacidad",
    "piso",
    "otro",
    "conflicto",
  ]);
});
