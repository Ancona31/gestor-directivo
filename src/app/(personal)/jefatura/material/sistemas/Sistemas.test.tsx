import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  borradorDe,
  detalleSistemaDe,
  filaSistemaDe,
  type JuegoMaterial,
} from "@/lib/material/sistemas";

// Las acciones de servidor no corren aquí: solo se pinta.
vi.mock("./acciones", () => ({
  buscarSistemas: vi.fn(async () => ({ ok: true, valor: [] })),
  leerSistema: vi.fn(async () => ({ ok: false, error: "no" })),
  guardarSistema: vi.fn(),
  activarSistema: vi.fn(),
  guardarJuego: vi.fn(),
}));
vi.mock("../acciones", () => ({
  buscarClaves: vi.fn(async () => ({ ok: true, valor: [] })),
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/jefatura/material/sistemas",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));

const { Sistemas } = await import("./Sistemas");
const { EditorSistema } = await import("./EditorSistema");
const { EditorJuego } = await import("./EditorJuego");
const { NuevoSistema } = await import("./NuevoSistema");
const { VistasPrevias } = await import("./VistasPrevias");

/** Datos del catálogo nacional público y de los sistemas de fábrica (sin pacientes). */
const detalle = detalleSistemaDe({
  id: "11111111-1111-1111-1111-111111111111",
  nombre: "Artroscopia de rodilla",
  region: "artroscopia",
  para: "lesión meniscal",
  origen: "sugerido",
  por_revisar: true,
  activo: true,
  cie9_prefijos: ["80.6"],
  version: 1,
  renglones: [
    {
      tipo: "pieza",
      clave: "060.725.1642",
      nombre_corto: "Placa DCP 3.5",
      tipo_clave: "placa",
      principal: true,
      complemento: false,
      nota: null,
    },
    {
      tipo: "pieza",
      clave: "060.753.0060",
      nombre_corto: "Punta de rasurador menisco",
      tipo_clave: "artroscopia",
      principal: false,
      complemento: true,
      nota: "Desechable: complemento opcional, no es sistema aparte.",
    },
    {
      tipo: "juego",
      juego_id: "22222222-2222-2222-2222-222222222222",
      nombre: "Tornillería 3.5 completa",
      claves: [{ clave: "060.899.0305", nombre_corto: "Tornillo cortical 3.5" }],
      principal: false,
      complemento: false,
    },
  ],
});
const juego: JuegoMaterial = {
  id: "22222222-2222-2222-2222-222222222222",
  nombre: "Tornillería 3.5 completa",
  activo: true,
  version: 1,
  claves: [
    { clave: "060.899.0305", nombreCorto: "Tornillo cortical 3.5", tipoClave: "tornillo" },
    { clave: "060.899.0370", nombreCorto: "Tornillo de esponjosa 4.0", tipoClave: "tornillo" },
  ],
  sistemas: 9,
};
const nada = () => {};

describe("lista de sistemas", () => {
  const sistemas = [
    filaSistemaDe({
      id: "a",
      nombre: "DHS",
      region: "cadera y fémur proximal",
      piezas: 5,
      juegos: 1,
    }),
    filaSistemaDe({
      id: "b",
      nombre: "Clavícula 3.5",
      region: "clavícula y escápula",
      por_revisar: true,
    }),
    filaSistemaDe({
      id: "c",
      nombre: "Tobillo viejo",
      region: "tibia distal y tobillo",
      activo: false,
    }),
  ];
  const html = renderToStaticMarkup(
    <Sistemas
      sistemas={sistemas}
      regiones={[
        { region: "clavícula y escápula", sistemas: 1 },
        { region: "cadera y fémur proximal", sistemas: 1 },
        { region: "tibia distal y tobillo", sistemas: 1 },
      ]}
      juegos={[juego]}
      categorias={[]}
    />,
  );

  it("«Nuevo sistema», buscador y filtro por región con conteos", () => {
    expect(html).toContain("Nuevo sistema");
    expect(html).toContain('placeholder="Buscar sistema o pieza"');
    expect(html).toContain("Todas las regiones (3)");
    expect(html).toContain("Clavícula y escápula (1)");
    expect(html).toContain("2 activos para pedir · sin contrato cargado");
  });

  it("agrupa por región en orden anatómico, plegadas: nunca todas las filas a la vista", () => {
    const clavicula = html.indexOf("Clavícula y escápula</span>");
    const cadera = html.indexOf("Cadera y fémur proximal</span>");
    expect(clavicula).toBeGreaterThan(0);
    expect(cadera).toBeGreaterThan(clavicula);
    expect(html.match(/aria-expanded="false"/g)?.length).toBeGreaterThanOrEqual(4);
    expect(html).toMatch(/<ul id="[^"]+" role="list" hidden=""/);
    expect(html).toContain("1 por revisar");
    expect(html).toContain("Desactivado");
  });

  it("juegos completos al final, con «Crear juego completo»", () => {
    expect(html).toContain("Juegos completos");
    expect(html).toContain("Tornillería 3.5 completa");
    expect(html).toContain("Crear juego completo");
  });

  it("sin precios ni la palabra «plantilla»", () => {
    expect(html).not.toMatch(/\$|precio|plantilla/i);
  });
});

describe("editor de un sistema", () => {
  const html = renderToStaticMarkup(
    <EditorSistema
      borrador={borradorDe(detalle)}
      original={detalle}
      existentes={[{ id: detalle.id, nombre: detalle.nombre }]}
      regiones={["artroscopia"]}
      juegos={[juego]}
      alCambiar={nada}
      alGuardado={nada}
      alDeshacer={nada}
      alAbrirJuego={nada}
    />,
  );

  it("nombre, región, para qué se usa y «por revisar» con su burbuja", () => {
    expect(html).toMatch(/<input[^>]+value="Artroscopia de rodilla"/);
    expect(html).toContain(">Nombre corto del sistema</label>");
    expect(html).toContain("Por revisar");
    expect(html).toContain('role="tooltip"');
    expect(html).toContain("Sin contrato cargado");
    expect(html).toMatch(/<input[^>]+value="lesión meniscal"/);
  });

  it("renglones con interruptor, principal y complemento", () => {
    expect(html.match(/: va en el sistema"/g)).toHaveLength(3);
    expect(html).toContain('aria-label="Placa DCP 3.5: va en el sistema"');
    expect(html).toMatch(/aria-pressed="true"[^>]*>.*?Principal/);
    expect(html).toContain("3 de 3 prendidos");
    expect(html).toContain("Juego completo");
    expect(html).toContain("Qué incluye");
    expect(html).toContain("Editar este juego");
    expect(html).toContain("Desechable: complemento opcional");
  });

  it("agregar pieza o juego, «Más» plegado con CIE-9 y Desactivar", () => {
    expect(html).toContain("Agregar pieza");
    expect(html).toContain("Agregar juego");
    expect(html).toContain("1 prefijo CIE-9");
    expect(html).toContain("Operaciones para las que se sugiere (CIE-9)");
    expect(html).toContain("Con 79.3 se sugiere en todas las 79.3x.");
    expect(html).toContain('aria-label="Quitar 80.6"');
    expect(html).toContain("Desactivar sistema");
    expect(html).toContain("Sin cambios");
  });

  it("sin cantidades ni medidas en el sistema, sin precios ni «plantilla»", () => {
    expect(html).toContain("Sin cantidades ni medidas: eso lo escribe quien pide.");
    expect(html).toContain("Ninguna de las dos lleva precios.");
    expect(html).not.toMatch(/\$|\bprecio\b|plantilla/i);
  });
});

describe("vistas previas", () => {
  it("¿Cuántas? y complemento vacíos, complementos apagados, sin precios", () => {
    const html = renderToStaticMarkup(
      <VistasPrevias nombre="Artroscopia de rodilla" renglones={detalle.renglones} />,
    );
    expect(html).toContain("Así lo verá el médico");
    expect(html).toContain("Así lo verá el proveedor");
    expect(html).toContain("¿Cuántas vas a ocupar?");
    expect(html).toContain(">—</output>");
    expect(html).toMatch(/<input[^>]+placeholder="p\. ej\. 4 orificios"[^>]+value=""/);
    expect(html).toContain("5, 6 y 7 orificios");
    expect(html).toContain('aria-label="Pedir Punta de rasurador menisco"');
    expect(html).not.toMatch(/role="switch"[^>]*checked/);
    expect(html).toContain(">Observaciones</span>");
    expect(html).toContain("Sin proveedor este año · Sin contrato cargado");
    expect(html).toContain("Ninguna de las dos lleva precios.");
    expect(html).not.toMatch(/\$|precio unitario|IVA/);
  });
});

describe("nuevo sistema", () => {
  it("¿De dónde tomamos las piezas?: del grupo del contrato, «Próximamente»", () => {
    const html = renderToStaticMarkup(
      <NuevoSistema
        categorias={[]}
        elegidas={[]}
        alCambiarElegidas={nada}
        paso="origen"
        alCambiarPaso={nada}
        alSeguir={nada}
        alCancelar={nada}
      />,
    );
    expect(html).toContain("¿De dónde tomamos las piezas?");
    expect(html).toContain("De un grupo del contrato");
    expect(html).toContain("Próximamente");
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain("Del catálogo");
  });

  it("paso 2: buscador, piezas elegidas y Seguir", () => {
    const html = renderToStaticMarkup(
      <NuevoSistema
        categorias={[{ categoria: "Placas", claves: 65 }]}
        elegidas={[{ clave: "060.725.1642", nombreCorto: "Placa DCP 3.5" }]}
        alCambiarElegidas={nada}
        paso="catalogo"
        alCambiarPaso={nada}
        alSeguir={nada}
        alCancelar={nada}
      />,
    );
    expect(html).toContain("¿Qué piezas lleva?");
    expect(html).toContain('aria-label="Quitar Placa DCP 3.5"');
    expect(html).toContain('aria-label="Placas: 65 claves"');
    expect(html).toContain("1 pieza elegida");
    expect(html).toContain("Seguir (1)");
  });
});

describe("juego completo", () => {
  it("qué incluye, quitar piezas y a cuántos sistemas llega el cambio", () => {
    const html = renderToStaticMarkup(
      <EditorJuego juego={juego} juegos={[juego]} alGuardado={nada} alCancelar={nada} />,
    );
    expect(html).toMatch(/<input[^>]+value="Tornillería 3.5 completa"/);
    expect(html).toContain("Qué incluye · 2");
    expect(html).toContain('aria-label="Quitar Tornillo cortical 3.5 del juego"');
    expect(html).toContain("Lo llevan 9 sistemas");
    expect(html).toContain("Guardar");
  });
});
