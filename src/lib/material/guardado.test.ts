import { describe, expect, it } from "vitest";
import { congelar, vistoTrasChoque, type Choque } from "@/lib/dominio/guardado";
import {
  contratoTrasRechazo,
  dejarEnContrato,
  dejarEnEmpresa,
  empresaAlDia,
  empresaTrasRechazo,
  formaDeContrato,
  formaDeEmpresa,
  precioPorGuardar,
} from "./contratos";
import {
  apartarChoque,
  conDeshacer,
  esViejo,
  textosDeChoque,
  textosDeDosValores,
} from "./guardado";

const choque = (datos: Record<string, unknown>): Choque => ({
  tipo: "cambio",
  datos: Object.entries(datos).map(([dato, ahora]) => ({ dato, ahora, por: null, en: null })),
});

describe("el precio al salir del campo", () => {
  it("pasar por él sin cambiarlo no guarda nada", () => {
    expect(precioPorGuardar("100.00", 100)).toEqual({ que: "nada" });
    expect(precioPorGuardar("", null)).toEqual({ que: "nada" });
  });
  it("cambiado se guarda; mal escrito, no", () => {
    expect(precioPorGuardar("1,180.5", 100)).toEqual({ que: "guardar", precio: 1180.5 });
    expect(precioPorGuardar("", 100)).toEqual({ que: "guardar", precio: null });
    expect(precioPorGuardar("caro", 100)).toEqual({ que: "invalido" });
  });
});

describe("se rechazó sin decir qué cambió (protección apagada)", () => {
  it("se distingue de un choque y de otro error", () => {
    expect(esViejo({ ok: false, error: "x", viejo: true })).toBe(true);
    expect(esViejo({ ok: false, error: "x", choque: choque({ precio: 1 }) })).toBe(false);
    expect(esViejo({ ok: false, error: "x" })).toBe(false);
    expect(esViejo({ ok: true, valor: 1 })).toBe(false);
  });
  it("se enseña lo que cambió otra persona, aunque se haya escrito ahí; lo demás escrito se queda", () => {
    const vio = { nombre: "Ficticia", contacto: null, telefono: null, correo: null };
    const escrito = { nombre: "Ficticia", contacto: "Mío", telefono: "333", correo: "" };
    expect(
      empresaTrasRechazo(escrito, vio, { ...vio, telefono: "444", correo: "a@b.mx" }).datos,
    ).toEqual({ nombre: "Ficticia", contacto: "Mío", telefono: "444", correo: "a@b.mx" });
    const contrato = {
      numero: "LP-1",
      anio: 2026,
      vigente_desde: "2026-01-01",
      vigente_hasta: "2026-12-31",
      partida: null,
      monto_minimo: null,
      monto_maximo: null,
    };
    expect(
      contratoTrasRechazo(
        { ...formaDeContrato(contrato), partida: "Mía", montoMaximo: "5" },
        contrato,
        { ...contrato, partida: "Partida 9" },
      ).datos,
    ).toEqual({ ...formaDeContrato(contrato), partida: "Partida 9", montoMaximo: "5" });
  });
});

describe("textos de la tarjeta", () => {
  it("un dato: qué hay, lo mío y qué decía al abrir", () => {
    expect(textosDeChoque(choque({ precio: 250 }), { precio: 300 }, { precio: 100 })).toMatchObject(
      {
        titulo: "El precio ya cambió",
        tuyo: "$300.00",
        alAbrir: "Al abrir decía $100.00",
        textoDejar: "Dejar $250.00",
        textoPoner: "Poner $300.00",
      },
    );
  });
  it("vacío o muy largo, botones que no dependen del valor", () => {
    const t = textosDeChoque(
      choque({ partida: null }),
      { partida: "Partida 3 · Placas y tornillos de osteosíntesis" },
      { partida: null },
    );
    expect(t).toMatchObject({
      alAbrir: "Al abrir estaba vacío",
      textoDejar: "Dejar lo de ahora",
      textoPoner: "Poner lo mío",
    });
  });
  it("varios datos: cada renglón dice cuál es", () => {
    const t = textosDeChoque(
      choque({ telefono: "999", vigente_hasta: "2026-12-31" }),
      { telefono: "888", vigente_hasta: null },
      {},
    );
    expect(t.titulo).toBe("Ya cambiaron 2 datos");
    expect(t.escribir("vigente_hasta", "2026-12-31")).toBe("Fin de la vigencia: 31 dic 2026");
    expect(t.tuyo).toBe("Teléfono: 888\nFin de la vigencia: sin dato");
  });
  it("el choque no llega como error; un error común, sí", () => {
    const c = choque({ precio: 1 });
    expect(apartarChoque({ ok: false, error: "x", choque: c })).toEqual({
      ok: true,
      valor: { choque: c },
    });
    expect(apartarChoque({ ok: false, error: "x" })).toEqual({ ok: false, error: "x" });
    expect(apartarChoque({ ok: true, valor: 7 })).toEqual({
      ok: true,
      valor: { choque: null, valor: 7 },
    });
  });
});

