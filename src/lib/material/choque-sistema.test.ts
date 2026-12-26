import { describe, expect, it } from "vitest";
import { congelar, type Choque } from "@/lib/dominio/guardado";
import { textosDeChoqueDeSistema } from "./guardado";
import {
  alternarRenglon,
  borradorDe,
  copiaDe,
  dejarEnJuego,
  dejarEnSistema,
  detalleSistemaDe,
  ponerMedida,
  ponerOpcional,
  renglonesParaGuardar,
  tieneCambios,
  vistoTrasChoqueDeJuego,
  vistoTrasChoqueDeSistema,
} from "./sistemas";

const pieza = (clave: string, medida: string | null = null, opcional = false) => ({
  tipo: "pieza",
  clave,
  nombre_corto: `Pieza ${clave}`,
  medida,
  opcional,
  nota: null,
});
const detalle = detalleSistemaDe({
  id: "s1",
  nombre: "Sistema de prueba",
  region: "mano",
  version: 3,
  renglones: [pieza("A"), pieza("B", "2.0 mm"), pieza("C")],
});
const b = borradorDe(detalle);
const [A, B] = b.renglones.map((r) => r.uid);
const choque = (dato: string, ahora: unknown): Choque => ({
  tipo: "cambio",
  datos: [{ dato, ahora, por: null, en: null }],
});
const claves = (x: typeof b) =>
  renglonesParaGuardar(x).map((r) => (r.tipo === "pieza" ? r.clave : r.juego_id));

describe("lo visto viaja en el borrador", () => {
  it("sin tocar nada no hay cambios; la copia es nueva y no lleva lo visto", () => {
    expect(tieneCambios(b)).toBe(false);
    expect(tieneCambios(ponerOpcional(b, A, true))).toBe(true);
    expect(tieneCambios({ ...b, version: 9 })).toBe(false);
    expect(copiaDe(b, []).visto).toBeUndefined();
  });
});

describe("cuando otra persona cambió la misma pieza", () => {
  it("«Dejar»: toma lo de ahora y conserva lo demás", () => {
    const mio = ponerOpcional(ponerMedida(b, B, "1.6 mm"), A, true);
    const x = dejarEnSistema(mio, choque("renglon:B", pieza("B", "2.5 mm")));
    expect(renglonesParaGuardar(x)).toMatchObject([
      { clave: "A", opcional: true },
      { clave: "B", medida: "2.5 mm" },
      { clave: "C" },
    ]);
    expect(x.visto?.renglones[1]).toMatchObject({ clave: "B", medida: "2.5 mm" });
    expect(tieneCambios(x)).toBe(true);
  });
  it("«Dejar» lo que otro quitó la quita; si no había más, no queda qué guardar", () => {
    const x = dejarEnSistema(ponerOpcional(b, A, true), choque("renglon:A", null));
    expect(claves(x)).toEqual(["B", "C"]);
    expect(tieneCambios(x)).toBe(false);
  });
  it("«Dejar» la que yo quité y otro cambió la devuelve", () => {
    const x = dejarEnSistema(alternarRenglon(b, A), choque("renglon:A", pieza("A", null, true)));
    expect(renglonesParaGuardar(x)[0]).toMatchObject({ clave: "A", opcional: true });
    expect(tieneCambios(x)).toBe(false);
  });
  it("«Poner lo mío»: lo visto pasa a ser lo que se enseñó", () => {
    const v = vistoTrasChoqueDeSistema(b.visto!, choque("renglon:A", null));
    expect(v.renglones.map((r) => r.tipo === "pieza" && r.clave)).toEqual(["B", "C"]);
    expect(vistoTrasChoqueDeSistema(b.visto!, choque("region", "pie")).region).toBe("pie");
  });
  it("el orden de ahora", () => {
    const x = dejarEnSistema(b, choque("orden", [pieza("C"), pieza("A"), pieza("B", "2.0 mm")]));
    expect(claves(x)).toEqual(["C", "A", "B"]);
    expect(tieneCambios(x)).toBe(false);
  });
  it("los textos dicen qué pieza, qué hay y qué quería poner", () => {
    const t = textosDeChoqueDeSistema(choque("renglon:B", null), ponerOpcional(b, B, true));
    expect(t).toMatchObject({
      titulo: "Pieza B ya cambió",
      tuyo: "2.0 mm · Opcional",
      alAbrir: "Al abrir: 2.0 mm · Viene puesta",
      textoDejar: "Dejar lo de ahora",
    });
    expect(t.escribir("renglon:B", null)).toBe("No está en el sistema");
    expect(t.escribir("orden", [pieza("C"), pieza("A")])).toBe("Pieza C, Pieza A");
  });
});

describe("juego", () => {
  it("nombre y orden de ahora", () => {
    const mio = { nombre: "Mío", claves: [{ clave: "A" }, { clave: "B" }, { clave: "N" }] };
    expect(dejarEnJuego(mio, choque("nombre", "Otro")).nombre).toBe("Otro");
    const orden = choque("orden", ["B", "A"]);
    expect(dejarEnJuego(mio, orden).claves.map((c) => c.clave)).toEqual(["B", "A", "N"]);
    expect(vistoTrasChoqueDeJuego(congelar({ nombre: "J", claves: ["A", "B"] }), orden)).toEqual({
      nombre: "J",
      claves: ["B", "A"],
    });
  });
});

it("al repetir por mala señal, si otra persona cambió el CIE-9: se elige cuál queda", () => {
  const mio = { ...b, cie9: ["79.3"] };
  const otro = choque("cie9", ["80"]);
  expect(vistoTrasChoqueDeSistema(mio.visto!, otro).cie9).toEqual(["80"]);
  expect(dejarEnSistema(mio, otro).cie9).toEqual(["80"]);
  const t = textosDeChoqueDeSistema(otro, mio);
  expect([t.titulo, t.tuyo, t.escribir("cie9", ["80"])]).toEqual([
    "El CIE-9 ya cambió",
    "79.3",
    "80",
  ]);
});
