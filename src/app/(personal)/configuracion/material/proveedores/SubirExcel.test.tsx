import type { ReactNode } from "react";
import { renderToStaticMarkup as pintar } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ZonaDeLaUnidad } from "@/componentes/ui";
import { fechaHoraEn } from "@/lib/dominio/fechas";
import { fichaEmpresaDe, filaEmpresaDe } from "@/lib/material/contratos";
import { lecturaEn, leerRenglones, senalar, type Celda, type Lectura } from "@/lib/material/excel";
import { cargaDe, elementoDe, resumenCargaDe } from "@/lib/material/cotejo";

/** Como en la app: todo va dentro de la hora del hospital. */
const renderToStaticMarkup = (que: ReactNode) =>
  pintar(<ZonaDeLaUnidad zona="America/Tijuana">{que}</ZonaDeLaUnidad>);

// Las acciones de servidor no corren aquí: solo se pinta.
vi.mock("./acciones", () => ({
  leerFichaEmpresa: vi.fn(async () => ({ ok: false, error: "no" })),
  anotarExtension: vi.fn(),
  anularExtension: vi.fn(),
  guardarContrato: vi.fn(),
  guardarEmpresa: vi.fn(),
}));
vi.mock("./acciones-excel", () => ({
  cotejarExcel: vi.fn(),
  ensayarExcel: vi.fn(),
  aplicarExcel: vi.fn(),
  deshacerCarga: vi.fn(),
  leerAcomodo: vi.fn(async () => ({ ok: true, valor: null })),
}));
vi.mock("../acciones", () => ({
  fichaDeClave: vi.fn(async () => ({ ok: false, error: "no" })),
}));

const { PasoColumnas, PasoListo, SubirExcel } = await import("./SubirExcel");
const { DiscrepanciasResueltas } = await import("./DiscrepanciasResueltas");
const { CotejoExcel } = await import("./CotejoExcel");
const { FichaDeEmpresa } = await import("./FichaEmpresa");
const nada = () => {};

/** Empresas, contratos, descripciones y precios inventados. */
const DCP =
  "Placas rectas, con orificios de compresión dinámica para tornillos de 3.5 y 4.0 mm de diámetro.";
const TERCIO = "Placas rectas semitubular de 1/3 de tubo. Número de orificios: de 2 a 12.";
const elementos = [
  {
    id: "r8",
    tipo: "cuadra",
    fila: 8,
    grupo: "Grupo 1 · Placas",
    clave_excel: "60 · 725 · 1642",
    clave: "060.725.1642",
    descripcion: DCP,
    precio: 1100,
    catalogo: { clave: "060.725.1642", nombre_corto: "Placa DCP 3.5", descripcion: DCP },
    clave_final: "060.725.1642",
  },
  {
    id: "r10",
    tipo: "otra",
    fila: 10,
    grupo: "Grupo 1 · Placas",
    clave_excel: "060.211.3037",
    clave: "060.211.3037",
    descripcion: TERCIO,
    precio: 15000,
    catalogo: {
      clave: "060.211.3037",
      nombre_corto: "Clavo intramedular de húmero",
      descripcion: "Clavo intramedular para húmero. En titanio.",
    },
    sugerencia: {
      clave: "060.725.1741",
      nombre_corto: "Placa tercio de tubo",
      digito: false,
      precio: 300,
      empresa: "Ortomédica Ficticia",
    },
    pendiente: true,
  },
  {
    id: "r11",
    tipo: "noesta",
    fila: 11,
    grupo: "Grupo 1 · Placas",
    clave_excel: "060.725.1837",
    clave: "060.725.1837",
    descripcion: "Placas en T",
    precio: 900,
    sugerencia: { clave: "060.725.1873", nombre_corto: "Placa en T recta 3.5", digito: true },
    pendiente: true,
  },
  {
    id: "r9",
    tipo: "precio",
    fila: 9,
    grupo: "Grupo 1 · Placas",
    clave_excel: "060.899.0305",
    clave: "060.899.0305",
    descripcion: "Tornillos corticales 3.5",
    precio: 400,
    catalogo: {
      clave: "060.899.0305",
      nombre_corto: "Tornillo cortical 3.5",
      descripcion: "Tornillos para hueso cortical",
    },
    referencia: { precio: 50, anio: 2025, empresa: "Ortomédica Ficticia" },
    decision: { decision: "excepcion", nota: "Así viene en el fallo" },
  },
  {
    id: "g:grupo 6",
    tipo: "grupo",
    fila: 13,
    grupo: "GRUPO 6 · CLAVO CEFALOMEDULAR",
    filas: 1,
    dueno: {
      empresa: "Implantes Ficticios",
      numero: "LP-IMP-002",
      anio: 2026,
      desde_cambio: "2026-12-01",
    },
    pendiente: true,
  },
  {
    id: "d16",
    tipo: "repetida",
    fila: 16,
    grupo: "Grupo 2",
    clave: "060.046.1263",
    descripcion: "Agujas",
    precio: 35,
    filas: 15,
    referencia: { precio: 30, fila: 15 },
    catalogo: {
      clave: "060.046.1263",
      nombre_corto: "Clavillo de Kirschner",
      descripcion: "Agujas",
    },
    pendiente: true,
  },
].map((x) => elementoDe(x));

