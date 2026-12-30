import { describe, expect, it } from "vitest";
import type { ItemColaMs, TurnoMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import {
  conAcomodo,
  compararPisoSugerido,
  reacomodar,
} from "@/lib/dominio/quirofano/mi-servicio/cola";
import { origenDe, destinoDe } from "./arrastre/useArrastreMs";
import {
  anchoDeDia,
  duracionCorta,
  libresDe,
  marcasItem,
  ordenarCola,
  porQueNoSeToma,
  renglonesDeTurno,
} from "./util";

const item = (id: string, x: Partial<ItemColaMs> = {}): ItemColaMs =>
  ({
    ref: { tipo: "cirugia", id },
    version: 1,
    cola: "externa",
    paciente: { nombre: id, iniciales: id, edad: 40, nss: null },
    cama: null,
    diasEstancia: null,
    codigo: "81.54",
    complemento: "",
    duracionMin: null,
    duracionSugeridaMin: 120,
    protocolo: {
      completo: true,
      falta: [],
      vpo: true,
      vpa: true,
      labs: true,
      editable: false,
      donadores: 0,
      material: "no_requiere",
    },
    detenido: null,
    sinProtocolo: null,
    labsAlterados: false,
    material: "no_requiere",
    sinCodigo: false,
    incapacidad: null,
    esperaDias: null,
    posicion: null,
    subidaEn: null,
    urgente: false,
    ...x,
  }) as ItemColaMs;

const turno = (x: Partial<TurnoMs>): TurnoMs =>
  ({
    salaId: "s",
    fecha: "2027-01-04",
    turno: "matutino",
    abierto: true,
    turnoCompleto: false,
    quedanMin: 330,
    espacios: [],
    noRealizadas: [],
    ...x,
  }) as TurnoMs;

describe("Mi servicio · tablero", () => {
  it("Semana: días enteros con su mínimo legible; tres en laptop, cinco (a lo más) en proyector", () => {
    const m = { etiqueta: 92, hueco: 6, min: 224, max: 560 };
    const caben = (visible: number) => {
      const w = anchoDeDia(visible, m, 5);
      expect(w).toBeGreaterThanOrEqual(m.min);
      const n = (visible - m.etiqueta + m.hueco) / (w + m.hueco);
      expect(Math.abs(n - Math.round(n))).toBeLessThan(0.02); // enteros: nunca uno cortado
      return Math.round(n);
    };
    expect(caben(996)).toBe(3); // 1366 con la barra lateral y la tira
    expect(caben(1306)).toBe(5); // 1920 con la cola fija
    expect(caben(1550)).toBe(5); // 1920 con la cola plegada
  });

  it("renglones: al menos N; un turno completo o cerrado ocupa N", () => {
    expect(renglonesDeTurno(undefined, 2)).toBe(2);
    const tres = turno({
      espacios: [1, 2, 3].map(
        (e) => ({ espacio: e, extra: e === 3 }) as TurnoMs["espacios"][number],
      ),
    });
    expect(renglonesDeTurno(tres, 2)).toBe(3);
    expect(renglonesDeTurno({ ...tres, turnoCompleto: true }, 2)).toBe(2);
    expect(libresDe(tres)).toBe(3);
    expect(libresDe({ ...tres, abierto: false })).toBe(0);
    // Con 0 minutos no hay lugar, aunque sobren espacios.
    expect(libresDe({ ...tres, quedanMin: 0 })).toBe(0);
    expect(libresDe({ ...tres, turnoCompleto: true })).toBe(0);
  });

  it("órdenes de la cola: sugerido (el de la base), espera, incapacidad y filtro RT/EG", () => {
    const l = [
      item("a", { esperaDias: 3, incapacidad: "EG" }),
      item("b", { esperaDias: 9 }),
      item("c", { esperaDias: 1, incapacidad: "RT" }),
    ];
    expect(ordenarCola(l, { modo: "sugerido" }).map((x) => x.ref.id)).toEqual(["a", "b", "c"]);
    expect(ordenarCola(l, { modo: "espera", sentido: 1 }).map((x) => x.ref.id)).toEqual([
      "b",
      "a",
      "c",
    ]);
    expect(ordenarCola(l, { modo: "incapacidad", sentido: 1 }).map((x) => x.ref.id)).toEqual([
      "c",
      "a",
      "b",
    ]);
    expect(
      ordenarCola(l, { modo: "sugerido" }, { RT: true, EG: false }).map((x) => x.ref.id),
    ).toEqual(["c"]);
  });

  it("no se toma lo detenido ni lo que no tiene el material pedido", () => {
    expect(porQueNoSeToma(item("a"))).toBeNull();
    expect(porQueNoSeToma(item("a", { material: "falta_pedir" }))).toBe("Falta elegir el material");
    expect(
      porQueNoSeToma(item("a", { detenido: { titulo: "Detenido", detalle: "Anticoagulado" } })),
    ).toBe("Detenido · Anticoagulado");
  });

  it("sin contestar si lleva material: se dice una vez y no detiene (1510)", () => {
    const i = item("a", {
      material: "sin_contestar",
      sinProtocolo: { motivo: null, quien: "Dra. Ficticia", falta: [] },
      protocolo: {
        ...item("a").protocolo,
        completo: false,
        falta: ["Falta decir si lleva material"],
      },
    });
    expect(porQueNoSeToma(i)).toBeNull();
    expect(marcasItem(i)).toEqual(["Sin protocolo completo", "Falta decir si lleva material"]);
  });

  it("textos y marcas del arrastre", () => {
    expect(duracionCorta(90)).toBe("1 h 30");
    expect(duracionCorta(120)).toBe("2 h");
    expect(duracionCorta(45)).toBe("45 min");
    expect(origenDe("cola:x")).toEqual({ tipo: "cola", refId: "x" });
    expect(origenDe("chip:y")).toEqual({ tipo: "chip", programacionId: "y" });
    expect(origenDe("otro")).toBeNull();
    expect(destinoDe("espacio|s|2027-01-04|matutino|2")).toEqual({
      tipo: "espacio",
      clave: "s|2027-01-04|matutino|2",
    });
    expect(destinoDe("orden|s|2027-01-04|matutino|1|p")).toEqual({
      tipo: "orden",
      clave: "s|2027-01-04|matutino|1",
      programacionId: "p",
    });
    expect(destinoDe("completo|s|f")).toBeNull();
  });
});

describe("orden de la cola", () => {
  const p = (id: string, x: Partial<ItemColaMs>) =>
    item(id, { cola: "piso", posicion: null, ...x });
  const ids = (l: ItemColaMs[]) => l.map((i) => i.ref.id);

  it("Piso, sugerido: reloj de cadera, estancia, vulnerables y detenidos al final", () => {
    const l = [
      p("det", { diasEstancia: 30, detenido: { titulo: "Detenido", detalle: "" } }),
      p("tres", { diasEstancia: 3 }),
      p("nueve", { diasEstancia: 9 }),
      p("viejo", { diasEstancia: 3, paciente: { ...item("x").paciente, edad: 80 } }),
      p("cadera", { diasEstancia: 1, relojHoras: 20 }),
    ];
    expect(ids(l.sort(compararPisoSugerido))).toEqual(["cadera", "nueve", "viejo", "tres", "det"]);
  });

  it("el acomodo a mano manda y los recién llegados van después", () => {
    const l = [p("nuevo", {}), p("b", { posicion: 2 }), p("a", { posicion: 1 })];
    expect(ids(conAcomodo(l))).toEqual(["a", "b", "nuevo"]);
    // La que marcó la jefatura sube; acomodada después a mano, vale ese lugar.
    expect(ids(conAcomodo([...l, p("marcada", { prioritaria: true })]))).toEqual([
      "marcada",
      "a",
      "b",
      "nuevo",
    ]);
    expect(ids(conAcomodo([...l, p("marcada", { prioritaria: true, posicion: 3 })]))).toEqual([
      "a",
      "b",
      "marcada",
      "nuevo",
    ]);
    expect(reacomodar(["a", "b", "c"], "c", "a", false)).toEqual(["c", "a", "b"]);
    expect(reacomodar(["a", "b", "c"], "a", "b", true)).toEqual(["b", "a", "c"]);
  });

  it("soltar sobre un renglón de la cola", () => {
    expect(destinoDe("cola|piso|x")).toEqual({
      tipo: "cola",
      cola: "piso",
      refId: "x",
      despues: false,
    });
    expect(destinoDe("cola|suspendidas|x")).toBeNull();
  });
});
