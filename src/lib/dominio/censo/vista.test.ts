import { describe, expect, it } from "vitest";
import { armarCenso } from "@/lib/datos/censo/lectura";
import type { CensoCrudo, FilaCenso } from "./index";
import { AHORA, filaPrueba, horasAntes } from "./fixtura.test-util";
import {
  aplicarPresentacion,
  contextoVista,
  describirFiltros,
  describirRapidos,
  filtrarPorColumnas,
  hayFiltrosRapidos,
  normalizarPresentacion,
  normalizarVista,
  ordenVisibleParaImpreso,
  SIN_FILTROS_RAPIDOS,
  valoresDeColumna,
  vistaDesdeOficial,
} from "./vista";

function fila(n: number, cambios: Partial<FilaCenso> = {}): FilaCenso {
  const base = filaPrueba();
  return filaPrueba({
    estancia_id: `e-${n}`,
    paciente: { ...base.paciente, id: `p-${n}`, nombre: `Paciente Prueba ${n}` },
    ...cambios,
  });
}

function censo(filas: FilaCenso[]) {
  const c: CensoCrudo = {
    fecha_bitacora: "2026-11-29",
    desde: "2026-11-29T13:00:00Z",
    hasta: "2026-11-30T13:00:00Z",
    generado_en: AHORA.toISOString(),
    servicio: { id: "s", nombre: "Ortopedia Prueba" },
    config: {},
    ocupacion: {
      estancias_activas: filas.length,
      en_cama_ajena: 0,
      camas_censables: 30,
      porcentaje: null,
    },
    contadores_base: { ingresos: 0, egresos: 0, cirugias_realizadas: 0 },
    pacientes: filas,
    egresos_del_dia: [],
    cirugias_dia_previo: [],
  } as unknown as CensoCrudo;
  return armarCenso(c, AHORA);
}

const pacientes = censo([
  fila(1, {
    cama: "101",
    medico_tratante: { id: "m1", nombre: "Dra. Ana Cámara Ruiz" },
    dias_estancia: 9,
    ingreso_en: horasAntes(9 * 24),
  }),
  fila(2, {
    cama: "102",
    medico_tratante: { id: "m2", nombre: "Dr. Luis Pech Can" },
    dias_estancia: 2,
    diagnostico: { cie10: "S82.8", descripcion: null, texto: "Fractura bimaleolar de tobillo" },
  }),
  fila(3, { cama: null, medico_tratante: null, dias_estancia: 12 }),
]).pacientes;
const ctx = contextoVista(pacientes);

describe("filtros por columna", () => {
  it("por valores (médico por apellido), por número («más de 7») y por texto", () => {
    expect(
      filtrarPorColumnas(
        pacientes,
        { medico: { tipo: "valores", valores: ["Dra. Cámara"] } },
        ctx,
      ).map((p) => p.estancia_id),
    ).toEqual(["e-1"]);
    expect(
      filtrarPorColumnas(
        pacientes,
        { dias: { tipo: "numero", mayorQue: 7, hasta: null } },
        ctx,
      ).map((p) => p.estancia_id),
    ).toEqual(["e-1", "e-3"]);
    expect(
      filtrarPorColumnas(pacientes, { diagnostico: { tipo: "texto", texto: "TOBILLO" } }, ctx).map(
        (p) => p.estancia_id,
      ),
    ).toEqual(["e-2"]);
    expect(
      filtrarPorColumnas(pacientes, { cama: { tipo: "valores", valores: ["Sin cama"] } }, ctx).map(
        (p) => p.estancia_id,
      ),
    ).toEqual(["e-3"]);
  });

  it("valores de la lista con casillas, con su cuenta y «Sin asignar» al final", () => {
    expect(valoresDeColumna("medico", pacientes, ctx)).toEqual([
      { valor: "Dr. Pech", n: 1 },
      { valor: "Dra. Cámara", n: 1 },
      { valor: "Sin asignar", n: 1 },
    ]);
  });

  it("se describen en palabras para el aviso y el impreso", () => {
    expect(
      describirFiltros({
        medico: { tipo: "valores", valores: ["Dra. Cámara"] },
        dias: { tipo: "numero", mayorQue: 7, hasta: null },
        ingreso: { tipo: "fecha", desde: "2026-11-20", hasta: null },
      }),
    ).toEqual(["Médico tratante: Dra. Cámara", "Días: más de 7", "Ingreso: desde el 20/11"]);
    expect(
      describirRapidos(
        { ...SIN_FILTROS_RAPIDOS, busqueda: "pech", medico: "Dr. Luis Pech Can" },
        ctx,
      ),
    ).toEqual(["búsqueda «pech»", "Médico: Dr. Pech"]);
  });
});

