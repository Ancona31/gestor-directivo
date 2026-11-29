import { describe, expect, it } from "vitest";
import {
  comprobarAnioConFecha,
  comprobarEdadConAnio,
  comprobarNombreConCurp,
  comprobarVerificadorNss,
  datosDeCurp,
} from "./comprobar";
import { CARTILLA_DE_PRUEBA, lecturaFalsa } from "./falso";
import {
  nombreCompleto,
  normalizarAgregadoLeido,
  normalizarNssLeido,
  normalizarRenglonNombre,
} from "./normalizar";
import { procesarLectura } from "./procesar";
import type { LecturaCruda, RenglonLeido } from "./tipos";

const HOY = "2026-11-29";
const bien = (texto: string): RenglonLeido => ({
  texto,
  estado: "legible",
  obstruccion: "ninguna",
});

function conRenglones(cambios: Partial<LecturaCruda["renglones"]>): LecturaCruda {
  const base = lecturaFalsa("limpia");
  return { ...base, renglones: { ...base.renglones, ...cambios } };
}

describe("normalización", () => {
  it("NSS como lo imprime la cartilla → 10 dígitos + verificador", () => {
    const n = normalizarNssLeido("9900000012 - 7");
    expect(n).toMatchObject({ diez: "9900000012", verificador: "7", diezCompletos: true });
    expect(n.corregido).toBe(false);
  });

  it("NSS con los 11 seguidos o sin verificador", () => {
    expect(normalizarNssLeido("99000000127")).toMatchObject({
      diez: "9900000012",
      verificador: "7",
    });
    expect(normalizarNssLeido("9900000012")).toMatchObject({
      verificador: "",
      diezCompletos: true,
    });
  });

  it("NSS: letras parecidas se cambian y se informa; lo raro queda como ?", () => {
    const n = normalizarNssLeido("99OOOOOO12 - 7");
    expect(n.diez).toBe("9900000012");
    expect(n.corregido).toBe(true);
    expect(normalizarNssLeido("99000#0012 - 7")).toMatchObject({
      diez: "99000?0012",
      extrano: true,
    });
  });

  it("agregado: 8 caracteres por posición; nunca elige un régimen", () => {
    expect(normalizarAgregadoLeido("1m1990or")).toMatchObject({
      texto: "1M1990OR",
      corregido: false,
    });
    expect(normalizarAgregadoLeido("1M199O0R")).toMatchObject({
      texto: "1M1990OR",
      corregidoEn: expect.arrayContaining(["anio", "regimen"]),
    });
    expect(normalizarAgregadoLeido("1M1990OK").texto).toBe("1M1990??");
    expect(normalizarAgregadoLeido("1M199OR").longitudCorrecta).toBe(false);
  });

  it("nombre: mayúscula inicial y partículas en minúscula; orden nombres + apellidos", () => {
    expect(normalizarRenglonNombre("DE LA PRUEBA SIMULADO").texto).toBe("De la Prueba Simulado");
    expect(normalizarRenglonNombre("PÉREZ-GIL  ÑÚÑEZ").texto).toBe("Pérez-Gil Ñúñez");
    expect(normalizarRenglonNombre("PRU?BA").texto).toBe("Pru?ba");
    expect(normalizarRenglonNombre("PRUEBA 3").extrano).toBe(true);
    expect(nombreCompleto("Paciente", "Prueba Ficticio")).toBe("Paciente Prueba Ficticio");
  });
});

describe("comprobaciones cruzadas", () => {
  const curp = datosDeCurp(CARTILLA_DE_PRUEBA.curp);

  it("la CURP de prueba es válida y solo da año, sexo e iniciales", () => {
    expect(curp).toEqual({ anio: 1990, sexo: "M", iniciales: "PUFP" });
    expect(datosDeCurp("PUFP900315HYNRCC09")).toBeNull(); // verificador mal leído: no se usa
    expect(datosDeCurp("PUFP9003?5HYNRCC08")).toBeNull();
  });

  it("Luhn del NSS", () => {
    expect(comprobarVerificadorNss("9900000012", "7")).toBe("coincide");
    expect(comprobarVerificadorNss("9900000072", "7")).toBe("no_coincide");
    expect(comprobarVerificadorNss("9900000012", "")).toBe("sin_datos");
  });

  it("año del agregado contra la casilla AÑO (4 o 2 dígitos)", () => {
    expect(comprobarAnioConFecha(1990, "1990")).toBe("coincide");
    expect(comprobarAnioConFecha(1990, "90")).toBe("coincide");
    expect(comprobarAnioConFecha(1990, "1991")).toBe("no_coincide");
    expect(comprobarAnioConFecha(1990, "19?0")).toBe("sin_datos");
  });

  it("edad impresa: puede ser de cuando se imprimió, no mayor a la posible hoy", () => {
    expect(comprobarEdadConAnio("021", 1990, 2026)).toBe("coincide");
    expect(comprobarEdadConAnio("037", 1990, 2026)).toBe("coincide");
    expect(comprobarEdadConAnio("045", 1990, 2026)).toBe("no_coincide");
  });

  it("iniciales del nombre contra la CURP, con partículas y José/María", () => {
    expect(comprobarNombreConCurp("Prueba Ficticio", "Paciente", curp)).toBe("coincide");
    expect(comprobarNombreConCurp("Prueba Ficticio", "Daniel", curp)).toBe("no_coincide");
    const p3 = datosDeCurp("PUSL010720HYNRMSA2");
    expect(comprobarNombreConCurp("De la Prueba Simulado", "José Luis", p3)).toBe("coincide");
    const p2 = datosDeCurp("EEDE851102MYNJML09");
    expect(comprobarNombreConCurp("Ejemplo Demostracion", "Maria Elena", p2)).toBe("coincide");
  });
});

