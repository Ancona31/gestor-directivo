import { beforeEach, describe, expect, it, vi } from "vitest";
import { filaDePrueba } from "@/lib/dominio/quirofano/mesa/oficial-de-prueba";

/**
 * Quién ve «Falta liberar la programación…» en el tablero: solo el jefe que modera la colegiada. Las
 * demás lecturas fallan a propósito: el tablero sale igual. Datos ficticios.
 */
const base = vi.hoisted(() => ({ rpc: vi.fn(), colegiada: vi.fn() }));

vi.mock("./datos", () => ({
  jefeDeLaPeticion: async () => {
    const respuesta = { data: null, error: { code: "XX000", message: "sin red" } };
    const q: Record<string, unknown> = new Proxy(
      {},
      {
        get: (_, k) =>
          k === "then"
            ? (r: (v: unknown) => unknown) => Promise.resolve(respuesta).then(r)
            : () => q,
      },
    );
    return {
      jefe: { zonaHoraria: "America/Tijuana" },
      cliente: { schema: () => ({ rpc: base.rpc, from: () => q }), from: () => q },
    };
  },
  leerServicio: async () => ({ servicio: "Servicio de Prueba" }),
  leerAvisosAcceso: async () => null,
  leerPlantilla: async () => null,
  leerTurnosDeHoy: async () => null,
}));
vi.mock("@/lib/datos/quirofano/colegiada", () => ({ leerEstadoColegiada: base.colegiada }));

const { leerTableroDelServicio } = await import("./datos-tablero-servicio");

const oficial = {
  hoy: "2027-01-14",
  dia: "2027-01-15",
  paquete: ["2027-01-15"],
  yaEsHora: true,
  dias: [
    {
      fecha: "2027-01-15",
      liberable: true,
      filas: [filaDePrueba(), filaDePrueba()],
      versiones: [],
      cambios: [],
    },
  ],
};
const estado = (moderador: boolean) => ({ moderador, juntas: [], pausa: null, hoy: "", zona: "" });
const pidioOficial = () => base.rpc.mock.calls.some(([f]) => f === "mesa_oficial");

beforeEach(() => {
  base.colegiada.mockReset();
  base.rpc
    .mockReset()
    .mockImplementation(async (f: string) =>
      f === "mesa_oficial"
        ? { data: oficial, error: null }
        : { data: null, error: { code: "XX000", message: "sin red" } },
    );
});

describe("tablero del servicio: falta liberar", () => {
  it("el jefe que modera lo ve, con su botón", async () => {
    base.colegiada.mockResolvedValue(estado(true));
    const d = await leerTableroDelServicio();
    expect(d.decisiones).toMatchObject([
      {
        titulo: "Falta liberar la programación de mañana",
        detalle: "2 cirugías",
        accion: { href: "/quirofano/colegiada/oficial?dia=2027-01-15" },
      },
    ]);
  });

  it("el que no modera, no; ni se pregunta a la base", async () => {
    base.colegiada.mockResolvedValue(estado(false));
    expect((await leerTableroDelServicio()).decisiones).toEqual([]);
    expect(pidioOficial()).toBe(false);
  });

  it("sin colegiada, o si alguna de las dos lecturas truena, el tablero sale sin el renglón", async () => {
    base.colegiada.mockResolvedValue(null);
    expect((await leerTableroDelServicio()).decisiones).toEqual([]);
    base.colegiada.mockRejectedValue(new Error("sin red"));
    expect((await leerTableroDelServicio()).decisiones).toEqual([]);
    base.colegiada.mockResolvedValue(estado(true));
    base.rpc.mockImplementation(async (f: string) => {
      if (f === "mesa_oficial") throw new Error("sin red");
      return { data: null, error: { code: "XX000", message: "sin red" } };
    });
    expect((await leerTableroDelServicio()).decisiones).toEqual([]);
    expect(pidioOficial()).toBe(true);
  });
});

describe("tablero del servicio: «Cirugías hoy»", () => {
  const cirugias = { programadas: 5, realizadas: 3, por_operar: 2, suspendidas: 1, lista: [] };
  const hoyEnElPiso = {
    guardia: { fecha: "2027-01-14", desde: "x", hasta: "y" },
    generado_en: "2027-01-14T18:00:00Z",
    graves: [],
    ingresos: { total: 0, con_pendientes: 0, sin_cama: 0, lista: [] },
    cirugias_hoy: cirugias,
    pendientes_por_tipo: [],
    salidas: { por_egresar: [], altas_detenidas: [], prealtas: [] },
    preparar_manana: [],
  };

  it("es la cuenta de «Cómo va la guardia», con las suspendidas aparte (no la programación)", async () => {
    base.colegiada.mockResolvedValue(null);
    base.rpc.mockImplementation(async (f: string) =>
      f === "hoy_en_el_piso"
        ? { data: hoyEnElPiso, error: null }
        : { data: null, error: { code: "XX000", message: "sin red" } },
    );
    const { cifras } = await leerTableroDelServicio();
    expect(cifras.cirugiasHoy).toEqual({ total: 5, realizadas: 3, porOperar: 2, suspendidas: 1 });
  });

  it("si no se pudo leer, no dice cero", async () => {
    base.colegiada.mockResolvedValue(null);
    expect((await leerTableroDelServicio()).cifras.cirugiasHoy).toBeNull();
  });
});
