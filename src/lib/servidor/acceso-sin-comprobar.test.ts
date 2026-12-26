import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Acceso: «no se pudo comprobar» se dice aparte de «tu sesión terminó» o «no puedes». En los dos
 * casos la acción no se hace. (La jefatura y sus códigos: src/lib/acceso/sin-comprobar.test.ts.)
 */

const mock = vi.hoisted(() => ({
  cliente: {} as unknown,
  consumirReto: vi.fn(),
  guardarReto: vi.fn(),
  passkeysDe: vi.fn(async () => [] as unknown[]),
}));
vi.mock("next/cache", () => ({ refresh: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (d: string) => {
    throw new Error(`redirect ${d}`);
  },
}));
vi.mock("@/lib/datos/servidor", () => ({ clienteServidor: async () => mock.cliente }));
vi.mock("@/lib/servidor/privilegiado/acceso", () => ({
  claveDeIntento: () => "clave",
  registrarIntento: async () => true,
  revocarSesion: vi.fn(),
}));
vi.mock("@/lib/servidor/privilegiado/credenciales", () => ({
  consumirReto: mock.consumirReto,
  guardarReto: mock.guardarReto,
  passkeysDe: mock.passkeysDe,
}));

import type { ClienteSupabase } from "@/lib/datos/cookies";
import { esModerador, identidadLeida, pasoPendiente, sesionAnterior } from "@/lib/datos/acceso";
import {
  NO_SE_PUDO_COMPROBAR,
  SIN_COMPROBAR,
  TEXTO_SIN_COMPROBAR,
} from "@/lib/acceso/sin-comprobar";
import { cambiarPinConActual } from "./mi-acceso";
import {
  definirPin,
  desbloquearConPin,
  desbloquearPiso,
  olvideConPasskey,
} from "./acceso-personal";
import {
  agregarALaColegiada,
  darCodigoPinColegiada,
  enlaceDeCuentaModerador,
  nuevoCodigoAltaColegiada,
} from "./colegiada";
import {
  entregarCodigosFaltantes,
  mandarCodigoAlta,
  mensajesParaCompartir,
  reintentarPorTelegram,
  verCodigoEnviado,
} from "./envio-codigos";
import { crearInstalacionSuplente, entrarComoJefe } from "./jefatura";
import * as passkeys from "./passkeys";
import { comprobarCodigosParaModerador } from "./privilegiado/codigos-colegiada";
import { enlacePublicoAccion } from "./quirofano/acta-colegiada";
import { agregarPersonasAccion } from "./quirofano/personas-colegiada";
import { prehashEnPiso, prehashPropio } from "./privilegiado/pimienta";
import { sellarCodigo } from "./privilegiado/sello-codigo";

const ID = "3f0e8b6a-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
const SERVICIO = "1a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const UNIDAD = "3a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const RED = { message: "sin respuesta", code: "" };
const PIN = "739164";
type Respuesta = { data: unknown; error: unknown };
type Sesion = "sin_sesion" | "anonima" | "cuenta";

/** Cliente falso. `cuentas`: el servicio de cuentas no contesta; `base`: lo que diga cada función. */
function clienteDe(sesion: Sesion | "cuentas", base: Record<string, Respuesta> | "falla" = {}) {
  const rpc = vi.fn(async (nombre: string): Promise<Respuesta> =>
    base === "falla" ? { data: null, error: RED } : (base[nombre] ?? { data: null, error: null }),
  );
  const signOut = vi.fn(async () => ({ error: null }));
  const claims = { sub: ID, session_id: ID, is_anonymous: sesion === "anonima" };
  const cliente = {
    auth: {
      getClaims: async () =>
        sesion === "cuentas"
          ? { data: null, error: { message: "fetch failed", status: undefined } }
          : { data: sesion === "sin_sesion" ? null : { claims }, error: null },
      signInWithPassword: async () => ({ data: { user: { id: ID } }, error: null }),
      signOut,
    },
    schema: () => ({ rpc }),
    rpc,
    signOut,
  };
  mock.cliente = cliente;
  return cliente;
}
const como = (c: unknown) => c as ClienteSupabase;
const hechas = (c: ReturnType<typeof clienteDe>) => c.rpc.mock.calls.map(([n]) => n);

