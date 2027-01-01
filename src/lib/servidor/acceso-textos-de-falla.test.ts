import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Los textos de error de Acceso: si la app no pudo leer algo (base, red o servicio de cuentas), lo
 * dice en vez de culpar a la persona; si de verdad no se puede, conserva el texto de siempre. En los
 * dos casos se sigue sin entrar. Clientes falsos: cada falla se provoca aquí.
 */

type Respuesta = { data: unknown; error: unknown };
type Base = Record<string, Respuesta | ((n: number) => Respuesta)>;

const mock = vi.hoisted(() => ({
  cliente: {} as unknown,
  privilegiado: {} as unknown,
  cookies: new Map<string, string>(),
  /** Lo que se hace después de contestar (`after`). */
  despues: [] as (() => Promise<void>)[],
}));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (f: () => Promise<void>) => void mock.despues.push(f),
}));
vi.mock("next/cache", () => ({ refresh: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "192.0.2.7" }),
  cookies: async () => ({
    get: (n: string) => (mock.cookies.has(n) ? { value: mock.cookies.get(n) } : undefined),
    set: (n: string, v: string) => void mock.cookies.set(n, v),
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (d: string) => {
    throw new Error(`redirect ${d}`);
  },
}));
vi.mock("@/lib/datos/servidor", () => ({ clienteServidor: async () => mock.cliente }));
vi.mock("@/lib/datos/cookies", () => ({ clienteConCookies: () => mock.cliente }));
vi.mock("@/lib/servidor/equipo", () => ({ huellaEquipo: async () => "\\x00" }));
vi.mock("@/lib/servidor/privilegiado/cliente", () => ({
  claveSecreta: () => "clave-de-prueba",
  clientePrivilegiado: () => mock.privilegiado,
}));

import { GET as abrirEnlace } from "@/app/(publico)/e/[token]/route";
import { SIN_LEER, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { pantallaDeRegistro, recibirEnlaceDeRegistro } from "./enlace-registro";
import { entregarCodigosFaltantes, mandarCodigoAlta, reintentarPorTelegram } from "./envio-codigos";
import { hospitalDeEsteEquipo, recibirDireccionDelHospital } from "./hospital";
import { consultarInstalacion } from "./instalacion";
import { entrarComoJefe, instalarCuentaJefatura } from "./jefatura";
import { recordarEsteEquipo } from "./mi-acceso";
import { opcionesRegistroDispositivo } from "./passkeys";
import { leerPinCuentaConMotivo } from "./pin-cuenta-lectura";
import { definirPinJefe, desbloquearPinJefe, entrarConPinJefe, quitarPinJefe } from "./pin-jefe";
import { instalarPrimerArranque } from "./primer-arranque";
import { sellarCodigo } from "./privilegiado/sello-codigo";
import { guardarNuevaContrasena } from "./recuperacion";
import { recuperarAccesoJefe } from "./recuperacion-jefe";

const ID = "3f0e8b6a-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
const TOKEN = "a".repeat(43);
const CODIGO = "codigo-de-prueba-para-instalar-0001";
const CLAVE = "clave-larga-de-prueba";
const RED: Respuesta = { data: null, error: { message: "fetch failed", code: "" } };
const PROHIBIDO: Respuesta = { data: null, error: { message: "No", code: "42501" } };
const da = (data: unknown): Respuesta => ({ data, error: null });
/** Lo que contestan `sesion_con_zona` y `jefe_con_zona`: la fila de siempre y la zona, en un solo renglón. */
const conZona = (cual: "sesion" | "jefe", fila: object) =>
  da([{ [cual]: fila, zona_horaria: "America/Tijuana" }]);

function rpcDe(base: Base) {
  const veces: Record<string, number> = {};
  return vi.fn(async (nombre: string): Promise<Respuesta> => {
    veces[nombre] = (veces[nombre] ?? 0) + 1;
    const r = base[nombre];
    if (typeof r === "function") return r(veces[nombre]);
    if (r) return r;
    return da(["registrar_intento", "freno_por_ip"].includes(nombre) ? true : null);
  });
}
/** La base con la clave de servicio. */
function base(b: Base = {}, admin: Record<string, unknown> = {}) {
  const rpc = rpcDe(b);
  mock.privilegiado = { schema: () => ({ rpc }), auth: { admin } };
  return { rpc, hechas: () => rpc.mock.calls.map(([n]) => n) };
}
/** Una tabla leída con filtros: contesta lo que se le puso, o nada. */
function tablaDe(respuesta: Base[string] | undefined) {
  const r = typeof respuesta === "function" ? respuesta(1) : (respuesta ?? da([]));
  const consulta: Record<string, unknown> = {
    then: (listo: (r: Respuesta) => unknown) => Promise.resolve(r).then(listo),
  };
  for (const paso of ["select", "eq", "is", "in"]) consulta[paso] = () => consulta;
  return consulta;
}
/** El navegador: su sesión (`claims`; un Error: el servicio de cuentas no contesta) y su base. */
function navegador(b: Base = {}, auth: Record<string, unknown> = {}, claims: unknown = null) {
  const rpc = rpcDe(b);
  const signOut = vi.fn(async () => ({ error: null }));
  mock.cliente = {
    auth: {
      getClaims: async () =>
        claims instanceof Error
          ? { data: null, error: { message: "fetch failed" } }
          : { data: claims ? { claims } : null, error: null },
      signOut,
      ...auth,
    },
    schema: () => ({ rpc }),
    from: (tabla: string) => tablaDe(b[tabla]),
  };
  return { rpc, signOut, hechas: () => rpc.mock.calls.map(([n]) => n) };
}
function forma(datos: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(datos)) f.set(k, v);
  return f;
}
const motivoDe = (r: Response) => r.headers.get("location");

