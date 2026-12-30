import type { ReactNode } from "react";
import { renderToStaticMarkup as pintar } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ZonaDeLaUnidad } from "@/componentes/ui";
import { pedidoDe } from "@/lib/material/pedido";
import type { FilaSistema } from "@/lib/material/sistemas";
import { borradorDeUsado, materialUsadoDe } from "@/lib/material/usado";
import {
  CapturaMaterialUsado,
  InsigniaMaterial,
  MarcaMaterial,
  rutaDelVale,
  TarjetaMaterial,
} from "./index";
import { ChoqueDeMaterial } from "./ChoqueDeMaterial";
import { EditorOpcion } from "./EditorOpcion";
import { ElegirSistema } from "./ElegirSistema";

/** Como en la app: todo va dentro de la hora del hospital. */
const renderToStaticMarkup = (que: ReactNode) =>
  pintar(<ZonaDeLaUnidad zona="America/Tijuana">{que}</ZonaDeLaUnidad>);

// La tarjeta de choque se monta en un portal; aquí basta con lo que lleva dentro.
vi.mock("@/componentes/ui/TarjetaModal", () => ({
  TarjetaModal: ({ abierto, children }: { abierto: boolean; children: ReactNode }) =>
    abierto ? <div>{children}</div> : null,
}));

const nada = () => {};
const base = {
  estado: "solicitado",
  abierto: true,
  puede_cambiar: true,
  solicitud_id: "m1",
  version: 1,
  nombre: "DHS",
  dia: "2026-12-30",
  opciones: [
    { id: "o1", orden: 1, nombre: "DHS", estado: "pendiente", renglones: [] },
    { id: "o2", orden: 2, nombre: "DCS", estado: "pendiente", renglones: [] },
  ],
};
const tarjeta = (extra: object, puede = true) =>
  renderToStaticMarkup(
    <TarjetaMaterial
      pedido={pedidoDe({ ...base, ...extra })}
      paciente="Ana Prueba"
      alPedir={puede ? nada : undefined}
      alMarcar={vi.fn()}
      vale={{
        ruta: rutaDelVale({ cirugiaId: "c1" }),
        fuentes: { marcar: vi.fn(), quitar: vi.fn(), otraPersona: vi.fn() },
        alCambiar: nada,
      }}
    />,
  );