const LECTURAS = [
  "sesion_con_zona",
  "jefe_con_zona",
  "es_moderador",
  "contexto_acceso",
  "fn_estado_sesion",
  "fn_estado_cuenta",
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("ACCESO_PIMIENTA", randomBytes(32).toString("base64"));
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.unstubAllEnvs());

const respuesta = {} as never;
/** Acción, de quién es la sesión y lo que contesta cuando de verdad no hay sesión. */
const casos: [string, "anonima" | "cuenta", () => Promise<unknown>, RegExp][] = [
  ["crear el PIN", "anonima", () => definirPin(PIN), /desde tu propio teléfono/],
  ["olvidé mi PIN", "anonima", () => olvideConPasskey(PIN), /desde tu propio teléfono/],
  ["cambiar el PIN", "anonima", () => cambiarPinConActual(PIN, "820473"), /Vuelve a entrar/],
  [
    "huella: registrar en el equipo",
    "anonima",
    () => passkeys.opcionesRegistroDispositivo(),
    /Abre tu enlace/,
  ],
  [
    "huella: registrar en la cuenta",
    "cuenta",
    () => passkeys.opcionesRegistroCuenta(),
    /correo y contraseña/,
  ],
  [
    "colegiada: alta en bloque",
    "cuenta",
    () => agregarALaColegiada(["Ana Ruiz"], "colegiada_medico", null),
    /sesión de moderador terminó/,
  ],
  [
    "colegiada: código de alta",
    "cuenta",
    () => nuevoCodigoAltaColegiada(ID),
    /sesión de moderador terminó/,
  ],
  [
    "colegiada: código de PIN",
    "cuenta",
    () => darCodigoPinColegiada(ID),
    /sesión de moderador terminó/,
  ],
  [
    "colegiada: agregar personas",
    "cuenta",
    () => agregarPersonasAccion([{ nombre: "Ana Ruiz", cargo: null, servicioHospitalId: ID }]),
    /Solo el moderador de la colegiada/,
  ],
  [
    "colegiada: enlace público",
    "cuenta",
    () => enlacePublicoAccion(ID, "crear"),
    /Solo el moderador de la colegiada/,
  ],
  ["mandar un código", "cuenta", () => mandarCodigoAlta(ID, false), /Tu sesión terminó/],
  ["entregar los que faltan", "cuenta", () => entregarCodigosFaltantes(false), /Tu sesión terminó/],
];

describe.each(casos)("%s", (_, sesion, accion, terminada) => {
  it.each(["cuentas", "base"] as const)(
    "no se pudo leer (%s): lo dice y no hace nada",
    async (f) => {
      const c = f === "cuentas" ? clienteDe("cuentas") : clienteDe(sesion, "falla");
      expect(await accion()).toEqual(NO_SE_PUDO_COMPROBAR);
      for (const n of hechas(c)) expect(LECTURAS).toContain(n);
      expect(mock.guardarReto).not.toHaveBeenCalled();
    },
  );

  it("sin sesión de verdad: lo de antes", async () => {
    const c = clienteDe("sin_sesion");
    expect(await accion()).toMatchObject({ ok: false, error: expect.stringMatching(terminada) });
    for (const n of hechas(c)) expect(LECTURAS).toContain(n);
  });
});

describe("desbloquear con PIN", () => {
  it.each([
    ["en su teléfono", () => desbloquearConPin(PIN)],
    ["en la computadora del piso", () => desbloquearPiso(ID, PIN)],
  ])("%s: sin poder leer la sesión no se manda ningún PIN a la base", async (_, accion) => {
    for (const c of [() => clienteDe("cuentas"), () => clienteDe("anonima", "falla")]) {
      const cliente = c();
      expect(await accion()).toEqual({ resultado: "error", mensaje: TEXTO_SIN_COMPROBAR });
      for (const n of hechas(cliente)) expect(n).toBe("fn_estado_sesion");
    }
  });

  it("el prehash distingue los dos casos", async () => {
    const falla = como(clienteDe("anonima", "falla"));
    expect(await prehashPropio(falla, PIN)).toBe(SIN_COMPROBAR);
    expect(await prehashEnPiso(falla, ID, PIN)).toBe(SIN_COMPROBAR);
    const nadie = como(clienteDe("sin_sesion"));
    expect(await prehashPropio(nadie, PIN)).toBeNull();
    expect(await prehashEnPiso(nadie, ID, PIN)).toBeNull();
  });
});