beforeEach(() => {
  vi.clearAllMocks();
  mock.cookies.clear();
  mock.despues.length = 0;
  vi.stubEnv("ACCESO_PIMIENTA", randomBytes(32).toString("base64"));
  vi.stubEnv("INSTALACION_CODIGO", CODIGO);
  vi.stubEnv("RECUPERACION_CODIGO", CODIGO);
  vi.stubEnv("RECUPERACION_POR_CORREO", "1");
  vi.stubEnv("TELEGRAM_GATEWAY_TOKEN", "");
  vi.stubEnv("CONFIAR_X_FORWARDED_FOR", "1");
  vi.stubEnv("VERCEL_ENV", "");
  vi.stubEnv("VERCEL", "");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  navegador();
  base();
});
afterEach(() => vi.unstubAllEnvs());

describe("freno de intentos: «demasiados» solo si de verdad están llenos", () => {
  const casos: [string, () => Promise<{ error: string | null }>][] = [
    [
      "entrar",
      () => entrarComoJefe({ error: null }, forma({ correo: "a@ejemplo.test", contrasena: CLAVE })),
    ],
    [
      "instalar la cuenta",
      () =>
        instalarCuentaJefatura(
          { error: null },
          forma({ token: TOKEN, contrasena: CLAVE, otra_vez: CLAVE }),
        ),
    ],
    ["primer arranque", () => instalarPrimerArranque({ error: null }, forma({}))],
    ["recuperar", () => recuperarAccesoJefe({ error: null }, forma({}))],
  ];
  it.each(casos)("%s", async (_, accion) => {
    const entrar = vi.fn();
    navegador({}, { signInWithPassword: entrar });
    const falla = base({ registrar_intento: RED });
    expect((await accion()).error).toBe(TEXTO_SIN_COMPROBAR);
    expect(new Set(falla.hechas())).toEqual(new Set(["registrar_intento"]));
    const lleno = base({ registrar_intento: da(false) });
    expect((await accion()).error).toMatch(/^Demasiados intentos\. Espera unos minutos/);
    expect(new Set(lleno.hechas())).toEqual(new Set(["registrar_intento"]));
    expect(entrar).not.toHaveBeenCalled();
  });

  it("uno lleno y el otro sin leer: lleno", async () => {
    base({ registrar_intento: (n) => (n === 1 ? RED : da(false)) });
    expect((await instalarPrimerArranque({ error: null }, forma({}))).error).toMatch(/^Demasiados/);
  });
});

