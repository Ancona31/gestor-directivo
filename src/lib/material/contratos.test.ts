import { describe, expect, it } from "vitest";
import {
  grupoContratoDe,
  borradorDeGrupo,
  contratoParaGuardar,
  diaSiguiente,
  errorDeContrato,
  errorDeProveedor,
  fechaCorta,
  fechaLarga,
  fichaEmpresaDe,
  filaEmpresaDe,
  grupoDisponibleDe,
  leerPesos,
  loTrae,
  loTraeCorto,
  mapaContratadas,
  nombreCortoDeGrupo,
  quienTraeGrupo,
  repartoDeRenglones,
  resumenEmpresa,
} from "./contratos";
import { juegoDe, piezaComoRenglon } from "./sistemas";

/** Empresas, contratos y precios inventados. */
const contrato = {
  numero: "LP-PRUEBA-001",
  anio: "2026",
  desde: "2026-01-01",
  hasta: "2026-12-31",
  partida: "",
  montoMinimo: "",
  montoMaximo: "",
};
const contratada = (clave: string, empresa: string) => ({
  clave,
  contratoId: "c",
  numero: "N",
  anio: 2026,
  empresaId: empresa,
  empresa,
  enExtension: false,
});

describe("lectura de filas", () => {
  it("las terminaciones de una clave van seguidas, donde está la primera", () => {
    const k = (clave: string, terminacion = "") => ({
      id: clave + terminacion,
      clave,
      terminacion,
    });
    const g = grupoContratoDe({ claves: [k("B"), k("A", ".00.02"), k("C"), k("A", ".00.01")] });
    expect(g.claves.map((x) => x.id)).toEqual(["B", "A.00.01", "A.00.02", "C"]);
  });

  it("el resumen de la lista: contrato, grupos, claves y estado", () => {
    const e = filaEmpresaDe({
      id: "e",
      nombre: "Ortomédica Ficticia",
      contrato_id: "c",
      anio: 2026,
      estado: "extension",
      grupos: 2,
      claves: 1,
      version: 1,
    });
    expect(resumenEmpresa(e)).toBe("Contrato 2026 · 2 grupos · 1 clave · en extensión");
    expect(resumenEmpresa(filaEmpresaDe({ id: "x", nombre: "Sin nada" }))).toBe("Sin contrato");
  });

  it("la ficha con contratos, extensiones, grupos y personas", () => {
    const f = fichaEmpresaDe({
      id: "e",
      nombre: "Ortomédica Ficticia",
      version: 3,
      contratos: [
        {
          id: "c",
          numero: "LP-1",
          anio: 2026,
          vigente_desde: "2026-01-01",
          vigente_hasta: "2026-05-31",
          partida: null,
          monto_maximo: 900000,
          estado: "extension",
          extension_desde: "2026-06-01",
          version: 2,
          extensiones: [{ id: "x", desde: "2026-06-01", monto: 400000, nota: null, version: 1 }],
          grupos: [{ id: "g", nombre: "Grupo 1", claves: 3, sin_precio: 1, pasa_en: null }],
        },
      ],
      personas: [{ nombre: "Persona Ficticia", activo: true }],
    });
    expect(f.contratos[0].estado).toBe("extension");
    expect(f.contratos[0].montoMaximo).toBe(900000);
    expect(f.contratos[0].extensiones[0].monto).toBe(400000);
    expect(f.contratos[0].grupos[0].sinPrecio).toBe(1);
    expect(f.personas).toEqual([{ id: null, nombre: "Persona Ficticia", activo: true }]);
  });
});

describe("fechas y dinero", () => {
  it("fechas de calendario sin zona horaria", () => {
    expect(fechaCorta("2026-01-01")).toBe("1 ene 2026");
    expect(fechaLarga("2026-06-01")).toBe("1 de junio de 2026");
    expect(diaSiguiente("2026-12-31")).toBe("2027-01-01");
  });

  it("precios: coma de miles o decimal, $1.00 vale, vacío es nulo", () => {
    expect(leerPesos("1,180.5")).toEqual({ ok: true, valor: 1180.5 });
    expect(leerPesos("$ 1")).toEqual({ ok: true, valor: 1 });
    expect(leerPesos("1180,50")).toEqual({ ok: true, valor: 1180.5 });
    expect(leerPesos("")).toEqual({ ok: true, valor: null });
    expect(leerPesos("-5").ok).toBe(false);
    expect(leerPesos("1.234").ok).toBe(false);
  });
});

