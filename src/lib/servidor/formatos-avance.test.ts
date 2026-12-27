import { describe, expect, it } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { pendienteDeLaHoja, prepararFormato } from "./formatos-avance";

const u = (n: number) => `3f2504e0-4f89-41d3-9a0c-${String(n).padStart(12, "0")}`;
const ESTANCIA = u(1);
const [CARDIO, INTERNA, PERSONA] = [u(11), u(12), u(90)];

const interconsulta = (id: string, servicio: string, mas: object = {}) => ({
  id,
  tipo: "interconsulta",
  estado: "abierto",
  estancia_id: ESTANCIA,
  descripcion: servicio,
  datos: { servicio },
  creado_en: "2026-12-26T10:00:00Z",
  nacio_en: "2026-12-25T10:00:00Z",
  creado_por: PERSONA,
  ...mas,
});

/** La base, sin pantalla: las filas de `pendientes` y lo que contestan las funciones. */
function base(pendientes: object[], funciones: Record<string, unknown> = {}, falla = false) {
  const tablas: Record<string, object[]> = {
    pendientes,
    personal: [{ id: PERSONA, nombre_completo: "Dra. Prueba" }],
  };
  const leidas: string[] = [];
  const cliente = {
    schema: () => ({
      rpc: async (f: string) => ({
        data: funciones[f] ?? (f === "fn_datos_formato" ? { paciente: { nombre: "Prueba" } } : []),
        error: null,
      }),
    }),
    from: (tabla: string) => {
      leidas.push(tabla);
      let filas = tablas[tabla] as Record<string, unknown>[];
      const q = {
        select: () => q,
        order: () => q,
        eq: (c: string, v: unknown) => ((filas = filas.filter((x) => x[c] === v)), q),
        in: (c: string, v: unknown[]) => ((filas = filas.filter((x) => v.includes(x[c]))), q),
        maybeSingle: async () => ({ data: filas[0] ?? null, error: null }),
        then: (listo: (r: unknown) => unknown) =>
          Promise.resolve(
            falla ? { data: null, error: { code: "57014" } } : { data: filas, error: null },
          ).then(listo),
      };
      return q;
    },
  };
  return { cliente: cliente as unknown as ClienteSupabase, leidas };
}
const dos = [interconsulta(CARDIO, "Cardiología"), interconsulta(INTERNA, "Medicina Interna")];
const decidir = (b: ReturnType<typeof base>, contenido: unknown, omitir?: string[]) =>
  pendienteDeLaHoja(b.cliente, ESTANCIA, "servicios", contenido, omitir);

describe("de qué pendiente es la hoja de «Formatos», decidido en el servidor", () => {
  it("avanza el que cumple, con quién lo pidió y desde cuándo", async () => {
    expect(await decidir(base(dos), { para: "Medicina Interna" })).toEqual({
      avanza: {
        id: INTERNA,
        formato: "servicios",
        texto: expect.stringContaining("Medicina Interna"),
        pidio: "Dra. Prueba",
        desde: "2026-12-25T10:00:00Z",
      },
    });
  });

  it("con duda pregunta; de otro servicio, ninguno", async () => {
    // Todavía sin servicio elegido: puede ser de cualquiera.
    expect(await decidir(base(dos), {})).toMatchObject({
      pregunta: [{ id: CARDIO }, { id: INTERNA }],
    });
    expect(await decidir(base(dos), { para: "Oftalmología" })).toBeNull();
  });

  it("no cuentan los de otro paciente, los cerrados, los ya pedidos, los que esperan ni los omitidos", async () => {
    const cardio = { para: "Cardiología" };
    const de = (mas: object) => [interconsulta(CARDIO, "Cardiología", mas)];
    expect(await decidir(base(de({})), cardio)).toMatchObject({ avanza: { id: CARDIO } });
    expect(await decidir(base(de({ estancia_id: u(2) })), cardio)).toBeNull();
    expect(await decidir(base(de({ estado: "resuelto" })), cardio)).toBeNull();
    expect(await decidir(base(de({})), cardio, [CARDIO])).toBeNull();
    const pedida = {
      solicitudes_de_pendientes: [
        { pendiente_id: CARDIO, modo: "impresa", folio: 3, desde: "2026-12-26T11:00:00Z" },
      ],
    };
    expect(await decidir(base(de({}), pedida), cardio)).toBeNull();
    const enEspera = {
      hilos_de_valoracion: {
        nodos: [
          {
            pendiente_id: CARDIO,
            estancia_id: ESTANCIA,
            tipo: "interconsulta",
            madre_id: u(20),
            madre_tipo: "vpo",
            fase: "espera",
          },
        ],
      },
    };
    expect(await decidir(base(de({}), enEspera), cardio)).toBeNull();
  });

  it("si no se pudieron leer los pendientes lo dice: no contesta «ninguno»", async () => {
    await expect(decidir(base(dos, {}, true), {})).rejects.toThrow("No se pudieron leer");
  });

  it("sin paciente o formato válido no toca la base", async () => {
    const b = base(dos);
    await expect(pendienteDeLaHoja(b.cliente, "x", "servicios", {})).rejects.toThrow(
      "No se entendió",
    );
    await expect(pendienteDeLaHoja(b.cliente, ESTANCIA, "otro", {})).rejects.toThrow();
    await expect(pendienteDeLaHoja(b.cliente, ESTANCIA, "material", {})).rejects.toThrow();
    expect(b.leidas).toEqual([]);
  });
});

describe("con qué abre la hoja", () => {
  const abrir = (filas: object[], origen: Parameters<typeof prepararFormato>[3]) =>
    prepararFormato(base(filas).cliente, ESTANCIA, "servicios", origen);

  it("desde «Formatos» con un solo pendiente, abre con lo suyo y ya dice cuál avanza", async () => {
    const r = await abrir([dos[0]], { desdeFormatos: true });
    expect(r.contenido).toMatchObject({ para: "Cardiología" });
    expect(r.avance).toMatchObject({ avanza: { id: CARDIO } });
  });

  it("con varios no elige por la persona", async () => {
    const r = await abrir(dos, { desdeFormatos: true });
    expect(r.contenido).not.toMatchObject({ para: "Cardiología" });
    // La de fábrica ya trae un servicio parecido al de uno: se pregunta, no se avanza solo.
    expect(r.avance).toMatchObject({ pregunta: [{ id: INTERNA }] });
  });

  it("desde su pendiente abre con lo de ese, sin buscar otros", async () => {
    const r = await abrir(dos, { pendienteId: INTERNA });
    expect(r.contenido).toMatchObject({ para: "Medicina Interna" });
    expect(r.avance).toBeNull();
  });
});
