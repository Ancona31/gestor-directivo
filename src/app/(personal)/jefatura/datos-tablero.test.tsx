import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

/**
 * Tablero del jefe (f1-cierre-piso, punto 3): una lectura lenta o sin red ya no tumba la pantalla.
 * La del censo era la única sin `catch` (f1-siembra-demo): ahora cada tarjeta falla sola, con su
 * «Reintentar», y el resto se ve. Lecturas simuladas; datos ficticios.
 * Cierre de Piso 3: «No se entregó · le tocaba a la Guardia …» y la cuenta del mes (0222).
 */
const lecturas = vi.hoisted(() => ({
  hoy: vi.fn(),
  censo: vi.fn(),
  entregas: vi.fn(),
  noHechas: vi.fn(),
  guardia: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {}, push() {} }) }));
vi.mock("./datos", () => ({
  jefeDeLaPeticion: async () => ({
    cliente: {
      schema: () => ({
        rpc: async (f: string) =>
          f === "entregas_no_hechas_mes"
            ? lecturas.noHechas()
            : { data: null, error: { message: `sin ${f}` } },
      }),
      from: (tabla: string) => {
        const respuesta =
          tabla === "entregas_guardia" ? lecturas.entregas() : { data: [], error: null };
        const q = {
          select: () => q,
          order: () => q,
          limit: () => Promise.resolve(respuesta),
          then: (r: (v: unknown) => unknown) => Promise.resolve(respuesta).then(r),
        };
        return q;
      },
    },
  }),
  leerServicio: async () => ({ servicio: "Ortopedia" }),
  leerAvisosAcceso: async () => ({
    avisos: [],
    otros: [],
    pinesSinAviso: [],
    total: 0,
    dispositivosNuevos: 0,
    pinesBloqueados: 0,
  }),
}));
vi.mock("@/lib/datos/censo", () => ({
  leerHoyEnElPiso: () => lecturas.hoy(),
  leerCensoCrudo: () => lecturas.censo(),
  leerPendientesAntiguos: async () => {
    throw new Error("sin datos");
  },
  leerProgramacion: async () => {
    throw new Error("sin datos");
  },
}));
vi.mock("@/lib/datos/guardias", () => ({ leerGuardiaEn: async () => lecturas.guardia() }));

const { leerTablero } = await import("./datos-tablero");
const { Tablero } = await import("./Tablero");

const AHORA = "2026-11-29T18:00:00.000Z";
const hoyCrudo = {
  guardia: { fecha: "2026-11-29", desde: AHORA, hasta: AHORA },
  generado_en: AHORA,
  graves: [
    {
      estancia_id: "e1",
      nombre: "Paciente Prueba Grave",
      cama: "301",
      motivo: "Choque",
      desde: AHORA,
    },
  ],
  ingresos: { total: 0, con_pendientes: 0, sin_cama: 0, lista: [] },
  cirugias_hoy: { programadas: 0, realizadas: 0, suspendidas: 0, por_operar: 0, lista: [] },
  pendientes_por_tipo: [{ grupo: "laboratorios", conteo: 3, pacientes: [] }],
  salidas: { por_egresar: [], altas_detenidas: [], prealtas: [] },
  preparar_manana: [],
  ocupacion: {
    estancias_activas: 7,
    en_cama_ajena: 0,
    camas_censables: 10,
    porcentaje: 70,
    sobreocupacion: 0,
  },
};

beforeEach(() => {
  lecturas.hoy.mockResolvedValue(hoyCrudo);
  lecturas.censo.mockResolvedValue({
    fecha_bitacora: "2026-11-29",
    desde: AHORA,
    hasta: AHORA,
    generado_en: AHORA,
    servicio: { id: "s", nombre: "Ortopedia" },
    config: {},
    ocupacion: hoyCrudo.ocupacion,
    contadores_base: { ingresos: 0, egresos: 0, cirugias_realizadas: 0 },
    pacientes: [],
    egresos_del_dia: [],
    cirugias_dia_previo: [],
  });
  lecturas.entregas.mockReturnValue({ data: [], error: null });
  lecturas.noHechas.mockResolvedValue({ data: null, error: { message: "sin datos" } });
  lecturas.guardia.mockResolvedValue(null);
});

const pinta = async () => renderToStaticMarkup(<Tablero {...await leerTablero()} />);

