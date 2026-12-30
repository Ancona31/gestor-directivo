import { describe, expect, it } from "vitest";
import {
  cuantosDe,
  cuentasVigentes,
  donadoresDesdeBase,
  notaDelCierre,
  opcionesDeLlegada,
  resumenResultado,
  textoDonadores,
  textoPendiente,
  type DonadoresPaciente,
} from "./index";

const EN = "2026-12-29T15:00:00Z";
const cuenta = (id: string, llegaron: number, comentario: string | null = null) => ({
  id,
  llegaron,
  comentario,
  en: EN,
  por: { id: "r", nombre: "Residente Uno Ficticio" },
});
const d = (x: Partial<DonadoresPaciente>): DonadoresPaciente => ({
  pedidos: 2,
  llegaron: 0,
  sinNumero: false,
  contestado: true,
  abiertos: {},
  ...x,
});

describe("lo que dice la ficha de los donadores", () => {
  it("0 y 1 de 2 en naranja, 2 de 2 en verde; sin contestar, nada", () => {
    expect(textoDonadores(d({}))).toEqual({ texto: "Donadores: 0 de 2", tono: "naranja" });
    expect(textoDonadores(d({ llegaron: 1 }))?.texto).toBe("Donadores: 1 de 2");
    expect(textoDonadores(d({ llegaron: 1 }))?.tono).toBe("naranja");
    expect(textoDonadores(d({ llegaron: 2 }))).toEqual({
      texto: "Donadores: 2 de 2",
      tono: "verde",
    });
    expect(textoDonadores(d({ contestado: false }))).toBeNull();
    expect(textoDonadores(undefined)).toBeNull();
  });

  it("los de antes, «confirmados, sin número»; sin saber cuántos se pidieron, solo los que llegaron", () => {
    expect(textoDonadores(d({ pedidos: 0, sinNumero: true }))).toEqual({
      texto: "Donadores: confirmados, sin número",
      tono: "gris",
    });
    expect(textoDonadores(d({ pedidos: 0, llegaron: 1 }))).toEqual({
      texto: "Donadores: 1",
      tono: "verde",
    });
    expect(textoDonadores(d({ pedidos: 0 }))?.tono).toBe("naranja");
  });
});

describe("los números a un toque", () => {
  it("de 0 a lo pedido; si es mucho, los primeros y el total", () => {
    expect(opcionesDeLlegada(2)).toEqual([0, 1, 2]);
    expect(opcionesDeLlegada(1)).toEqual([0, 1]);
    expect(opcionesDeLlegada(8)).toEqual([0, 1, 2, 3, 8]);
    expect(opcionesDeLlegada(null)).toEqual([0, 1, 2, 3]);
    expect(cuantosDe(1, 2)).toBe("1 de 2");
    expect(cuantosDe(1, null)).toBe("1");
  });
});

describe("la lectura de la base", () => {
  it("por paciente, con las cuentas de lo abierto; lo mal formado se descarta", () => {
    const m = donadoresDesdeBase([
      {
        estancia_id: "e1",
        pedidos: 2,
        llegaron: 0,
        sin_numero: false,
        contestado: true,
        abiertos: { p1: [cuenta("c1", 0, "Vienen mañana"), { id: 7 }, null] },
      },
      { estancia_id: "e2", llegaron: "1" },
      null,
    ]);
    expect([...m.keys()]).toEqual(["e1"]);
    expect(m.get("e1")!.abiertos.p1).toEqual([cuenta("c1", 0, "Vienen mañana")]);
    expect(donadoresDesdeBase("nada").size).toBe(0);
  });
});

describe("los donadores ya completados", () => {
  const hecho = {
    tipo: "donadores" as const,
    estado: "resuelto" as const,
    cierre_decision: "hecho" as const,
    descripcion: null,
    datos: { paquetes: 2 },
  };

  it("el nombre dice cuántos y debajo van los comentarios, sin repetir el número", () => {
    const resultado = {
      donadores: {
        pedidos: 2,
        llegaron: 1,
        sin_numero: false,
        cuentas: [cuenta("c1", 0, "Vienen mañana"), cuenta("c2", 1, "Falta uno")],
      },
    };
    expect(textoPendiente({ ...hecho, resultado })).toBe("Donadores · 1 de 2");
    expect(
      resumenResultado({ ...hecho, cierre_nota: "Falta uno", resultado }).piezas.map(
        (x) => x.texto,
      ),
    ).toEqual(["Antes: Vienen mañana", "Falta uno"]);
    expect(resumenResultado({ ...hecho, cierre_nota: null, resultado }).clase).toBe("resultado");
  });

  it("los de antes conservan su nombre y dicen «Confirmados, sin número» con lo que se escribió", () => {
    const resultado = { donadores: { pedidos: 0, llegaron: 0, sin_numero: true, cuentas: null } };
    expect(textoPendiente({ ...hecho, resultado })).toBe(
      "Donadores de sangre · 2 paquetes globulares",
    );
    const piezas = (nota: string) =>
      resumenResultado({ ...hecho, cierre_nota: nota, resultado }).piezas.map((x) => x.texto);
    expect(piezas("Ya están los donadores")).toEqual(["Confirmados, sin número"]);
    expect(piezas("Ya están los donadores · en el banco")).toEqual([
      "Confirmados, sin número",
      "en el banco",
    ]);
    expect(notaDelCierre("Ya están los donadores", {})).toBe("Ya están los donadores");
  });
});

describe("cuentas que se ven en la hoja", () => {
  const cuenta = (id: string) => ({
    id,
    llegaron: 0,
    comentario: null,
    en: "2027-01-04",
    por: null,
  });
  it("quita solo lo que se deshizo aquí, aunque la lectura todavía lo traiga", () => {
    const todas = [cuenta("a"), cuenta("b")];
    expect(cuentasVigentes(todas, new Set(["b"])).map((c) => c.id)).toEqual(["a"]);
    expect(cuentasVigentes(todas, new Set())).toEqual(todas);
  });
});
