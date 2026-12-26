import { describe, expect, it } from "vitest";
import type { ClienteSupabase } from "./cookies";
import { contextoAcceso, dentroDeGrupos, pantallaDelGrupo } from "./acceso";

/** Cliente de mentira: claims de una sesión anónima y la fila que devolvería la base. */
function clienteCon(fila: Record<string, unknown> | null): ClienteSupabase {
  return {
    auth: { getClaims: async () => ({ data: { claims: { sub: "u", is_anonymous: true } } }) },
    schema: () => ({ rpc: async () => ({ data: fila ? [fila] : [], error: null }) }),
  } as unknown as ClienteSupabase;
}

describe("contrato de Acceso: el proveedor (0819)", () => {
  it("su pantalla es /proveedor; solo entra el grupo proveedor", () => {
    const proveedor = { grupo: "proveedor", esModerador: false } as const;
    expect(pantallaDelGrupo(proveedor)).toBe("/proveedor");
    expect(dentroDeGrupos(proveedor, ["proveedor"])).toBe(true);
    expect(dentroDeGrupos(proveedor, ["colegiada_medico", "moderador", "residente"])).toBe(false);
    // Nadie más es proveedor, ni el jefe moderador.
    expect(dentroDeGrupos({ grupo: "jefe", esModerador: true }, ["proveedor"])).toBe(false);
    expect(dentroDeGrupos({ grupo: "residente", esModerador: false }, ["proveedor"])).toBe(false);
    // Los demás siguen igual.
    expect(pantallaDelGrupo({ grupo: "colegiada_medico", esModerador: false })).toBe("/colegiada");
    expect(pantallaDelGrupo({ grupo: "suplente", esModerador: false })).toBe("/jefatura");
    expect(pantallaDelGrupo({ grupo: "residente", esModerador: false })).toBe("/hoy");
  });

  it("lee referencia y empresa del contexto (sin servicio de Piso)", async () => {
    const c = await contextoAcceso(
      clienteCon({
        personal_id: "p",
        nombre: "Pedro Proveedor",
        unidad_id: "a",
        grupo: "proveedor",
        servicio_id: null,
        servicio_anfitrion_id: null,
        servicio_origen_nombre: null,
        via: "sesion",
        es_moderador: false,
        referencia: "00000000-0000-0000-0000-000000000071",
        empresa: "Implantes del Sur",
        zona_horaria: "America/Tijuana",
      }),
    );
    expect(c).toEqual({
      personalId: "p",
      nombre: "Pedro Proveedor",
      unidadId: "a",
      grupo: "proveedor",
      servicioId: null,
      servicioAnfitrionId: null,
      servicioOrigenNombre: null,
      via: "sesion",
      esModerador: false,
      referencia: "00000000-0000-0000-0000-000000000071",
      empresa: "Implantes del Sur",
      zonaHoraria: "America/Tijuana",
    });
  });

  it("los demás grupos traen referencia y empresa nulas; sin fila, null", async () => {
    const c = await contextoAcceso(
      clienteCon({
        personal_id: "r",
        nombre: "Ana",
        unidad_id: "a",
        grupo: "residente",
        servicio_id: "s",
        servicio_anfitrion_id: null,
        servicio_origen_nombre: null,
        via: "sesion",
        es_moderador: false,
        referencia: null,
        empresa: null,
      }),
    );
    expect(c?.referencia).toBeNull();
    expect(c?.empresa).toBeNull();
    expect(await contextoAcceso(clienteCon(null))).toBeNull();
  });
});
