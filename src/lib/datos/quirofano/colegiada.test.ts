import { describe, expect, it } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerCicloEnVivo } from "./colegiada";

const CURSOR = `${"a".repeat(16)}.12:12:`;

/** La base: el interruptor de la sesión y el estado de la junta. Anota el orden. */
function base(modulos: string[] | null) {
  const orden: string[] = [];
  const cliente = {
    schema: () => ({
      rpc: async (f: string) => {
        orden.push(f);
        if (f === "estado_colegiada") return { data: { hoy: "2027-01-04" }, error: null };
        return modulos === null
          ? { data: null, error: { code: "57014" } }
          : { data: { acceso: true, cursor: CURSOR, canales: [], modulos }, error: null };
      },
    }),
  } as unknown as ClienteSupabase;
  return { cliente, orden };
}

describe("el estado de la junta, para mantenerlo al día", () => {
  it("con los dos módulos encendidos lleva el cursor, pedido antes que los datos", async () => {
    const b = base(["piso", "quirofano"]);
    expect((await leerCicloEnVivo(b.cliente))?.cursor).toBe(CURSOR);
    expect(b.orden).toEqual(["cambios_de_la_sesion", "estado_colegiada"]);
  });

  it.each([[["quirofano"]], [["piso"]], [[]], [null]])(
    "con %j sigue como siempre",
    async (modulos) => {
      const estado = await leerCicloEnVivo(base(modulos).cliente);
      expect(estado).not.toBeNull();
      expect(estado).not.toHaveProperty("cursor");
    },
  );
});
