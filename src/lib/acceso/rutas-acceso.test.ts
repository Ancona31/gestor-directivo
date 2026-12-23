import { describe, expect, it } from "vitest";
import { esRutaSinRastro } from "./rutas-acceso";

describe("pantallas de acceso sin rastro (sin caché compartida ni Referer)", () => {
  it("la entrada, el primer ingreso, Mi acceso, la colegiada y Jefatura › Accesos", () => {
    for (const ruta of [
      "/h/hgz-demo",
      "/entrada",
      "/entrar",
      "/entrar/verificar",
      "/bienvenida",
      "/desbloquear",
      "/proteger",
      "/mi-acceso",
      "/enlace-apagado",
      "/jefatura/accesos",
      // Configuración › Personas y acceso (entrega 2A): la bandeja, el enlace y los teléfonos.
      "/configuracion/personas",
      "/configuracion/personas/medicos/abc",
      "/jefatura/mi-pin",
      "/colegiada",
      "/sin-acceso",
    ])
      expect(esRutaSinRastro(ruta), ruta).toBe(true);
  });

  it("el registro con enlace: /r/<código>, /registro y sus subrutas", () => {
    for (const ruta of ["/r", "/r/abcd-efgh-jkmn", "/r/abcd/x", "/registro", "/registro/x"])
      expect(esRutaSinRastro(ruta), ruta).toBe(true);
  });

  it("el resto de la app, no (ni prefijos parecidos)", () => {
    for (const ruta of [
      "/",
      "/hoy",
      "/censo",
      "/jefatura",
      "/jefatura/plantilla",
      "/configuracion",
      "/configuracion/piso",
      "/configuracion/personasx",
      "/entradas",
      "/hoja",
      "/rx",
      "/resumen",
      "/reporte/r",
      "/registros",
      "/recuperar-jefe",
    ])
      expect(esRutaSinRastro(ruta), ruta).toBe(false);
  });
});
