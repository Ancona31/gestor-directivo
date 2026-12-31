import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  decirDeQuien,
  desenlaceDe,
  descartarSinRespuesta,
  enviarAccion,
  enviosSinRespuesta,
  esperandoDesde,
  EVENTO_FALLO_ACCION,
  fallaDeAccion,
  fallaDeAccionCallada,
  formularioEnPie,
  guardarAccion,
  llamarAccion,
  noSabemos,
  siFallaLaAccion,
} from "./acciones";
import { ocupacionesEnCurso } from "./momento-seguro";
import { EVENTO_VERSION_NUEVA } from "./version-nueva";

/** Ventana mínima: solo anota los eventos que se piden. */
let eventos: string[] = [];
beforeEach(() => {
  eventos = [];
  vi.stubGlobal("window", { dispatchEvent: (e: Event) => eventos.push(e.type) });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function desactualizado() {
  const e = new Error('Server Action "7f3a" was not found on the server.');
  e.name = "UnrecognizedActionError";
  return e;
}

describe("de quién es un envío sin respuesta", () => {
  const A = "11111111-1111-4111-8111-111111111111";
  const B = "22222222-2222-4222-8222-222222222222";
  const C = "33333333-3333-4333-8333-333333333333";
  const manda = async (nombre: string, ...ids: string[]) => {
    await desenlaceDe({
      nombre,
      accion: async () => Promise.reject(new TypeError("Failed to fetch")),
      args: () => [ids] as never,
      repetible: true,
    });
    const e = enviosSinRespuesta().at(-1)!;
    descartarSinRespuesta(e.id);
    return e.paciente;
  };
  it("lo dice por los ids que manda, y calla si no lo sabe o son varios", async () => {
    const quitar = decirDeQuien(() => [
      { ids: [A, C], nombre: "Ana Ficticia" },
      { ids: [B], nombre: "Beto Ficticio" },
    ]);
    expect(await manda("Agregar", A)).toBe("Ana Ficticia");
    expect(await manda("Marcar hecho", C)).toBe("Ana Ficticia");
    expect(await manda("Empezar", A, B)).toBeNull();
    expect(await manda("Alergias (Ana Ficticia)", A)).toBeNull();
    quitar();
    expect(await manda("Agregar", A)).toBeNull();
  });
});

describe("ayudante de acciones de servidor", () => {
  it("cliente desactualizado: pide la versión nueva y no el aviso de fallo", () => {
    expect(fallaDeAccion(desactualizado())).toBeNull();
    expect(eventos).toEqual([EVENTO_VERSION_NUEVA]);
  });

  it("otro error: aviso visible en vez de un vacío mudo", () => {
    expect(fallaDeAccion(new TypeError("Failed to fetch"))).toBeNull();
    expect(eventos).toEqual([EVENTO_FALLO_ACCION]);
  });

  it("callada: atiende la versión pero no avisa fallos pasajeros", () => {
    fallaDeAccionCallada(new TypeError("Failed to fetch"));
    expect(eventos).toEqual([]);
    fallaDeAccionCallada(desactualizado());
    expect(eventos).toEqual([EVENTO_VERSION_NUEVA]);
  });

  it("siFallaLaAccion devuelve el respaldo de quien llama y atiende la versión", () => {
    const h = siFallaLaAccion(() => ({ ok: false as const, error: "No hubo conexión." }));
    expect(h(new TypeError("Failed to fetch"))).toEqual({ ok: false, error: "No hubo conexión." });
    expect(eventos).toEqual([]);
    h(desactualizado());
    expect(eventos).toEqual([EVENTO_VERSION_NUEVA]);
  });

  it("llamarAccion cuenta el envío en curso mientras dura y lo suelta al terminar", async () => {
    let resolver: (v: number) => void = () => undefined;
    const p = llamarAccion(new Promise<number>((r) => (resolver = r)));
    expect(ocupacionesEnCurso().envio).toBe(1);
    resolver(7);
    expect(await p).toBe(7);
    expect(ocupacionesEnCurso().envio).toBe(0);
    expect(await llamarAccion(Promise.reject(desactualizado()))).toBeNull();
    expect(ocupacionesEnCurso().envio).toBe(0);
    expect(eventos).toEqual([EVENTO_VERSION_NUEVA]);
  });
});

/** Una acción de prueba que anota con qué se la llamó y contesta lo que se le diga, en orden. */
type Respuesta = { ok: true; valor: string } | { ok: false; error: string; sesionVencida?: true };
function accionDePrueba(...pasos: (Respuesta | Error)[]) {
  const llamadas: { texto: string; clave: string }[] = [];
  const accion = async (texto: string, clave: string): Promise<Respuesta> => {
    llamadas.push({ texto, clave });
    const paso = pasos.shift()!;
    if (paso instanceof Error) throw paso;
    return paso;
  };
  return { accion, llamadas };
}
const cortada = () => new TypeError("Failed to fetch");
const pedido = (accion: ReturnType<typeof accionDePrueba>["accion"], texto = "Curación") => ({
  nombre: "Agregar pendiente",
  accion,
  args: (clave: string): [string, string] => [texto, clave],
  repetible: true,
});
/** Como la transición de React: corre la función y deja esperar a que termine. */
function transicion() {
  let ultima: Promise<void> = Promise.resolve();
  return { iniciar: (f: () => Promise<void>) => void (ultima = f()), fin: () => ultima };
}
function redireccion(a: string) {
  return Object.assign(new Error("NEXT_REDIRECT"), { digest: `NEXT_REDIRECT;replace;${a};307;` });
}

describe("guardar sin dudas", () => {
  afterEach(() => {
    for (const e of enviosSinRespuesta()) descartarSinRespuesta(e.id);
  });

  it("guardado: la respuesta, sin aviso, y el siguiente igual es otro envío (clave nueva)", async () => {
    const { accion, llamadas } = accionDePrueba({ ok: true, valor: "1" }, { ok: true, valor: "2" });
    expect(await desenlaceDe(pedido(accion))).toEqual({
      estado: "guardado",
      respuesta: { ok: true, valor: "1" },
    });
    await desenlaceDe(pedido(accion));
    expect(llamadas[1].clave).not.toBe(llamadas[0].clave);
    expect(enviosSinRespuesta()).toEqual([]);
  });

  it("rechazado: con el motivo de la base y sin aviso de «no sabemos»", async () => {
    const { accion } = accionDePrueba({ ok: false, error: "Ese pendiente ya se cerró" });
    expect(await desenlaceDe(pedido(accion, "Rechazo"))).toMatchObject({
      estado: "rechazado",
      motivo: "Ese pendiente ya se cerró",
    });
    expect(enviosSinRespuesta()).toEqual([]);
  });

  it("sesión vencida: es un rechazo y llega entero a la pantalla, que ya sabe qué hacer", async () => {
    const r = { ok: false as const, error: "Tu sesión terminó.", sesionVencida: true as const };
    const { accion } = accionDePrueba(r);
    expect(await enviarAccion(pedido(accion, "Sesión"))).toEqual(r);
    expect(enviosSinRespuesta()).toEqual([]);
  });

  it("no sabemos: queda el aviso; reintentar manda lo mismo con la misma clave y termina igual", async () => {
    const { accion, llamadas } = accionDePrueba(cortada(), cortada(), { ok: true, valor: "1" });
    const t = transicion();
    const responder = vi.fn();
    const noSaber = vi.fn();
    guardarAccion(t.iniciar, pedido(accion, "Reintento"), responder, noSaber);
    await t.fin();
    expect(responder).not.toHaveBeenCalled();
    expect(noSaber).toHaveBeenCalledTimes(1);
    expect(enviosSinRespuesta()).toMatchObject([{ nombre: "Agregar pendiente", enviando: false }]);

    enviosSinRespuesta()[0].reintentar!();
    expect(enviosSinRespuesta()).toMatchObject([{ enviando: true }]);
    await t.fin();
    expect(enviosSinRespuesta()).toMatchObject([{ enviando: false }]);

    enviosSinRespuesta()[0].reintentar!();
    await t.fin();
    expect(new Set(llamadas.map((l) => l.clave)).size).toBe(1);
    expect(llamadas.map((l) => l.texto)).toEqual(["Reintento", "Reintento", "Reintento"]);
    expect(responder).toHaveBeenCalledExactlyOnceWith({ ok: true, valor: "1" });
    expect(enviosSinRespuesta()).toEqual([]);
  });

  it("repetirlo a mano, aunque se haya cerrado el aviso, también usa la misma clave", async () => {
    const { accion, llamadas } = accionDePrueba(cortada(), { ok: true, valor: "1" });
    await enviarAccion(pedido(accion, "A mano"));
    descartarSinRespuesta(enviosSinRespuesta()[0].id);
    await enviarAccion(pedido(accion, "A mano"));
    expect(llamadas[1].clave).toBe(llamadas[0].clave);
  });

  it("si cambian los datos la clave es nueva, y lo anterior sigue sin saberse", async () => {
    const { accion, llamadas } = accionDePrueba(cortada(), { ok: true, valor: "2" });
    await enviarAccion(pedido(accion, "Uno"));
    await enviarAccion(pedido(accion, "Dos"));
    expect(llamadas[1].clave).not.toBe(llamadas[0].clave);
    expect(enviosSinRespuesta()).toHaveLength(1);
  });

  it("algo más nuevo sobre lo mismo deja atrás lo que se quedó sin respuesta", async () => {
    const { accion, llamadas } = accionDePrueba(
      cortada(),
      { ok: true, valor: "reanudada" },
      { ok: true, valor: "pausada" },
    );
    const serie = (texto: string) => ({ ...pedido(accion, texto), sobre: "serie:1" });
    await enviarAccion(serie("Pausar"));
    expect(enviosSinRespuesta()).toHaveLength(1);
    await enviarAccion(serie("Reanudar"));
    expect(enviosSinRespuesta()).toEqual([]);
    // Volver a pausar es otro cambio: con la clave vieja, la base contestaría el de antes.
    await enviarAccion(serie("Pausar"));
    expect(llamadas[2].clave).not.toBe(llamadas[0].clave);
  });

  it("lo que esperaba detrás se nombra en el aviso", async () => {
    const { accion } = accionDePrueba(cortada(), { ok: true, valor: "x" });
    const p = { ...pedido(accion, "Penicilina"), detras: () => "Látex" };
    await enviarAccion(p);
    expect(enviosSinRespuesta()).toMatchObject([{ detras: "Látex" }]);
    await enviarAccion(p);
    expect(enviosSinRespuesta()).toEqual([]);
  });

  it("lo que no se puede repetir no ofrece reintentar", async () => {
    const { accion } = accionDePrueba(cortada());
    await enviarAccion({ ...pedido(accion, "Una vez"), repetible: false }, () => undefined);
    expect(enviosSinRespuesta()).toMatchObject([{ reintentar: null }]);
  });

  it("una respuesta vacía no es un guardado, salvo en lo que no devuelve nada", async () => {
    const vacia = { nombre: "Cerrar sesión", accion: async () => undefined, args: (): [] => [] };
    expect(await desenlaceDe({ ...vacia, repetible: true })).toEqual({ estado: "no-sabemos" });
    expect(await desenlaceDe({ ...vacia, repetible: true, sinValor: true })).toMatchObject({
      estado: "guardado",
    });
  });

  it("una redirección de Next sigue su camino: ni aviso ni versión nueva", async () => {
    const { accion } = accionDePrueba(redireccion("/entrar"));
    await expect(desenlaceDe(pedido(accion, "Redirige"))).rejects.toThrow("NEXT_REDIRECT");
    expect(enviosSinRespuesta()).toEqual([]);
    expect(eventos).toEqual([]);
    expect(ocupacionesEnCurso().envio).toBe(0);
    expect(() => noSabemos(redireccion("/entrar"))).toThrow("NEXT_REDIRECT");
  });

  it("cliente de otra versión: la acción no corrió; lo atiende el aviso de versión", async () => {
    const { accion } = accionDePrueba(desactualizado());
    expect(await desenlaceDe(pedido(accion, "Versión"))).toEqual({ estado: "otra-version" });
    expect(eventos).toEqual([EVENTO_VERSION_NUEVA]);
    expect(enviosSinRespuesta()).toEqual([]);
  });

  it("un formulario sin respuesta sigue en pie y lo dice en su error", async () => {
    const enviar = formularioEnPie(async (): Promise<{ error: string | null; correo?: string }> =>
      Promise.reject(cortada()),
    );
    const datos = new FormData();
    datos.set("correo", "jefa@ejemplo.test");
    datos.set("contrasena", "no se conserva");
    const e = await enviar({ error: null }, datos);
    expect(e.error).toContain("No llegó la respuesta");
    expect(e.correo).toBe("jefa@ejemplo.test");
    expect(e).not.toHaveProperty("contrasena");
  });
});

describe("desde cuándo espera el que más lleva", () => {
  it("es el primero que sigue en camino: varios cortos seguidos no cuentan como uno largo", async () => {
    vi.useFakeTimers({ now: 1_000 });
    const soltar: (() => void)[] = [];
    const manda = (nombre: string) =>
      desenlaceDe({
        nombre,
        accion: () => new Promise<{ ok: true }>((r) => soltar.push(() => r({ ok: true }))),
        args: () => [],
        repetible: false,
      });
    expect(esperandoDesde()).toBeNull();
    const uno = manda("Uno");
    vi.setSystemTime(4_000);
    const dos = manda("Dos");
    expect(esperandoDesde()).toBe(1_000);
    soltar[0]();
    await uno;
    expect(esperandoDesde()).toBe(4_000);
    soltar[1]();
    await dos;
    expect(esperandoDesde()).toBeNull();
    vi.useRealTimers();
  });
});
