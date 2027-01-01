import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cabecerasDeDispositivo,
  CABECERAS_SIN_RASTRO,
  destinoDePortada,
  destinoTrasCanje,
  destinoTrasEntrar,
  esRutaJefatura,
  esRutaPersonal,
  ipDeCabeceras,
  respuestaSinCanje,
  tokenConFormaValida,
} from "./canje";

describe("tokenConFormaValida", () => {
  it("acepta 43 caracteres base64url", () => {
    expect(tokenConFormaValida("a".repeat(40) + "-_9")).toBe(true);
  });
  it("rechaza longitudes distintas, relleno y caracteres fuera de base64url", () => {
    expect(tokenConFormaValida("a".repeat(42))).toBe(false);
    expect(tokenConFormaValida("a".repeat(44))).toBe(false);
    expect(tokenConFormaValida("a".repeat(42) + "=")).toBe(false);
    expect(tokenConFormaValida("a".repeat(42) + "+")).toBe(false);
    expect(tokenConFormaValida("a".repeat(42) + "/")).toBe(false);
    expect(tokenConFormaValida("")).toBe(false);
  });
});

describe("esRutaPersonal", () => {
  it("protege las rutas del grupo y sus subrutas", () => {
    expect(esRutaPersonal("/inicio")).toBe(true);
    expect(esRutaPersonal("/inicio/algo")).toBe(true);
    expect(esRutaPersonal("/elige-nombre")).toBe(true);
  });
  it("protege las pantallas del piso (Hoy en el piso y Censo, con sus embudos)", () => {
    expect(esRutaPersonal("/hoy")).toBe(true);
    expect(esRutaPersonal("/censo")).toBe(true);
    expect(esRutaPersonal("/censo/ingresar")).toBe(true);
    expect(esRutaPersonal("/censo/00000000-0000-0000-0000-000000000001/protocolo")).toBe(true);
    expect(esRutaPersonal("/pendientes")).toBe(true);
    expect(esRutaPersonal("/censos")).toBe(false);
  });
  it("no confunde prefijos ni rutas públicas", () => {
    expect(esRutaPersonal("/iniciouno")).toBe(false);
    expect(esRutaPersonal("/")).toBe(false);
    expect(esRutaPersonal("/sin-acceso")).toBe(false);
    expect(esRutaPersonal("/e/abc")).toBe(false);
  });
});

describe("esRutaJefatura", () => {
  it("protege /jefatura y sus subrutas sin confundir prefijos", () => {
    expect(esRutaJefatura("/jefatura")).toBe(true);
    expect(esRutaJefatura("/jefatura/plantilla/alta")).toBe(true);
    expect(esRutaJefatura("/jefaturas")).toBe(false);
    expect(esRutaJefatura("/entrar")).toBe(false);
    expect(esRutaPersonal("/jefatura")).toBe(false);
  });
});

describe("destinoTrasEntrar", () => {
  it("solo regresa a pantallas de la jefatura", () => {
    expect(destinoTrasEntrar("/jefatura/plantilla")).toBe("/jefatura/plantilla");
    expect(destinoTrasEntrar("/jefatura/rol?x=1")).toBe("/jefatura/rol?x=1");
    expect(destinoTrasEntrar(null)).toBe("/jefatura");
    expect(destinoTrasEntrar("/inicio")).toBe("/jefatura");
    expect(destinoTrasEntrar("https://otro.ejemplo/jefatura")).toBe("/jefatura");
    expect(destinoTrasEntrar("//otro.ejemplo/jefatura")).toBe("/jefatura");
    expect(destinoTrasEntrar("/\\otro.ejemplo/censo")).toBe("/jefatura");
  });
  it("regresa a las pantallas del piso que usa el jefe (0603)", () => {
    expect(destinoTrasEntrar("/censo?vista=mis")).toBe("/censo?vista=mis");
    expect(destinoTrasEntrar("/hoy")).toBe("/hoy");
    expect(destinoTrasEntrar("/pendientes")).toBe("/pendientes");
    expect(destinoTrasEntrar("/censorio")).toBe("/jefatura");
    expect(destinoTrasEntrar("/mi-acceso")).toBe("/jefatura");
  });
});

describe("ipDeCabeceras", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("en Vercel toma la primera IP de x-vercel-forwarded-for", () => {
    vi.stubEnv("VERCEL", "1");
    expect(
      ipDeCabeceras(
        new Headers({
          "x-vercel-forwarded-for": "203.0.113.7, 10.0.0.1",
          "x-forwarded-for": "1.2.3.4",
        }),
      ),
    ).toBe("203.0.113.7");
  });
  it("nunca confía en x-forwarded-for ni x-real-ip por sí solos", () => {
    vi.stubEnv("VERCEL", "");
    expect(ipDeCabeceras(new Headers({ "x-forwarded-for": "2001:db8::1" }))).toBeNull();
    expect(ipDeCabeceras(new Headers({ "x-real-ip": "198.51.100.2" }))).toBeNull();
  });
  it("devuelve null con basura o sin cabeceras", () => {
    vi.stubEnv("VERCEL", "1");
    expect(ipDeCabeceras(new Headers({ "x-vercel-forwarded-for": "no-es-ip" }))).toBeNull();
    expect(ipDeCabeceras(new Headers())).toBeNull();
  });
});