describe("entrar con correo y contraseña", () => {
  const entrar = async (error: Record<string, unknown>) => {
    const c = navegador(
      {},
      { signInWithPassword: async () => ({ data: { user: null, session: null }, error }) },
    );
    const r = await entrarComoJefe(
      { error: null },
      forma({ correo: "a@ejemplo.test", contrasena: CLAVE }),
    );
    expect(c.signOut).not.toHaveBeenCalled();
    return r;
  };
  it.each([undefined, 0, 401, 408, 500, 503])("sin respuesta (%s): lo dice", async (status) => {
    expect(await entrar({ message: "x", status })).toEqual({
      error: TEXTO_SIN_COMPROBAR,
      correo: "a@ejemplo.test",
    });
  });
  it("429: que espere", async () => {
    expect((await entrar({ message: "x", status: 429 })).error).toBe(
      "Demasiados intentos. Espera unos minutos y vuelve a probar.",
    );
  });
  it("cualquier otro rechazo: el mismo texto, exista o no la cuenta y esté como esté", async () => {
    const textos = await Promise.all(
      [
        { status: 400, code: "invalid_credentials" },
        { status: 400, code: "email_not_confirmed" },
        { status: 403, code: "user_banned" },
        { status: 422, code: "validation_failed" },
      ].map(async (e) => (await entrar({ message: e.code, ...e })).error),
    );
    expect(new Set(textos)).toEqual(new Set(["El correo o la contraseña no son correctos."]));
  });
});

describe("enlace de instalación", () => {
  const SIN = "No pudimos revisar tu enlace. Vuelve a intentarlo.";
  const instalar = () =>
    instalarCuentaJefatura(
      { error: null },
      forma({ token: TOKEN, correo: "a@ejemplo.test", contrasena: CLAVE, otra_vez: CLAVE }),
    );

  it("no se pudo leer: ni en la pantalla ni al enviar se dice que ya no sirve", async () => {
    base({ instalacion_vigente: RED });
    expect(await consultarInstalacion(TOKEN)).toBe(SIN_LEER);
    expect((await instalar()).error).toBe(SIN);
  });
  it("de verdad ya no sirve: lo de siempre", async () => {
    base({ instalacion_vigente: da([]) });
    expect(await consultarInstalacion(TOKEN)).toBeNull();
    expect((await instalar()).error).toBe("Este enlace ya no sirve. Pide uno nuevo.");
  });

  const vigente = da([{ nombre: "Ana Ruiz", restablecer: false }]);
  const conSegunda = (segunda: Respuesta) =>
    base(
      {
        // 1: la acción; 2: instalarCuenta; 3: tras perderse la respuesta.
        instalacion_vigente: (n) => (n < 3 ? vigente : segunda),
        consumir_instalacion_cuenta: RED,
      },
      {
        createUser: async () => ({ data: { user: { id: ID } }, error: null }),
        deleteUser: async () => ({ error: null }),
      },
    );
  it("se perdió la respuesta y tampoco se pudo volver a leer: no se afirma nada", async () => {
    conSegunda(RED);
    expect((await instalar()).error).toBe(
      "No sabemos si se terminó. Abre otra vez tu enlace; si ya no sirve, pide uno nuevo.",
    );
  });
  it("se perdió la respuesta y sí se gastó: lo de siempre", async () => {
    conSegunda(da([]));
    expect((await instalar()).error).toBe(
      "No se pudo terminar y el enlace ya se usó. Pide a tu jefe uno nuevo.",
    );
  });
});

describe("registrar la huella de este equipo", () => {
  const abrir = (manejador: Respuesta) => {
    navegador(
      { fn_estado_sesion: da([{ estado: "vigente", nombre_fijo: true, personal_id: ID }]) },
      {},
      { sub: ID, session_id: ID, is_anonymous: true },
    );
    base({ passkeys_de: da([]), manejador_webauthn: manejador });
    return opcionesRegistroDispositivo();
  };
  it("no se pudo leer / de verdad está bloqueado", async () => {
    expect(await abrir(RED)).toMatchObject({ ok: false, error: TEXTO_SIN_COMPROBAR });
    expect(await abrir(PROHIBIDO)).toEqual({
      ok: false,
      error: "Desbloquea el dispositivo primero.",
    });
  });
});