describe("subir su Excel", () => {
  it("1. Archivo: se lee aquí y no se guarda", () => {
    const html = renderToStaticMarkup(
      <SubirExcel
        contrato={{ id: "c1", version: 1, numero: "LP-TRA-003", anio: 2026 }}
        empresaId="e1"
        empresa="Traumasur Ficticia"
        alSalir={nada}
      />,
    );
    expect(html).toContain("Subir su Excel");
    expect(html).toContain("Contrato 2026 · LP-TRA-003");
    expect(html).toContain("1. Archivo");
    expect(html).toContain("2. Columnas");
    expect(html).toContain("3. Cotejo");
    expect(html).toContain("Elegir el Excel del contrato");
    expect(html).toContain("o arrástralo aquí");
    expect(html).toContain("Se lee aquí y no se guarda, solo sus renglones.");
    expect(html).toMatch(/accept="\.xlsx,\.xlsm,\.xls/);
  });
});

describe("2. Columnas: cómo se leyó", () => {
  const filas: Celda[][] = [
    ["GPO", "GEN", "ESP", "DESC", "PRECIO MÍNIMO", "PRECIO MÁXIMO"],
    ["060", 46, 315, `Pieza de prueba ${"muy larga ".repeat(30)}`, 100, 900],
  ];
  const libro = { hojas: [{ nombre: "Tabla", oculta: false, filas, combinadas: [] }] };
  const pintar = (l: Lectura) =>
    renderToStaticMarkup(
      <PasoColumnas
        libro={libro}
        lectura={l}
        leido={leerRenglones(libro, l)}
        cambiar={false}
        alCambiarLectura={nada}
        pie={null}
      />,
    );
  const propuesta = lecturaEn(libro, 0, 0);

  it("venía así, quedó así, de qué fila y hoja, y con qué se compara", () => {
    const html = pintar(senalar(propuesta, { precio: 4 }));
    const texto = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(texto).toContain("Fila 2 · hoja «Tabla» Venía así GPO : 060 GEN : 46 ESP : 315");
    // El lector de pantalla oye la clave completa; los ceros se subrayan y además se cuentan.
    expect(html).toContain('<span class="sr-only">060.046.0315</span>');
    expect(html).toMatch(/underline[^>]*>0</);
    expect(texto).toContain("Se agregaron 2 ceros");
    expect(texto).toContain("$100.00");
    expect(texto).toMatch(/Pieza de prueba [^…]{20,90}…/);
    expect(texto).toContain(
      "Las claves se comparan con el catálogo nacional de trauma, ortopedia y columna; nada se guarda hasta aplicar.",
    );
  });
  it("lo que falta por señalar se dice en el ejemplo", () => {
    const html = pintar({ ...propuesta, acomodo: { ...propuesta.acomodo, descripcion: null } });
    expect(html).toContain("Descripción sin reconocer");
    expect(html).toContain("Precio sin reconocer");
  });
});

describe("cotejo", () => {
  const pintar = (caja: Parameters<typeof CotejoExcel>[0]["caja"], lista = elementos) =>
    renderToStaticMarkup(
      <CotejoExcel
        elementos={lista}
        caja={caja}
        actualizando={false}
        alElegirCaja={nada}
        alDecidir={nada}
        alDejarFuera={nada}
        buscarClave={async () => ({ ok: false as const, error: "no" })}
        aviso={null}
        pie={null}
      />,
    );

  it("cajas con conteo y lo que falta", () => {
    const html = pintar("otra");
    expect(html).toContain("La app compara con el catálogo nacional");
    expect(html).toContain("Cuadran");
    expect(html).toContain("La descripción no coincide");
    expect(html).toContain("La clave no está en el catálogo");
    expect(html).toContain("Precio fuera de lo esperado");
    expect(html).toContain("Grupo que ya trae otro proveedor");
    expect(html).toContain("Clave repetida con otro precio");
    expect(html).toContain("falta 1");
    expect(html).not.toContain("Clave que ya trae otro proveedor");
  });

  it("«cobran una clave con otra descripción»: lado a lado, marcado y con sugerencia", () => {
    const html = pintar("otra");
    expect(html).toContain("El contrato dice");
    expect(html).toContain("El catálogo dice");
    expect(html).toMatch(/<mark[^>]*>[^<]*semitubular/);
    expect(html).toContain("Esa descripción corresponde a la clave");
    expect(html).toContain("060.725.1741");
    expect(html).toContain("$300.00 con Ortomédica Ficticia");
    for (const t of ["Homologar con el catálogo", "Es otra clave", "Excepción", "Dejar fuera"])
      expect(html).toContain(t);
  });

  it("si dos claves empatan, no dice cuál es: la elige una persona", () => {
    const empatados = elementos.map((e) =>
      e.sugerencia ? { ...e, sugerencia: { ...e.sugerencia, empate: true } } : e,
    );
    const html = pintar("otra", empatados);
    expect(html).toContain("También puede ser la clave");
    expect(html).not.toContain("Esa descripción corresponde a la clave");
  });

  it("clave que no está: error de dígito; sin excepción", () => {
    const html = pintar("noesta");
    expect(html).toContain("Esa clave no existe en el catálogo nacional.");
    expect(html).toContain("Parece error de un dígito.");
    expect(html).toContain("Es otra clave");
    expect(html).toContain("Dejar fuera");
    expect(html).not.toContain(">Excepción<");
    expect(html).not.toContain("Homologar con el catálogo");
  });

  it("dejar fuera juntas: solo con dos o más que no están en el catálogo", () => {
    const con = (lista: typeof elementos, caja: "noesta" | "otra") =>
      renderToStaticMarkup(
        <CotejoExcel
          elementos={lista}
          caja={caja}
          actualizando={false}
          alElegirCaja={nada}
          alDecidir={nada}
          alDejarFuera={nada}
          buscarClave={async () => ({ ok: false as const, error: "no" })}
          aviso={null}
          pie={null}
        />,
      );
    const dos = (tipo: string) => {
      const e = elementos.find((x) => x.tipo === tipo)!;
      return [e, { ...e, id: "r99", fila: 99 }];
    };
    expect(con(dos("noesta"), "noesta")).toContain("Dejar fuera las 2 juntas");
    expect(con(elementos, "noesta")).not.toContain("juntas");
    // Con otra descripción, siempre una por una.
    expect(con(dos("otra"), "otra")).not.toContain("juntas");
  });

  it("precio: ya decidido, con su nota y «Cambiar»", () => {
    const html = pintar("precio");
    expect(html).toContain("Antes se pagaba");
    expect(html).toContain("8 veces más caro");
    expect(html).toContain("Excepción");
    expect(html).toContain("«Así viene en el fallo»");
    expect(html).toContain("Cambiar");
  });

  it("grupo de otro proveedor: pasarlo o dejarlo", () => {
    const html = pintar("grupo");
    expect(html).toContain("Este grupo ya lo trae Implantes Ficticios");
    expect(html).toContain("Pasarlo a este proveedor");
    expect(html).toContain("Dejarlo donde está");
    expect(html).toContain("1 de diciembre de 2026");
  });

  it("repetida: solo dejar fuera", () => {
    const html = pintar("repetida");
    expect(html).toContain("Esta clave viene dos veces");
    expect(html).toContain("se queda la del renglón 15");
    expect(html).toContain("Dejar fuera");
  });

  it("lo que cuadra solo se resume", () => {
    const html = pintar("cuadra");
    expect(html).toContain(
      "1 clave existe en el catálogo con la misma descripción y un precio normal.",
    );
    expect(html).toContain("Ver cuáles");
    expect(html).not.toContain("Placa DCP 3.5");
  });
});

describe("la ficha con su Excel", () => {
  const ficha = {
    ...fichaEmpresaDe({
      id: "e1",
      nombre: "Traumasur Ficticia",
      version: 1,
      contratos: [
        {
          id: "c1",
          numero: "LP-TRA-003",
          anio: 2026,
          vigente_desde: "2026-01-01",
          vigente_hasta: "2026-12-31",
          estado: "vigente",
          version: 3,
          extensiones: [],
          grupos: [{ id: "g1", nombre: "Grupo 1 · Placas", claves: 5, sin_precio: 0 }],
        },
      ],
      personas: [],
    }),
    cargas: [
      cargaDe({
        id: "i1",
        contrato_id: "c1",
        estado: "aplicada",
        version: 1,
        archivo: "anexo-prueba.xlsx",
        creado_en: "2026-12-11T16:00:00Z",
        quien: "Jefa de prueba",
        claves: 8,
        grupos: 3,
        fuera: 3,
        discrepancias: 8,
        decisiones: [],
      }),
    ],
  };
  const html = renderToStaticMarkup(
    <FichaDeEmpresa
      ficha={ficha}
      resumen={filaEmpresaDe({
        id: "e1",
        nombre: "Traumasur Ficticia",
        contrato_id: "c1",
        anio: 2026,
        estado: "vigente",
        grupos: 1,
        claves: 5,
      })}
      hoy="2026-06-15"
      alCambiar={nada}
      alAbrirGrupo={nada}
      alAgregarContrato={nada}
      alAgregarGrupos={nada}
      alSubirExcel={nada}
    />,
  );
  it("«Subir su Excel» ya se puede tocar y se ven las discrepancias resueltas", () => {
    const boton = /<button[^>]*title="La app lee grupos[^"]*"[^>]*>/.exec(html)?.[0] ?? "";
    expect(boton).not.toBe("");
    expect(boton).not.toContain(' disabled=""');
    expect(html).not.toContain("Próximamente");
    expect(html).toContain("Discrepancias resueltas: 8");
  });
});

