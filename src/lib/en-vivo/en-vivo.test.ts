import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  suscribirEnVivo,
  suscribirQuirofano,
  type OyenteEnVivo,
  type TransporteEnVivo,
  type TransporteQuirofano,
} from "./conexion";
import { crearRafaga } from "./rafaga";
import { leerAviso, leerAvisoQuirofano } from "./tipos";

const ESTANCIA = "0b0e0a0c-0000-4000-8000-000000000001";
const PERSONA = "0b0e0a0c-0000-4000-8000-000000000002";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("ráfaga de avisos", () => {
  it("junta los avisos seguidos en una sola lectura", () => {
    const leer = vi.fn();
    const r = crearRafaga(leer, 400, 1500);
    r.avisar();
    vi.advanceTimersByTime(200);
    r.avisar();
    vi.advanceTimersByTime(399);
    expect(leer).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(leer).toHaveBeenCalledTimes(1);
  });

  it("nunca espera más del tope aunque no paren", () => {
    const leer = vi.fn();
    const r = crearRafaga(leer, 400, 1500);
    for (let t = 0; t < 1500; t += 300) {
      r.avisar();
      vi.advanceTimersByTime(300);
    }
    expect(leer).toHaveBeenCalledTimes(1);
  });

  it("cancelar no deja lecturas colgadas", () => {
    const leer = vi.fn();
    const r = crearRafaga(leer);
    r.avisar();
    r.cancelar();
    vi.advanceTimersByTime(5000);
    expect(leer).not.toHaveBeenCalled();
  });
});

describe("aviso del canal", () => {
  it("solo ids: lo demás se descarta", () => {
    expect(leerAviso({ estancia: ESTANCIA, por: PERSONA, id: "x", nombre: "Juan" })).toEqual({
      estancia: ESTANCIA,
      por: PERSONA,
    });
    expect(leerAviso({ estancia: "<script>", por: 3 })).toEqual({ estancia: null, por: null });
    expect(leerAviso(null)).toEqual({ estancia: null, por: null });
  });
});

describe("aviso de Quirófano", () => {
  it("ids y la fecha del día; nunca otra cosa", () => {
    expect(
      leerAvisoQuirofano({
        sala: ESTANCIA,
        fecha: "2026-12-14",
        servicio_hospital: PERSONA,
        por: PERSONA,
        paciente: "Juan",
      }),
    ).toEqual({ sala: ESTANCIA, fecha: "2026-12-14", servicioHospital: PERSONA, por: PERSONA });
    expect(leerAvisoQuirofano({ sala: "x", fecha: "14/12/2026", por: 1 })).toEqual({
      sala: null,
      fecha: null,
      servicioHospital: null,
      por: null,
    });
    expect(leerAvisoQuirofano([])).toEqual({
      sala: null,
      fecha: null,
      servicioHospital: null,
      por: null,
    });
  });
});

describe("una conexión por pestaña", () => {
  function transporteDePrueba() {
    const abiertos: OyenteEnVivo[] = [];
    const cerrar = vi.fn();
    const t: TransporteEnVivo = {
      abrir: (o) => {
        abiertos.push(o);
        return cerrar;
      },
    };
    return { t, abiertos, cerrar };
  }

  it("dos pantallas comparten el canal; se cierra al irse la última (con respiro)", () => {
    const { t, abiertos, cerrar } = transporteDePrueba();
    const a = { alAviso: vi.fn(), alEstado: vi.fn() };
    const b = { alAviso: vi.fn(), alEstado: vi.fn() };
    const quitarA = suscribirEnVivo(a, () => t);
    const quitarB = suscribirEnVivo(b, () => t);
    expect(abiertos).toHaveLength(1);
    abiertos[0].alEstado(true);
    abiertos[0].alAviso({ estancia: ESTANCIA, por: null });
    expect(a.alAviso).toHaveBeenCalledTimes(1);
    expect(b.alAviso).toHaveBeenCalledTimes(1);
    expect(b.alEstado).toHaveBeenLastCalledWith(true);
    quitarA();
    quitarB();
    expect(cerrar).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(cerrar).toHaveBeenCalledTimes(1);
  });

  it("un remontaje inmediato no tira ni vuelve a abrir el canal", () => {
    const { t, abiertos, cerrar } = transporteDePrueba();
    const a = { alAviso: vi.fn(), alEstado: vi.fn() };
    suscribirEnVivo(a, () => t)();
    const quitar = suscribirEnVivo(a, () => t);
    vi.advanceTimersByTime(5000);
    expect(abiertos).toHaveLength(1);
    expect(cerrar).not.toHaveBeenCalled();
    quitar();
    vi.advanceTimersByTime(1000);
    expect(cerrar).toHaveBeenCalledTimes(1);
  });

  it("Piso y Quirófano tienen cada uno su conexión", () => {
    const piso = transporteDePrueba();
    const abiertosQx: unknown[] = [];
    const cerrarQx = vi.fn();
    const qx: TransporteQuirofano = {
      abrir: (o) => {
        abiertosQx.push(o);
        return cerrarQx;
      },
    };
    const a = { alAviso: vi.fn(), alEstado: vi.fn() };
    const b = { alAviso: vi.fn(), alEstado: vi.fn() };
    const quitarA = suscribirEnVivo(a, () => piso.t);
    const quitarB = suscribirQuirofano(b, () => qx);
    expect(piso.abiertos).toHaveLength(1);
    expect(abiertosQx).toHaveLength(1);
    // Lo de Piso no llega a Quirófano.
    piso.abiertos[0].alAviso({ estancia: ESTANCIA, por: null });
    expect(a.alAviso).toHaveBeenCalledTimes(1);
    expect(b.alAviso).not.toHaveBeenCalled();
    // Irse de una no cierra la otra.
    quitarB();
    vi.advanceTimersByTime(1000);
    expect(cerrarQx).toHaveBeenCalledTimes(1);
    expect(piso.cerrar).not.toHaveBeenCalled();
    quitarA();
    vi.advanceTimersByTime(1000);
    expect(piso.cerrar).toHaveBeenCalledTimes(1);
  });
});
