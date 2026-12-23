import { describe, expect, it } from "vitest";
import {
  destinoDePortada,
  destinoTrasCanje,
  destinoTrasDesbloquear,
  esRutaPersonal,
} from "./canje";
import { esGrupoAcceso } from "./colegiada";
import {
  comoEstadoProveedor,
  destinoDelProveedor,
  empresaElegida,
  empresasDe,
  empresasParaAcceso,
  empresasParaSugerir,
  esReferencia,
  esRutaDelProveedor,
  esRutaProveedor,
  etiquetaProveedor,
  RUTA_PROVEEDOR,
} from "./proveedor";
import { esRutaSinRastro } from "./rutas-acceso";

describe("rutas del proveedor (0819)", () => {
  it("solo /proveedor, /mi-acceso, /bienvenida y /desbloquear; nunca Piso, la colegiada ni la jefatura", () => {
    for (const r of ["/proveedor", "/proveedor/x", "/mi-acceso", "/bienvenida", "/desbloquear"])
      expect(esRutaDelProveedor(r)).toBe(true);
    for (const r of [
      "/hoy",
      "/censo",
      "/colegiada",
      "/tema",
      "/jefatura",
      "/proveedores",
      "/inicio",
    ])
      expect(esRutaDelProveedor(r)).toBe(false);
    expect(esRutaProveedor("/proveedor")).toBe(true);
    expect(esRutaProveedor("/proveedores")).toBe(false);
    expect(esRutaProveedor("/mi-acceso")).toBe(false);
  });

  it("/proveedor es una ruta del personal (el proxy la revisa) y sin rastro", () => {
    expect(esRutaPersonal(RUTA_PROVEEDOR)).toBe(true);
    expect(esRutaSinRastro(RUTA_PROVEEDOR)).toBe(true);
  });

  it("una sesión vigente con PIN que pide Piso o la colegiada va a /proveedor", () => {
    const s = { estado: "vigente", tienePin6: true } as const;
    expect(destinoDelProveedor("/hoy", s)).toBe(RUTA_PROVEEDOR);
    expect(destinoDelProveedor("/censo/123", s)).toBe(RUTA_PROVEEDOR);
    expect(destinoDelProveedor("/colegiada", s)).toBe(RUTA_PROVEEDOR);
    expect(destinoDelProveedor("/jefatura/accesos", s)).toBe(RUTA_PROVEEDOR);
    expect(destinoDelProveedor("/tema", s)).toBe(RUTA_PROVEEDOR);
    expect(destinoDelProveedor("/proveedor", s)).toBeNull();
    expect(destinoDelProveedor("/mi-acceso", s)).toBeNull();
    expect(destinoDelProveedor("/bienvenida", s)).toBeNull();
    expect(destinoDelProveedor("/desbloquear", s)).toBeNull();
  });

  it("sin PIN de 6, a /bienvenida; bloqueada o tras 30 días, a /desbloquear", () => {
    expect(destinoDelProveedor("/proveedor", { estado: "vigente", tienePin6: false })).toBe(
      "/bienvenida",
    );
    expect(destinoDelProveedor("/mi-acceso", { estado: "vigente", tienePin6: false })).toBe(
      "/bienvenida",
    );
    expect(destinoDelProveedor("/bienvenida", { estado: "vigente", tienePin6: false })).toBeNull();
    expect(destinoDelProveedor("/hoy", { estado: "bloqueada", tienePin6: true })).toBe(
      "/desbloquear?siguiente=%2Fproveedor",
    );
    expect(
      destinoDelProveedor("/desbloquear", { estado: "requiere_pin", tienePin6: true }),
    ).toBeNull();
  });

  it("tras canjear, desbloquear o abrir la portada, el proveedor cae en /proveedor", () => {
    expect(destinoTrasCanje("proveedor", "p")).toBe(RUTA_PROVEEDOR);
    expect(destinoTrasDesbloquear("/proveedor")).toBe(RUTA_PROVEEDOR);
    expect(
      destinoDePortada({
        jefe: false,
        pasoCuenta: null,
        dispositivo: { estado: "bloqueada", ambito: "proveedor", personaId: "p" },
      }),
    ).toBe(RUTA_PROVEEDOR);
  });
});

