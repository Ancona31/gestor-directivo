import type { ReactNode } from "react";
import { renderToStaticMarkup as pintar } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ZonaDeLaUnidad } from "@/componentes/ui";
import {
  agregarRenglon,
  borradorDe,
  borradorVacio,
  detalleSistemaDe,
  filaSistemaDe,
  piezaComoRenglon,
  ponerMedida,
  type JuegoMaterial,
} from "@/lib/material/sistemas";

/** Como en la app: todo va dentro de la hora del hospital. */
const renderToStaticMarkup = (que: ReactNode) =>
  pintar(<ZonaDeLaUnidad zona="America/Tijuana">{que}</ZonaDeLaUnidad>);

// Las acciones de servidor no corren aquí: solo se pinta.
vi.mock("./acciones", () => ({
  buscarSistemas: vi.fn(async () => ({ ok: true, valor: [] })),
  leerSistema: vi.fn(async () => ({ ok: false, error: "no" })),
  guardarSistema: vi.fn(),
  activarSistema: vi.fn(),
  guardarJuego: vi.fn(),
}));
vi.mock("../proveedores/acciones", () => ({
  leerGruposDisponibles: vi.fn(async () => ({ ok: true, valor: [] })),
}));
vi.mock("../acciones", () => ({
  buscarClaves: vi.fn(async () => ({ ok: true, valor: [] })),
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/configuracion/material/sistemas",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));

const { Sistemas } = await import("./Sistemas");
const { EditorSistema } = await import("./EditorSistema");
const { EditorJuego } = await import("./EditorJuego");
const { CrearSistema } = await import("./CrearSistema");
const { VistasPrevias } = await import("./VistasPrevias");
const { ProveedorDeQuienLoTrae } = await import("./contratadas");

/** Contratos ficticios: una empresa inventada trae la placa; la punta no está contratada. */
const contratadas = [
  {
    clave: "060.725.1642",
    contratoId: "c1",
    numero: "LP-PRUEBA-001",
    anio: 2026,
    empresaId: "e1",
    empresa: "Ortomédica Ficticia",
    enExtension: false,
  },
];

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
      medida: null,
      opcional: false,
      descripcion: "Placas rectas. Número de orificios: de 2 a 12.",
      nota: null,
    },
    {
      tipo: "pieza",
      clave: "060.753.0060",
      nombre_corto: "Punta de rasurador menisco",
      tipo_clave: "artroscopia",
      medida: null,
      opcional: true,
      nota: "Desechable: complemento opcional, no es sistema aparte.",
    },
    {
      tipo: "juego",
      juego_id: "22222222-2222-2222-2222-222222222222",
      nombre: "Tornillería 3.5 completa",
      claves: [{ clave: "060.899.0305", nombre_corto: "Tornillo cortical 3.5" }],
      opcional: false,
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
    />,
  );

  it("«Crear sistema», buscador y cuántos hay", () => {
    expect(html).toContain("Crear sistema");
    expect(html).toContain('placeholder="Buscar sistema o pieza"');
    expect(html).toContain("2 sistemas, por región · sin contrato cargado");
    expect(html).toContain('aria-current="page"');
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
      alDuplicar={nada}
    />,
  );

  it("nombre, de dónde salió, duplicar y «por revisar» con su burbuja", () => {
    expect(html).toMatch(/<input[^>]+value="Artroscopia de rodilla"/);
    expect(html).toContain(">Nombre corto del sistema</label>");
    expect(html).toContain("De fábrica");
    expect(html).toContain("Duplicar y ajustar");
    expect(html).toContain("Por revisar");
    expect(html).toContain('role="tooltip"');
    expect(html).toContain("Sin contrato cargado");
  });

  it("renglones con interruptor, «Viene puesta» u «Opcional» y su medida", () => {
    expect(html.match(/: va en el sistema"/g)).toHaveLength(3);
    expect(html).toContain('aria-label="Placa DCP 3.5: va en el sistema"');
    expect(html).toContain('aria-label="Placa DCP 3.5, al elegir el sistema"');
    expect(html.match(/Viene puesta/g)).toHaveLength(3);
    // La punta de rasurador es la opcional.
    const opcionales = [...html.matchAll(/<input[^>]*value="opcional"[^>]*>/g)].map((m) =>
      m[0].includes("checked"),
    );
    expect(opcionales).toEqual([false, true, false]);
    expect(html.match(/Fijar medida/g)).toHaveLength(2);
    // «Otra medida» solo donde el catálogo dice de cuánto a cuánto.
    expect(html.match(/La misma pieza, en otra medida/g)).toHaveLength(1);
    expect(html).toContain("3 de 3 prendidos");
    expect(html).toContain("Qué incluye");
    expect(html).toContain("Editar este juego");
    expect(html).not.toMatch(/Principal|Complemento/);
  });

  it("agregar pieza o juego, «Más» plegado con región, uso, CIE-9, y Desactivar", () => {
    expect(html).toContain("Agregar pieza");
    expect(html).toContain("Agregar juego");
    expect(html).toMatch(/<input[^>]+value="lesión meniscal"/);
    expect(html).toContain("Se sugiere para estas operaciones (CIE-9)");
    expect(html).toContain("Con 79.3 se sugiere en todas las 79.3x.");
    expect(html).toContain('aria-label="Quitar 80.6"');
    expect(html).toContain("Desactivar sistema");
    expect(html).toContain("Sin cambios");
  });

  it("sin precios ni «plantilla»", () => {
    expect(html).toContain("Ninguna de las dos lleva precios.");
    expect(html).not.toMatch(/\$|\bprecio\b|plantilla/i);
  });

  it("una medida fuera del catálogo avisa y deja guardar", () => {
    const b = borradorDe(detalle);
    const fuera = renderToStaticMarkup(
      <EditorSistema
        borrador={ponerMedida(b, b.renglones[0].uid, "14 orificios")}
        original={detalle}
        existentes={[]}
        regiones={[]}
        juegos={[juego]}
        alCambiar={nada}
        alGuardado={nada}
        alDeshacer={nada}
        alAbrirJuego={nada}
        alDuplicar={nada}
      />,
    );
    expect(fuera).toContain(
      "En el catálogo esta clave va de 2 a 12 orificios. Revisa, o déjalo así.",
    );
    expect(fuera).toContain("Cambiar medida");
    expect(fuera).toContain("Cambios sin guardar");
    expect(fuera).not.toMatch(/<button[^>]*disabled=""[^>]*>(?:<[^>]*>)*Guardar</);
  });
});

describe("vistas previas", () => {
  it("todo entra de golpe; lo opcional, a un toque; sin precios", () => {
    const html = renderToStaticMarkup(
      <VistasPrevias nombre="Artroscopia de rodilla" renglones={borradorDe(detalle).renglones} />,
    );
    expect(html).toContain("Así lo verá el médico");
    expect(html).toContain("Así lo verá el proveedor");
    expect(html).toContain("Todo entra de golpe.");
    expect(html).toContain("¿Cuántas vas a ocupar?");
    expect(html).toContain(">—</output>");
    expect(html).toMatch(/<input[^>]+placeholder="p\. ej\. 4 orificios"[^>]+value=""/);
    expect(html).toContain("También tiene, a un toque: Punta de rasurador menisco");
    expect(html).toContain(">Observaciones</span>");
    expect(html).toContain("Sin proveedor este año · Sin contrato cargado");
    expect(html).not.toMatch(/\$|precio unitario|IVA/);
  });
});

describe("crear sistema", () => {
  const kirschner = piezaComoRenglon({
    clave: "060.046.1263",
    nombreCorto: "Clavillo de Kirschner liso 1.0–2.5 mm",
    descripcion: "Agujas para hueso. Diámetro de 1.0 mm a 2.5 mm.",
  });
  const con = agregarRenglon(
    { ...borradorVacio(), nombre: "Obenque de olécranon", region: "codo y olécranon" },
    kirschner,
  );
  const pintar = (creacion: Parameters<typeof CrearSistema>[0]["creacion"]) =>
    renderToStaticMarkup(
      <CrearSistema
        creacion={creacion}
        existentes={[{ id: "a", nombre: "DHS" }]}
        regiones={[]}
        juegos={[juego]}
        alCambiar={nada}
        alGuardado={nada}
        alCancelar={nada}
      />,
    );

  it("paso 1: nombre y región, o las piezas de un grupo del contrato", () => {
    const html = pintar({ paso: 1, borrador: borradorVacio(), de: null });
    expect(html).toContain("Crear sistema");
    expect(html).toContain('placeholder="p. ej. Obenque de olécranon"');
    expect(html).toContain("Elige la región");
    expect(html).toContain("O tomar las piezas de un grupo del contrato");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>(?:<[^>]*>)*Siguiente/);
    const ocupado = pintar({ paso: 1, borrador: { ...con, nombre: "dhs" }, de: null });
    expect(ocupado).toContain("Ya hay un sistema que se llama «DHS». Ponle otro.");
  });

  it("duplicar: «Copia de…», sin la entrada del contrato", () => {
    const html = pintar({
      paso: 1,
      borrador: { ...con, nombre: "" },
      de: { tipo: "copia", nombre: "DHS" },
    });
    expect(html).toContain("Copia de DHS");
    expect(html).not.toContain("O tomar las piezas");
  });

  it("paso 2: buscar y tocar; la medida es opcional y dice su rango", () => {
    const html = pintar({ paso: 2, borrador: con, de: null });
    expect(html).toContain("Busca y toca: entra.");
    expect(html).toContain("1 renglón");
    expect(html).toContain("opcional, 1 a 2.5 mm de diámetro");
    expect(html).toContain("Otra medida");
    const repetida = pintar({ paso: 2, borrador: agregarOtraIgual(con), de: null });
    expect(repetida).toContain("está repetida: ponle otra medida.");
  });

  it("paso 3: qué viene puesto y guardar", () => {
    const html = pintar({
      paso: 3,
      borrador: ponerMedida(con, con.renglones[0].uid, "2.0 mm"),
      de: null,
    });
    expect(html).toContain("Lo que «viene puesta» entra de golpe al elegirlo.");
    expect(html).toContain('aria-label="Clavillo de Kirschner liso 2.0 mm, al elegir el sistema"');
    expect(html).toContain("Guardar sistema");
    expect(html).not.toMatch(/\$|precio|plantilla/i);
  });
});

function agregarOtraIgual(b: ReturnType<typeof borradorVacio>) {
  return { ...b, renglones: [...b.renglones, { ...b.renglones[0], uid: "n9" }] };
}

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

describe("con contratos cargados: «Este año lo trae…»", () => {
  it("el editor dice quién lo trae y qué pieza no está contratada", () => {
    const html = renderToStaticMarkup(
      <ProveedorDeQuienLoTrae contratadas={contratadas} repartos={{}}>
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
          alDuplicar={nada}
        />
      </ProveedorDeQuienLoTrae>,
    );
    expect(html).toContain("Este año lo trae: Ortomédica Ficticia");
    expect(html).toContain("Contratada 2026 · Ortomédica Ficticia");
    expect(html).toContain("No contratada este año");
    expect(html).toContain("2 piezas no contratadas este año");
    expect(html).not.toContain("Sin contrato cargado");
    expect(html).not.toMatch(/\$|\bprecio\b/i);
  });

  it("la lista dice quién lo trae y la vista del proveedor se reparte", () => {
    const lista = renderToStaticMarkup(
      <Sistemas
        sistemas={[filaSistemaDe({ id: "a", nombre: "DHS", region: "cadera y fémur proximal" })]}
        regiones={[{ region: "cadera y fémur proximal", sistemas: 1 }]}
        juegos={[]}
        contratadas={contratadas}
        repartos={{
          a: {
            empresas: [{ empresaId: "e1", empresa: "Ortomédica Ficticia", renglones: 2 }],
            sinContrato: 1,
          },
        }}
      />,
    );
    expect(lista).toContain("Ortomédica Ficticia · 1 sin contrato");
    expect(lista).toContain("1 sistema, por región");
    expect(lista).not.toContain("sin contrato cargado");
    const previa = renderToStaticMarkup(
      <ProveedorDeQuienLoTrae contratadas={contratadas} repartos={{}}>
        <VistasPrevias nombre="Artroscopia de rodilla" renglones={borradorDe(detalle).renglones} />
      </ProveedorDeQuienLoTrae>,
    );
    expect(previa).toContain("Ortomédica Ficticia · su parte");
    expect(previa).toContain("Sin proveedor este año");
    expect(previa).toContain("Confirmar");
    expect(previa).toContain("Sin proveedor este año");
  });
});
