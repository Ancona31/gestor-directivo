import { describe, expect, it } from "vitest";
import {
  colegiadaVecina,
  diaDeRuta,
  diaVecino,
  mesDeRuta,
  rangoDeColegiada,
  rutaDelDiaAnterior,
  rutaDelMesAnterior,
  textoCirugias,
  textoGuardada,
  textoGuardadaCorto,
  tituloDeColegiada,
  tituloDelDia,
  vecinasDe,
} from "./copias";

const tomada = (tomadoEn: string, zonaHoraria: string) => ({
  tomadoEn,
  programadoPara: tomadoEn,
  zonaHoraria,
});

describe("cuándo se guardó", () => {
  it("se lee en la hora del hospital que la guardó", () => {
    // El mismo instante: 23:59 del lunes 11 en uno y 21:59 en el otro.
    const instante = "2027-01-12T05:59:10Z";
    expect(textoGuardada(tomada(instante, "America/Mexico_City"))).toBe(
      "Guardada el lunes 11 a las 23:59",
    );
    expect(textoGuardadaCorto(tomada(instante, "America/Mexico_City"))).toBe(
      "Guardada lun 11, 23:59",
    );
    expect(textoGuardadaCorto(tomada(instante, "America/Tijuana"))).toBe("Guardada lun 11, 21:59");
  });

  it("si se tomó tarde, dice la hora en que se tomó", () => {
    expect(textoGuardada(tomada("2027-01-12T07:05:00Z", "America/Mexico_City"))).toBe(
      "Guardada el martes 12 a la 1:05",
    );
  });

  it("cuenta las cirugías", () => {
    expect([0, 1, 4].map(textoCirugias)).toEqual(["sin cirugías", "1 cirugía", "4 cirugías"]);
  });
});

describe("títulos", () => {
  it("un día y sus vecinos", () => {
    expect(tituloDelDia("2027-01-12")).toBe("Martes 12 de enero de 2027");
    expect(diaVecino("2027-01-13")).toBe("Mié 13");
  });

  it("una colegiada, dentro de un mes, entre dos y entre dos años", () => {
    const unMes = { desde: "2027-01-08", hasta: "2027-01-14" };
    expect(rangoDeColegiada(unMes)).toBe("Viernes 8 al jueves 14 de enero");
    expect(tituloDeColegiada(unMes)).toBe("Colegiada del viernes 8 al jueves 14 de enero de 2027");
    expect(colegiadaVecina(unMes)).toBe("8 al 14 de enero");
    const dosMeses = { desde: "2027-01-29", hasta: "2027-02-04" };
    expect(tituloDeColegiada(dosMeses)).toBe(
      "Colegiada del viernes 29 de enero al jueves 4 de febrero de 2027",
    );
    const dosAnios = { desde: "2026-12-28", hasta: "2027-01-03" };
    expect(rangoDeColegiada(dosAnios)).toBe("Lunes 28 de diciembre al domingo 3 de enero");
    expect(tituloDeColegiada(dosAnios)).toBe(
      "Colegiada del lunes 28 de diciembre de 2026 al domingo 3 de enero de 2027",
    );
  });
});

describe("pasar de una a otra", () => {
  const c = (id: string, desde: string) => ({ id, desde });
  const copias = [c("c", "2027-01-15"), c("b", "2027-01-08"), c("a", "2027-01-01")];
  it("por su primer día, sin importar el orden en que lleguen", () => {
    expect(vecinasDe(copias, "b")).toEqual({ anterior: copias[2], siguiente: copias[0] });
    expect(vecinasDe(copias, "a").anterior).toBeNull();
    expect(vecinasDe(copias, "c").siguiente).toBeNull();
    expect(vecinasDe(copias, "x")).toEqual({ anterior: null, siguiente: null });
  });
});

describe("rutas", () => {
  it("van y vienen", () => {
    expect(rutaDelMesAnterior(2027, 1)).toBe("/quirofano/anteriores/2027/01");
    expect(rutaDelDiaAnterior("2027-01-12")).toBe("/quirofano/anteriores/2027/01/12");
    expect(mesDeRuta("2027", "01")).toEqual({ anio: 2027, mes: 1 });
    expect(diaDeRuta("2027", "01", "12")).toBe("2027-01-12");
  });

  it("lo que no es una fecha no se busca", () => {
    for (const [a, m] of [
      ["27", "01"],
      ["2027", "1"],
      ["2027", "13"],
      ["2027", "00"],
    ])
      expect(mesDeRuta(a, m)).toBeNull();
    expect(diaDeRuta("2027", "02", "30")).toBeNull();
    expect(diaDeRuta("2027", "02", "x")).toBeNull();
  });
});