describe("tarjeta de material", () => {
  it("solo la jefatura marca a mano", () => {
    expect(tarjeta({ es_jefe: true })).toMatch(/a mano/);
    expect(tarjeta({ es_jefe: false })).not.toMatch(/a mano/);
  });
  it("«No se imprimió» sale solo mientras la base ofrece quitar esa impresión", () => {
    const impresa = { folio: 5, impreso_en: "2026-12-27T01:00:00Z" };
    const html = tarjeta({ ...impresa, impresion: "i1" });
    expect(html).toContain("No se imprimió");
    expect(html).toContain("Dejar sin imprimir");
    expect(tarjeta({ ...impresa, impresion: null })).not.toContain("No se imprimió");
  });
  it("sin permiso de pedir es de solo lectura", () => {
    const sinPedir = { estado: "falta_pedir", solicitud_id: null, version: null, opciones: [] };
    expect(tarjeta(sinPedir)).toMatch(/Elegir material/);
    expect(tarjeta(sinPedir, false)).not.toMatch(/>[^<]*Elegir material/);
  });
  it("quien no puede cambiarlo no ve el botón, y se le dice por qué", () => {
    expect(tarjeta({})).toContain('aria-label="Cambiar el pedido"');
    for (const [motivo, texto] of [
      ["con_fecha", "Ya tiene fecha: el material solo lo cambia la jefatura."],
      ["externa", "Ya se envió"],
      ["urgencia", "Ya se pidió"],
      ["sin_nombre", "Elige tu nombre"],
    ]) {
      const html = tarjeta({ puede_cambiar: false, motivo_no_cambia: motivo });
      expect(html).not.toContain("Cambiar el pedido");
      expect(html).toContain(texto);
      expect(html).toContain("Imprimir solicitud");
    }
    // Donde de por sí es de solo lectura (Mi servicio), nada nuevo.
    expect(tarjeta({ puede_cambiar: false, motivo_no_cambia: "con_fecha" }, false)).not.toContain(
      "jefatura",
    );
    expect(tarjeta({ puede_cambiar: false, motivo_no_cambia: "cerrado" })).not.toContain(
      "Ya no admite",
    );
  });
  it("«No requiere» sale mientras no haya pedido, también tras decir «Sí» por error", () => {
    const ver = (estado: string, extra: object = {}) =>
      renderToStaticMarkup(
        <TarjetaMaterial
          pedido={pedidoDe({ estado, abierto: true, puede_cambiar: true, opciones: [], ...extra })}
          paciente="Ana Prueba"
          alPedir={nada}
          alNoRequerir={nada}
        />,
      );
    expect(ver("sin_contestar")).toMatch(/<button[^>]*>.*No requiere/);
    expect(ver("falta_pedir")).toMatch(/class="mto-plano"[^>]*>No requiere/);
    expect(ver("falta_pedir", { abierto: false })).not.toContain("No requiere");
    expect(ver("solicitado", { en_texto: true, nombre: "Vale de Piso" })).not.toContain(
      "No requiere",
    );
    expect(ver("solicitado", { ...base })).not.toContain("No requiere");
  });
  it("ya operado: se ve y se imprime su material, sin elegir, cambiar ni marcar nada", () => {
    const hecha = {
      abierto: false,
      puede_cambiar: false,
      motivo_no_cambia: "cerrado",
      operada: true,
    };
    const html = tarjeta({ ...hecha, es_jefe: true, sin_confirmar: true });
    for (const t of ["DHS", "Ver las piezas pedidas", "Imprimir solicitud"])
      expect(html).toContain(t);
    expect(html).not.toMatch(/Elegir material|Cambiar el pedido|a mano|confirmación|Falta elegir/);
    const sin = { estado: "no_requiere", solicitud_id: null, version: null, opciones: [] };
    const vacia = tarjeta({ ...hecha, ...sin });
    expect(vacia).toContain("Se operó sin pedido de material");
    expect(vacia).not.toMatch(/No requiere|Elegir material/);
  });
  it("los otros pedidos vivos del paciente se ven todos, sin cambiarlos ahí", () => {
    const otro = (id: string, nombre: string, extra: object = {}) => ({
      ...{ solicitud_id: id, nombre, estado: "solicitado", folio: 7, dia: null },
      opciones: [{ id: `${id}-1`, orden: 1, nombre, estado: "pendiente", renglones: [] }],
      ...extra,
    });
    expect(tarjeta({})).not.toContain("Otro pedido");
    const html = tarjeta({
      otros: [otro("m2", "Placa bloqueada"), otro("m3", "Clavo", { dia: "2026-12-31" })],
    });
    for (const t of ["Placa bloqueada", "Clavo", "por programar", "para el 31"])
      expect(html).toContain(t);
    expect(html.match(/data-otro-pedido=/g)).toHaveLength(2);
    expect(html).toContain('<span class="whitespace-nowrap">M-000007</span>');
    expect(html.match(/Cambiar el pedido"/g)).toHaveLength(2); // aria-label y title del principal
    const sinPrincipal = { estado: "falta_pedir", solicitud_id: null, version: null, opciones: [] };
    expect(tarjeta({ ...sinPrincipal, otros: [otro("m2", "Placa bloqueada")] })).toContain(
      "Placa bloqueada",
    );
  });
  it("el por qué sale en la tarjeta que le toca, también a quien no es jefatura", () => {
    expect(tarjeta({})).not.toContain("data-por-que");
    for (const es_jefe of [true, false])
      expect(tarjeta({ es_jefe, estado: "solicitado", vuelve_por: "cirugia" })).toContain(
        "Vuelve a Solicitado: cambió de cirugía.",
      );
    const html = tarjeta({
      sin_hora: true,
      otros: [{ solicitud_id: "m2", nombre: "Clavo", estado: "solicitado", vuelve_por: "cirugia" }],
    });
    expect(html).toMatch(/Falta la hora de quirófano.*data-otro-pedido="m2".*cambió de cirugía/);
    expect(html.match(/data-por-que=/g)).toHaveLength(2);
  });
  it("cada vale es de su cirugía o de su estancia", () => {
    expect(rutaDelVale({ cirugiaId: "a" })).toBe("/api/material/vale?cirugia=a");
    expect(rutaDelVale({ estanciaId: "b" })).toBe("/api/material/vale?estancia=b");
  });
});

describe("el contrato no se menciona al pedir (Ángel, 25-dic)", () => {
  const SIN = /sin (contrato|proveedor)/i;
  it("ni en la tarjeta, aunque la base lo mande a la jefatura", () => {
    const [una, otra] = base.opciones;
    const respuesta = { empresa: "Ortomédica Ficticia", estado: "pendiente", faltan: [] };
    const html = tarjeta({
      es_jefe: true,
      opciones: [
        { ...una, respuestas: [respuesta] },
        { ...otra, respuestas: [], sin_contrato: [{ clave: "060.1", nombre: "Clavillo" }] },
      ],
    });
    expect(html).not.toMatch(SIN);
    expect(html).toContain("Ortomédica Ficticia");
    expect(html).toContain("a mano");
  });
  it("ni en las piezas de una opción", () => {
    const pieza = {
      ...{ uid: "1", tipo: "pieza" as const, clave: "060.1", juegoId: null, nombre: "Clavillo" },
      ...{ medida: null, tipoClave: null, descripcion: "", claves: [], puesta: true },
      ...{ opcional: false, cantidad: null, complemento: "" },
    };
    const html = renderToStaticMarkup(
      <EditorOpcion
        opcion={{ uid: "o", sistemaId: null, nombre: "A medida", piezas: [pieza] } as never}
        alCambiar={nada}
        piezas={vi.fn()}
      />,
    );
    expect(html).toContain("Clavillo");
    expect(html).not.toMatch(SIN);
  });
  it("ni al elegir el sistema; quién lo trae sí se dice", () => {
    const sistema = (id: string, nombre: string) =>
      ({
        id,
        nombre,
        para: "Fractura de cadera",
        region: "cadera",
        activo: true,
        cie9Prefijos: ["79.35"],
      }) as never;
    const html = renderToStaticMarkup(
      <ElegirSistema
        sistemas={[sistema("a", "DHS"), sistema("b", "DCS")] as FilaSistema[]}
        error={null}
        cie9="79.35"
        contexto=""
        yaElegidos={new Set()}
        quienTrae={{ sistemas: { a: ["Ortomédica Ficticia"] } }}
        buscar={vi.fn()}
        abriendo={null}
        alElegir={nada}
        alMedida={nada}
      />,
    );
    expect(html).toContain("DCS");
    expect(html).toContain("Ortomédica Ficticia");
    expect(html).not.toMatch(SIN);
  });
});

describe("insignia", () => {
  it("dice qué opción se confirmó; «No requiere» no lleva marca", () => {
    const ver = (n: React.ReactElement) => renderToStaticMarkup(n);
    expect(ver(<InsigniaMaterial estado="confirmado" opcion={2} nombre="DCS" />)).toContain(
      "Confirmado · opción 2: DCS",
    );
    expect(ver(<MarcaMaterial estado="no_requiere" />)).toBe("");
    expect(ver(<MarcaMaterial estado="solicitado" />)).toContain("Material: Solicitado");
  });
});

describe("material usado", () => {
  it("pide mm u orificios según la pieza", () => {
    const vista = materialUsadoDe({
      cirugia_id: "c",
      version: null,
      opciones: [
        {
          id: "o",
          orden: 1,
          nombre: "Placa",
          piezas: [
            { clave: "a", nombre: "Placa DCP", pide: "orificios" },
            { clave: "b", nombre: "Cortical", pide: "mm" },
          ],
        },
      ],
    });
    const html = renderToStaticMarkup(
      <CapturaMaterialUsado
        vista={vista}
        valor={borradorDeUsado(vista)}
        alCambiar={nada}
        piezas={vi.fn()}
      />,
    );
    for (const t of ["No se usó", "orif", "mm", "Agregar del catálogo"]) expect(html).toContain(t);
  });
});

it("la tarjeta de choque: lo de ahora, lo suyo y las salidas; juntar, solo textos", () => {
  const ver = (junto: string | null, abierto = true) =>
    renderToStaticMarkup(
      <ChoqueDeMaterial
        escrito={{
          titulo: "El pedido ya cambió",
          choque: {
            tipo: "cambio",
            datos: [{ dato: "opciones", ahora: "1. DHS", por: null, en: null }],
          },
          tuyo: "1. PFN",
          textoDejar: "Dejar el de ahora",
          textoPoner: "Poner el mío",
          junto,
        }}
        abierto={abierto}
        descripcion="Material · Ana Prueba"
        guardando={false}
        alPoner={nada}
        alJuntar={nada}
        alDejar={nada}
        alCerrar={nada}
      />,
    );
  for (const t of ["El pedido ya cambió", "1. DHS", "1. PFN", "Dejar el de ahora", "Poner el mío"])
    expect(ver(null)).toContain(t);
  expect(ver(null)).not.toContain("Guardar los dos");
  expect(ver("a\nb")).toContain("Guardar los dos");
  expect(ver(null, false)).toBe("");
});