describe("huella o cara: confirmar", () => {
  const acciones: [string, () => Promise<unknown>][] = [
    ["registro del equipo", () => passkeys.verificarRegistroDispositivo("r", respuesta)],
    ["opciones para desbloquear", () => passkeys.opcionesDesbloqueo()],
    ["desbloqueo", () => passkeys.verificarDesbloqueo("r", respuesta)],
    ["opciones de olvido", () => passkeys.opcionesOlvido()],
    ["olvido", () => passkeys.verificarOlvido("r", respuesta)],
    ["registro de la cuenta", () => passkeys.verificarRegistroCuenta("r", respuesta)],
    ["opciones de la cuenta", () => passkeys.opcionesVerificacionCuenta()],
    ["cuenta", () => passkeys.verificarCuenta("r", respuesta)],
  ];
  it.each(acciones)("%s: no gasta el intento si no se pudo leer quién es", async (_, accion) => {
    clienteDe("cuentas");
    expect(await accion()).toEqual(NO_SE_PUDO_COMPROBAR);
    expect(mock.consumirReto).not.toHaveBeenCalled();
    clienteDe("sin_sesion");
    const r = await accion();
    expect(r).toMatchObject({ ok: false });
    expect(r).not.toEqual(NO_SE_PUDO_COMPROBAR);
  });

  it("otra huella: con PIN sigue sin poder; si no se pudo leer con qué confirmó, se dice", async () => {
    const cuenta = {
      data: [{ personal_id: ID, nombre: "Jefa", tiene_passkey: true, verificada: true }],
      error: null,
    };
    clienteDe("cuenta", {
      fn_estado_cuenta: cuenta,
      fn_verificada_con: { data: null, error: RED },
    });
    expect(await passkeys.opcionesRegistroCuenta()).toEqual(NO_SE_PUDO_COMPROBAR);
    clienteDe("cuenta", {
      fn_estado_cuenta: cuenta,
      fn_verificada_con: { data: "pin", error: null },
    });
    expect(await passkeys.opcionesRegistroCuenta()).toMatchObject({
      error: expect.stringMatching(/primero confirma/),
    });
  });
});

describe("el sello de un código", () => {
  const sellar = (servicioId: string | null) =>
    sellarCodigo({
      personaId: ID,
      codigo: "7304",
      tipo: "alta",
      venceEn: new Date(Date.now() + 60_000).toISOString(),
      servicioId,
      unidadId: UNIDAD,
    });
  const jefe = {
    data: [
      {
        jefe: {
          id: ID,
          nombre_completo: "Jefa",
          servicio_id: SERVICIO,
          unidad_id: UNIDAD,
          tipo: "jefe",
        },
        zona_horaria: "America/Mexico_City",
      },
    ],
    error: null,
  };

  it("no se pudo leer la sesión: ni se abre ni se manda", async () => {
    clienteDe("cuenta", "falla");
    const sello = sellar(SERVICIO);
    expect(await verCodigoEnviado(sello)).toEqual(NO_SE_PUDO_COMPROBAR);
    expect(await reintentarPorTelegram([sello])).toEqual(NO_SE_PUDO_COMPROBAR);
    expect(await mensajesParaCompartir([sello, sello])).toEqual([
      NO_SE_PUDO_COMPROBAR,
      NO_SE_PUDO_COMPROBAR,
    ]);
  });

  it("no se pudo leer si aún administra a la persona: tampoco se abre", async () => {
    clienteDe("cuenta", { jefe_con_zona: jefe, telefono_de: { data: null, error: RED } });
    expect(await verCodigoEnviado(sellar(SERVICIO))).toEqual(NO_SE_PUDO_COMPROBAR);
  });

  it("no se pudo leer si modera: solo lo del moderador queda sin comprobar", async () => {
    clienteDe("cuenta", { jefe_con_zona: jefe, contexto_acceso: { data: null, error: RED } });
    expect(await verCodigoEnviado(sellar(null))).toEqual(NO_SE_PUDO_COMPROBAR);
    expect(await verCodigoEnviado(sellar(SERVICIO))).toMatchObject({ ok: true, codigo: "7304" });
  });

  it("de verdad no puede: lo de antes", async () => {
    const vencido = { ok: false, error: "Ese código ya venció o tu sesión terminó." };
    clienteDe("sin_sesion");
    expect(await verCodigoEnviado(sellar(SERVICIO))).toEqual(vencido);
    clienteDe("cuenta", {
      jefe_con_zona: jefe,
      telefono_de: { data: null, error: { code: "42501" } },
    });
    expect(await verCodigoEnviado(sellar(SERVICIO))).toEqual(vencido);
  });
});

