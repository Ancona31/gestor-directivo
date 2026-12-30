import type { ReactNode } from "react";
import { renderToStaticMarkup as pintar } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ZonaDeLaUnidad } from "@/componentes/ui";
import type { FichaClave as Ficha } from "@/lib/material/lectura";
import { categoriasDeFilas } from "@/lib/material/lectura";

/** Como en la app: todo va dentro de la hora del hospital. */
const renderToStaticMarkup = (que: ReactNode) =>
  pintar(<ZonaDeLaUnidad zona="America/Tijuana">{que}</ZonaDeLaUnidad>);

// Las acciones de servidor no corren aquí: solo se pinta.
vi.mock("./acciones", () => ({
  buscarClaves: vi.fn(async () => ({ ok: true, valor: [] })),
  fichaDeClave: vi.fn(async () => ({ ok: false, error: "no" })),
  guardarClave: vi.fn(),
  marcarEquivalencia: vi.fn(),
  clavesParecidas: vi.fn(async () => ({ ok: true, valor: [] })),
  agregarClavePropia: vi.fn(),
  deshacerClavePropia: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/configuracion/material/claves",
  useSelectedLayoutSegments: () => [],
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));

const { Entrada } = await import("./Entrada");
const { FichaClave } = await import("./claves/FichaClave");
const { Claves } = await import("./claves/Claves");

/** Datos del catálogo nacional público (no hay pacientes en esta pantalla). */
const ficha: Ficha = {
  clave: "060.899.1808",
  nombreCorto: "Tornillo cortical 4.5",
  nombreCortoFabrica: "Tornillo cortical 4.5",
  otrosNombres: ["tornillo de fragmentos grandes", "tornillo 4.5"],
  otrosNombresFabrica: ["tornillo de fragmentos grandes", "tornillo 4.5"],
  nombrePropio: false,
  otrosPropios: false,
  descripcionCompleta: "Tornillo para hueso cortical, diámetro 4.5 mm. Longitud de 14 a 94 mm.",
  categoria: "Tornillos y rondanas",
  seccion: "Tornillos",
  unidadMedida: "Pieza",
  pagina: 33,
  porRevisar: false,
  notaNombre: null,
  edicion: "2025-12-30",
  excluidaEn: null,
  oculta: false,
  version: 0,
  equivalentes: [],
  distintas: [],
  propia: null,
};
const nada = () => {};

describe("inicio de Material de osteosíntesis", () => {
  it("la entrada activa es un enlace con su estado", () => {
    const html = renderToStaticMarkup(
      <Entrada
        icono="etiqueta"
        titulo="Catálogo de claves"
        estado="548 claves de trauma, ortopedia y columna"
        href="/configuracion/material/claves"
      />,
    );
    expect(html).toContain('href="/configuracion/material/claves"');
    expect(html).toContain("Catálogo de claves");
    expect(html).toContain("548 claves de trauma, ortopedia y columna");
    expect(html).not.toContain("Próximamente");
  });

  it("las de etapas por construir se ven, sin enlace roto, con «Próximamente»", () => {
    const html = renderToStaticMarkup(
      <Entrada icono="edificio" titulo="Proveedores y contratos" estado="Empresas y contratos" />,
    );
    expect(html).toContain("Proveedores y contratos");
    expect(html).toContain("Próximamente");
    expect(html).toContain('aria-disabled="true"');
    expect(html).not.toContain("<a ");
    expect(html).not.toContain("href=");
  });
});

describe("ficha de una clave", () => {
  it("nombre corto editable, otros nombres como fichas y el nombre oficial plegado", () => {
    const html = renderToStaticMarkup(<FichaClave ficha={ficha} alCambiar={nada} alAbrir={nada} />);
    expect(html).toContain("060.899.1808 · Tornillos y rondanas");
    expect(html).toMatch(/<input[^>]+value="Tornillo cortical 4.5"/);
    expect(html).toContain(">Nombre corto</label>");
    expect(html).toContain("Otros nombres con que la buscan");
    expect(html).toContain('aria-label="Quitar «tornillo 4.5»"');
    expect(html).toContain('placeholder="Agregar y Enter"');
    expect(html).toContain("Es la misma pieza que");
    expect(html).toContain("Agregar una clave que es la misma pieza");
    expect(html).toMatch(/aria-expanded="false"[^>]*>.*Nombre oficial/);
    expect(html).toMatch(/<div id="[^"]+" hidden=""/);
    expect(html).not.toContain("Por revisar");
    expect(html).not.toContain("Usar el de fábrica");
  });

  it("nunca muestra precios", () => {
    const html = renderToStaticMarkup(<FichaClave ficha={ficha} alCambiar={nada} alAbrir={nada} />);
    expect(html).not.toMatch(/\$|precio|IVA/i);
  });

  it("marca «Por revisar» con su burbuja, el nombre propio y los equivalentes con «Quitar»", () => {
    const html = renderToStaticMarkup(
      <FichaClave
        ficha={{
          ...ficha,
          nombreCorto: "Cortical grande",
          nombrePropio: true,
          porRevisar: true,
          notaNombre: "confirmar la medida",
          equivalentes: [{ clave: "060.899.0370", nombreCorto: "Tornillo de esponjosa 4.0" }],
        }}
        alCambiar={nada}
        alAbrir={nada}
      />,
    );
    expect(html).toContain("Por revisar");
    expect(html).toContain('role="tooltip"');
    expect(html).toContain("confirmar la medida");
    expect(html).toContain("De fábrica: «Tornillo cortical 4.5»");
    expect(html).toContain("Usar el de fábrica");
    expect(html).toContain("Tornillo de esponjosa 4.0");
    expect(html).toContain('aria-label="Quitar: Tornillo de esponjosa 4.0 no es la misma pieza"');
  });
});

describe("catálogo de claves", () => {
  it("sin búsqueda: el buscador grande y las categorías con su conteo", () => {
    const categorias = categoriasDeFilas([
      { categoria: "Placas", claves: 65 },
      { categoria: "Tornillos y rondanas", claves: 18 },
    ]);
    const html = renderToStaticMarkup(<Claves total={548} categorias={categorias} />);
    expect(html).toContain("Catálogo de claves");
    expect(html).toContain('placeholder="Cortical 4.5, DHS…"');
    expect(html).toContain('role="search"');
    expect(html).toContain("548 claves de trauma, ortopedia y columna");
    expect(html).toContain('aria-label="Placas: 65 claves"');
    expect(html).toContain('aria-label="Tornillos y rondanas: 18 claves"');
    expect(html).toContain("Busca una pieza o elige una categoría");
    // Nunca una lista de cientos: sin búsqueda no hay filas de claves.
    expect(html).not.toContain("060.");
  });
});