describe("tablero: cada tarjeta falla sola", () => {
  it("con todo leído, sin fallas", async () => {
    const d = await leerTablero();
    expect(d.fallas).toEqual({ censo: false, hoy: false, entregas: false });
    expect(await pinta()).not.toContain("No se pudo leer");
  });

  it("el censo lento (statement_timeout) deja sin ocupación ni carga; graves y pendientes se ven", async () => {
    lecturas.censo.mockRejectedValue(new Error("canceling statement due to statement timeout"));
    const d = await leerTablero();
    expect(d.fallas).toEqual({ censo: true, hoy: false, entregas: false });
    expect(d.tablero.graves).toHaveLength(1);
    const html = await pinta();
    expect(html).toContain("No se pudo leer la ocupación");
    expect(html).toContain("No se pudo leer la carga por tratante");
    expect(html).toContain("Reintentar");
    expect(html).toContain("Paciente Prueba Grave");
    expect(html).not.toContain("No se pudo leer los graves");
    expect(html).not.toContain("No se pudo cargar el tablero");
  });

  it("Hoy en el piso sin red: graves y pendientes con Reintentar; la ocupación sale del censo", async () => {
    lecturas.hoy.mockRejectedValue(new TypeError("fetch failed"));
    const d = await leerTablero();
    expect(d.fallas).toEqual({ censo: false, hoy: true, entregas: false });
    expect(d.tablero.ocupacion.censables).toBe(10);
    const html = await pinta();
    expect(html).toContain("No se pudo leer los graves");
    expect(html).toContain("No se pudo leer los pendientes del piso");
    expect(html).not.toContain("No se pudo leer la ocupación");
  });

  it("la entrega de guardia que no se lee no tumba el tablero", async () => {
    lecturas.entregas.mockReturnValue({ data: null, error: { message: "timeout" } });
    const d = await leerTablero();
    expect(d.fallas.entregas).toBe(true);
    const html = await pinta();
    expect(html).toContain("No se pudo leer la entrega de guardia");
    expect(html).toContain("Paciente Prueba Grave");
  });
});

describe("entrega no hecha: el aviso del día y la cuenta del mes (0219, 0222)", () => {
  const guardia = (vencida: boolean) => ({
    instante: AHORA,
    configurada: true,
    actual: {
      dia: "2026-11-29",
      desde: AHORA,
      hasta: AHORA,
      guardia: { id: "gb", nombre: "B", origen: "rotacion" },
      cubren: [],
      faltan: [],
    },
    relevo: {
      corte: "2026-11-29",
      entrega: { dia: "2026-11-28", guardia: null, cubren: [], faltan: [] },
      recibe: { dia: "2026-11-29", guardia: null, cubren: [], faltan: [] },
    },
    entrega: {
      corte: "2026-11-29",
      entrega: { id: "ga", nombre: "A" },
      recibe: { id: "gb", nombre: "B" },
      vencida,
      cierra: "entrega",
      puedo_cerrar: false,
      cerrada: null,
    },
  });

  it("pasado el corte: «No se entregó · le tocaba a la Guardia A», en el tono de atención", async () => {
    lecturas.guardia.mockResolvedValue(guardia(true));
    const html = await pinta();
    expect(html).toContain('data-entrega-estado="no-entregada"');
    expect(html).toMatch(/text-naranja-texto">No se entregó</);
    expect(html).toContain("le tocaba a la Guardia A");
    // En el teléfono, la fila de la entrega dice lo mismo.
    expect(html).toContain("No se entregó · le tocaba a la Guardia A");
  });

  it("la cuenta del mes por guardia, sobria; nada si no hubo", async () => {
    lecturas.noHechas.mockResolvedValue({
      data: {
        mes: "2026-11",
        desde: "2026-11-01",
        hasta: "2026-11-29",
        guardias: [
          { id: "ga", nombre: "A", no_hechas: 2 },
          { id: "gc", nombre: "C", no_hechas: 1 },
        ],
        total: 3,
      },
      error: null,
    });
    const d = await leerTablero();
    expect(d.noHechas?.total).toBe(3);
    const html = await pinta();
    // Escritorio (tarjeta de la entrega) y teléfono (su fila).
    expect(html.match(/Entregas no hechas este mes: Guardia A 2 · Guardia C 1/g)).toHaveLength(2);

    lecturas.noHechas.mockResolvedValue({
      data: { mes: "2026-11", desde: "2026-11-01", hasta: "2026-11-29", guardias: [], total: 0 },
      error: null,
    });
    expect(await pinta()).not.toContain("Entregas no hechas");
    // Si no se puede leer, tampoco (y el tablero se ve).
    lecturas.noHechas.mockResolvedValue({ data: null, error: { message: "42501" } });
    const sinLeer = await pinta();
    expect(sinLeer).not.toContain("Entregas no hechas");
    expect(sinLeer).toContain("Paciente Prueba Grave");
  });
});
