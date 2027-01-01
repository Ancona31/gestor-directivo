import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/servidor/privilegiado/archivos", () => ({
  confirmarArchivoSubido: vi.fn(async (id: string) => ({ id, subido_en: "2026-11-30T10:00:00Z" })),
}));
// Leer lo firma la clave, después de que la sesión lo abrió (1533).
const leidas = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/servidor/privilegiado/cliente", () => ({
  clientePrivilegiado: () => ({
    storage: {
      from: (bucket: string) => ({
        createSignedUrl: async (ruta: string, segundos: number) => {
          leidas.push(`leer ${bucket}/${ruta} ${segundos}`);
          return { data: { signedUrl: "https://firmada/leer" }, error: null };
        },
      }),
    },
  }),
}));

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/tipos/bd";
import {
  prepararSubidaAdjunto,
  registrarAdjuntoCompartido,
  registrarAdjuntoImpreso,
  urlDeAdjunto,
} from "./adjuntos";

function clienteFalso() {
  const llamadas: { nombre: string; args: Record<string, unknown> }[] = [];
  const firmas: string[] = [];
  const cliente = {
    schema: () => ({
      rpc: async (nombre: string, args: Record<string, unknown>) => {
        llamadas.push({ nombre, args });
        if (nombre === "fn_reservar_adjunto") {
          return {
            data: {
              adjunto_id: "j1",
              archivo_id: "a1",
              bucket: "evidencia",
              ruta: "s/estudio/2026/11/a1.jpg",
              cuota: { archivos: 1, bytes: 400000, max_archivos: 30, max_bytes: 62914560 },
            },
            error: null,
          };
        }
        if (nombre === "fn_abrir_archivo") {
          return {
            data: [
              {
                bucket: "evidencia",
                ruta: "s/estudio/2026/11/a1.jpg",
                mime: "image/jpeg",
                bytes: 1,
              },
            ],
            error: null,
          };
        }
        if (nombre === "fn_registrar_compartido" || nombre === "fn_registrar_impreso") {
          return { data: { archivo_id: "a1", registrado_en: "2026-11-30T10:00:00Z" }, error: null };
        }
        return { data: null, error: { message: "inesperado" } };
      },
    }),
    storage: {
      from: (bucket: string) => ({
        createSignedUploadUrl: async (ruta: string) => {
          firmas.push(`subir ${bucket}/${ruta}`);
          return { data: { token: "t", signedUrl: "https://firmada/subir" }, error: null };
        },
      }),
    },
  } as unknown as SupabaseClient<Database>;
  return { cliente, llamadas, firmas };
}

describe("adjuntos desde el servidor (ronda 3)", () => {
  it("reserva con sus datos y firma la subida con la sesión", async () => {
    const { cliente, llamadas, firmas } = clienteFalso();
    const s = await prepararSubidaAdjunto(cliente, "e1", {
      tipo: "estudio",
      mime: "image/jpeg",
      bytes: 400000,
      modalidad: "rx",
      descripcion: "Cadera derecha AP",
    });
    expect(llamadas[0]).toEqual({
      nombre: "fn_reservar_adjunto",
      args: {
        p_estancia: "e1",
        p_tipo: "estudio",
        p_mime: "image/jpeg",
        p_bytes: 400000,
        p_modalidad: "rx",
        p_descripcion: "Cadera derecha AP",
      },
    });
    expect(s).toMatchObject({ adjuntoId: "j1", archivoId: "a1", bucket: "evidencia", token: "t" });
    expect(firmas).toEqual(["subir evidencia/s/estudio/2026/11/a1.jpg"]);
  });

  it("documento: título y páginas, sin modalidad", async () => {
    const { cliente, llamadas } = clienteFalso();
    await prepararSubidaAdjunto(cliente, "e1", {
      tipo: "documento",
      mime: "application/pdf",
      bytes: 900000,
      titulo: "Valoración",
      paginas: 2,
    });
    expect(llamadas[0].args).toEqual({
      p_estancia: "e1",
      p_tipo: "documento",
      p_mime: "application/pdf",
      p_bytes: 900000,
      p_titulo: "Valoración",
      p_paginas: 2,
    });
  });

  it("abrir con URL corta y registrar el compartido y el impreso, cada uno con su función", async () => {
    const { cliente, llamadas, firmas } = clienteFalso();
    expect((await urlDeAdjunto(cliente, "a1")).url).toBe("https://firmada/leer");
    expect(leidas).toEqual(["leer evidencia/s/estudio/2026/11/a1.jpg 60"]);
    expect(firmas).toEqual([]);
    const r = await registrarAdjuntoCompartido(cliente, "a1");
    expect(r.archivoId).toBe("a1");
    expect((await registrarAdjuntoImpreso(cliente, "a1")).archivoId).toBe("a1");
    expect(llamadas.map((l) => l.nombre)).toEqual([
      "fn_abrir_archivo",
      "fn_registrar_compartido",
      "fn_registrar_impreso",
    ]);
  });
});
