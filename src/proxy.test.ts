import { readdirSync } from "node:fs";
import { unstable_doesMiddlewareMatch as pasaPorElProxy } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CABECERA_ZONA, type EstadoCuenta, type EstadoDispositivo } from "@/lib/datos/sesion";

// El proxy con la base de mentira: lo que dirían app.fn_estado_sesion, app.jefe() y
// app.fn_estado_cuenta. Aquí solo se prueba a dónde manda a cada quien (proveedor, 0819).
const base = vi.hoisted(() => ({
  dispositivo: null as EstadoDispositivo | null,
  jefe: null as { id: string; zonaHoraria?: string } | null,
  /** El jefe confirma su PIN justo al leer su cuenta. */
  confirmaAlLeer: null as { id: string } | null,
  cuenta: null as EstadoCuenta | null,
  /** Quién se eligió en un equipo sin PIN (app.sesion). */
  elegido: null as string | null,
  /** Qué lectura falla (null: ninguna). */
  falla: null as "dispositivo" | "jefe" | "cuenta" | null,
  /** Cada lectura del estado del dispositivo: ¿contó como uso? */
  marcas: [] as boolean[],
  /** Usos registrados en la ventana del segundo factor de una cuenta. */
  usosDeCuenta: 0,
}));

vi.mock("@/lib/datos/sesion", async (original) => ({
  ...(await original<typeof import("@/lib/datos/sesion")>()),
  estadoDispositivo: async (_: unknown, { marcar = false }: { marcar?: boolean } = {}) => {
    base.marcas.push(marcar);
    if (base.falla === "dispositivo") throw new Error("sin respuesta");
    return base.dispositivo;
  },
  sesionVigente: async () => ({ personal_declarado_id: base.elegido }),
  jefeVigente: async () => {
    if (base.falla === "jefe") throw new Error("sin respuesta");
    return base.jefe;
  },
  estadoCuenta: async () => {
    if (base.falla === "cuenta") throw new Error("sin respuesta");
    if (base.confirmaAlLeer) base.jefe = base.confirmaAlLeer;
    return base.cuenta;
  },
  usoSegundoFactor: async () => {
    base.usosDeCuenta += 1;
    return null;
  },
}));
vi.mock("@/lib/datos/cookies", () => ({
  clienteConCookies: () => ({
    auth: { getClaims: async () => ({ data: null }) },
    schema: () => ({ rpc: async () => ({ data: null, error: true }) }),
  }),
}));
vi.mock("@/lib/servidor/primer-arranque-disponible", () => ({
  primerArranqueDisponible: async () => false,
  recuperacionJefeDisponible: async () => false,
}));

const { config, proxy } = await import("./proxy");
const { COOKIE_PERSONA, SIN_NOMBRE } = await import("@/lib/navegacion/pestana");
/** Sin ninguna sesión: la dirección lo dice para que se vuelva a cargar lo que ya enseñó algo. */
const SIN_SESION = "/sin-acceso?sin-sesion=1";

function proveedor(cambios: Partial<EstadoDispositivo> = {}): EstadoDispositivo {
  return {
    estado: "vigente",
    ambito: "proveedor",
    compartida: false,
    nombreFijo: true,
    personaId: "p",
    personaNombre: "Pedro Proveedor",
    tienePasskey: false,
    tienePin: true,
    bloqueoMin: 15,
    porPersona: true,
    recordado: true,
    tienePin6: true,
    zonaHoraria: "America/Tijuana",
    ...cambios,
  };
}