describe("abrir un enlace personal (/e/…)", () => {
  const abrir = () =>
    abrirEnlace(
      {
        headers: new Headers({ "user-agent": "Mozilla/5.0 Safari/604.1" }),
        cookies: { getAll: () => [] },
      } as never,
      { params: Promise.resolve({ token: TOKEN }) } as never,
    );
  const admin = {
    getUserById: async () => ({ data: { user: { is_anonymous: true } }, error: null }),
    deleteUser: vi.fn(async () => ({ error: null })),
  };
  const anonima = { signInAnonymously: async () => ({ data: { user: { id: ID } }, error: null }) };
  const FALLA = "/sin-acceso?motivo=sin_leer";
  const NO_SIRVE: Respuesta = { data: null, error: { message: "x", code: "28000" } };

  it("la base no contesta: lo mismo, exista o no el enlace, y sin dejar ninguna sesión", async () => {
    navegador({}, anonima);
    const respuestas: Response[] = [];
    base({ registrar_intento: RED }, admin);
    respuestas.push(await abrir());
    base({ canjear_enlace: RED }, admin);
    respuestas.push(await abrir());
    base({ canjear_enlace: NO_SIRVE, enlace_apagado: RED }, admin);
    respuestas.push(await abrir());
    for (const r of respuestas) {
      expect(r.status).toBe(303);
      expect(motivoDe(r)).toBe(FALLA);
      expect(r.headers.get("set-cookie")).toBeNull();
    }
    expect(admin.deleteUser).toHaveBeenCalledTimes(1);
  });
  const nueva = { id: ID, ambito: "personal", nombre_fijo: true, compartida: false };
  it("se perdió la respuesta: si el enlace quedó usado, entra; si no se sabe, no invita a repetir sin más", async () => {
    const claims = { sub: ID, session_id: ID, is_anonymous: true };
    base({ canjear_enlace: RED }, admin);
    navegador({ sesion_con_zona: conZona("sesion", nueva) }, anonima, claims);
    expect(motivoDe(await abrir())).not.toContain("/sin-acceso");
    navegador({ sesion_con_zona: RED }, anonima, claims);
    expect(motivoDe(await abrir())).toBe("/sin-acceso?motivo=sin_saber");
    // La que contesta es otra (la de antes): este enlace no se usó.
    navegador({ sesion_con_zona: conZona("sesion", { ...nueva, id: "otra" }) }, anonima, claims);
    expect(motivoDe(await abrir())).toBe(FALLA);
  });
  it("si no se puede cerrar la sesión anterior, entra: el enlace ya se usó", async () => {
    const antes = { ...nueva, id: "00000000-0000-4000-8000-0000000000aa" };
    navegador({ sesion_con_zona: conZona("sesion", antes) }, anonima, {
      sub: antes.id,
      session_id: antes.id,
      is_anonymous: true,
    });
    const b = base({ canjear_enlace: da(nueva), revocar_sesion: RED }, admin);
    expect(motivoDe(await abrir())).not.toContain("/sin-acceso");
    expect(b.hechas().filter((n) => n === "revocar_sesion")).toHaveLength(2);
    // Y queda registrado cuál siguió abierta, sin el enlace.
    const dicho = vi.mocked(console.error).mock.calls.flat().join(" ");
    expect(dicho).toContain(`sigue abierta (${antes.id})`);
    expect(dicho).not.toContain(TOKEN);
  });
  it("si no se sabe si se terminó, la sesión que quedó se cierra; si nunca se hizo, se borra su usuario", async () => {
    vi.useFakeTimers();
    const claims = { sub: ID, session_id: ID, is_anonymous: true };
    const tras = async (
      cerrar: Respuesta | ((n: number) => Respuesta),
      borrar = admin.deleteUser,
    ) => {
      base({ canjear_enlace: RED }, { ...admin, deleteUser: borrar });
      const n = navegador(
        { sesion_con_zona: RED, fn_cerrar_mi_dispositivo: cerrar },
        anonima,
        claims,
      );
      expect(motivoDe(await abrir())).toBe("/sin-acceso?motivo=sin_saber");
      const [f] = mock.despues.splice(0);
      const hecho = f();
      await vi.runAllTimersAsync();
      await hecho;
      return n.hechas().filter((x) => x === "fn_cerrar_mi_dispositivo").length;
    };
    const ligada = vi.fn(async () => ({ error: { message: "ligada" } }) as never);
    // La base no contesta y luego sí: la cierra. Mientras, su usuario no se puede borrar.
    expect(await tras((n) => (n < 3 ? RED : da(true)), ligada)).toBe(3);
    admin.deleteUser.mockClear();
    expect(await tras(da(true))).toBe(1);
    expect(admin.deleteUser).not.toHaveBeenCalled();
    expect(await tras(PROHIBIDO)).toBe(1);
    expect(admin.deleteUser).toHaveBeenCalledWith(ID);
    vi.mocked(console.error).mockClear();
    expect(await tras(RED, ligada)).toBe(3);
    expect(vi.mocked(console.error).mock.calls.flat().join(" ")).toContain(
      `puede seguir abierta (${ID})`,
    );
    vi.useRealTimers();
  });
  it("de verdad no sirve, o demasiados intentos: la página de siempre", async () => {
    navegador({}, anonima);
    base({ canjear_enlace: NO_SIRVE, enlace_apagado: da([]) }, admin);
    expect(motivoDe(await abrir())).toBe("/sin-acceso");
    base({ registrar_intento: da(false) }, admin);
    expect(motivoDe(await abrir())).toBe("/sin-acceso");
  });
});

