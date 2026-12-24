import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  descartarSinRespuesta,
  enviosSinRespuesta,
  hayEnviosEnCamino,
  olvidarSinRespuesta,
} from "@/lib/navegacion/acciones";
import { crearEnCamino, enCaminoDe, SIN_CONEXION } from "./pendientes-en-camino";

type Fila = { id: string; tipo: "otro"; descripcion: string };
type Respuesta = { ok: true; valor: { id: string } } | { ok: false; error: string };

/** Una base de mentira que respeta la clave de idempotencia, y una red que falla cuando se le pide. */
function base() {
  const filas: Fila[] = [];
  const porClave = new Map<string, Fila>();
  const claves: string[] = [];
  const red = { enLinea: true, seVa: false, pierde: false, rechaza: null as string | null };
  let soltar: (() => void) | null = null;
  const accion = async (texto: string, clave: string): Promise<Respuesta> => {
    claves.push(clave);
    if (red.seVa) throw new TypeError("Failed to fetch");
    if (red.rechaza) return { ok: false, error: red.rechaza };
    const fila = porClave.get(clave) ?? {
      id: `p${filas.length + 1}`,
      tipo: "otro" as const,
      descripcion: texto,
    };
    if (!porClave.has(clave)) {
      porClave.set(clave, fila);
      filas.push(fila);
    }
    if (soltar) await new Promise<void>((r) => (soltar = r));
    if (red.pierde) throw new TypeError("connection reset");
    return { ok: true, valor: { id: fila.id } };
  };
  return {
    filas,
    claves,
    red,
    accion,
    /** La base guarda, pero su respuesta espera a `contestar()`. */
    detener: () => (soltar = () => undefined),
    contestar: () => {
      const s = soltar;
      soltar = null;
      s?.();
    },
  };
}

const E = "estancia-1";
function preparar() {
  const b = base();
  let ultima: Promise<void> = Promise.resolve();
  const pendientes = vi.fn();
  const camino = crearEnCamino({
    enLinea: () => b.red.enLinea,
    alHaberPendientes: pendientes,
    iniciar: (f) => void (ultima = f()),
  });
  const hoja = { regresa: true, con: [] as (string | null)[], cerrada: 0 };
  const alGuardar = vi.fn();
  const alRechazar = vi.fn();
  const agregar = (texto = "Curación", antes: string[] = []) =>
    camino.mandar({
      estanciaId: E,
      paciente: "Paciente Prueba",
      tipo: "otro",
      descripcion: texto,
      prioritario: false,
      antes: new Set(antes),
      pedido: {
        nombre: `Agregar pendiente · ${texto}`,
        accion: b.accion,
        args: (clave) => [texto, clave],
        repetible: true,
      },
      alGuardar: (r) => {
        alGuardar(r);
        return r.ok ? r.valor.id : null;
      },
      alRechazar,
      regresar: (_id, motivo) => {
        hoja.con.push(motivo);
        return hoja.regresa;
      },
      alReintentar: () => void (hoja.cerrada += 1),
    });
  /** Lo que se pinta: los de verdad y, aparte, los «Guardando». */
  const pintados = (reales: Fila[] = []) =>
    enCaminoDe(camino.lista(), E, reales).map((x) => x.descripcion);
  return {
    b,
    camino,
    hoja,
    agregar,
    alGuardar,
    alRechazar,
    pendientes,
    pintados,
    fin: () => ultima,
  };
}

