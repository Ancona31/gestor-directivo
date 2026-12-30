import { describe, expect, it } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { prepararFormato } from "./preparar-formato";

const u = (n: number) => `3f2504e0-4f89-41d3-9a0c-${String(n).padStart(12, "0")}`;
const [ESTANCIA, CARDIO] = [u(1), u(11)];
const FILA = {
  id: CARDIO,
  tipo: "interconsulta",
  estancia_id: ESTANCIA,
  descripcion: "Cardiología",
  datos: { servicio: "Cardiología" },
};

/** La base, sin pantalla: un pendiente y lo que contestan las funciones. */
function base() {
  const leidas: string[] = [];
  const cliente = {
    schema: () => ({
      rpc: async (f: string) => {
        leidas.push(f);
        return {
          data: f === "fn_datos_formato" ? { paciente: { nombre: "Prueba" } } : [],
          error: null,
        };
      },
    }),
    from: (tabla: string) => {
      leidas.push(tabla);
      let filas: Record<string, unknown>[] = [FILA];
      const q = {
        select: () => q,
        eq: (c: string, v: unknown) => ((filas = filas.filter((x) => x[c] === v)), q),
        maybeSingle: async () => ({ data: filas[0] ?? null, error: null }),
      };
      return q;
    },
  };
  return { cliente: cliente as unknown as ClienteSupabase, leidas };
}

describe("con qué abre la hoja", () => {
  it("desde su pendiente, con lo de ese", async () => {
    const r = await prepararFormato(base().cliente, ESTANCIA, "servicios", CARDIO);
    expect(r.contenido).toMatchObject({ para: "Cardiología" });
  });

  it("el pendiente de otro paciente no cuenta", async () => {
    const r = await prepararFormato(base().cliente, u(2), "servicios", CARDIO);
    expect(r.contenido).not.toMatchObject({ para: "Cardiología" });
  });

  it("desde «Formatos» no lee ni propone ningún pendiente", async () => {
    const b = base();
    const r = await prepararFormato(b.cliente, ESTANCIA, "servicios");
    expect(r.contenido).not.toMatchObject({ para: "Cardiología" });
    expect(b.leidas).not.toContain("pendientes");
  });

  it("sin paciente o formato válido no toca la base", async () => {
    const b = base();
    await expect(prepararFormato(b.cliente, "x", "servicios")).rejects.toThrow("No se entendió");
    await expect(prepararFormato(b.cliente, ESTANCIA, "otro")).rejects.toThrow();
    await expect(prepararFormato(b.cliente, ESTANCIA, "material")).rejects.toThrow();
    expect(b.leidas).toEqual([]);
  });
});