describe("lo escrito después del choque", () => {
  const visto = congelar({ nombre: "Ficticia", contacto: null, telefono: null, correo: null });
  const escrito = { ...formaDeEmpresa(visto), contacto: "Persona", telefono: "888" };

  it("«Dejar» toma lo de ahora solo en ese dato", () => {
    const c = choque({ telefono: "999" });
    expect(dejarEnEmpresa(escrito, vistoTrasChoque(visto, c), c)).toEqual({
      nombre: "Ficticia",
      contacto: "Persona",
      telefono: "999",
      correo: "",
    });
  });
  it("en el contrato, igual", () => {
    const v = congelar({
      numero: "LP-1",
      anio: 2026,
      vigente_desde: "2026-01-01",
      vigente_hasta: "2026-12-31",
      partida: null as string | null,
      monto_minimo: null,
      monto_maximo: null as number | null,
    });
    const c = choque({ monto_maximo: 900000 });
    expect(
      dejarEnContrato(
        { ...formaDeContrato(v), partida: "P3", montoMaximo: "5" },
        vistoTrasChoque(v, c),
        c,
      ),
    ).toMatchObject({ partida: "P3", montoMaximo: "900,000.00", hasta: "2026-12-31" });
  });
  it("llega una ficha más nueva: lo no tocado se pone al día; lo escrito conserva lo que se vio", () => {
    const nuevo = { nombre: "Ficticia SA", contacto: null, telefono: "999", correo: null };
    const r = empresaAlDia({ ...formaDeEmpresa(visto), telefono: "888" }, visto, nuevo);
    expect(r.datos).toEqual({ nombre: "Ficticia SA", contacto: "", telefono: "888", correo: "" });
    expect(r.visto).toEqual({
      nombre: "Ficticia SA",
      contacto: null,
      telefono: null,
      correo: null,
    });
  });
});

describe("«Deshacer»", () => {
  it("con lo que se reemplazó; si ya estaba igual, no se ofrece", () => {
    expect(conDeshacer("Guardado", null, () => 0)).toEqual({ mensaje: "Guardado" });
    const h = conDeshacer("Guardado", { antes: "B" }, (r) => r.antes);
    expect(h.deshacer?.()).toBe("B");
    // Antes no había nada: también es algo a lo que regresar.
    expect(conDeshacer("Guardado", { antes: null }, (r) => r.antes).deshacer).toBeDefined();
  });
});

describe("lo que solo está o no está, si alguien lo regresó", () => {
  it.each([
    ["activo", false, "Desactivado", "Dejarlo activo", "Activo"],
    ["activo", true, "Activo", "Dejarlo desactivado", "Desactivado"],
    ["en_contrato", false, "Quitada", "Dejarla en el contrato", "En el contrato"],
    ["en_contrato", true, "En el contrato", "Dejarla quitada", "Quitada"],
  ] as const)("%s → %s", (dato, nuevo, tuyo, textoDejar, ahora) => {
    const t = textosDeDosValores(dato, nuevo);
    expect(t).toMatchObject({ tuyo, textoDejar });
    expect(t.escribir(dato, !nuevo)).toBe(ahora);
  });
});
