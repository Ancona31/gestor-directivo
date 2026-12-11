import { describe, expect, it } from "vitest";
import { enVercel, ipDelCliente, origenDeIp, origenesPermitidos, origenPublico } from "./origen";

const VERCEL = { VERCEL: "1", VERCEL_ENV: "production" };

describe("ipDelCliente", () => {
  it("en Vercel solo lee x-vercel-forwarded-for (primera IP, v4 o v6)", () => {
    const h = new Headers({
      "x-vercel-forwarded-for": "203.0.113.7, 10.0.0.1",
      "x-forwarded-for": "198.51.100.9",
      "x-real-ip": "198.51.100.10",
    });
    expect(ipDelCliente(h, VERCEL)).toBe("203.0.113.7");
    expect(ipDelCliente(new Headers({ "x-vercel-forwarded-for": "2001:db8::1" }), VERCEL)).toBe(
      "2001:db8::1",
    );
  });
  it("en Vercel, sin su cabecera o con basura, es nula (nunca cae a x-forwarded-for)", () => {
    expect(ipDelCliente(new Headers({ "x-forwarded-for": "198.51.100.9" }), VERCEL)).toBeNull();
    expect(ipDelCliente(new Headers({ "x-vercel-forwarded-for": "no-es-ip" }), VERCEL)).toBeNull();
  });
  it("fuera de Vercel es nula aunque la petición traiga cabeceras de IP", () => {
    const h = new Headers({ "x-forwarded-for": "198.51.100.9", "x-real-ip": "198.51.100.10" });
    expect(ipDelCliente(h, {})).toBeNull();
    expect(ipDelCliente(new Headers({ "x-vercel-forwarded-for": "203.0.113.7" }), {})).toBeNull();
  });
  it("las pruebas e2e pueden confiar en x-forwarded-for, nunca en un despliegue de Vercel", () => {
    const h = new Headers({ "x-forwarded-for": "2001:db8::a:b, 10.0.0.1" });
    expect(ipDelCliente(h, { CONFIAR_X_FORWARDED_FOR: "1" })).toBe("2001:db8::a:b");
    expect(ipDelCliente(h, { CONFIAR_X_FORWARDED_FOR: "1", ...VERCEL })).toBeNull();
    expect(ipDelCliente(h, { CONFIAR_X_FORWARDED_FOR: "1", VERCEL_ENV: "preview" })).toBeNull();
    expect(ipDelCliente(h, { CONFIAR_X_FORWARDED_FOR: "true" })).toBeNull();
  });
  it("enVercel solo con VERCEL=1", () => {
    expect(enVercel({ VERCEL: "1" })).toBe(true);
    expect(enVercel({ VERCEL: "0" })).toBe(false);
    expect(enVercel({})).toBe(false);
  });
});

