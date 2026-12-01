import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

/**
 * Tablero del jefe (f1-cierre-piso, punto 3): una lectura lenta o sin red ya no tumba la pantalla.
 * La del censo era la única sin `catch` (f1-siembra-demo): ahora cada tarjeta falla sola, con su
 * «Reintentar», y el resto se ve. Lecturas simuladas; datos ficticios.
 */
const lecturas = vi.hoisted(() => ({
  hoy: vi.fn(),
  censo: vi.fn(),
  entregas: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {}, push() {} }) }));
vi.mock("./datos", () => ({
  jefeDeLaPeticion: async () => ({
    cliente: {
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
vi.mock("@/lib/datos/guardias", () => ({ leerGuardiaEn: async () => null }));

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