describe("la dirección del hospital", () => {
  it.each(["freno_por_ip", "hospital_de_codigo"])(
    "falla %s: lo dice y no recuerda nada",
    async (f) => {
      base({ [f]: RED });
      const r = await recibirDireccionDelHospital("hgz-prueba");
      expect(motivoDe(r)).toBe("/entrada?motivo=sin_leer");
      expect(r.headers.get("set-cookie")).toBeNull();
    },
  );
  it("si es la que ya recuerda, decide la pantalla al volver a leerla", async () => {
    mock.cookies.set("gd_hospital", "hgz-prueba");
    base({ hospital_de_codigo: RED });
    expect(motivoDe(await recibirDireccionDelHospital("hgz-prueba"))).toBe("/entrada");
    expect(await hospitalDeEsteEquipo()).toBe(SIN_LEER);
  });
  it("no existe, mal escrita o freno lleno: igual que siempre, sin motivo", async () => {
    for (const [codigo, b] of [
      ["hgz-prueba", { hospital_de_codigo: da(null) }],
      ["hgz-prueba", { freno_por_ip: da(false) }],
      ["¿?", { hospital_de_codigo: RED }],
    ] as [string, Base][]) {
      base(b);
      expect(motivoDe(await recibirDireccionDelHospital(codigo))).toBe("/entrada");
    }
    expect(await hospitalDeEsteEquipo()).toBeNull();
    mock.cookies.set("gd_hospital", "hgz-prueba");
    base({ hospital_de_codigo: da(null) });
    expect(await hospitalDeEsteEquipo()).toBeNull();
  });
});

describe("el enlace de registro", () => {
  const CODIGO_R = "abcd-efgh-jkmn";
  it.each(["freno_por_ip", "invitacion_de_codigo", "estado_de_mi_solicitud"])(
    "falla %s: lo dice y no recuerda nada",
    async (f) => {
      base({ [f]: RED });
      const r = await recibirEnlaceDeRegistro(CODIGO_R);
      expect(motivoDe(r)).toBe("/registro?motivo=sin_leer");
      expect(r.headers.get("set-cookie")).toBeNull();
    },
  );
  it("no existe o freno lleno: igual que siempre", async () => {
    for (const b of [{}, { freno_por_ip: da(false) }] as Base[]) {
      base(b);
      expect(motivoDe(await recibirEnlaceDeRegistro(CODIGO_R))).toBe("/registro");
    }
  });
  it("la pantalla: sin poder leer no es «no recibe»", async () => {
    mock.cookies.set("gd_registro", CODIGO_R);
    base({ invitacion_de_codigo: RED });
    expect(await pantallaDeRegistro()).toBe(SIN_LEER);
    expect(motivoDe(await recibirEnlaceDeRegistro(CODIGO_R))).toBe("/registro");
    base();
    expect(await pantallaDeRegistro()).toEqual({
      invitacion: null,
      solicitud: null,
      servicios: [],
    });
  });
});