describe("destinoTrasCanje", () => {
  it("pide el nombre en ámbitos personales sin declarar", () => {
    expect(destinoTrasCanje("personal", null)).toBe("/elige-nombre");
    expect(destinoTrasCanje("quirofano", null)).toBe("/elige-nombre");
  });
  it("con nombre: el personal entra a Hoy en el piso; quirófano, a su saludo", () => {
    expect(destinoTrasCanje("personal", "00000000-0000-0000-0000-000000000001")).toBe("/hoy");
    expect(destinoTrasCanje("quirofano", "00000000-0000-0000-0000-000000000001")).toBe("/inicio");
  });
  it("kiosko y pantalla van a su marcador, nunca a inicio", () => {
    expect(destinoTrasCanje("kiosko", null)).toBe("/dispositivo");
    expect(destinoTrasCanje("pantalla", "00000000-0000-0000-0000-000000000001")).toBe(
      "/dispositivo",
    );
    expect(esRutaPersonal("/dispositivo")).toBe(true);
  });
});

describe("cabecerasDeDispositivo", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("arma navegador e IP desde user-agent y la IP de la plataforma", () => {
    vi.stubEnv("VERCEL", "1");
    const h = new Headers({
      "user-agent": "Mozilla/5.0 Prueba",
      "x-vercel-forwarded-for": "203.0.113.9, 10.0.0.1",
    });
    expect(cabecerasDeDispositivo(h)).toEqual({
      "x-dispositivo-navegador": "Mozilla/5.0 Prueba",
      "x-dispositivo-ip": "203.0.113.9",
    });
  });
  it("ignora x-dispositivo-* que traiga la petición", () => {
    const h = new Headers({ "x-dispositivo-navegador": "falso", "x-dispositivo-ip": "192.0.2.66" });
    expect(cabecerasDeDispositivo(h)).toEqual({});
  });
  it("quita caracteres fuera de ASCII imprimible y recorta a 512", () => {
    const h = { get: (n: string) => (n === "user-agent" ? `Aé\u0007B${"x".repeat(600)}` : null) };
    const nav = cabecerasDeDispositivo(h)["x-dispositivo-navegador"];
    expect(nav.startsWith("ABx")).toBe(true);
    expect(nav).toHaveLength(512);
  });
});

describe("CABECERAS_SIN_RASTRO", () => {
  it("impide Referer y caché", () => {
    expect(CABECERAS_SIN_RASTRO["Referrer-Policy"]).toBe("no-referrer");
    expect(CABECERAS_SIN_RASTRO["Cache-Control"]).toContain("no-store");
  });
});

describe("destinoDePortada (punto 36: la app instalada abre en la portada)", () => {
  const persona = "00000000-0000-0000-0000-000000000001";
  it("sin sesión, a entrar", () => {
    expect(destinoDePortada({ jefe: false, pasoCuenta: null, dispositivo: null })).toBe("/entrar");
    expect(
      destinoDePortada({
        jefe: false,
        pasoCuenta: null,
        dispositivo: { estado: "cerrada", ambito: "personal", personaId: persona },
      }),
    ).toBe("/entrar");
  });
  it("sin sesión en un equipo que ya abrió la dirección de su hospital, a su entrada", () => {
    expect(
      destinoDePortada({
        jefe: false,
        pasoCuenta: null,
        dispositivo: null,
        hospitalRecordado: true,
      }),
    ).toBe("/entrada");
  });
  it("el jefe a su tablero; con el segundo factor pendiente, a ese paso", () => {
    expect(destinoDePortada({ jefe: true, pasoCuenta: null, dispositivo: null })).toBe("/jefatura");
    expect(
      destinoDePortada({ jefe: false, pasoCuenta: "/entrar/verificar", dispositivo: null }),
    ).toBe("/entrar/verificar?siguiente=%2Fjefatura");
  });
  it("un dispositivo con sesión usable, a donde lo deja su enlace", () => {
    const d = (estado: string, ambito: string, personaId: string | null) =>
      destinoDePortada({
        jefe: false,
        pasoCuenta: null,
        dispositivo: { estado, ambito, personaId },
      });
    expect(d("vigente", "personal", persona)).toBe("/hoy");
    // Bloqueado: va a Hoy y el proxy lo manda a desbloquear.
    expect(d("bloqueada", "personal", persona)).toBe("/hoy");
    expect(d("vigente", "personal", null)).toBe("/elige-nombre");
    expect(d("vigente", "kiosko", null)).toBe("/dispositivo");
    // En la computadora del piso, quién es lo dice su PIN: no elige nombre.
    expect(
      destinoDePortada({
        jefe: false,
        pasoCuenta: null,
        dispositivo: { estado: "vigente", ambito: "personal", personaId: null, compartida: true },
      }),
    ).toBe("/hoy");
  });
});

describe("respuestaSinCanje: un enlace solo se canjea cuando una persona lo abre", () => {
  const pedir = (cabeceras: Record<string, string>, method = "GET") =>
    respuestaSinCanje(new Request("https://argus.test/e/x", { method, headers: cabeceras }));
  const persona = {
    "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1",
  };

  it("una persona sigue su camino", () => {
    expect(pedir(persona)).toBeNull();
  });
  it("un robot recibe solo el título, sin rastro ni cookies", async () => {
    const r = pedir({ "user-agent": "UnBot/1.0" })!;
    expect(r.status).toBe(200);
    expect(await r.text()).toContain("<title>Argus</title>");
    expect(r.headers.get("cache-control")).toContain("no-store");
    expect(r.headers.get("set-cookie")).toBeNull();
  });
  it("HEAD contesta sin cuerpo, también con un navegador normal", async () => {
    const r = pedir(persona, "HEAD")!;
    expect(r.status).toBe(200);
    expect(await r.text()).toBe("");
  });
  it("una carga anticipada se descarta", () => {
    expect(pedir({ ...persona, "sec-purpose": "prefetch;prerender" })!.status).toBe(503);
  });
});