describe("procesarLectura", () => {
  it("cartilla limpia: los tres campos seguros y en el formato de la app", () => {
    const r = procesarLectura(lecturaFalsa("limpia"), { hoy: HOY });
    expect(r.nombre).toMatchObject({ valor: "Paciente Prueba Ficticio", confianza: "segura" });
    expect(r.nss).toMatchObject({ valor: "9900000012", verificador: "7", confianza: "segura" });
    expect(r.agregado).toMatchObject({ valor: "1M1990OR", confianza: "segura", correccion: null });
    expect(r.avisos).toEqual([]);
    expect(Object.values(r.comprobaciones)).not.toContain("no_coincide");
  });

  it("no devuelve CURP, edad ni fecha de nacimiento", () => {
    const texto = JSON.stringify(procesarLectura(lecturaFalsa("limpia"), { hoy: HOY }));
    expect(texto).not.toContain(CARTILLA_DE_PRUEBA.curp);
    expect(texto).not.toContain("900315");
    expect(texto).not.toContain("021");
  });

  it("sello encima del nombre: dudoso con el motivo, sin completar las letras", () => {
    const r = procesarLectura(lecturaFalsa("sello_en_nombre"), { hoy: HOY });
    expect(r.nombre.confianza).toBe("dudosa");
    expect(r.nombre.valor).toBe("Paciente Pru?ba Fic?icio");
    expect(r.nombre.motivos[0]).toBe("Un sello tapa el nombre.");
    // La CURP también quedó tapada: no se usa para comprobar.
    expect(r.comprobaciones.nombreConCurp).toBe("sin_datos");
  });

  it("sello sobre el nombre aunque se lea y cuadren las iniciales: dudoso", () => {
    const r = procesarLectura(
      conRenglones({
        apellidos: { texto: "PRUEBA FICTICIO", estado: "legible", obstruccion: "sello" },
      }),
      { hoy: HOY },
    );
    expect(r.comprobaciones.nombreConCurp).toBe("coincide");
    expect(r.nombre.confianza).toBe("dudosa");
  });

  it("sello sobre el NSS legible y confirmado por el verificador: seguro", () => {
    const r = procesarLectura(
      conRenglones({ nss: { texto: "9900000012 - 7", estado: "legible", obstruccion: "sello" } }),
      { hoy: HOY },
    );
    expect(r.nss.confianza).toBe("segura");
  });

  it("dígito mal leído: el verificador no coincide → dudoso, valor tal cual", () => {
    const r = procesarLectura(lecturaFalsa("digito_mal_leido"), { hoy: HOY });
    expect(r.nss.confianza).toBe("dudosa");
    expect(r.nss.valor).toBe("9900000072");
    expect(r.nss.motivos).toContain("El dígito verificador no coincide: revisa los 11 dígitos.");
  });

  it("sin verificador legible: dudoso aunque los 10 dígitos se lean", () => {
    const r = procesarLectura(lecturaFalsa("sin_verificador"), { hoy: HOY });
    expect(r.nss.confianza).toBe("dudosa");
    expect(r.nss.motivos[0]).toBe("Una grapa tapa el NSS.");
  });

  it("agregado que contradice la CURP (año y sexo): dudoso, no se corrige", () => {
    const r = procesarLectura(lecturaFalsa("agregado_contradice_curp"), { hoy: HOY });
    expect(r.agregado).toMatchObject({ valor: "1F1991OR", confianza: "dudosa", correccion: null });
    expect(r.agregado.motivos).toEqual(
      expect.arrayContaining([
        "El año del agregado no coincide con la CURP.",
        "El sexo del agregado no coincide con la CURP.",
        "El año del agregado no coincide con la fecha de nacimiento.",
      ]),
    );
  });

  it("O en el año del agregado: corregido con la CURP si cuadra sin ambigüedad", () => {
    const r = procesarLectura(conRenglones({ agregado: bien("1M199OOR") }), { hoy: HOY });
    expect(r.agregado.valor).toBe("1M1990OR");
    expect(r.agregado.confianza).toBe("segura");
    expect(r.agregado.correccion).toMatch(/^Corregido con la CURP/);
  });

  it("O en el año sin CURP ni fecha que lo confirmen: dudoso", () => {
    const r = procesarLectura(
      conRenglones({
        agregado: bien("1M199OOR"),
        curp: { texto: null, estado: "ilegible", obstruccion: "sello" },
        nacimiento_anio: { texto: null, estado: "ilegible", obstruccion: "ninguna" },
      }),
      { hoy: HOY },
    );
    expect(r.agregado.confianza).toBe("dudosa");
    expect(r.agregado.correccion).toBeNull();
  });

  it("régimen leído 0R: la única forma válida es OR → corregido por el formato y dicho", () => {
    const r = procesarLectura(conRenglones({ agregado: bien("1M19900R") }), { hoy: HOY });
    expect(r.agregado).toMatchObject({ valor: "1M1990OR", confianza: "segura" });
    expect(r.agregado.correccion).toMatch(/^Corregido por el formato/);
  });

  it("dígito inicial parecido (I en vez de 1): no hay con qué comprobarlo → dudoso", () => {
    const r = procesarLectura(conRenglones({ agregado: bien("IM1990OR") }), { hoy: HOY });
    expect(r.agregado).toMatchObject({ valor: "1M1990OR", confianza: "dudosa" });
  });

  it("CURP con O por 0: se usa solo si su verificador la confirma", () => {
    expect(datosDeCurp("PUFP9OO315HYNRCCO8")).toEqual({ anio: 1990, sexo: "M", iniciales: "PUFP" });
    expect(datosDeCurp("PUFP9OO315HYNRCCO9")).toBeNull();
    // Verificador leído como letra parecida: vale el dígito calculado si esa letra puede serlo.
    expect(datosDeCurp("PUFP9OO315HYNRCCOS")?.anio).toBe(1990);
    expect(datosDeCurp("PUFP9OO315HYNRCCOZ")).toBeNull();
  });

  it("letra en el NSS que el verificador confirma: corregida y segura", () => {
    const r = procesarLectura(conRenglones({ nss: bien("99OOOOOO12 - 7") }), { hoy: HOY });
    expect(r.nss).toMatchObject({ valor: "9900000012", confianza: "segura" });
    expect(r.nss.correccion).not.toBeNull();
  });

  it("edad impresa imposible para el año del agregado: dudoso", () => {
    const r = procesarLectura(conRenglones({ edad: bien("061") }), { hoy: HOY });
    expect(r.agregado.confianza).toBe("dudosa");
    expect(r.agregado.motivos).toContain("La edad impresa no cuadra con el año del agregado.");
  });

  it("iniciales que no coinciden con la CURP: nombre dudoso", () => {
    const r = procesarLectura(conRenglones({ nombres: bien("DANIEL") }), { hoy: HOY });
    expect(r.nombre.confianza).toBe("dudosa");
    expect(r.nombre.motivos).toContain("Las iniciales no coinciden con la CURP.");
  });

  it("no es cartilla: nada que prellenar y un aviso", () => {
    const r = procesarLectura(lecturaFalsa("no_es_cartilla"), { hoy: HOY });
    expect(r.nombre.confianza).toBe("no_leida");
    expect(r.nss).toMatchObject({ valor: "", confianza: "no_leida" });
    expect(r.avisos[0]).toMatch(/no parece una cartilla/);
  });

  it("sin CURP ni fecha legibles, ningún campo queda 'segura' por sí solo salvo el NSS con Luhn", () => {
    const r = procesarLectura(
      conRenglones({
        curp: { texto: null, estado: "ilegible", obstruccion: "ninguna" },
        nacimiento_anio: { texto: null, estado: "ilegible", obstruccion: "ninguna" },
      }),
      { hoy: HOY },
    );
    expect(r.nss.confianza).toBe("segura");
    expect(r.agregado.confianza).toBe("dudosa");
    expect(r.agregado.motivos).toContain(
      "No se pudo comprobar con la CURP ni con la fecha de nacimiento.",
    );
    expect(r.nombre.confianza).toBe("dudosa");
    expect(r.nombre.motivos).toContain("No se pudo comprobar con la CURP.");
  });

  it("signos sueltos en el nombre (rayas, pliegues) se quitan y queda dudoso", () => {
    expect(normalizarRenglonNombre("EJEMPLO - DEMOSTRACION .")).toEqual({
      texto: "Ejemplo Demostracion",
      extrano: true,
    });
    const r = procesarLectura(conRenglones({ apellidos: bien("PRUEBA - FICTICIO") }), { hoy: HOY });
    expect(r.nombre).toMatchObject({ valor: "Paciente Prueba Ficticio", confianza: "dudosa" });
  });

  it("año del agregado en el futuro: dudoso", () => {
    const r = procesarLectura(conRenglones({ agregado: bien("1M2030OR") }), { hoy: HOY });
    expect(r.agregado.confianza).toBe("dudosa");
    expect(r.agregado.motivos).toContain("El año del agregado no es posible.");
  });
});