beforeEach(() => {
  vi.stubGlobal("window", { dispatchEvent: () => true });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.useFakeTimers();
});
afterEach(() => {
  olvidarSinRespuesta();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("agregar un pendiente que se pinta al momento", () => {
  it("se pinta «Guardando» mientras la base no contesta y deja su lugar al de verdad", async () => {
    const t = preparar();
    t.b.detener();
    expect(t.agregar()).toBeNull();
    expect(t.pintados()).toEqual(["Curación"]);
    expect(hayEnviosEnCamino()).toBe(true);
    expect(t.pendientes).toHaveBeenLastCalledWith(true);
    expect(t.alGuardar).not.toHaveBeenCalled();
    t.b.contestar();
    await t.fin();
    expect(t.alGuardar).toHaveBeenCalledOnce();
    expect(hayEnviosEnCamino()).toBe(false);
    expect(t.pendientes).toHaveBeenLastCalledWith(false);
    // Confirmado, sigue a la vista hasta que llegan los datos: no parpadea.
    expect(t.pintados()).toEqual(["Curación"]);
    expect(t.pintados(t.b.filas)).toEqual([]);
    t.camino.llegaron([{ estancia_id: E, pendientes: t.b.filas }]);
    expect(t.camino.lista()).toEqual([]);
  });

  it("sin red: no sale nada y lo dice en la hoja, que sigue abierta", () => {
    const t = preparar();
    t.b.red.enLinea = false;
    expect(t.agregar()).toBe(SIN_CONEXION);
    expect(t.b.claves).toEqual([]);
    expect(t.pintados()).toEqual([]);
    expect(enviosSinRespuesta()).toEqual([]);
  });

  it("la base lo rechaza: se retira y lo escrito regresa con el motivo; sin hoja, queda el aviso", async () => {
    const t = preparar();
    t.b.red.rechaza = "El paciente ya egresó.";
    t.agregar();
    await t.fin();
    expect(t.pintados()).toEqual([]);
    expect(t.hoja.con).toEqual(["El paciente ya egresó."]);
    expect(t.alRechazar).toHaveBeenCalledOnce();
    expect(t.camino.lista()).toMatchObject([{ estado: "no-guardado", enHoja: true }]);

    t.camino.descartar(t.camino.lista()[0].id);
    t.hoja.regresa = false;
    t.agregar();
    await t.fin();
    expect(t.camino.lista()).toMatchObject([
      { estado: "no-guardado", enHoja: false, motivo: "El paciente ya egresó." },
    ]);
    // No se quita solo.
    vi.advanceTimersByTime(10 * 60_000);
    expect(t.camino.lista()).toHaveLength(1);
    t.b.red.rechaza = null;
    t.camino.reintentar(t.camino.lista()[0].id);
    expect(t.pintados()).toEqual(["Curación"]);
    await t.fin();
    expect(t.b.filas).toHaveLength(1);
  });

  it("respuesta perdida: no afirma nada y el reintento, con la misma clave, no duplica", async () => {
    const t = preparar();
    t.b.red.pierde = true;
    t.agregar();
    await t.fin();
    expect(t.pintados()).toEqual([]);
    expect(t.alGuardar).not.toHaveBeenCalled();
    // Lo escrito regresa sin decir que no se guardó; lo dice el aviso de siempre.
    expect(t.hoja.con).toEqual([null]);
    expect(enviosSinRespuesta()).toHaveLength(1);
    expect(t.b.filas).toHaveLength(1);

    t.b.red.pierde = false;
    enviosSinRespuesta()[0].reintentar!();
    expect(t.hoja.cerrada).toBe(1);
    expect(t.pintados()).toEqual(["Curación"]);
    await t.fin();
    expect(new Set(t.b.claves).size).toBe(1);
    expect(t.b.claves).toHaveLength(2);
    expect(t.b.filas).toHaveLength(1);
    expect(enviosSinRespuesta()).toEqual([]);
  });

  it("respuesta perdida y «Agregar» otra vez en la hoja: misma clave, aunque se cerrara el aviso", async () => {
    const t = preparar();
    t.b.red.pierde = true;
    t.agregar();
    await t.fin();
    descartarSinRespuesta(enviosSinRespuesta()[0].id);
    t.b.red.pierde = false;
    // Sin red ahora: como pudo haberse guardado, no se dice que no.
    t.b.red.enLinea = false;
    t.b.red.seVa = true;
    expect(t.agregar()).toBeNull();
    await t.fin();
    expect(enviosSinRespuesta()).toHaveLength(1);
    t.b.red.enLinea = true;
    t.b.red.seVa = false;
    t.agregar();
    await t.fin();
    expect(new Set(t.b.claves).size).toBe(1);
    expect(t.b.filas).toHaveLength(1);
  });

  it("dos equipos: el en vivo trae el de verdad mientras dice «Guardando»; nunca se ve dos veces", async () => {
    const t = preparar();
    const previo: Fila = { id: "p0", tipo: "otro", descripcion: "Curación" };
    t.b.detener();
    t.agregar("Curación", ["p0"]);
    // Uno igual que ya estaba no es el suyo.
    t.camino.llegaron([{ estancia_id: E, pendientes: [previo] }]);
    expect(t.pintados([previo])).toEqual(["Curación"]);
    // Otro equipo movió algo y la lectura fresca ya trae el suyo; su respuesta sigue en camino.
    const reales = [previo, ...t.b.filas];
    expect(t.pintados(reales)).toEqual([]);
    t.camino.llegaron([{ estancia_id: E, pendientes: reales }]);
    // Alguien lo resolvió antes de que llegara la respuesta: no reaparece.
    expect(t.pintados([previo])).toEqual([]);
    t.b.contestar();
    await t.fin();
    expect(t.pintados(reales)).toEqual([]);
    expect(t.pintados([previo])).toEqual([]);
    expect(t.camino.lista()).toEqual([]);
  });

  it("doble toque: uno solo; y dos distintos, dos", async () => {
    const t = preparar();
    t.b.detener();
    t.agregar();
    t.agregar();
    expect(t.pintados()).toEqual(["Curación"]);
    expect(t.b.claves).toHaveLength(1);
    t.agregar("Glucemia");
    expect(t.pintados()).toEqual(["Curación", "Glucemia"]);
    expect(t.pintados([{ id: "x", tipo: "otro", descripcion: "glucemia " }])).toEqual(["Curación"]);
  });

  it("solo se pinta en su paciente", () => {
    const t = preparar();
    t.b.detener();
    t.agregar();
    expect(enCaminoDe(t.camino.lista(), "otra-estancia", [])).toEqual([]);
  });

  it("cambia la sesión: se suelta todo, no se anuncia lo que conteste y se sabe que quedó algo", async () => {
    const t = preparar();
    t.b.detener();
    t.agregar();
    expect(t.camino.soltarTodo()).toBe(true);
    expect(t.pintados()).toEqual([]);
    t.b.contestar();
    await t.fin();
    expect(t.alGuardar).not.toHaveBeenCalled();
    expect(t.camino.lista()).toEqual([]);
    expect(t.camino.soltarTodo()).toBe(false);
  });

  it("confirmado pero ninguna lectura lo trae: no se queda para siempre", async () => {
    const t = preparar();
    t.agregar();
    await t.fin();
    expect(t.pintados()).toEqual(["Curación"]);
    vi.advanceTimersByTime(15_000);
    expect(t.pintados()).toEqual([]);
  });
});
