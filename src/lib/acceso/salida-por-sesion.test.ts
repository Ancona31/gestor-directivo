import { beforeEach, describe, expect, it, vi } from "vitest";
import { crearSalida } from "./salida-por-sesion";

type E = { estado: string } | null;
let respuestas: ((e: E) => void)[];
let reloj: number;
let acceso: boolean;
let cuenta: boolean;
let dispositivo: boolean;
let tapada: boolean;
const desbloquear = vi.fn();
const entrar = vi.fn();
const alSaberDeLaCuenta = vi.fn();
const preguntar = vi.fn(() => new Promise<E>((r) => respuestas.push(r)));

const crear = () =>
  crearSalida<{ estado: string }>({
    preguntar,
    conCuenta: () => cuenta,
    enAcceso: () => acceso,
    eraDispositivo: () => dispositivo,
    tapar: () => (tapada = true),
    destapar: () => (tapada = false),
    desbloquear,
    entrar,
    alSaberDeLaCuenta,
    ahora: () => reloj,
  });
const contestar = async (estado: string | null) => {
  for (const r of respuestas.splice(0)) r(estado === null ? null : { estado });
  await new Promise((r) => setTimeout(r, 0));
};

beforeEach(() => {
  vi.clearAllMocks();
  respuestas = [];
  reloj = 0;
  acceso = cuenta = tapada = false;
  dispositivo = true;
});

describe("salir cuando una lectura dice que la sesión ya no sirve", () => {
  it("tapa en el acto y, con varios avisos a la vez, pregunta y salta una vez", async () => {
    const s = crear();
    s.cerrada();
    s.cerrada();
    expect(tapada).toBe(true);
    expect(preguntar).toHaveBeenCalledOnce();
    await contestar("bloqueada");
    s.cerrada();
    s.revisar();
    s.saber({ estado: "bloqueada" });
    expect(desbloquear).toHaveBeenCalledOnce();
    expect(preguntar).toHaveBeenCalledOnce();
    expect(tapada).toBe(true);
  });

  it.each([
    ["requiere_pin", desbloquear],
    ["cerrada", entrar],
    ["sin_dispositivo", entrar],
    [null, desbloquear],
  ])("%s: va a donde toca", async (estado, destino) => {
    crear().cerrada();
    await contestar(estado);
    expect(destino).toHaveBeenCalledOnce();
    expect(desbloquear.mock.calls.length + entrar.mock.calls.length).toBe(1);
  });

  it("si resulta vigente (se desbloqueó en otra pestaña), destapa y no hay ida y vuelta", async () => {
    crear().cerrada();
    await contestar("vigente");
    expect(tapada).toBe(false);
    expect(desbloquear).not.toHaveBeenCalled();
    expect(entrar).not.toHaveBeenCalled();
  });

  it("en una pantalla de acceso no hace nada, y al llegar a ella se destapa", async () => {
    const s = crear();
    s.cerrada();
    acceso = true;
    s.otraPantalla();
    expect(tapada).toBe(false);
    await contestar("bloqueada");
    s.cerrada();
    s.revisar();
    expect(desbloquear).not.toHaveBeenCalled();
    expect(preguntar).toHaveBeenCalledOnce();
  });

  it("si cambia de pantalla mientras pregunta, vuelve a preguntar: el aviso no se pierde", async () => {
    const s = crear();
    s.cerrada();
    s.otraPantalla();
    expect(preguntar).toHaveBeenCalledTimes(2);
    await contestar("bloqueada");
    expect(desbloquear).toHaveBeenCalledOnce();
  });

  it("la cuenta del jefe confirma en su misma pantalla: ni se tapa ni sale", async () => {
    cuenta = true;
    dispositivo = false;
    const s = crear();
    s.cerrada();
    expect(tapada).toBe(false);
    await contestar("cuenta");
    expect(alSaberDeLaCuenta).toHaveBeenCalledOnce();
    s.cerrada();
    await contestar(null);
    expect(desbloquear).not.toHaveBeenCalled();
    expect(entrar).not.toHaveBeenCalled();
  });
});

describe("revisar por si acaso", () => {
  it.each([null, "vigente"])("%s: no saca ni tapa", async (estado) => {
    crear().revisar();
    expect(tapada).toBe(false);
    await contestar(estado);
    expect(tapada).toBe(false);
    expect(desbloquear).not.toHaveBeenCalled();
    expect(entrar).not.toHaveBeenCalled();
  });

  it("bloqueada: sale", async () => {
    crear().revisar();
    await contestar("bloqueada");
    expect(tapada).toBe(true);
    expect(desbloquear).toHaveBeenCalledOnce();
  });

  it("sin dispositivo solo es salida si antes lo hubo (el jefe con su cuenta no lo tiene)", async () => {
    dispositivo = false;
    crear().revisar();
    await contestar("sin_dispositivo");
    expect(entrar).not.toHaveBeenCalled();
    dispositivo = true;
    crear().revisar();
    await contestar("sin_dispositivo");
    expect(entrar).toHaveBeenCalledOnce();
  });

  it("no pregunta de más, pero un aviso de verdad no espera", async () => {
    const s = crear();
    s.revisar();
    await contestar("vigente");
    s.revisar();
    expect(preguntar).toHaveBeenCalledTimes(1);
    s.cerrada();
    expect(preguntar).toHaveBeenCalledTimes(2);
    await contestar("vigente");
    reloj = 6_000;
    s.revisar();
    expect(preguntar).toHaveBeenCalledTimes(3);
  });
});
