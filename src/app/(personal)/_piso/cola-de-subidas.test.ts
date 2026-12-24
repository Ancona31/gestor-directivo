import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DatosAdjunto } from "./acciones-adjuntos";
import { crearColaDeSubidas, type NuevaSubida, type Pasos, type Subida } from "./cola-de-subidas";
import { SubidaInterrumpida } from "./subida";

const SIN_RESPUESTA = { ok: false, codigo: "red", error: "No sabemos si se guardó." } as const;
const foto = new Blob(["foto ficticia"], { type: "image/jpeg" });
const datos = (descripcion?: string): DatosAdjunto => ({
  tipo: "estudio",
  mime: "image/jpeg",
  bytes: foto.size,
  modalidad: "rx",
  descripcion,
});
const con =
  (descripcion = "Cadera") =>
  async () => ({ archivo: foto, datos: datos(descripcion) });

/** Un paso que la prueba termina cuando quiere. */
function pausa<T>() {
  let seguir!: (v: T) => void;
  const promesa = new Promise<T>((r) => (seguir = r));
  return { promesa, seguir };
}

let red: boolean;
let pendientes: boolean[];
let reservadas: number;
let pasos: { [K in "reservar" | "subir" | "confirmar"]: ReturnType<typeof vi.fn<Pasos[K]>> };
let cola: ReturnType<typeof crearColaDeSubidas>;

beforeEach(() => {
  red = true;
  pendientes = [];
  reservadas = 0;
  pasos = {
    reservar: vi.fn<Pasos["reservar"]>(async () => {
      reservadas += 1;
      return {
        ok: true,
        valor: { archivoId: `archivo-${reservadas}`, urlFirmada: `url-${reservadas}` },
      };
    }),
    subir: vi.fn<Pasos["subir"]>(async (_u, _a, _m, avanzar) => avanzar(1)),
    confirmar: vi.fn<Pasos["confirmar"]>(async () => ({ ok: true })),
  };
  cola = crearColaDeSubidas({
    ...pasos,
    enLinea: () => red,
    alHaberPendientes: (hay) => pendientes.push(hay),
  });
});

const mandar = (n: Partial<NuevaSubida> = {}) =>
  cola.mandar({
    tipo: "estudio",
    estanciaId: "estancia-A",
    paciente: "Paciente A",
    que: "Radiografía",
    dePendiente: false,
    preparar: con(),
    ...n,
  });
const estado = (id: string) => cola.ver(id)?.estado;

describe("solo cuenta como guardada con la confirmación del servidor", () => {
  it("subiendo hasta el final; guardada al confirmar, y avisa una vez", async () => {
    const espera = pausa<{ ok: true }>();
    pasos.confirmar.mockReturnValueOnce(espera.promesa);
    const guardadas: Subida[] = [];
    cola.alGuardarse((s) => guardadas.push(s));
    const alGuardar = vi.fn();
    const { id, fin } = mandar({ alGuardar });
    await vi.waitFor(() => expect(pasos.confirmar).toHaveBeenCalledWith("archivo-1"));
    expect(cola.ver(id)).toMatchObject({ estado: "subiendo", progreso: 1 });
    expect(alGuardar).not.toHaveBeenCalled();
    espera.seguir({ ok: true });
    await fin;
    expect(estado(id)).toBe("guardado");
    expect(alGuardar).toHaveBeenCalledTimes(1);
    expect(guardadas).toMatchObject([{ id, estanciaId: "estancia-A" }]);
    expect(pendientes).toEqual([true, false]);
  });

  it("se puede mandar antes de que termine de comprimirse; si no se pudo, lo dice", async () => {
    const lista = pausa<{ archivo: Blob; datos: DatosAdjunto }>();
    const a = mandar({ preparar: () => lista.promesa });
    expect(estado(a.id)).toBe("subiendo");
    expect(pasos.reservar).not.toHaveBeenCalled();
    lista.seguir({ archivo: foto, datos: datos() });
    await a.fin;
    expect(estado(a.id)).toBe("guardado");

    const b = mandar({ preparar: () => Promise.reject(new Error("La foto pesa demasiado")) });
    await b.fin;
    expect(cola.ver(b.id)).toMatchObject({
      estado: "no-guardado",
      motivo: "La foto pesa demasiado",
      reintentable: false,
    });
  });
});

