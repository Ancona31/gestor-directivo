import { describe, expect, it } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { sesionDeCaptura } from "./sesion";

function cliente(opciones: { anonimo: boolean; sesion?: object | null; jefe?: object | null }) {
  return {
    auth: {
      getClaims: async () => ({ data: { claims: { sub: "u", is_anonymous: opciones.anonimo } } }),
    },
    schema: () => ({
      rpc: async (nombre: string) => ({
        data:
          nombre === "sesion_con_zona"
            ? opciones.sesion && [{ sesion: opciones.sesion, zona_horaria: "America/Tijuana" }]
            : opciones.jefe && [{ jefe: opciones.jefe, zona_horaria: "America/Cancun" }],
        error: null,
      }),
    }),
  } as unknown as ClienteSupabase;
}

describe("sesión de captura del censo", () => {
  it("dispositivo de ámbito personal: captura a nombre del declarado", async () => {
    const s = await sesionDeCaptura(
      cliente({
        anonimo: true,
        sesion: { id: "d", ambito: "personal", servicio_id: "s", personal_declarado_id: "r" },
      }),
    );
    expect(s).toMatchObject({
      tipo: "dispositivo",
      servicioId: "s",
      personalId: "r",
      zonaHoraria: "America/Tijuana",
    });
  });

  it("quirófano no captura", async () => {
    const s = await sesionDeCaptura(
      cliente({ anonimo: true, sesion: { id: "d", ambito: "quirofano", servicio_id: "s" } }),
    );
    expect(s).toBeNull();
  });

  it("jefe con su cuenta (sin sesión de dispositivo) también captura", async () => {
    const s = await sesionDeCaptura(
      cliente({
        anonimo: false,
        jefe: { id: "j", nombre_completo: "Jefe Prueba", servicio_id: "s", unidad_id: "u" },
      }),
    );
    expect(s).toMatchObject({
      tipo: "jefe",
      servicioId: "s",
      personalId: "j",
      zonaHoraria: "America/Cancun",
    });
  });

  it("sin nada: null", async () => {
    expect(await sesionDeCaptura(cliente({ anonimo: true }))).toBeNull();
  });
});
