import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AvisoDeCambios, Clase } from "./cursor";
import type { Mirador } from "./desde";

const reabrirCambios = vi.fn();
let avisar: (a: AvisoDeCambios) => void = () => undefined;
vi.mock("./conexion", () => ({
  reabrirCambios,
  suscribirCambios: (o: { alAviso: typeof avisar }) => {
    avisar = o.alAviso;
    return () => undefined;
  },
  transporteDeCambios: vi.fn(),
  transporteSoloSondeo: vi.fn(),
}));
const leerAparte = vi.fn(async (): Promise<unknown> => null);
vi.mock("@/lib/navegacion/fila", () => ({ leerAparte }));
const pedirRevisarSesion = vi.fn();
vi.mock("@/lib/navegacion/sesion-cerrada", () => ({ pedirRevisarSesion }));
vi.mock("@/lib/navegacion/momento-seguro", () => ({ alSoltarOcupacion: () => () => undefined }));
const { mirarCambios } = await import("./vigia-de-la-pestana");

beforeEach(() => {
  reabrirCambios.mockClear();
  leerAparte.mockClear();
  vi.useFakeTimers();
  vi.stubGlobal("document", {
    visibilityState: "visible",
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const ANA = "0b0e0a0c-0000-4000-8000-000000000001";
const BETO = "0b0e0a0c-0000-4000-8000-000000000002";
const mirador = (yo: string | null): Mirador => ({
  cursor: null,
  interesa: () => false,
  seguro: () => true,
  yo,
  aplicar: () => undefined,
});
const cambia = (clase: Clase, sujeto: string | null) =>
  avisar({ tx: "5", por: null, cambios: [{ clase, sujeto, dia: null }] });

it("pide otra vez sus canales si cambia el acceso de quien mira o si entra otra persona, y solo entonces", () => {
  const una = mirarCambios(mirador(ANA));
  const otra = mirarCambios(mirador(null));
  cambia("paciente", ANA);
  cambia("acceso", BETO);
  cambia("acceso", null);
  expect(reabrirCambios).not.toHaveBeenCalled();
  cambia("acceso", ANA);
  expect(reabrirCambios).toHaveBeenCalledTimes(1);

  una.dejar();
  const suya = mirarCambios(mirador(BETO));
  expect(reabrirCambios).toHaveBeenCalledTimes(2);
  cambia("acceso", ANA);
  expect(reabrirCambios).toHaveBeenCalledTimes(2);
  otra.dejar();
  suya.dejar();
  vi.advanceTimersByTime(1_000);
});

it("si al preguntar puede oír otra cosa que al abrirlos, los pide otra vez: una sola", async () => {
  const con = (sello: string) =>
    leerAparte.mockResolvedValue({
      acceso: true,
      cursor: `${sello.repeat(16)}.9:9:`,
      cambios: "todo",
    });
  con("a");
  const una = mirarCambios(mirador(ANA));
  reabrirCambios.mockClear();
  await vi.advanceTimersByTimeAsync(120_000);
  expect(leerAparte.mock.calls.length).toBeGreaterThan(1);
  expect(reabrirCambios).not.toHaveBeenCalled();
  con("b");
  await vi.advanceTimersByTimeAsync(300_000);
  expect(reabrirCambios).toHaveBeenCalledTimes(1);
  una.dejar();
  vi.advanceTimersByTime(1_000);
});

it("sin acceso suelta los canales en el acto y revisa la sesión", async () => {
  leerAparte.mockResolvedValue({ acceso: false });
  const una = mirarCambios(mirador(ANA));
  await vi.advanceTimersByTimeAsync(5_000);
  expect(reabrirCambios).toHaveBeenCalled();
  expect(pedirRevisarSesion).toHaveBeenCalled();
  una.dejar();
  vi.advanceTimersByTime(1_000);
});
