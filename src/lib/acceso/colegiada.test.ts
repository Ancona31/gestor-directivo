import { describe, expect, it } from "vitest";
import {
  destinoDePortada,
  destinoTrasCanje,
  destinoTrasDesbloquear,
  destinoTrasEntrar,
  esRutaPersonal,
} from "./canje";
import {
  claveDeNombre,
  comoEstadoColegiada,
  destinoDeLaColegiada,
  esDeLaColegiada,
  esGrupoAcceso,
  esRutaDeLaColegiada,
  etiquetaColegiada,
  renglonesDeNombres,
  RUTA_COLEGIADA,
} from "./colegiada";

describe("rutas de la colegiada", () => {
  it("solo /colegiada, /bienvenida y /desbloquear; nunca Piso ni la jefatura", () => {
    for (const r of ["/colegiada", "/colegiada/algo", "/bienvenida", "/desbloquear"])
      expect(esRutaDeLaColegiada(r)).toBe(true);
    for (const r of [
      "/hoy",
      "/censo",
      "/mi-acceso",
      "/tema",
      "/jefatura",
      "/colegiadas",
      "/inicio",
    ])
      expect(esRutaDeLaColegiada(r)).toBe(false);
  });

  it("/colegiada es una ruta del personal (el proxy la revisa)", () => {
    expect(esRutaPersonal(RUTA_COLEGIADA)).toBe(true);
  });

  it("una sesión vigente con PIN que pide Piso va a /colegiada", () => {
    const s = { estado: "vigente", tienePin6: true } as const;
    expect(destinoDeLaColegiada("/hoy", s)).toBe(RUTA_COLEGIADA);
    expect(destinoDeLaColegiada("/censo/123", s)).toBe(RUTA_COLEGIADA);
    expect(destinoDeLaColegiada("/bienvenida", s)).toBe(RUTA_COLEGIADA);
    expect(destinoDeLaColegiada("/colegiada", s)).toBeNull();
  });

  it("sin PIN de 6, a /bienvenida; bloqueada, a /desbloquear", () => {
    expect(destinoDeLaColegiada("/colegiada", { estado: "vigente", tienePin6: false })).toBe(
      "/bienvenida",
    );
    expect(destinoDeLaColegiada("/bienvenida", { estado: "vigente", tienePin6: false })).toBeNull();
    expect(destinoDeLaColegiada("/hoy", { estado: "bloqueada", tienePin6: true })).toBe(
      "/desbloquear?siguiente=%2Fcolegiada",
    );
    expect(
      destinoDeLaColegiada("/desbloquear", { estado: "requiere_pin", tienePin6: true }),
    ).toBeNull();
  });

  it("tras canjear, desbloquear o abrir la portada, la colegiada cae en /colegiada", () => {
    expect(destinoTrasCanje("colegiada", "p")).toBe(RUTA_COLEGIADA);
    expect(destinoTrasDesbloquear("/colegiada")).toBe(RUTA_COLEGIADA);
    expect(
      destinoDePortada({
        jefe: false,
        pasoCuenta: null,
        dispositivo: { estado: "vigente", ambito: "colegiada", personaId: "p" },
      }),
    ).toBe(RUTA_COLEGIADA);
  });

  it("el moderador sin jefatura entra a /colegiada; el jefe puede volver a ella", () => {
    expect(destinoTrasEntrar("/jefatura/plantilla", "moderador")).toBe(RUTA_COLEGIADA);
    expect(destinoTrasEntrar(null, "moderador")).toBe(RUTA_COLEGIADA);
    expect(destinoTrasEntrar("/colegiada", "jefe")).toBe(RUTA_COLEGIADA);
    expect(destinoTrasEntrar("/colegiada")).toBe(RUTA_COLEGIADA);
    expect(
      destinoDePortada({ jefe: false, pasoCuenta: null, dispositivo: null, moderador: true }),
    ).toBe(RUTA_COLEGIADA);
    expect(
      destinoDePortada({
        jefe: false,
        pasoCuenta: "/entrar/verificar",
        dispositivo: null,
        moderador: true,
      }),
    ).toBe("/entrar/verificar?siguiente=%2Fcolegiada");
  });
});

describe("grupos y textos", () => {
  it("reconoce los grupos del contrato", () => {
    expect(esGrupoAcceso("colegiada_asistente")).toBe(true);
    expect(esGrupoAcceso("operador")).toBe(false);
    expect(esDeLaColegiada("colegiada_medico")).toBe(true);
    expect(esDeLaColegiada("moderador")).toBe(false);
  });

  it("«Colegiada · servicio de origen» (maqueta J)", () => {
    expect(etiquetaColegiada("Anestesiología")).toBe("Colegiada · Anestesiología");
    expect(etiquetaColegiada("  ")).toBe("Colegiada");
    expect(etiquetaColegiada(null)).toBe("Colegiada");
  });

  it("estado desconocido se lee como activo", () => {
    expect(comoEstadoColegiada("falta_pin")).toBe("falta_pin");
    expect(comoEstadoColegiada("otro")).toBe("activo");
  });
});

describe("nombres pegados", () => {
  it("un nombre por renglón, sin vacíos ni repetidos (sin acentos ni títulos)", () => {
    expect(
      renglonesDeNombres(
        "Dr. Víctor  Boceto Ríos\r\n\n  Dra. Ximena Ficticia Luz\nvictor boceto rios\nEnf. Zoe Ejemplo Mar  ",
      ),
    ).toEqual(["Dr. Víctor Boceto Ríos", "Dra. Ximena Ficticia Luz", "Enf. Zoe Ejemplo Mar"]);
  });

  it("la clave quita acentos, mayúsculas y títulos", () => {
    expect(claveDeNombre("Dra. Ána  PÉREZ")).toBe(claveDeNombre("ana perez"));
  });
});