describe("vista guardada", () => {
  const base = vistaDesdeOficial(null, null);

  it("arranca como copia de la oficial: su orden y sus columnas, «Tarea» apagada, sin filtros", () => {
    const v = vistaDesdeOficial(["diagnostico", "nombre"], ["hb"]);
    expect(v.orden.slice(0, 3)).toEqual(["tarea", "diagnostico", "nombre"]);
    expect(v.ocultas).toEqual(["tarea", "hb"]);
    expect(v.filtros).toEqual({});
  });

  it("normaliza lo que llegue: claves desconocidas, filtros mal formados y nombre/NSS ocultos fuera", () => {
    const v = normalizarVista(
      {
        orden: ["pendientes", "pendientes", "inventada", 3],
        ocultas: ["nombre", "nss", "labs", "x"],
        colapsadas: ["cama", "diagnostico", "zzz"],
        filtros: {
          medico: { tipo: "texto", texto: "no corresponde" },
          dias: { tipo: "numero", mayorQue: 7, hasta: "x" },
          nombre: { tipo: "texto", texto: "a".repeat(500) },
          pacientes: { tipo: "valores", valores: ["e-1"] },
        },
        ordenFilas: { clave: "dias", direccion: "desc" },
        tareaOficial: "si",
      },
      base,
    );
    expect(v.orden[0]).toBe("pendientes");
    expect(v.orden).toHaveLength(base.orden.length);
    expect(v.ocultas).toEqual(["labs"]);
    expect(v.colapsadas).toEqual(["cama", "diagnostico"]);
    expect(Object.keys(v.filtros).sort()).toEqual(["dias", "nombre"]);
    expect(v.filtros.dias).toEqual({ tipo: "numero", mayorQue: 7, hasta: null });
    expect((v.filtros.nombre as { texto: string }).texto).toHaveLength(80);
    expect(v.ordenFilas).toEqual({ clave: "dias", direccion: "desc" });
    expect(v.tareaOficial).toBe(false);
    expect(normalizarVista("cualquier cosa", base)).toBe(base);
  });

  it("el impreso de «Mi vista» lleva sus columnas en su orden, sin las ocultas ni «Tarea»", () => {
    const v = {
      ...base,
      orden: [...base.orden].reverse(),
      ocultas: ["tarea" as const, "hb" as const],
    };
    const cols = ordenVisibleParaImpreso(v);
    expect(cols).not.toContain("hb");
    expect(cols).not.toContain("tarea");
    expect(cols[0]).toBe("valoraciones");
  });
});

describe("presentación (lo que se imprime)", () => {
  const base = vistaDesdeOficial(null, null);

  it("la oficial no lleva filtros de columna; «Mi vista» sí, y su orden", () => {
    const pedida = {
      pestana: "mi_vista",
      rapidos: { busqueda: "", segmento: "todos", estado: null, medico: null },
      vista: {
        ...base,
        filtros: { dias: { tipo: "numero", mayorQue: 1, hasta: null } },
        ordenFilas: { clave: "dias", direccion: "desc" },
      },
    };
    const p = normalizarPresentacion(pedida, base);
    const filas = aplicarPresentacion(
      pacientes,
      { rapidos: p.rapidos, filtros: p.vista!.filtros, ordenFilas: p.vista!.ordenFilas },
      ctx,
    );
    expect(filas.map((x) => x.estancia_id)).toEqual(["e-3", "e-1", "e-2"]);

    const oficial = normalizarPresentacion({ ...pedida, pestana: "oficial" }, base);
    expect(oficial.vista).toBeNull();
    expect(normalizarPresentacion(null, base).pestana).toBe("oficial");
  });

  it("los rápidos se normalizan (segmento o estado inventados no filtran)", () => {
    const p = normalizarPresentacion(
      { pestana: "oficial", rapidos: { segmento: "borrar", estado: "x", busqueda: 5 } },
      base,
    );
    expect(p.rapidos).toEqual(SIN_FILTROS_RAPIDOS);
    expect(hayFiltrosRapidos(p.rapidos)).toBe(false);
  });
});

describe("«Mis pacientes» (punto 18 del 2 dic)", () => {
  const conYo = contextoVista(pacientes, "m1");

  it("deja solo los de quien mira como tratante, y lo dice en palabras", () => {
    const rapidos = { ...SIN_FILTROS_RAPIDOS, mios: true };
    expect(hayFiltrosRapidos(rapidos)).toBe(true);
    const filas = aplicarPresentacion(pacientes, { rapidos, filtros: {}, ordenFilas: null }, conYo);
    expect(filas.map((x) => x.estancia_id)).toEqual(["e-1"]);
    expect(describirRapidos(rapidos, conYo)).toEqual(["mis pacientes"]);
    // Se combina con los demás rápidos.
    const conBusqueda = aplicarPresentacion(
      pacientes,
      { rapidos: { ...rapidos, busqueda: "tobillo" }, filtros: {}, ordenFilas: null },
      conYo,
    );
    expect(conBusqueda).toEqual([]);
  });

  it("sin saber quién mira no quita a nadie (nunca deja el censo vacío por eso)", () => {
    const rapidos = { ...SIN_FILTROS_RAPIDOS, mios: true };
    expect(
      aplicarPresentacion(pacientes, { rapidos, filtros: {}, ordenFilas: null }, ctx),
    ).toHaveLength(3);
    expect(describirRapidos(rapidos, ctx)).toEqual([]);
  });

  it("viaja al impreso como booleano; quién es «yo» no viaja (lo pone el servidor)", () => {
    const base = vistaDesdeOficial(null, null);
    const p = normalizarPresentacion(
      { pestana: "oficial", rapidos: { mios: true, yo: "m2" }, colapsadas: ["dias", "x"] },
      base,
    );
    expect(p.rapidos.mios).toBe(true);
    expect(p.rapidos).not.toHaveProperty("yo");
    // Las colapsadas de la oficial (solo claves conocidas) viajan para no imprimirse.
    expect(p.colapsadas).toEqual(["dias"]);
    const texto = normalizarPresentacion({ pestana: "oficial", rapidos: { mios: "si" } }, base);
    expect(texto.rapidos.mios).toBe(false);
  });
});