describe("validaciones", () => {
  it("proveedor: nombre y correo", () => {
    expect(errorDeProveedor({ nombre: "X", contacto: "", telefono: "", correo: "" })).toMatch(
      /2 a 120/,
    );
    expect(
      errorDeProveedor({ nombre: "Ortomédica", contacto: "", telefono: "", correo: "no" }),
    ).toBe("El correo no es válido.");
    expect(
      errorDeProveedor({ nombre: "Ortomédica", contacto: "", telefono: "", correo: "" }),
    ).toBeNull();
  });

  it("contrato: número, año, vigencia y montos; partida opcional", () => {
    expect(errorDeContrato(contrato)).toBeNull();
    expect(errorDeContrato({ ...contrato, numero: " " })).toBe("Escribe el número de contrato.");
    expect(errorDeContrato({ ...contrato, desde: "2027-01-01" })).toBe(
      "La vigencia termina antes de empezar.",
    );
    expect(errorDeContrato({ ...contrato, montoMinimo: "10", montoMaximo: "5" })).toMatch(/mínimo/);
    expect(contratoParaGuardar({ ...contrato, montoMaximo: "900,000" })).toEqual({
      numero: "LP-PRUEBA-001",
      anio: 2026,
      vigente_desde: "2026-01-01",
      vigente_hasta: "2026-12-31",
      partida: null,
      monto_minimo: null,
      monto_maximo: 900000,
    });
  });
});

describe("quién lo trae", () => {
  const mapa = mapaContratadas([
    contratada("060.725.1642", "Ortomédica Ficticia"),
    contratada("060.899.0305", "Implantes Ficticios"),
  ]);
  const placa = piezaComoRenglon({ clave: "060.725.1642", nombreCorto: "Placa" });
  const tornillo = piezaComoRenglon({ clave: "060.899.0305", nombreCorto: "Tornillo" });
  const otra = piezaComoRenglon({ clave: "060.046.1263", nombreCorto: "Aguja" });

  it("uno, repartido o nadie", () => {
    expect(loTrae(repartoDeRenglones([placa], mapa)).texto).toBe(
      "Este año lo trae: Ortomédica Ficticia",
    );
    expect(loTrae(repartoDeRenglones([placa, tornillo], mapa)).texto).toBe(
      "Lo traen: Implantes Ficticios (1 pieza) y Ortomédica Ficticia (1 pieza) · cada uno confirma su parte",
    );
    expect(loTrae(repartoDeRenglones([otra], mapa)).texto).toBe("Este año nadie lo trae");
    expect(loTraeCorto(repartoDeRenglones([placa, otra], mapa))).toBe(
      "Ortomédica Ficticia · 1 sin contrato",
    );
    expect(loTraeCorto(repartoDeRenglones([placa, tornillo], mapa))).toBe(
      "Repartido entre 2 proveedores",
    );
    expect(loTraeCorto(undefined)).toBe("Sin proveedor este año");
  });

  it("de un grupo del contrato: llega armado, con el juego propuesto", () => {
    const grupo = grupoDisponibleDe({
      nombre: "Grupo 3 · Placas y tornillos para pequeños fragmentos",
      claves: [
        { clave: "060.725.1642", nombre_corto: "Placa DCP 3.5", tipo_clave: "placa" },
        { clave: "060.899.0305", nombre_corto: "Tornillo cortical 3.5" },
      ],
      de_empresa: "Ortomédica Ficticia",
      duenos: [],
    });
    const juego = juegoDe({
      id: "j",
      nombre: "Tornillería 3.5 completa",
      claves: [{ clave: "060.899.0305", nombre_corto: "Tornillo cortical 3.5" }],
    });
    const b = borradorDeGrupo(grupo, [juego]);
    expect(b.nombre).toBe("Placas y tornillos para pequeños");
    expect(b.renglones.map((r) => [r.tipo, r.encendido, r.opcional])).toEqual([
      ["pieza", true, false],
      ["juego", true, false],
    ]);
    expect(quienTraeGrupo(grupo, mapa)).toBe("repartido entre 2 proveedores");
    expect(nombreCortoDeGrupo("Grupo 12 · Placas anatómicas de clavícula")).toBe(
      "Placas anatómicas de clavícula",
    );
  });
});