async function abrir(ruta: string) {
  const r = await proxy(
    new NextRequest(`http://localhost:3100${ruta}`, {
      headers: { accept: "text/html", host: "localhost:3100" },
    }),
  );
  const destino = r.headers.get("location");
  return destino ? new URL(destino).pathname + new URL(destino).search : null;
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:1");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "clave-de-prueba");
  base.dispositivo = null;
  base.jefe = null;
  base.confirmaAlLeer = null;
  base.cuenta = null;
  base.elegido = null;
  base.falla = null;
  base.marcas = [];
  base.usosDeCuenta = 0;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("proxy: sesión de proveedor (0819)", () => {
  it("se queda en /proveedor, /mi-acceso, /bienvenida y /desbloquear", async () => {
    base.dispositivo = proveedor();
    for (const ruta of ["/proveedor", "/mi-acceso", "/bienvenida", "/desbloquear"])
      expect(await abrir(ruta)).toBeNull();
  });

  it("cualquier otra pantalla (Piso, la colegiada, la jefatura, el tema) lo manda a /proveedor", async () => {
    base.dispositivo = proveedor();
    for (const ruta of ["/hoy", "/censo", "/colegiada", "/tema", "/inicio", "/mas"])
      expect(await abrir(ruta)).toBe("/proveedor");
  });

  it("sin PIN de 6, a /bienvenida; bloqueado, a /desbloquear", async () => {
    base.dispositivo = proveedor({ tienePin6: false });
    expect(await abrir("/proveedor")).toBe("/bienvenida");
    base.dispositivo = proveedor({ estado: "bloqueada" });
    expect(await abrir("/mi-acceso")).toBe("/desbloquear?siguiente=%2Fproveedor");
  });

  it("la entrada del hospital en su teléfono lo regresa a /proveedor", async () => {
    base.dispositivo = proveedor();
    expect(await abrir("/entrada")).toBe("/proveedor");
  });
});

describe("proxy: la zona de la unidad sigue a la pantalla", () => {
  const zonaDe = async (ruta: string, cabeceras: Record<string, string> = {}, method = "GET") => {
    const r = await proxy(
      new NextRequest(`http://localhost:3100${ruta}`, {
        method,
        headers: { accept: "text/html", host: "localhost:3100", ...cabeceras },
      }),
    );
    // Así entrega Next al servidor las cabeceras que cambió el proxy.
    const cambiadas = r.headers.get("x-middleware-override-headers")?.split(",") ?? [];
    return cambiadas.includes(CABECERA_ZONA)
      ? r.headers.get(`x-middleware-request-${CABECERA_ZONA}`)
      : null;
  };

  it("personal, colegiada y proveedor: la de su equipo, también en una acción", async () => {
    for (const [ambito, ruta] of [
      ["personal", "/hoy"],
      ["colegiada", "/colegiada"],
      ["proveedor", "/proveedor"],
    ]) {
      base.dispositivo = proveedor({ ambito });
      expect(await zonaDe(ruta)).toBe("America/Tijuana");
      expect(await zonaDe(ruta, { "next-action": "x" }, "POST")).toBe("America/Tijuana");
    }
  });

  it("jefe con su cuenta y moderador: la de su cuenta", async () => {
    base.jefe = { id: "j", zonaHoraria: "America/Cancun" };
    for (const ruta of ["/jefatura", "/censo", "/colegiada"])
      expect(await zonaDe(ruta)).toBe("America/Cancun");
    base.jefe = null;
    base.cuenta = {
      personaId: "m",
      grupo: "moderador",
      requiereSegundoFactor: false,
      verificada: true,
      zonaHoraria: "America/Hermosillo",
    } as unknown as EstadoCuenta;
    expect(await zonaDe("/colegiada")).toBe("America/Hermosillo");
  });

  it("la que mande el navegador no cuenta", async () => {
    const suya = { [CABECERA_ZONA]: "America/Cancun" };
    base.dispositivo = proveedor();
    expect(await zonaDe("/proveedor", suya)).toBe("America/Tijuana");
    base.dispositivo = null;
    expect(await zonaDe("/entrar", suya)).toBeNull();
  });

  it("toda pantalla con sesión pasa por el proxy, también si su dirección lleva un punto", () => {
    const pantallas = readdirSync("src/app/(personal)", { withFileTypes: true })
      .filter((x) => x.isDirectory() && !x.name.startsWith("_"))
      .map((x) => `/${x.name}`);
    expect(pantallas).toContain("/pendientes");
    for (const pantalla of pantallas)
      for (const url of [pantalla, `${pantalla}/a.b`])
        expect(pasaPorElProxy({ config, url }), url).toBe(true);
    for (const url of ["/sw.js", "/iconos/a.png", "/_next/static/a.js", "/api/salud", "/e/a"])
      expect(pasaPorElProxy({ config, url }), url).toBe(false);
  });

  it("toda pantalla del personal lleva la zona", async () => {
    base.dispositivo = proveedor({ ambito: "personal" });
    for (const ruta of ["/hoy", "/censo", "/pendientes", "/quirofano", "/mas", "/censo/a.b"])
      expect(await zonaDe(ruta), ruta).toBe("America/Tijuana");
  });
});

describe("proxy: nadie más entra a /proveedor (0819)", () => {
  it("el residente va a su pantalla; la colegiada, a la suya", async () => {
    base.dispositivo = proveedor({ ambito: "personal" });
    expect(await abrir("/proveedor")).toBe("/hoy");
    base.dispositivo = proveedor({ ambito: "colegiada" });
    expect(await abrir("/proveedor")).toBe("/colegiada");
  });

  it("el jefe va a la jefatura; el moderador sin jefatura, a la colegiada; sin sesión, fuera", async () => {
    base.jefe = { id: "j" };
    expect(await abrir("/proveedor")).toBe("/jefatura");
    base.jefe = null;
    base.cuenta = {
      personaId: "m",
      grupo: "moderador",
      requiereSegundoFactor: false,
      verificada: true,
    } as unknown as EstadoCuenta;
    expect(await abrir("/proveedor")).toBe("/colegiada");
    base.cuenta = null;
    expect(await abrir("/proveedor")).toBe(SIN_SESION);
  });
});

describe("proxy: «Más» y Quirófano (Q0B, decisión del jefe 11 dic)", () => {
  it("el personal (médico de base, residente) abre «Más» y Quirófano con su sesión normal", async () => {
    base.dispositivo = proveedor({ ambito: "personal" });
    for (const ruta of ["/mas", "/quirofano"]) expect(await abrir(ruta)).toBeNull();
  });

  it("la colegiada y el proveedor no abren «Más» ni Quirófano: cada quien va a su pantalla", async () => {
    base.dispositivo = proveedor({ ambito: "colegiada" });
    for (const ruta of ["/mas", "/quirofano"]) expect(await abrir(ruta)).toBe("/colegiada");
    base.dispositivo = proveedor();
    for (const ruta of ["/mas", "/quirofano"]) expect(await abrir(ruta)).toBe("/proveedor");
  });
});

/** Las clases de petición que llegan al proxy, con las cabeceras que mandan Next y el navegador. */
const PETICIONES = {
  documento: { headers: { accept: "text/html,application/xhtml+xml" } },
  precargaDelNavegador: {
    headers: { accept: "text/html", "sec-purpose": "prefetch;prerender" },
  },
  precargaDeNext: { headers: { accept: "*/*", rsc: "1", "next-router-prefetch": "1" } },
  rsc: { headers: { accept: "*/*", rsc: "1" } },
  accion: { method: "POST", headers: { accept: "text/x-component", "next-action": "abc" } },
} as const;
type Clase = keyof typeof PETICIONES;

function pedir(ruta: string, clase: Clase = "documento") {
  const p = PETICIONES[clase];
  return proxy(
    new NextRequest(`http://localhost:3100${ruta}`, {
      method: "method" in p ? p.method : "GET",
      headers: { ...p.headers, host: "localhost:3100", cookie: "sb-prueba-auth-token=x" },
    }),
  );
}

const cuentaDe = (grupo: string) =>
  ({
    personaId: "c",
    grupo,
    titular: grupo === "jefe",
    requiereSegundoFactor: false,
    verificada: true,
  }) as unknown as EstadoCuenta;

describe("proxy: solo el uso real de la persona cuenta como actividad", () => {
  const SESIONES = [
    ["teléfono personal", { ambito: "personal" }, "/hoy"],
    ["computadora del piso", { ambito: "personal", compartida: true, nombreFijo: false }, "/hoy"],
    ["colegiada", { ambito: "colegiada" }, "/colegiada"],
    ["proveedor", { ambito: "proveedor" }, "/proveedor"],
  ] as const;

  for (const [nombre, cambios, ruta] of SESIONES) {
    it(`${nombre}: abrir una pantalla cuenta; precargas, RSC y acciones no`, async () => {
      base.dispositivo = proveedor(cambios);
      const cuenta: Record<string, boolean[]> = {};
      for (const clase of Object.keys(PETICIONES) as Clase[]) {
        base.marcas = [];
        await pedir(ruta, clase);
        cuenta[clase] = base.marcas;
      }
      expect(cuenta).toEqual({
        documento: [true],
        precargaDelNavegador: [false],
        precargaDeNext: [false],
        rsc: [false],
        accion: [false],
      });
    });

    it(`${nombre}: las pantallas de acceso, la portada y las públicas no cuentan`, async () => {
      base.dispositivo = proveedor(cambios);
      for (const r of [
        "/desbloquear",
        "/desbloquear?siguiente=%2Fhoy",
        "/proteger",
        "/bienvenida",
        "/",
        "/entrada",
        "/h/abc",
        "/r/abc",
        "/registro",
        "/sin-acceso",
      ])
        for (const clase of Object.keys(PETICIONES) as Clase[]) await pedir(r, clase);
      expect(base.marcas).not.toContain(true);
    });
  }

  it("bloqueada: se queda en /desbloquear, sin redirección de regreso", async () => {
    base.dispositivo = proveedor({ ambito: "personal", estado: "bloqueada" });
    expect(await abrir("/hoy")).toBe("/desbloquear?siguiente=%2Fhoy");
    expect(await abrir("/desbloquear?siguiente=%2Fhoy")).toBeNull();
  });

  it("jefe y moderador: su ventana del segundo factor, solo al abrir una pantalla", async () => {
    base.jefe = { id: "j" };
    for (const clase of Object.keys(PETICIONES) as Clase[]) await pedir("/jefatura", clase);
    expect(base.usosDeCuenta).toBe(1);
    for (const clase of Object.keys(PETICIONES) as Clase[]) await pedir("/hoy", clase);
    expect(base.usosDeCuenta).toBe(2);
    base.jefe = null;
    base.cuenta = cuentaDe("moderador");
    for (const clase of Object.keys(PETICIONES) as Clase[]) await pedir("/colegiada", clase);
    expect(base.usosDeCuenta).toBe(3);
  });
});

describe("proxy: «no hay sesión» no es «no pude leerla»", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  async function esperarSinComprobar(ruta: string, clase: Clase = "documento") {
    const r = await pedir(ruta, clase);
    const cuerpo = await r.text();
    expect(r.status, `${clase} ${ruta}`).toBe(503);
    // No deja pasar, no redirige a ninguna pantalla y no toca cookies.
    expect(r.headers.get("x-middleware-next")).toBeNull();
    expect(r.headers.get("x-middleware-rewrite")).toBeNull();
    expect(r.headers.get("location")).toBeNull();
    expect(r.headers.get("set-cookie")).toBeNull();
    expect(r.headers.get("cache-control")).toContain("no-store");
    expect(r.headers.get("referrer-policy")).toBe("no-referrer");
    if (clase === "documento") {
      expect(r.headers.get("content-type")).toBe("text/html; charset=utf-8");
      expect(cuerpo).toContain("No pudimos comprobar tu acceso");
      expect(cuerpo).toContain('<a href="">Reintentar</a>');
      // El único enlace es a la misma dirección: no nombra pantallas de nadie.
      expect(cuerpo.match(/(?:href|src|action)=/g)).toHaveLength(1);
    } else {
      // Exacto: con otro tipo, React cambia el mensaje por uno genérico en inglés.
      expect(r.headers.get("content-type")).toBe("text/plain");
      expect(cuerpo).toBe("No pudimos comprobar tu acceso. Vuelve a intentarlo.");
    }
  }

  const PANTALLAS = [
    "/hoy",
    "/censo",
    "/quirofano",
    "/configuracion",
    "/colegiada",
    "/colegiada/mi-acceso",
    "/colegiada/tablero",
    "/proveedor",
    "/mi-acceso",
    "/desbloquear",
    "/proteger",
    "/bienvenida",
  ];

  it("dispositivo (personal, piso, colegiada, proveedor): 503 en toda pantalla y clase", async () => {
    base.falla = "dispositivo";
    for (const ruta of PANTALLAS)
      for (const clase of Object.keys(PETICIONES) as Clase[])
        await esperarSinComprobar(ruta, clase === "precargaDelNavegador" ? "documento" : clase);
    await esperarSinComprobar("/");
  });

  it("cuentas (jefe, suplente, moderador): 503, falle la jefatura o la cuenta", async () => {
    for (const falla of ["jefe", "cuenta"] as const) {
      base.falla = falla;
      for (const ruta of ["/", "/jefatura", "/hoy", "/colegiada", "/proveedor"])
        await esperarSinComprobar(ruta);
      for (const ruta of ["/jefatura", "/jefatura/accesos"]) {
        await esperarSinComprobar(ruta, "accion");
        await esperarSinComprobar(ruta, "rsc");
      }
    }
  });

  it("confinamiento: tras la falla, la colegiada y el proveedor siguen en su pantalla", async () => {
    for (const [ambito, suya] of [
      ["colegiada", "/colegiada"],
      ["proveedor", "/proveedor"],
    ] as const) {
      const ajena = ambito === "colegiada" ? "/proveedor" : "/colegiada";
      base.dispositivo = proveedor({ ambito });
      base.falla = "dispositivo";
      for (const ruta of ["/hoy", "/censo", "/quirofano", ajena, suya])
        await esperarSinComprobar(ruta);
      // «Reintentar» (la misma dirección) y «Ir al inicio» (la portada): a la suya, nunca a otra.
      base.falla = null;
      for (const ruta of ["/hoy", "/censo", "/quirofano", ajena, "/"])
        expect(await abrir(ruta)).toBe(suya);
      expect(await abrir(suya)).toBeNull();
    }
  });

  it("sin sesión de verdad, como siempre: a /sin-acceso o a la entrada del jefe", async () => {
    expect(await abrir("/hoy")).toBe(SIN_SESION);
    expect(await abrir("/desbloquear")).toBe(SIN_SESION);
    expect(await abrir("/jefatura")).toBe("/entrar?siguiente=%2Fjefatura&sin-sesion=1");
    expect((await pedir("/hoy", "accion")).headers.get("x-middleware-next")).toBe("1");
  });

  it("las públicas no piden identidad: abren aunque no se pueda leer", async () => {
    for (const falla of ["dispositivo", "jefe", "cuenta"] as const) {
      base.falla = falla;
      for (const ruta of ["/entrada", "/h/abc", "/r/abc", "/registro", "/entrar", "/sin-acceso"]) {
        const r = await pedir(ruta);
        expect(r.status, ruta).toBe(200);
        expect(r.headers.get("x-middleware-next")).toBe("1");
      }
    }
  });
});

