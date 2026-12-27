import { describe, expect, it } from "vitest";
import { contratoTrasRechazo, empresaTrasRechazo, formaDeContrato } from "./contratos";
import {
  agregarRenglon,
  alternarRenglon,
  borradorDe,
  detalleSistemaDe,
  juegoDe,
  juegoTrasRechazo,
  piezaComoRenglon,
  ponerMedida,
  ponerOpcional,
  renglonesParaGuardar,
  sistemaTrasRechazo,
  tieneCambios,
  vistoDeJuego,
  vistoDeSistema,
  type BorradorSistema,
} from "./sistemas";
import { nombreAlReleer, versionDeLoVisto } from "./tras-rechazo";

// La protección apagada rechaza sin decir qué cambió: cómo se junta lo escrito con lo que se releyó.

describe("la versión que se manda", () => {
  it("la de ahora si lo visto sigue igual; si no, una pasada para que se rechace", () => {
    expect(versionDeLoVisto({ a: 1, b: [1] }, { a: 1, b: [1] }, 7)).toBe(7);
    expect(versionDeLoVisto({ a: 1, b: [1] }, { a: 1, b: [2] }, 7)).toBe(6);
    expect(versionDeLoVisto({ a: null as number | null }, { a: 1 }, 0)).toBe(0);
  });
});

describe("proveedor y contrato: lo escrito mientras se relee", () => {
  const vio = { nombre: "Ficticia", contacto: null, telefono: "111", correo: null };
  const mandado = { nombre: "Ficticia", contacto: "", telefono: "333", correo: "" };
  const ahora = { ...vio, telefono: "444", contacto: "Beto" };
  it("se queda con lo que se vio entonces; lo demás se pone al día", () => {
    const r = empresaTrasRechazo({ ...mandado, telefono: "555" }, vio, ahora, mandado);
    expect(r.datos).toEqual({ ...mandado, telefono: "555", contacto: "Beto" });
    expect(r.visto).toEqual({ ...ahora, telefono: "111" });
  });
  it("si no se escribió nada más, o se regresó a lo de antes, se ve lo de ahora", () => {
    for (const telefono of ["333", "111"]) {
      const r = empresaTrasRechazo({ ...mandado, telefono }, vio, ahora, mandado);
      expect([r.datos.telefono, r.visto]).toEqual(["444", ahora]);
    }
  });
  it("igual en el contrato, con los nombres de la base en lo visto", () => {
    const c = {
      numero: "LP-1",
      anio: 2026,
      vigente_desde: "2026-01-01",
      vigente_hasta: "2026-12-31",
      partida: null,
      monto_minimo: null,
      monto_maximo: null,
    };
    const forma = formaDeContrato(c);
    const r = contratoTrasRechazo(
      { ...forma, montoMaximo: "9" },
      c,
      { ...c, monto_maximo: 5, partida: "Suya" },
      { ...forma, montoMaximo: "7" },
    );
    expect(r.datos).toEqual({ ...forma, montoMaximo: "9", partida: "Suya" });
    expect(r.visto).toEqual({ ...c, partida: "Suya" });
  });
});

describe("juego", () => {
  const juego = (nombre: string, ...claves: string[]) =>
    juegoDe({
      id: "j",
      nombre,
      version: 2,
      claves: claves.map((clave) => ({ clave, nombre_corto: clave })),
    });
  const visto = vistoDeJuego(juego("Juego", "A", "B", "C"));
  const mio = (nombre: string, ...claves: string[]) => ({
    nombre,
    claves: juego(nombre, ...claves).claves,
  });
  const claves = (r: { claves: { clave: string }[] }) => r.claves.map((c) => c.clave);

  it("lo que agregó la otra persona aparece; lo que agregué y quité sigue", () => {
    const ahora = juego("Juego", "A", "B", "C", "SUYA");
    const r = juegoTrasRechazo(mio("Mío", "B", "C", "MIA"), visto, ahora);
    expect(claves(r)).toEqual(["B", "C", "SUYA", "MIA"]);
    expect([r.nombre, r.visto]).toEqual(["Mío", vistoDeJuego(ahora)]);
  });
  it("lo que quitó la otra persona no regresa; lo que agregamos los dos va una vez", () => {
    const r = juegoTrasRechazo(
      mio("Juego", "A", "B", "C", "D"),
      visto,
      juego("Suyo", "A", "C", "D"),
    );
    expect([r.nombre, claves(r)]).toEqual(["Suyo", ["A", "C", "D"]]);
  });
  it("el nombre escrito mientras se relee se queda, y guardarlo se rechaza en vez de pisar", () => {
    const ahora = juego("Suyo", "A", "B", "C");
    const r = juegoTrasRechazo(mio("Otro mío", "A", "B", "C"), visto, ahora, "Mío");
    expect(r.nombre).toBe("Otro mío");
    expect(versionDeLoVisto(r.visto, vistoDeJuego(ahora), ahora.version)).toBe(1);
  });
});

