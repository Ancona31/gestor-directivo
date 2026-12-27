import type { ReactNode } from "react";
import { renderToStaticMarkup as pintar } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ZonaDeLaUnidad } from "@/componentes/ui";
import { cuentasDeEmpresa, fichaEmpresaDe, filaEmpresaDe } from "@/lib/material/contratos";

/** Como en la app: todo va dentro de la hora del hospital. */
const renderToStaticMarkup = (que: ReactNode) =>
  pintar(<ZonaDeLaUnidad zona="America/Tijuana">{que}</ZonaDeLaUnidad>);

// Las acciones de servidor no corren aquí: solo se pinta.
vi.mock("./acciones", () => ({
  leerFichaEmpresa: vi.fn(async () => ({ ok: false, error: "no" })),
  leerGrupo: vi.fn(async () => ({ ok: true, valor: null })),
  leerGruposDisponibles: vi.fn(async () => ({ ok: true, valor: [] })),
  agregarContrato: vi.fn(),
  agregarGrupos: vi.fn(),
  agregarClavesAGrupo: vi.fn(),
  guardarEmpresa: vi.fn(),
  ligarPersona: vi.fn(),
  guardarContrato: vi.fn(),
  quitarGrupo: vi.fn(),
  moverClave: vi.fn(),
  ponerPrecio: vi.fn(),
  anotarExtension: vi.fn(),
  anularExtension: vi.fn(),
}));
vi.mock("./acciones-excel", () => ({
  cotejarExcel: vi.fn(),
  ensayarExcel: vi.fn(),
  aplicarExcel: vi.fn(),
  deshacerCarga: vi.fn(),
  leerAcomodo: vi.fn(async () => ({ ok: true, valor: null })),
}));
vi.mock("../acciones", () => ({
  buscarClaves: vi.fn(async () => ({ ok: true, valor: [] })),
  fichaDeClave: vi.fn(async () => ({ ok: false, error: "no" })),
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/configuracion/material/proveedores",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));

const { Proveedores } = await import("./Proveedores");
const { avisarDatosGuardados, FichaDeEmpresa } = await import("./FichaEmpresa");
const { AltaContrato } = await import("./AltaContrato");
const nada = () => {};

/** Empresas, contratos y precios inventados. */
const fila = filaEmpresaDe({
  id: "e1",
  nombre: "Ortomédica Ficticia",
  contrato_id: "c1",
  anio: 2026,
  estado: "extension",
  grupos: 1,
  claves: 2,
  version: 1,
});
const ficha = fichaEmpresaDe({
  id: "e1",
  nombre: "Ortomédica Ficticia",
  contacto: "Persona Ficticia",
  version: 1,
  contratos: [
    {
      id: "c1",
      numero: "AD-PRUEBA-007",
      anio: 2026,
      vigente_desde: "2026-01-01",
      vigente_hasta: "2026-05-31",
      partida: null,
      estado: "extension",
      extension_desde: "2026-06-01",
      version: 2,
      extensiones: [
        { id: "x1", desde: "2026-06-01", monto: 400000, nota: "Oficio de prueba", version: 1 },
      ],
      grupos: [{ id: "g1", nombre: "Grupo 1 · Agujas de Kirschner", claves: 2, sin_precio: 1 }],
    },
    {
      id: "c0",
      numero: "AD-PRUEBA-001",
      anio: 2025,
      vigente_desde: "2025-01-01",
      vigente_hasta: "2025-12-31",
      estado: "anterior",
      version: 1,
      grupos: [],
    },
  ],
  personas: [{ nombre: "Persona con acceso", activo: true }],
});

describe("lista de proveedores", () => {
  it("«Agregar proveedor» y cada proveedor con el resumen de su contrato", () => {
    const html = renderToStaticMarkup(
      <Proveedores cambios={[]} empresas={[fila]} hoy="2026-06-15" />,
    );
    expect(html).toContain("Agregar proveedor");
    expect(html).toContain("Ortomédica Ficticia");
    expect(html).toContain("Contrato 2026 · 1 grupo · 2 claves · en extensión");
  });

  it("sin proveedores: lo dice y no deja la pantalla en blanco", () => {
    const html = renderToStaticMarkup(<Proveedores cambios={[]} empresas={[]} hoy="2026-06-15" />);
    expect(html).toContain("Sin proveedores todavía");
  });
});

describe("ficha del proveedor", () => {
  const html = renderToStaticMarkup(
    <FichaDeEmpresa
      ficha={ficha}
      resumen={fila}
      hoy="2026-06-15"
      alCambiar={nada}
      alAbrirGrupo={nada}
      alAgregarContrato={nada}
      alAgregarGrupos={nada}
      alSubirExcel={nada}
    />,
  );

  it("tras el teléfono y luego el contrato, el aviso es el del contrato (el del último guardado)", () => {
    // Es uno solo, el de la ficha: se cambia con cada guardado y sale junto a lo último que se guardó.
    let aviso = "";
    const alCambiar = (_: typeof ficha, mensaje?: string) => {
      if (mensaje) aviso = mensaje;
    };
    expect(avisarDatosGuardados(ficha, alCambiar)).toBeNull();
    expect(aviso).toBe("Datos del proveedor guardados.");
    alCambiar(ficha, "Contrato guardado.");
    expect(aviso).toBe("Contrato guardado.");
  });

  it("lo que viene de otra pantalla avisa arriba; lo guardado aquí, junto a su sección", () => {
    const con = renderToStaticMarkup(
      <FichaDeEmpresa
        ficha={ficha}
        resumen={fila}
        hoy="2026-06-15"
        aviso={<p>Aviso de prueba</p>}
        alCambiar={nada}
        alAbrirGrupo={nada}
        alAgregarContrato={nada}
        alAgregarGrupos={nada}
        alSubirExcel={nada}
      />,
    );
    expect(con.match(/Aviso de prueba/g)).toHaveLength(1);
    expect(con.indexOf("Aviso de prueba")).toBeLessThan(con.indexOf("Contratos"));
  });

  it("contrato en extensión abierto, con su letrero, extensiones y grupos", () => {
    expect(html).toContain("Contrato 2026");
    expect(html).toContain("En extensión");
    expect(html).toContain("En extensión desde el 1 de junio de 2026");
    expect(html).toContain("Pedir material nunca se bloquea.");
    expect(html).toContain("Anotar extensión");
    expect(html).toContain("$400,000.00");
    expect(html).toContain("Grupo 1 · Agujas de Kirschner");
    expect(html).toContain("1 sin precio");
    expect(html).toContain("Sin partida");
    expect(html).toContain("Agregar grupos a mano");
  });

  it("anteriores plegados, agregar contrato, contacto y personas con acceso", () => {
    expect(html).toContain("Anteriores");
    expect(html).toContain("Agregar contrato");
    expect(html).toContain('value="Persona Ficticia"');
    expect(html).toContain("Persona con acceso");
    // Sin las cuentas de Accesos (no se pudieron leer), solo se ven: ni ligar ni quitar.
    expect(html).not.toContain("Ligar una persona");
    expect(html).not.toContain("Quitar a Persona con acceso");
  });

  it("con las cuentas de Accesos, se liga y se quita desde aquí", () => {
    const cuentas = cuentasDeEmpresa(
      [
        { personal_id: "p1", nombre: "Raúl Ejemplo", referencia: "e1", activo: true },
        { personal_id: "p2", nombre: "Otra Persona", empresa_nombre: "Otra", activo: true },
        {
          personal_id: "p3",
          nombre: "Con Su Nombre",
          empresa_nombre: "ortomedica  ficticia",
          activo: true,
        },
        { personal_id: "p4", nombre: "De Baja", empresa_nombre: "Otra", activo: false },
      ],
      ficha,
    );
    expect(cuentas.personas).toEqual([{ id: "p1", nombre: "Raúl Ejemplo", activo: true }]);
    // Primero la que se dio de alta con el nombre de esta empresa; las de baja, no.
    expect(cuentas.porLigar.map((p) => p.id)).toEqual(["p3", "p2"]);
    const con = renderToStaticMarkup(
      <FichaDeEmpresa
        ficha={{ ...ficha, ...cuentas }}
        resumen={fila}
        hoy="2026-06-15"
        alCambiar={nada}
        alAbrirGrupo={nada}
        alAgregarContrato={nada}
        alAgregarGrupos={nada}
        alSubirExcel={nada}
      />,
    );
    expect(con).toContain("Ligar una persona");
    expect(con).toContain("Quitar a Raúl Ejemplo");
  });

  it("todo ícono con nombre y burbuja", () => {
    for (const m of html.matchAll(/<button[^>]*aria-label="[^"]+"[^>]*>/g))
      expect(m[0]).toMatch(/title="[^"]+"/);
  });
});

describe("alta por pasos", () => {
  it("1. ¿Quién es?", () => {
    const html = renderToStaticMarkup(
      <AltaContrato
        modo={{ tipo: "nuevo" }}
        hoy="2026-06-15"
        alSalir={nada}
        alGuardado={nada}
        alSubirExcel={nada}
      />,
    );
    expect(html).toContain("1. Proveedor");
    expect(html).toContain("2. Contrato");
    expect(html).toContain("3. Qué trae");
    expect(html).toContain("¿Quién es?");
    expect(html).toContain("Nombre de la empresa");
    expect(html).toContain("Las cuentas para que entre a la app se dan en Acceso.");
  });

  it("contrato nuevo de un proveedor: el año siguiente propuesto", () => {
    const html = renderToStaticMarkup(
      <AltaContrato
        modo={{
          tipo: "contrato",
          empresaId: "e1",
          empresa: "Ortomédica Ficticia",
          contratos: ficha.contratos,
        }}
        hoy="2026-06-15"
        alSalir={nada}
        alGuardado={nada}
        alSubirExcel={nada}
      />,
    );
    expect(html).toContain("El contrato de Ortomédica Ficticia");
    expect(html).toContain('value="2027"');
    expect(html).toContain('value="2027-01-01"');
    expect(html).toContain("Partida (opcional)");
  });
});