describe("PIN de la cuenta del jefe", () => {
  const acciones: [string, () => Promise<unknown>, string][] = [
    ["entrar", () => entrarConPinJefe("7391"), "Entra con tu correo y contraseña."],
    ["definir", () => definirPinJefe("7391"), "Primero confirma con tu teléfono, huella o cara."],
    ["quitar", () => quitarPinJefe(), "Primero confirma con tu teléfono, huella o cara."],
    ["desbloquear", () => desbloquearPinJefe(), "Primero confirma con tu teléfono, huella o cara."],
  ];
  it.each(acciones)("%s: sin poder leer la sesión / sin sesión de verdad", async (_, f, hoy) => {
    navegador({}, {}, new Error("red"));
    const falla = base();
    expect(await f()).toMatchObject({ ok: false, error: TEXTO_SIN_COMPROBAR });
    navegador();
    const nadie = base();
    expect(await f()).toEqual({ ok: false, error: hoy });
    // El freno no cambia: se cuenta lo mismo en los dos casos y ningún PIN llega a la base.
    expect(falla.hechas()).toEqual(nadie.hechas());
    expect(falla.hechas().filter((n) => n.startsWith("pin_"))).toEqual([]);
  });
  it("la pantalla del PIN: «fallo», no «entraste sin contraseña»", async () => {
    navegador({}, {}, new Error("red"));
    expect(await leerPinCuentaConMotivo()).toEqual({ motivo: "fallo" });
    navegador();
    expect(await leerPinCuentaConMotivo()).toEqual({ motivo: "sin_contrasena" });
  });
  it("con el freno lleno o sin poder contarlo, sigue igual", async () => {
    for (const r of [da(false), RED]) {
      base({ registrar_intento: r });
      expect(await entrarConPinJefe("7391")).toEqual({
        ok: false,
        error: "Demasiados intentos. Entra con tu teléfono.",
      });
    }
  });
});

describe("contraseña nueva por correo", () => {
  const guardar = async (error: Record<string, unknown>) => {
    navegador({}, { updateUser: async () => ({ data: { user: null }, error }) });
    return (
      await guardarNuevaContrasena({ error: null }, forma({ contrasena: CLAVE, otra_vez: CLAVE }))
    ).error;
  };
  it.each([
    [{ status: 0 }, "No se pudo guardar. Vuelve a intentarlo."],
    [{ status: 503 }, "No se pudo guardar. Vuelve a intentarlo."],
    [{ status: 429 }, "No se pudo guardar. Vuelve a intentarlo."],
    [{ status: 422, code: "weak_password" }, "Esa contraseña no se puede usar. Elige otra."],
    [{ status: 422, code: "same_password" }, "Esa contraseña no se puede usar. Elige otra."],
    [
      { status: 400, name: "AuthSessionMissingError" },
      "El enlace del correo ya no sirve. Pide otro.",
    ],
    [{ status: 403, code: "session_not_found" }, "El enlace del correo ya no sirve. Pide otro."],
  ])("%o", async (error, texto) => {
    expect(await guardar({ message: "x", ...error })).toBe(texto);
  });
});

describe("recuperar el acceso del jefe", () => {
  const recuperar = async (b: Base, updateUserById: () => Promise<unknown>) => {
    base({ recuperacion_disponible: da(true), ...b }, { updateUserById });
    return (
      await recuperarAccesoJefe(
        { error: null },
        forma({ codigo: CODIGO, correo: "a@ejemplo.test", contrasena: CLAVE, otra_vez: CLAVE }),
      )
    ).error;
  };
  const cambio = vi.fn(async () => ({ data: {}, error: { message: "x", status: 503 } }));
  it("se pierde la respuesta: solo invita a repetir si el código todavía sirve", async () => {
    const tras = (despues: Respuesta) =>
      recuperar(
        {
          recuperacion_disponible: (n) => (n === 1 ? da(true) : despues),
          recuperar_jefe: RED,
        },
        cambio,
      );
    expect(await tras(da(true))).toBe(TEXTO_SIN_COMPROBAR);
    expect(await tras(da(false))).toBe("No se pudo terminar y el código ya se usó. Pide otro.");
    expect(await tras(RED)).toBe("No sabemos si se terminó. Si el código ya no sirve, pide otro.");
  });
  it("la base no contesta / rechaza (código o correo: el mismo texto)", async () => {
    expect(await recuperar({ recuperar_jefe: RED }, cambio)).toBe(TEXTO_SIN_COMPROBAR);
    expect(await recuperar({ recuperar_jefe: PROHIBIDO }, cambio)).toBe(
      "No se pudo recuperar el acceso. Revisa el código y los datos.",
    );
    expect(cambio).not.toHaveBeenCalled();
  });
  it("falla después de gastar el código: lo dice", async () => {
    const texto = "No se pudo terminar y el código ya se usó. Pide otro.";
    expect(await recuperar({ recuperar_jefe: da(ID) }, cambio)).toBe(texto);
    const lanza = () => Promise.reject(new Error("red"));
    expect(await recuperar({ recuperar_jefe: da(ID) }, lanza)).toBe(texto);
  });
});