describe("la cuenta del jefe", () => {
  const datos = () => {
    const f = new FormData();
    f.set("correo", "jefa@ejemplo.test");
    f.set("contrasena", "de-prueba");
    return f;
  };

  it("entrar: si no se pudo leer su cuenta, no entra y no culpa a la contraseña", async () => {
    const c = clienteDe("cuenta", { fn_estado_cuenta: { data: null, error: RED } });
    expect(await entrarComoJefe({ error: null }, datos())).toEqual({
      error: TEXTO_SIN_COMPROBAR,
      correo: "jefa@ejemplo.test",
    });
    expect(c.signOut).toHaveBeenCalled();
  });

  it("entrar: una cuenta que no es de jefe sigue con el error de siempre", async () => {
    const c = clienteDe("cuenta");
    expect(await entrarComoJefe({ error: null }, datos())).toMatchObject({
      error: "El correo o la contraseña no son correctos.",
    });
    expect(c.signOut).toHaveBeenCalled();
  });

  it("cuenta del suplente o de otro moderador", async () => {
    clienteDe("cuenta", "falla");
    expect(await crearInstalacionSuplente(ID)).toEqual(NO_SE_PUDO_COMPROBAR);
    expect(await enlaceDeCuentaModerador(ID)).toEqual(NO_SE_PUDO_COMPROBAR);
    clienteDe("cuenta", { fn_puede_instalar_cuenta: { data: false, error: null } });
    expect(await crearInstalacionSuplente(ID)).toMatchObject({
      error: expect.stringMatching(/^Solo el jefe titular/),
    });
    expect(await enlaceDeCuentaModerador(ID)).toMatchObject({
      error: expect.stringMatching(/^Solo el moderador/),
    });
  });
});

describe("lecturas de Acceso", () => {
  it("lanzan si no se pudo leer; sin sesión, null o false", async () => {
    const falla = como(clienteDe("cuentas"));
    await expect(identidadLeida(falla)).rejects.toThrow();
    await expect(esModerador(falla)).rejects.toThrow();
    const nadie = como(clienteDe("sin_sesion"));
    expect(await identidadLeida(nadie)).toBeNull();
    expect(await esModerador(nadie)).toBe(false);
  });

  it.each([
    [401, true],
    [403, true],
    [408, false],
    [429, false],
    [503, false],
  ])("rechazo %i del servicio de cuentas: ¿sin sesión? %s", async (status, sinSesion) => {
    const c = como({
      auth: { getClaims: async () => ({ data: null, error: { message: "x", status } }) },
    });
    if (sinSesion) expect(await identidadLeida(c)).toBeNull();
    else await expect(identidadLeida(c)).rejects.toThrow();
  });

  it("lo que solo prepara el siguiente paso: null, sin tronar", async () => {
    const falla = como(clienteDe("cuenta", "falla"));
    expect(await sesionAnterior(falla)).toBeNull();
    expect(await pasoPendiente(falla)).toBeNull();
  });

  it("los códigos del moderador: sin poder comprobar, nunca un código", async () => {
    expect(await comprobarCodigosParaModerador(como(clienteDe("cuentas")), "alta")).toBe(
      SIN_COMPROBAR,
    );
  });
});