describe("grupo y textos del proveedor", () => {
  it("es un grupo del contrato", () => {
    expect(esGrupoAcceso("proveedor")).toBe(true);
  });

  it("«Proveedor · empresa»", () => {
    expect(etiquetaProveedor("Implantes del Sur")).toBe("Proveedor · Implantes del Sur");
    expect(etiquetaProveedor("  ")).toBe("Proveedor");
    expect(etiquetaProveedor(null)).toBe("Proveedor");
  });

  it("estado desconocido se lee como activo; referencia solo uuid", () => {
    expect(comoEstadoProveedor("baja")).toBe("baja");
    expect(comoEstadoProveedor("otro")).toBe("activo");
    expect(esReferencia("00000000-0000-0000-0000-000000000071")).toBe(true);
    expect(esReferencia("no-uuid")).toBe(false);
    expect(esReferencia(null)).toBe(false);
  });
});

describe("empresas: sugerencias al escribir y la referencia de Quirófano", () => {
  const REF = "00000000-0000-0000-0000-000000000071";
  const empresas = empresasDe([
    { empresa: "Osteosíntesis Demo, S.A.", referencia: null },
    { empresa: "osteosintesis demo  S.A.", referencia: REF },
    { empresa: "Placas y Clavos Ejemplo", referencia: null },
  ]);

  it("una por empresa, con la primera referencia que aparezca", () => {
    expect(empresas).toEqual([
      { nombre: "Osteosíntesis Demo, S.A.", referencia: REF },
      { nombre: "Placas y Clavos Ejemplo", referencia: null },
    ]);
  });

  it("sugiere desde la primera letra, sin acentos; nunca la ya escrita igual", () => {
    expect(empresasParaSugerir(empresas, "oste").map((e) => e.nombre)).toEqual([
      "Osteosíntesis Demo, S.A.",
    ]);
    expect(empresasParaSugerir(empresas, "clavos placas")).toHaveLength(1);
    expect(empresasParaSugerir(empresas, "osteosíntesis demo s.a.")).toEqual([]);
  });

  it("con el campo vacío se ven sin escribir, primero las que quedan ligadas", () => {
    const orden = [{ nombre: "Alfa Demo", referencia: null }, ...empresas];
    expect(empresasParaSugerir(orden, " ").map((e) => e.nombre)).toEqual([
      "Osteosíntesis Demo, S.A.",
      "Alfa Demo",
      "Placas y Clavos Ejemplo",
    ]);
    expect(empresasParaSugerir(orden, "", 1)).toHaveLength(1);
  });

  it("las de Material mandan: una vez cada una, con su id; sin las desactivadas ni ids ajenos", () => {
    const material = [
      { id: REF, nombre: "Implantes Ficticios del Sur", activo: true },
      { id: "00000000-0000-0000-0000-000000000072", nombre: "Clavos Demo", activo: false },
    ];
    const lista = empresasParaAcceso(material, [
      { empresa: "IMPLANTES  ficticios del sur", referencia: null },
      { empresa: "Implantes F. Sur", referencia: REF },
      { empresa: "clavos demo", referencia: "00000000-0000-0000-0000-000000000072" },
    ]);
    expect(lista).toEqual([
      { nombre: "clavos demo", referencia: null },
      { nombre: "Implantes Ficticios del Sur", referencia: REF },
    ]);
  });

  it("al guardar: la existente conserva su nombre y su referencia; una nueva va sin referencia", () => {
    expect(empresaElegida(empresas, "  OSTEOSINTESIS demo, s.a. ")).toEqual({
      nombre: "Osteosíntesis Demo, S.A.",
      referencia: REF,
    });
    expect(empresaElegida(empresas, "Implantes  Nuevos")).toEqual({
      nombre: "Implantes Nuevos",
      referencia: null,
    });
  });
});