describe("proxy: de quién es la pestaña", () => {
  /** Lo que la respuesta anota, o undefined si no toca la cookie. */
  async function anota(ruta: string, cabeceras: Record<string, string> = {}, traia?: string) {
    const r = await proxy(
      new NextRequest(`http://localhost:3100${ruta}`, {
        headers: {
          accept: "text/html",
          host: "localhost:3100",
          ...(traia ? { cookie: `${COOKIE_PERSONA}=${traia}` } : {}),
          ...cabeceras,
        },
      }),
    );
    return r.cookies.get(COOKIE_PERSONA)?.value;
  }
  const residente = (cambios: Partial<EstadoDispositivo> = {}) =>
    proveedor({ ambito: "personal", personaId: "ana", ...cambios });

  it("cada persona la suya, sin decir su id, también bloqueada o con su cuenta", async () => {
    base.dispositivo = residente();
    const ana = await anota("/hoy");
    expect(ana).toMatch(/^[\w-]{22}$/);
    expect(await anota("/censo")).toBe(ana);
    base.dispositivo = residente({ estado: "bloqueada" });
    expect(await anota("/desbloquear")).toBe(ana);
    base.dispositivo = residente({ personaId: "beto" });
    expect(await anota("/hoy")).not.toBe(ana);
    base.dispositivo = null;
    base.jefe = { id: "ana" };
    expect(await anota("/jefatura")).toBe(ana);
    expect(await anota("/hoy")).toBe(ana);
  });

  it("el jefe que confirma su PIN mientras se le lee sigue siendo él", async () => {
    base.jefe = { id: "ana" };
    const ana = await anota("/hoy");
    for (const cabeceras of [{}, { rsc: "1" }] as Record<string, string>[]) {
      base.jefe = null;
      base.cuenta = { ...cuentaDe("jefe"), titular: true };
      base.confirmaAlLeer = { id: "ana" };
      expect(await anota("/hoy", cabeceras, "otra")).toBe(ana);
      base.jefe = null;
      expect(await abrir("/hoy")).toBeNull();
    }
  });

  it("al navegar sin recargar, solo si cambió; una precarga nunca la toca", async () => {
    base.dispositivo = residente();
    const ana = (await anota("/hoy"))!;
    expect(await anota("/hoy", { rsc: "1" }, ana)).toBeUndefined();
    expect(await anota("/hoy", { rsc: "1" }, "otra")).toBe(ana);
    expect(await anota("/hoy", { rsc: "1", "next-router-prefetch": "1" }, "otra")).toBeUndefined();
  });

  it("la computadora del piso no pisa lo que anotó el PIN", async () => {
    base.dispositivo = residente({ compartida: true, nombreFijo: false, personaId: null });
    expect(await anota("/hoy", {}, "ana")).toBeUndefined();
    expect(await anota("/hoy")).toBe(SIN_NOMBRE);
    base.dispositivo = residente({ nombreFijo: false, personaId: null });
    expect(await anota("/hoy", {}, "ana")).toBe(SIN_NOMBRE);
  });

  it("donde se elige el nombre sin PIN, es de quien se eligió", async () => {
    base.dispositivo = residente();
    base.elegido = "beto";
    const ana = (await anota("/hoy"))!;
    base.dispositivo = residente({ nombreFijo: false, personaId: null });
    const beto = await anota("/hoy", { rsc: "1" }, ana);
    expect(beto).toMatch(/^[\w-]{22}$/);
    expect(beto).not.toBe(ana);
    expect(await anota("/hoy", { rsc: "1" }, beto!)).toBeUndefined();
    base.elegido = "ana";
    expect(await anota("/hoy", { rsc: "1" }, beto!)).not.toBe(beto);
  });

  it("la computadora del piso: bloqueada no es de nadie; abierta sin respuesta, de quien puso el PIN", async () => {
    base.dispositivo = residente({ compartida: true, nombreFijo: false, personaId: null });
    expect(await anota("/hoy", {}, "por-saberse.ana")).toBe("ana");
    expect(await anota("/hoy", { rsc: "1" }, "por-saberse.ana")).toBe("ana");
    expect(await anota("/hoy", {}, "por-saberse")).toBe(SIN_NOMBRE);
    base.dispositivo = { ...base.dispositivo, estado: "bloqueada" };
    expect(await anota("/desbloquear", {}, "por-saberse.ana")).toBeUndefined();
    expect(await anota("/desbloquear")).toBeUndefined();
  });

  it("al terminar la sesión deja de haber alguien; no con una precarga ni en una entrada pública", async () => {
    for (const ruta of ["/", "/hoy", "/jefatura", "/proveedor", "/desbloquear"]) {
      expect(await anota(ruta, {}, "ana"), ruta).toBe("");
      expect(await anota(ruta, { "next-router-prefetch": "1" }, "ana"), ruta).toBeUndefined();
      expect(await anota(ruta), ruta).toBeUndefined();
    }
    for (const ruta of ["/sin-acceso?sin-sesion=1", "/entrar"])
      expect(await anota(ruta, {}, "ana"), ruta).toBeUndefined();
    base.dispositivo = residente({ estado: "bloqueada" });
    expect(await anota("/", {}, "ana")).toBeUndefined();
  });

  it("solo quien no trae sesión llega a la entrada con el aviso", async () => {
    expect(await abrir("/jefatura")).toMatch(/sin-sesion=1$/);
    base.dispositivo = residente({ estado: "cerrada" });
    expect(await abrir("/hoy")).toBe(SIN_SESION);
    base.dispositivo = residente({ estado: "bloqueada" });
    expect(await abrir("/hoy")).toBe("/desbloquear?siguiente=%2Fhoy");
  });
});