describe("«Deshacer» del Excel, solo si cambió algo", () => {
  const carga = (id: string, cambio: boolean) => ({
    id,
    archivo: `${id}.xlsx`,
    estado: "aplicada",
    version: 1,
    cambio,
  });
  const listo = (cambio: boolean) =>
    renderToStaticMarkup(
      <PasoListo
        r={resumenCargaDe(carga("i1", cambio))}
        cambios={[]}
        hoy="2026-06-15"
        error={null}
        ocupado={false}
        alDeshacer={nada}
        alTerminar={nada}
      />,
    );
  const registro = (cambios: boolean[]) =>
    renderToStaticMarkup(
      <DiscrepanciasResueltas
        abierto
        numero="LP-1"
        anio={2026}
        cargas={cambios.map((c, i) => cargaDe(carga(`i${i}`, c)))}
        empresaId="e1"
        alCerrar={nada}
        alCambiar={nada}
      />,
    );
  it("al terminar", () => {
    expect(listo(true)).toContain("Se puede deshacer.");
    expect(listo(false)).toContain("El contrato ya estaba así.");
    expect(listo(false)).not.toMatch(/>Deshacer</);
  });
  it("en el registro, la última que sí cambió algo", () => {
    expect(registro([false])).not.toContain("Deshacer esta carga");
    const html = registro([false, true]);
    expect(html.split("Deshacer esta carga")).toHaveLength(2);
    expect(html.indexOf("Deshacer esta carga")).toBeGreaterThan(html.indexOf("i1.xlsx"));
  });
  it("el registro dice la hora del hospital", () => {
    const cargas = [cargaDe({ ...carga("i1", true), creado_en: "2026-06-15T02:30:00Z" })];
    const html = renderToStaticMarkup(
      <DiscrepanciasResueltas
        abierto
        numero="LP-1"
        anio={2026}
        cargas={cargas}
        empresaId="e1"
        alCerrar={nada}
        alCambiar={nada}
      />,
    );
    expect(html).toContain(fechaHoraEn(new Date("2026-06-15T02:30:00Z"), "America/Tijuana"));
    expect(html).toContain("19:30");
  });
});
