import { describe, expect, it } from "vitest";
import { permisosMesa } from "./permisos";

const suyo = { esSuyo: true, turnoDeSuServicio: false };
const ajeno = { esSuyo: false, turnoDeSuServicio: false };

describe("permisos de la mesa por fase", () => {
  it("carga: el jefe aparta, mueve y libera lo suyo y pide lo ajeno", () => {
    expect(permisosMesa("carga", "jefe", suyo)).toMatchObject({
      apartar: true,
      mover: true,
      liberar: true,
      pedir: false,
    });
    expect(permisosMesa("carga", "jefe", ajeno)).toMatchObject({
      apartar: true,
      mover: false,
      pedir: true,
      forzar: false,
    });
  });

  it("junta: los jefes no apartan; acomoda el moderador", () => {
    for (const fase of ["en_sesion", "congelada"] as const) {
      const p = permisosMesa(fase, "jefe", suyo);
      expect(p.apartar || p.mover || p.liberar || p.pedir).toBe(false);
      expect(p.motivo).toBeTruthy();
      expect(permisosMesa(fase, "moderador", ajeno)).toMatchObject({
        apartar: true,
        mover: true,
        forzar: true,
      });
    }
  });

  it("después del cierre: el jefe, por autorizar; el moderador, directo", () => {
    expect(permisosMesa("cerrada", "jefe", suyo)).toMatchObject({
      apartar: true,
      mover: true,
      extemporaneo: true,
    });
    expect(permisosMesa("cerrada", "moderador", ajeno)).toMatchObject({
      apartar: true,
      extemporaneo: false,
    });
  });

  it("su sala fija: directo (salvo durante la junta)", () => {
    const fija = { esSuyo: true, turnoDeSuServicio: true };
    expect(permisosMesa("cerrada", "jefe", fija)).toMatchObject({
      apartar: true,
      extemporaneo: false,
    });
    expect(permisosMesa("por_abrir", "jefe", fija).apartar).toBe(true);
    expect(permisosMesa("en_sesion", "jefe", fija).apartar).toBe(false);
  });

  it("sin ciclo, pausa o por abrir: nadie fuera de su sala fija", () => {
    expect(permisosMesa("sin_ciclo", "jefe", suyo).apartar).toBe(false);
    expect(permisosMesa("pausada", "moderador", ajeno).apartar).toBe(false);
  });

  it("apoyo y lector solo ven", () => {
    expect(permisosMesa("carga", "apoyo", suyo).apartar).toBe(false);
    expect(permisosMesa("carga", "lector", suyo).motivo).toMatch(/Ves la mesa/);
  });
});