describe("primer arranque", () => {
  const instalar = async (
    codigo: string,
    error: unknown,
    enBase?: { code: string; borrar: () => Promise<unknown> },
  ) => {
    base(
      {
        hay_cuenta_ligada: da(false),
        primer_arranque: { data: null, error: { code: enBase?.code ?? "", message: "x" } },
      },
      {
        createUser: async () => ({ data: { user: enBase ? { id: ID } : null }, error }),
        deleteUser: enBase?.borrar ?? (async () => ({ error: null })),
      },
    );
    return (
      await instalarPrimerArranque(
        { error: null },
        forma({
          codigo,
          unidad: "Hospital de Prueba",
          servicio: "Servicio de Prueba",
          jefe: "Jefa de Prueba",
          correo: "a@ejemplo.test",
          contrasena: CLAVE,
          otra_vez: CLAVE,
        }),
      )
    ).error;
  };
  // Si no quedó instalado, la cuenta no existe y no entra.
  beforeEach(() => {
    navegador(
      {},
      { signInWithPassword: async () => ({ data: {}, error: { status: 400, message: "x" } }) },
    );
  });
  const REVISA = "No se pudo instalar. Revisa el código y los datos, y vuelve a intentarlo.";
  it("si el servicio de cuentas falló, no culpa a los datos", async () => {
    const texto = "No se pudo instalar. Vuelve a intentarlo.";
    for (const status of [0, 401, 403, 503])
      expect(await instalar(CODIGO, { message: "x", status })).toBe(texto);
    expect(await instalar(CODIGO, { message: "x", status: 429 })).toBe(
      "Demasiados intentos. Espera unos minutos.",
    );
  });
  it("si rechazó los datos: revisarlos, sin decir si el correo ya existe", async () => {
    for (const code of ["email_exists", "weak_password", "validation_failed"])
      expect(await instalar(CODIGO, { message: "x", status: 422, code })).toBe(REVISA);
  });
  it("lo mismo con la base; la cuenta recién creada se borra", async () => {
    const conBase = async (code: string) => {
      const borrar = vi.fn(async () => ({ error: null }));
      const texto = await instalar(CODIGO, null, { code, borrar });
      expect(borrar).toHaveBeenCalledTimes(1);
      return texto;
    };
    expect(await conBase("22023")).toBe(REVISA);
    expect(await conBase("57014")).toBe("No se pudo instalar. Vuelve a intentarlo.");
  });
  it("se perdió la respuesta: si ya quedó instalado, entra; si no se sabe, lo dice y no deja sesión", async () => {
    const conCuenta = async (estado: Respuesta, entra = true) => {
      const { signOut } = navegador(
        { fn_estado_cuenta: estado },
        {
          signInWithPassword: async () => ({
            data: {},
            error: entra ? null : { status: 400, message: "x" },
          }),
        },
        { sub: ID, session_id: ID },
      );
      const borrar = async () => ({ error: { message: "ligada" } });
      const texto = await instalar(CODIGO, null, { code: "", borrar }).catch(
        (e: Error) => e.message,
      );
      return { texto, salio: signOut.mock.calls.length };
    };
    const jefe = da([{ personal_id: ID, titular: true, grupo: "jefe" }]);
    expect((await conCuenta(jefe)).texto).toMatch(/^redirect \//);
    const texto = "No se pudo instalar. Vuelve a intentarlo.";
    expect(await conCuenta(jefe, false)).toEqual({ texto, salio: 0 });
    expect(await conCuenta(RED)).toEqual({ texto, salio: 1 });
    expect(await conCuenta(da([]))).toEqual({ texto, salio: 1 });
  });
  it("con el código equivocado: lo de siempre", async () => {
    expect(await instalar("otro", null)).toBe(
      "No se pudo instalar. Revisa el código y los datos, y vuelve a intentarlo.",
    );
  });
});

describe("recordar este equipo", () => {
  it("falla / sin sesión de verdad", async () => {
    navegador({ fn_recordar_este_equipo: RED });
    expect(await recordarEsteEquipo()).toEqual({
      ok: false,
      error: "No se pudo recordar este equipo. Vuelve a intentarlo.",
    });
    navegador({ fn_recordar_este_equipo: PROHIBIDO });
    expect(await recordarEsteEquipo()).toEqual({
      ok: false,
      error: "Vuelve a entrar en tu teléfono y repite el cambio.",
    });
  });
});

describe("el teléfono al mandar un código", () => {
  const jefe = conZona("jefe", {
    id: ID,
    nombre_completo: "Jefa de Prueba",
    servicio_id: ID,
    unidad_id: ID,
    tipo: "jefe",
  });
  const vence = new Date(Date.now() + 86_400_000).toISOString();
  const con = (telefono: Base[string]) =>
    navegador(
      {
        jefe_con_zona: jefe,
        fn_nuevo_codigo_alta: da(vence),
        accesos_del_servicio: da([{ personal_id: ID, nombre: "Ana Ruiz", estado: "falta_pin" }]),
        telefono_de: telefono,
      },
      {},
      { sub: ID, session_id: ID, is_anonymous: false },
    );

  it.each([
    ["no se pudo leer", RED, "telefono_sin_leer"],
    ["no tiene", da(null), "sin_telefono"],
  ])("%s", async (_, telefono, estado) => {
    con(telefono);
    expect(await mandarCodigoAlta(ID)).toMatchObject({
      ok: true,
      envio: { estado, telefonoTapado: null, codigo: expect.any(String) },
    });
    for (const porTelegram of [true, false])
      expect(await entregarCodigosFaltantes(porTelegram)).toMatchObject({
        ok: true,
        personas: [{ envio: estado, telefonoTapado: null }],
      });
  });

  it("al suplente de fuera que hoy no puede tener código se le salta; los demás reciben el suyo", async () => {
    const otro = (n: number) => ID.replace(/b$/, String(n));
    const dia = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    const lista = (suplencias: Respuesta) =>
      navegador(
        {
          jefe_con_zona: jefe,
          zona_horaria_sesion: da("America/Tijuana"),
          fn_nuevo_codigo_alta: da(vence),
          accesos_del_servicio: da(
            [1, 2, 3, 4].map((n) => ({
              personal_id: otro(n),
              nombre: `Persona ${n}`,
              estado: "falta_pin",
            })),
          ),
          medicos_base: da([1, 2, 3].map((n) => ({ personal_id: otro(n) }))),
          ausentismos: suplencias,
          telefono_de: da(null),
        },
        {},
        { sub: ID, session_id: ID, is_anonymous: false },
      );
    // 1: ya terminó; 2: empieza en un mes; 3: suple hoy; 4: es del servicio.
    lista(
      da([
        { suplente_id: otro(1), desde: dia(-20), hasta: dia(-10) },
        { suplente_id: otro(2), desde: dia(30), hasta: dia(40) },
        { suplente_id: otro(3), desde: dia(-3), hasta: dia(3) },
      ]),
    );
    const r = await entregarCodigosFaltantes(false);
    expect(r).toMatchObject({
      ok: true,
      error: null,
      personas: [{ personaId: otro(3) }, { personaId: otro(4) }],
    });
    // Sin poder leer a quién suplen, se dice: no se adivina.
    lista(RED);
    expect(await entregarCodigosFaltantes(false)).toMatchObject({ ok: false });
  });

  it("al reintentar: sin leer se dice; leído, vuelve con su teléfono tapado", async () => {
    const sello = sellarCodigo({
      personaId: ID,
      codigo: "7304",
      tipo: "alta",
      venceEn: vence,
      servicioId: ID,
      unidadId: ID,
    });
    // La primera lectura comprueba que aún administra a la persona; la segunda trae el teléfono.
    con((n) => (n === 1 ? da(null) : RED));
    expect(await reintentarPorTelegram([sello])).toEqual([
      { personaId: ID, estado: "telefono_sin_leer", telefonoTapado: null },
    ]);
    con(da("9995550177"));
    expect(await reintentarPorTelegram([sello])).toEqual([
      { personaId: ID, estado: "no_configurado", telefonoTapado: "···· 0177" },
    ]);
  });
});