describe("sistema", () => {
  const pieza = (clave: string, medida: string | null = null, opcional = false) => ({
    tipo: "pieza",
    clave,
    nombre_corto: clave,
    medida,
    opcional,
    nota: null,
  });
  const detalle = (renglones: object[], mas: object = {}) =>
    detalleSistemaDe({
      id: "s",
      nombre: "Sistema",
      region: "mano",
      version: 4,
      cie9_prefijos: ["79.3"],
      renglones,
      ...mas,
    });
  const b = borradorDe(detalle([pieza("A"), pieza("B", "2.0 mm"), pieza("C")], { version: 3 }));
  const [A, B, C] = b.renglones.map((r) => r.uid);
  const piezas = (x: BorradorSistema) =>
    renglonesParaGuardar(x).map((r) =>
      r.tipo === "pieza"
        ? `${r.clave}${r.medida ? ` ${r.medida}` : ""}${r.opcional ? "?" : ""}`
        : "",
    );
  const agregar = (x: BorradorSistema, clave: string) =>
    agregarRenglon(x, piezaComoRenglon({ clave, nombreCorto: clave }));

  it("lo suyo aparece y lo mío sigue: agregar, quitar, cambiar y los datos", () => {
    const mio = agregar(
      { ...ponerOpcional(alternarRenglon(b, C), A, true), nombre: "Mío", cie9: ["79.3", "80"] },
      "MIA",
    );
    const ahora = detalle([pieza("A"), pieza("B", "2.5 mm"), pieza("C"), pieza("SUYA")], {
      region: "pie",
      para: "Suyo",
      cie9_prefijos: ["81"],
    });
    const r = sistemaTrasRechazo({ ...mio, mandado: mio }, ahora);
    expect(piezas(r)).toEqual(["A?", "B 2.5 mm", "SUYA", "MIA"]);
    // La quitada sigue apagada a la vista, como antes de guardar.
    expect(r.renglones.find((x) => x.uid === C)?.encendido).toBe(false);
    expect(new Set(r.renglones.map((x) => x.uid)).size).toBe(r.renglones.length);
    expect(r).toMatchObject({ nombre: "Mío", region: "pie", para: "Suyo", cie9: ["81", "80"] });
    expect([r.visto, r.version, r.mandado]).toEqual([vistoDeSistema(ahora), 4, undefined]);
  });
  it("lo que quitó la otra persona no regresa; sin nada más mío, queda sin cambios", () => {
    const mio = ponerOpcional(b, B, true);
    const r = sistemaTrasRechazo({ ...mio, mandado: mio }, detalle([pieza("A"), pieza("C")]));
    expect(piezas(r)).toEqual(["A", "C"]);
    expect(tieneCambios(r)).toBe(false);
  });
  it("lo escrito mientras se relee se queda, y guardarlo se rechaza en vez de pisar", () => {
    const mandado = ponerMedida(b, B, "1.6 mm");
    const ahora = detalle([pieza("A"), pieza("B", "2.5 mm"), pieza("C")], { nombre: "Suyo" });
    const r = sistemaTrasRechazo(
      { ...ponerMedida(mandado, B, "1.8 mm"), nombre: "Mío", mandado },
      ahora,
    );
    expect([r.nombre, piezas(r)]).toEqual(["Mío", ["A", "B 1.8 mm", "C"]]);
    expect(r.visto).toMatchObject({ nombre: "Sistema" });
    expect(r.visto?.renglones[1]).toMatchObject({ medida: "2.0 mm" });
    expect(versionDeLoVisto<object>(r.visto!, vistoDeSistema(ahora), 4)).toBe(3);
  });
  it("la misma pieza en varias medidas: cada una por su cuenta", () => {
    const dos = borradorDe(detalle([pieza("B", "2.0 mm"), pieza("B", "2.5 mm")]));
    const mio = alternarRenglon(dos, dos.renglones[0].uid);
    const ahora = detalle([pieza("B", "2.0 mm"), pieza("B", "2.5 mm"), pieza("B", "3.0 mm")]);
    expect(piezas(sistemaTrasRechazo({ ...mio, mandado: mio }, ahora))).toEqual([
      "B 2.5 mm",
      "B 3.0 mm",
    ]);
  });
});

describe("el nombre corto de una clave al llegar la ficha", () => {
  const visto = { nombre_corto: "Antes", version: 1 };
  const ahora = { nombre_corto: "Suyo", version: 2, texto: "Suyo" };
  it("lo que se mandó da paso al de ahora; si el nombre no cambió, sigue sin guardar", () => {
    expect(nombreAlReleer({ escrito: "Mío", mandado: "Mío", visto, ahora })).toBeNull();
    expect(
      nombreAlReleer({
        escrito: "Mío",
        mandado: "Mío",
        visto,
        ahora: { ...visto, version: 2, texto: "Antes" },
      }),
    ).toEqual({ nombre_corto: "Antes", version: 2 });
    expect(
      nombreAlReleer({ escrito: " Suyo ", mandado: " Suyo ", guardo: true, visto: ahora, ahora }),
    ).toBeNull();
  });
  it("lo escrito mientras tanto se queda, con el que se vio", () => {
    expect(nombreAlReleer({ escrito: "Otro", mandado: "Mío", visto, ahora })).toEqual(visto);
    expect(nombreAlReleer({ escrito: "Otro", mandado: null, visto, ahora })).toEqual(visto);
    expect(nombreAlReleer({ escrito: "Suyo", mandado: "Mío", visto, ahora })).toBeNull();
  });
});