describe("origenPublico", () => {
  it("URL_PUBLICA manda, sin importar las cabeceras", () => {
    const h = new Headers({ host: "malicioso.ejemplo", "x-forwarded-host": "otro.ejemplo" });
    expect(origenPublico(h, { URL_PUBLICA: "https://gestor.ejemplo.mx/" })).toBe(
      "https://gestor.ejemplo.mx",
    );
    expect(origenPublico(h, { ...VERCEL, URL_PUBLICA: "https://gestor.ejemplo.mx/ruta" })).toBe(
      "https://gestor.ejemplo.mx",
    );
  });
  it("con lista blanca: el host de la petición solo si está en ella; si no, el primero", () => {
    const entorno = { WEBAUTHN_ORIGENES: "https://gestor.ejemplo.mx, https://otro.ejemplo.mx" };
    expect(origenPublico(new Headers({ host: "otro.ejemplo.mx" }), entorno)).toBe(
      "https://otro.ejemplo.mx",
    );
    expect(origenPublico(new Headers({ host: "malicioso.ejemplo" }), entorno)).toBe(
      "https://gestor.ejemplo.mx",
    );
  });
  it("fuera de Vercel nunca usa x-forwarded-host ni x-forwarded-proto", () => {
    const h = new Headers({
      host: "127.0.0.1:3100",
      "x-forwarded-host": "malicioso.ejemplo",
      "x-forwarded-proto": "https",
    });
    expect(origenPublico(h, {})).toBe("http://127.0.0.1:3100");
    expect(origenPublico(new Headers({ host: "localhost:3000" }), {})).toBe(
      "http://localhost:3000",
    );
    expect(origenPublico(new Headers(), {})).toBe("http://localhost");
  });
  it("en Vercel admite las direcciones del propio despliegue, con https", () => {
    const entorno = {
      ...VERCEL,
      VERCEL_URL: "gestor-abc123.vercel.app",
      VERCEL_BRANCH_URL: "gestor-git-acceso.vercel.app",
    };
    expect(
      origenPublico(new Headers({ "x-forwarded-host": "gestor-git-acceso.vercel.app" }), entorno),
    ).toBe("https://gestor-git-acceso.vercel.app");
    expect(origenPublico(new Headers({ host: "malicioso.ejemplo" }), entorno)).toBe(
      "https://gestor-abc123.vercel.app",
    );
  });
  it("un host con forma inválida no se usa", () => {
    expect(origenPublico(new Headers({ host: "a b/c" }), {})).toBe("http://localhost");
    expect(
      origenPublico(new Headers({ host: "evil.com/x" }), { WEBAUTHN_ORIGENES: "https://g.mx" }),
    ).toBe("https://g.mx");
  });
  it("en Vercel sin nada configurado ni dirección del despliegue, falla cerrado", () => {
    expect(() => origenPublico(new Headers({ host: "x.ejemplo" }), VERCEL)).toThrow();
  });
});

describe("origenesPermitidos", () => {
  it("descarta lo que no es http(s) y repetidos", () => {
    expect(
      origenesPermitidos({
        WEBAUTHN_ORIGENES: "https://a.mx, ftp://b.mx, , https://a.mx/",
      }),
    ).toEqual(["https://a.mx"]);
  });
  it("las direcciones del despliegue solo cuentan en Vercel", () => {
    expect(origenesPermitidos({ VERCEL_URL: "x.vercel.app" })).toEqual([]);
    expect(origenesPermitidos({ VERCEL: "1", VERCEL_URL: "x.vercel.app" })).toEqual([
      "https://x.vercel.app",
    ]);
  });
});

describe("origenDeIp (cuarta auditoría, E: igual que app.origen_de_ip)", () => {
  it("IPv4 tal cual; IPv6 por su /48", () => {
    expect(origenDeIp("203.0.113.5")).toBe("203.0.113.5");
    expect(origenDeIp("2001:db8:aa:1::5")).toBe("2001:db8:aa::/48");
    expect(origenDeIp("2001:0db8:00aa:ff00:1:2:3:4")).toBe("2001:db8:aa::/48");
    expect(origenDeIp("2001:db8::1")).toBe("2001:db8:0::/48");
    expect(origenDeIp("::1")).toBe("0:0:0::/48");
    expect(origenDeIp("::ffff:192.0.2.7")).toBe("192.0.2.7");
    expect(origenDeIp("fe80::1%eth0")).toBe("fe80:0:0::/48");
  });
  it("el /64 y el /56 de un cliente son un solo origen", () => {
    expect(origenDeIp("2001:db8:aa:1::1")).toBe(origenDeIp("2001:db8:aa:ff00::9"));
    expect(origenDeIp("2001:db8:aa::1")).not.toBe(origenDeIp("2001:db8:ab::1"));
  });
  it("sin IP o algo que no es IP: null", () => {
    expect(origenDeIp(null)).toBeNull();
    expect(origenDeIp("")).toBeNull();
    expect(origenDeIp("no-es-ip")).toBeNull();
  });
});
