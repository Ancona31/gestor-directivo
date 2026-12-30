import { describe, expect, it } from "vitest";
import { afiliacionDeLaCola, protocoloDeLaCola, tituloProtocolo } from "./ficha-cola";
import type { FichaCola, ItemColaMs, PuntoFichaCola } from "./tipos";

const HOY = "2026-12-30";
const punto = (p: Partial<PuntoFichaCola> & Pick<PuntoFichaCola, "punto">): PuntoFichaCola => ({
  estado: "si",
  fecha: "2026-12-10",
  vence: "2027-06-27",
  textos: [],
  ...p,
});
const item = (ficha: Partial<FichaCola> | undefined, donadores: 0 | 1 | 2 = 0) =>
  ({
    paciente: { nombre: "Ana Ficticia", iniciales: "A. F.", edad: 47, nss: "9800000001" },
    protocolo: { donadores },
    ficha: ficha && {
      agregado: "1F1979OR",
      cie10: "S72.0",
      diagnostico: "Fractura",
      puntos: [punto({ punto: "laboratorios" })],
      sangre: null,
      ...ficha,
    },
  }) as unknown as ItemColaMs;
const textos = (i: ItemColaMs) =>
  protocoloDeLaCola(i, HOY)!.map((r) => `${r.clave} ${r.estado}: ${r.texto}`);

describe("los detalles de la cola", () => {
  it("cada punto dice hasta cuándo vale, cuándo venció o por qué falta", () => {
    const i = item({
      puntos: [
        punto({ punto: "laboratorios", estado: "falta", vence: "2026-12-20" }),
        punto({ punto: "vpo" }),
        punto({ punto: "vpa", estado: "falta", textos: ["Le pidieron otro al suspenderla"] }),
        punto({
          punto: "otro",
          estado: "falta",
          fecha: null,
          vence: null,
          textos: ["Falta A", "Falta B"],
        }),
      ],
    });
    expect(textos(i)).toEqual([
      "laboratorios falta: Vencieron el 20 de diciembre",
      "vpo si: Vigente hasta el 27 de junio",
      "vpa falta: Le pidieron otro al suspenderla",
      "otro falta: Falta A · Falta B",
      "donadores no_pide: No se pidió sangre",
    ]);
    expect(tituloProtocolo(protocoloDeLaCola(i, HOY)!)).toBe("Protocolo: faltan 3");
  });

  it("de Piso: la valoración dice su día; lo que no se pide no cuenta como falta", () => {
    const i = item({
      puntos: [
        punto({ punto: "vpa", vence: null }),
        punto({ punto: "vpo", estado: "no_pide", fecha: null, vence: null }),
        punto({ punto: "laboratorios", estado: "falta", fecha: null, vence: null }),
      ],
    });
    expect(textos(i).slice(0, 3)).toEqual([
      "vpa si: Del 10 de diciembre",
      "vpo no_pide: No se le pide",
      "laboratorios falta: Falta",
    ]);
    expect(tituloProtocolo(protocoloDeLaCola(i, HOY)!)).toBe("Protocolo: falta 1");
  });

  it("los donadores solo faltan si se pidió sangre, y basta uno", () => {
    expect(textos(item({ sangre: 2 })).at(-1)).toBe(
      "donadores falta: Se pidieron 2 paquetes · ningún donador",
    );
    expect(textos(item({ sangre: 1 })).at(-1)).toBe(
      "donadores falta: Se pidió 1 paquete · ningún donador",
    );
    expect(textos(item({ sangre: 2 }, 1)).at(-1)).toBe(
      "donadores si: 1 donador · se pidieron 2 paquetes",
    );
    expect(textos(item({}, 2)).at(-1)).toBe("donadores si: 2 donadores");
    // En Piso ya dijeron que están, aunque aquí nadie haya puesto cuántos.
    expect(textos(item({ sangre: 2, sangreLista: true })).at(-1)).toBe(
      "donadores si: Se pidieron 2 paquetes · en Piso ya están los donadores",
    );
    expect(tituloProtocolo(protocoloDeLaCola(item({}), HOY)!)).toBe("Protocolo completo");
  });

  it("dice lo que cuenta Piso, sin cambiar lo de la mesa", () => {
    const piso = (pedidos: number, llegaron: number, mas = {}) => ({
      sangre: pedidos || null,
      sangreLista: llegaron > 0,
      donadoresPiso: { pedidos, llegaron, sinNumero: false, contestado: true, ...mas },
    });
    const dice = (f: Partial<FichaCola>, n: 0 | 1 | 2 = 0) => textos(item(f, n)).at(-1);
    expect(dice(piso(2, 1))).toBe("donadores si: Se pidieron 2 paquetes · en Piso, 1 de 2");
    expect(dice(piso(2, 0))).toBe("donadores falta: Se pidieron 2 paquetes · en Piso, 0 de 2");
    expect(dice(piso(2, 2), 1)).toBe(
      "donadores si: 1 donador · se pidieron 2 paquetes · en Piso, 2 de 2",
    );
    // Pedidos y todavía sin decir cuántos.
    expect(dice(piso(2, 0, { contestado: false }))).toBe(
      "donadores falta: Se pidieron 2 paquetes · ningún donador",
    );
    // Confirmados antes de que se preguntara cuántos.
    expect(dice({ ...piso(0, 0, { sinNumero: true }), sangreLista: true })).toBe(
      "donadores si: En Piso, confirmados, sin número",
    );
  });

  it("una copia guardada de antes no trae el protocolo y no lo inventa", () => {
    expect(protocoloDeLaCola(item(undefined), HOY)).toBeNull();
    expect(protocoloDeLaCola(item({ puntos: null }), HOY)).toBeNull();
    expect(afiliacionDeLaCola(item(undefined))).toBe("9800000001");
    expect(afiliacionDeLaCola(item({}))).toBe("9800000001 · 1F1979OR");
  });
});