describe("mala red", () => {
  it("sin conexión no manda nada; reintentar la guarda", async () => {
    red = false;
    const { id, fin } = mandar();
    await fin;
    expect(cola.ver(id)).toMatchObject({ estado: "no-guardado", reintentable: true });
    expect(cola.ver(id)?.motivo).toMatch(/^Sin conexión/);
    expect(pasos.reservar).not.toHaveBeenCalled();
    red = true;
    await cola.reintentar(id);
    expect(estado(id)).toBe("guardado");
  });

  it("cortada a media subida: no se guardó, y sigue con el mismo archivo reservado", async () => {
    pasos.subir.mockRejectedValueOnce(new SubidaInterrumpida("corte"));
    const { id, fin } = mandar();
    await fin;
    expect(cola.ver(id)).toMatchObject({ estado: "no-guardado", reintentable: true });
    expect(cola.ver(id)?.motivo).toMatch(/Se interrumpió la subida/);
    expect(pasos.confirmar).not.toHaveBeenCalled();
    await cola.reintentar(id);
    expect(reservadas).toBe(1);
    expect(pasos.confirmar).toHaveBeenCalledExactlyOnceWith("archivo-1");
  });

  it("respuesta perdida al confirmar: no afirma nada y reintentar confirma el mismo archivo", async () => {
    pasos.confirmar.mockResolvedValueOnce(SIN_RESPUESTA);
    const { id, fin } = mandar();
    await fin;
    expect(cola.ver(id)).toMatchObject({ estado: "no-sabemos", reintentable: true });
    // Aunque se corrija la descripción: ese archivo pudo quedar guardado, no se manda otro.
    await cola.reintentar(id, con("Otra"));
    expect(estado(id)).toBe("guardado");
    expect(pasos.confirmar.mock.calls).toEqual([["archivo-1"], ["archivo-1"]]);
    expect([reservadas, pasos.subir.mock.calls.length]).toEqual([1, 1]);
  });

  it("respuesta perdida al reservar: seguro que no se guardó", async () => {
    pasos.reservar.mockResolvedValueOnce(SIN_RESPUESTA);
    const { id, fin } = mandar();
    await fin;
    expect(estado(id)).toBe("no-guardado");
    expect(pasos.subir).not.toHaveBeenCalled();
  });

  it("Storage no acepta la dirección (venció): se pide otra al reintentar", async () => {
    pasos.subir.mockRejectedValueOnce(new Error("Storage respondió 403"));
    const { id, fin } = mandar();
    await fin;
    expect(cola.ver(id)?.motivo).toContain("(ref.: subida · 403)");
    await cola.reintentar(id);
    expect(pasos.confirmar).toHaveBeenCalledExactlyOnceWith("archivo-2");
  });

  it("dos toques en Reintentar mandan una sola vez", async () => {
    red = false;
    const { id, fin } = mandar();
    await fin;
    red = true;
    await Promise.all([cola.reintentar(id, con("Otra")), cola.reintentar(id, con("Otra"))]);
    expect(pasos.subir).toHaveBeenCalledTimes(1);
    expect(pasos.confirmar).toHaveBeenCalledTimes(1);
  });
});

describe("rechazos y datos corregidos", () => {
  it("sin cuota o con la sesión vencida no ofrece reintentar", async () => {
    pasos.reservar.mockResolvedValueOnce({ ok: false, error: "Sin espacio", cuota: true });
    const a = mandar();
    await a.fin;
    expect(cola.ver(a.id)).toMatchObject({ reintentable: false, sesionVencida: false });
    pasos.confirmar.mockResolvedValueOnce({ ok: false, error: "Terminó", sesionVencida: true });
    const b = mandar();
    await b.fin;
    expect(cola.ver(b.id)).toMatchObject({
      estado: "no-guardado",
      motivo: "Terminó",
      reintentable: false,
      sesionVencida: true,
    });
  });

  it("corregir la descripción tras una falla reserva de nuevo con lo corregido", async () => {
    pasos.subir.mockRejectedValueOnce(new SubidaInterrumpida("corte"));
    const { id, fin } = mandar();
    await fin;
    await cola.reintentar(id, con("Rodilla"));
    expect(pasos.reservar.mock.calls.map(([, d]) => d)).toMatchObject([
      { descripcion: "Cadera" },
      { descripcion: "Rodilla" },
    ]);
    expect(pasos.confirmar).toHaveBeenCalledExactlyOnceWith("archivo-2");
  });
});

describe("cada quien lo suyo", () => {
  it("dos a la vez: cada una va a su paciente aunque la hoja se cierre", async () => {
    const espera = pausa<void>();
    pasos.subir.mockReturnValueOnce(espera.promesa);
    const a = mandar();
    cola.ponerEnHoja(a.id, false);
    const b = mandar({ estanciaId: "estancia-B", paciente: "Paciente B" });
    await b.fin;
    expect([estado(a.id), estado(b.id)]).toEqual(["subiendo", "guardado"]);
    espera.seguir();
    await a.fin;
    expect(cola.ver(a.id)).toMatchObject({ estado: "guardado", enHoja: false });
    expect(pasos.reservar.mock.calls.map(([e]) => e)).toEqual(["estancia-A", "estancia-B"]);
  });

  it("si cambia la sesión a media subida, se corta, no se confirma y ya no se ve", async () => {
    const espera = pausa<void>();
    pasos.subir.mockReturnValueOnce(espera.promesa);
    const alGuardar = vi.fn();
    const { fin } = mandar({ alGuardar });
    await vi.waitFor(() => expect(pasos.subir).toHaveBeenCalled());
    expect(cola.soltarTodo()).toBe(true);
    expect(pasos.subir.mock.calls[0][4].aborted).toBe(true);
    espera.seguir();
    await fin;
    expect(cola.lista()).toEqual([]);
    expect(pasos.confirmar).not.toHaveBeenCalled();
    expect(alGuardar).not.toHaveBeenCalled();
    expect(pendientes).toEqual([true, false]);
    expect(cola.soltarTodo()).toBe(false);
  });
});
