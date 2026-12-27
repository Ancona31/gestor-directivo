import { expect, it } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerSinComoSale } from "./cierre";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

function cliente(tablas: Record<string, unknown[]>) {
  const consulta = (tabla: string) => {
    const q = {
      select: () => q,
      in: () => q,
      is: () => q,
      then: (listo: (r: unknown) => unknown) => listo({ data: tablas[tabla], error: null }),
    };
    return q;
  };
  return { from: consulta } as unknown as ClienteSupabase;
}

it("avisa que falta decir cómo sale si la única salida es de un ingreso retirado", async () => {
  const faltan = await leerSinComoSale(
    cliente({
      estancias: [{ id: id(3) }, { id: id(4) }],
      salidas_operado: [
        { cirugia_id: id(1), estancia_id: id(9) },
        { cirugia_id: id(2), estancia_id: id(4) },
      ],
    }),
    [
      { cirugia_id: id(1), estancia_id: id(3) },
      { cirugia_id: id(2), estancia_id: id(4) },
    ],
  );
  expect([...faltan]).toEqual([id(1)]);
});
