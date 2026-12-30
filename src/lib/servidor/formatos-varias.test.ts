import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { HojaFormato } from "@/lib/pdf/plantillas/formatos/hojas";
import {
  contenidoInicial,
  normalizarCatalogos,
  normalizarDatosFormato,
} from "@/lib/dominio/formatos";
import {
  generarFormato,
  generarOriginales,
  generarSolicitudesJuntas,
  normalizarHojasPedidas,
  normalizarPedido,
} from "./formatos";

const papel = vi.hoisted(() => ({ hojas: [] as unknown[] }));
vi.mock("@/lib/pdf/renderizar", () => ({
  renderizarPDF: async (d: ReactElement<{ hojas: unknown[] }>) => {
    papel.hojas = d.props.hojas;
    return Buffer.from("%PDF-");
  },
}));
vi.mock("./identidad", () => ({
  comprobarIdentidad: async () => ({ instituciones: [], unidad: "Hospital de prueba" }),
  logosParaImprimir: async () => ({ logo: null, logoSecundario: null }),
}));

const ID = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
describe("las hojas que «No se imprimió» vuelve a pedir", () => {
  it("un pedido de pendientes no es de hojas", () => {
    expect(normalizarHojasPedidas({ pendientes: [] })).toBeNull();
    expect(normalizarHojasPedidas(null)).toBeNull();
  });
  it("limpia repetidas e ids que no lo son, y sin ninguna lo dice", () => {
    expect(normalizarHojasPedidas({ hojas: [ID, ID, "x", 3] })).toEqual({
      ids: [ID],
      ver: false,
    });
    expect(normalizarHojasPedidas({ hojas: [ID], ver: true })?.ver).toBe(true);
    expect(() => normalizarHojasPedidas({ hojas: ["x"] })).toThrow("No hay solicitudes");
  });
});

/** Hoy firman otros: la hoja guardada dice quién la firmó y quién la autorizó. */
async function salen(guardado: { firma: unknown; autoriza: unknown }) {
  const llamadas: string[] = [];
  const hoja = {
    id: ID,
    formato: "referencia",
    folio: 7,
    contenido: {},
    estancia_id: ID,
    emitido_en: "2026-12-26T10:00:00Z",
    reimpresion_de: null,
    pendiente_id: ID,
    ...guardado,
  };
  const contesta: Record<string, unknown> = {
    fn_datos_formato: {
      paciente: { nombre: "Prueba" },
      firma: { nombre: "Firma de Hoy" },
      jefe: { nombre: "Jefe de Hoy" },
    },
    fn_firma_de_hoja: { nombre: "Firma según la base", matricula: "1" },
    fn_autoriza_de_hoja: { nombre: "Autoriza según la base", matricula: "2" },
    fn_estado_de_hojas: [{ id: ID, pendiente_id: ID, desde: new Date().toISOString() }],
  };
  const q = {
    select: () => q,
    in: () => q,
    is: async () => ({ data: [hoja], error: null }),
  };
  const cliente = {
    from: () => q,
    schema: () => ({
      rpc: async (f: string) => {
        llamadas.push(f);
        return { data: contesta[f] ?? null, error: null };
      },
    }),
  } as unknown as ClienteSupabase;
  const r = await generarOriginales(cliente, [ID]);
  const [h] = papel.hojas as HojaFormato[];
  return { r, h, firmas: [h.datos?.firma?.nombre, h.datos?.jefe?.nombre], llamadas };
}

describe("la misma hoja, con quien la firmó y quien la autorizó", () => {
  it("lo guardado con ella, no lo de hoy, y con su folio", async () => {
    const s = await salen({
      firma: { nombre: "Firmó Antes", matricula: "11" },
      autoriza: { nombre: "Autorizó Antes", matricula: "22" },
    });
    expect(s.firmas).toEqual(["Firmó Antes", "Autorizó Antes"]);
    expect(s.r.emitidas).toEqual([{ pendienteId: ID, id: ID, folio: 7 }]);
    expect(s.h.pie.reimpresion).toBe(false);
    expect(s.llamadas).not.toContain("fn_firma_de_hoja");
    expect(s.llamadas).toContain("registrar_lectura");
  });
  it("lo que no se guardó, o le faltaba la matrícula, lo contesta la base", async () => {
    const s = await salen({ firma: null, autoriza: { nombre: "Autorizó Antes", matricula: null } });
    expect(s.firmas).toEqual(["Firma según la base", "Autoriza según la base"]);
  });
});

/** Tres pendientes del mismo paciente; su hoja con folio, como salió antes. */
const DATOS = {
  paciente: { nombre: "Paciente Prueba" },
  estancia: { id: ID, diagnostico_texto: "Fractura de radio", diagnostico_cie10: "S52.5" },
};
const id = (n: number) => `3f2504e0-4f89-41d3-9a0c-0305e82c330${n}`;
const pendiente = (n: number, servicio: string) => ({
  id: id(n),
  tipo: "interconsulta",
  descripcion: null,
  estado: "abierto",
  estancia_id: ID,
  datos: { servicio, ambito: "dentro" },
});
const comoSale = (servicio: string) =>
  contenidoInicial("servicios", normalizarDatosFormato(DATOS), normalizarCatalogos(null), {
    id: ID,
    tipo: "interconsulta",
    descripcion: null,
    datos: { servicio, ambito: "dentro" },
  });
const HACE = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

function base({
  hojas,
  desde = HACE(11),
  reemplazada = null,
  datos = DATOS,
  rechaza,
}: {
  hojas: { n: number; contenido: unknown }[];
  desde?: string;
  reemplazada?: number | null;
  datos?: object;
  /** El error con que la base contesta cada intento de emitir; sin él, la registra. */
  rechaza?: (contenido: Record<string, unknown>, intento: number) => object | null;
}) {
  const filas = [
    pendiente(1, "Neumología"),
    pendiente(2, "Cardiología"),
    pendiente(3, "Endocrinología"),
  ];
  const emitidas: string[] = [];
  const claves: unknown[] = [];
  const contenidos: Record<string, unknown>[] = [];
  const leidas: string[] = [];
  const guardadas = hojas.map((h) => ({
    id: id(h.n + 5),
    formato: "servicios",
    folio: h.n,
    contenido: h.contenido,
    estancia_id: ID,
    emitido_en: desde,
    reimpresion_de: null,
    pendiente_id: id(h.n),
    firma: { nombre: "Firmó", matricula: "1" },
    autoriza: null,
  }));
  const rpc = async (f: string, a: Record<string, unknown> = {}) => {
    const contesta = () => {
      switch (f) {
        case "fn_datos_formato":
          return datos;
        case "fn_estado_de_hojas":
          return guardadas.map((h) => ({
            id: h.id,
            pendiente_id: h.pendiente_id,
            desde,
            reemplazada_por: reemplazada,
          }));
        case "solicitudes_de_pendientes":
          return guardadas.map((h) => ({
            pendiente_id: h.pendiente_id,
            modo: "regresada",
            formato: "servicios",
            formato_emitido_id: h.id,
            folio: h.folio,
            desde,
          }));
        case "fn_emitir_formato":
          emitidas.push(String(a.p_pendiente));
          contenidos.push(a.p_contenido as Record<string, unknown>);
          claves.push(a.p_clave);
          return { id: id(9), formato: "servicios", folio: 90, contenido: a.p_contenido };
        case "registrar_lectura":
          leidas.push(String(a.objeto_id));
      }
      return null;
    };
    const data = contesta();
    const error =
      (f === "fn_emitir_formato" && rechaza?.(contenidos.at(-1)!, contenidos.length)) || null;
    return { data: error ? null : data, error };
  };
  const cliente = {
    schema: () => ({ rpc }),
    from: (tabla: string) => {
      let cuales: readonly string[] = [];
      const listo = () => ({
        data: (tabla === "pendientes" ? filas : guardadas).filter((x) => cuales.includes(x.id)),
        error: null,
      });
      const q = {
        select: () => q,
        in: (_: string, l: string[]) => ((cuales = l), q),
        is: () => q,
        eq: (c: string, v: string) => (c === "id" && (cuales = [v]), q),
        maybeSingle: async () => ({ data: listo().data[0] ?? null, error: null }),
        then: (si: (x: unknown) => unknown) => Promise.resolve(listo()).then(si),
      };
      return q;
    },
  } as unknown as ClienteSupabase;
  return { cliente, emitidas, claves, contenidos, leidas };
}
const pedidos = [1, 2, 3].map((n) => ({ pendienteId: id(n), clave: id(n) }));

describe("la hoja con folio, si los datos cambiaron", () => {
  it("igual: sale la misma con su folio, sin revisar", async () => {
    const b = base({ hojas: [{ n: 1, contenido: comoSale("Neumología") }] });
    const r = await generarOriginales(b.cliente, [id(6)]);
    expect(r.porRevisar).toEqual([]);
    expect(r.emitidas).toEqual([{ pendienteId: id(1), id: id(6), folio: 1 }]);
    expect(r.pdf).not.toBeNull();
  });
  it("distinta y de hace más de 10 minutos: no sale, y dice qué cambió", async () => {
    const b = base({
      hojas: [{ n: 1, contenido: comoSale("Neumología") }],
      datos: { ...DATOS, estancia: { ...DATOS.estancia, diagnostico_texto: "Fractura de cúbito" } },
    });
    const r = await generarOriginales(b.cliente, [id(6)]);
    expect(r.pdf).toBeNull();
    expect(r.porRevisar).toEqual([
      { pendienteId: id(1), id: id(6), folio: 1, cambio: ["diagnostico"], aMano: [] },
    ]);
    expect(b.leidas).toEqual([]);
  });
  it("editada a mano también se revisa; recién impresa, no: sale igual", async () => {
    const contenido = { ...comoSale("Neumología"), motivo: "Lo que escribí" };
    const vieja = base({ hojas: [{ n: 1, contenido }] });
    expect((await generarOriginales(vieja.cliente, [id(6)])).porRevisar[0]?.cambio).toEqual([
      "motivo",
    ]);
    const reciente = base({ hojas: [{ n: 1, contenido }], desde: HACE(9) });
    const r = await generarOriginales(reciente.cliente, [id(6)]);
    expect([r.porRevisar.length, r.emitidas.length]).toEqual([0, 1]);
  });
  it("para verla, viene en el PDF y dice qué cambió, aunque sea reciente", async () => {
    const contenido = { ...comoSale("Neumología"), motivo: "Lo que escribí" };
    const b = base({ hojas: [{ n: 1, contenido }], desde: HACE(1) });
    const r = await generarOriginales(b.cliente, [id(6)], { ver: true });
    expect([r.emitidas.length, r.porRevisar[0]?.cambio]).toEqual([1, ["motivo"]]);
    expect(b.leidas).toEqual([ID]);
  });
  it("lo que se puso a mano se guarda con la hoja, y al revisarla se dice", async () => {
    const emite = async (contenido: object, n = 1) => {
      const b = base({ hojas: [] });
      await generarFormato(
        b.cliente,
        normalizarPedido({
          modo: "emitir",
          formato: "servicios",
          estanciaId: ID,
          pendienteId: id(n),
          clave: id(9),
          contenido,
        }),
      );
      return b.contenidos[0];
    };
    // El navegador no lo puede decir: lo decide el servidor.
    expect(await emite({ ...comoSale("Neumología"), a_mano: ["para"] })).not.toHaveProperty(
      "a_mano",
    );
    const contenido = await emite({ ...comoSale("Neumología"), motivo: "Lo que escribí" });
    expect(contenido.a_mano).toEqual(["motivo"]);
    // Sin encontrar su pendiente no se sabe: sale igual, sin marca.
    expect(await emite({ ...comoSale("Neumología"), motivo: "Otro" }, 4)).not.toHaveProperty(
      "a_mano",
    );

    const b = base({
      hojas: [{ n: 1, contenido }],
      datos: { ...DATOS, estancia: { ...DATOS.estancia, diagnostico_texto: "Fractura de cúbito" } },
    });
    const [h] = (await generarOriginales(b.cliente, [id(6)])).porRevisar;
    expect(h.cambio.toSorted()).toEqual(["diagnostico", "motivo"]);
    expect(h.aMano).toEqual(["motivo"]);
  });
  it("si ya salió otra en su lugar, no se manda", async () => {
    const b = base({ hojas: [{ n: 1, contenido: comoSale("Neumología") }], reemplazada: 12 });
    await expect(generarOriginales(b.cliente, [id(6)], { ver: true })).rejects.toThrow(
      "Esa hoja ya no vale: salió otra con el folio 000012.",
    );
  });
  it("«Imprimir todas» mezcladas: la nueva, la igual y, aparte, la que cambió", async () => {
    const b = base({
      hojas: [
        { n: 1, contenido: comoSale("Neumología") },
        { n: 2, contenido: { ...comoSale("Cardiología"), motivo: "Otra cosa" } },
      ],
      // En «Imprimir todas» no cuenta hace cuánto salió.
      desde: HACE(1),
    });
    const r = await generarSolicitudesJuntas(b.cliente, pedidos);
    expect(r.emitidas.map((x) => x.folio)).toEqual([1, 90]);
    expect(b.emitidas).toEqual([id(3)]);
    expect(r.porRevisar).toEqual([
      { pendienteId: id(2), id: id(7), folio: 2, cambio: ["motivo"], aMano: [] },
    ]);
    expect(papel.hojas).toHaveLength(2);
  });
  it("si todas cambiaron, no hay PDF ni error", async () => {
    const b = base({ hojas: [{ n: 1, contenido: { para: "Otro" } }] });
    const r = await generarSolicitudesJuntas(b.cliente, pedidos.slice(0, 1));
    expect([r.pdf, r.hojas, r.emitidas.length, r.porRevisar.length]).toEqual([null, 0, 0, 1]);
  });
});

describe("la app publicada antes que la 1524", () => {
  const MAL_FORMADO = {
    code: "22023",
    message: "Lo capturado para el formato está mal formado",
    hint: null,
  };
  const emite = (
    rechaza: (contenido: Record<string, unknown>, intento: number) => object | null,
    motivo = "Lo que escribí",
  ) => {
    const b = base({ hojas: [], rechaza });
    const salida = generarFormato(
      b.cliente,
      normalizarPedido({
        modo: "emitir",
        formato: "servicios",
        estanciaId: ID,
        pendienteId: id(1),
        clave: id(9),
        contenido: { ...comoSale("Neumología"), ...(motivo ? { motivo } : {}) },
      }),
    );
    return { b, salida };
  };
  it("si la base no conoce lo puesto a mano, sale sin eso y con la misma clave", async () => {
    const { b, salida } = emite((c) => ("a_mano" in c ? MAL_FORMADO : null));
    expect((await salida).folio).toBe(90);
    expect(b.contenidos.map((c) => "a_mano" in c)).toEqual([true, false]);
    expect(b.contenidos[1].motivo).toBe("Lo que escribí");
    expect(b.claves).toEqual([id(9), id(9)]);
  });
  it("si la vuelve a rechazar, se dice y no hay tercer intento", async () => {
    const { b, salida } = emite(() => MAL_FORMADO);
    await expect(salida).rejects.toThrow("Lo capturado no es válido para este formato.");
    expect(b.contenidos).toHaveLength(2);
  });
  it.each([
    ["el mismo código con otro aviso", { ...MAL_FORMADO, message: "Formato desconocido" }],
    ["el mismo texto con otro código", { ...MAL_FORMADO, code: "P0001" }],
    ["sin permiso", { code: "42501", message: "no" }],
    ["sin respuesta de la base", { message: "fetch failed" }],
  ])("%s: no se repite", async (_, error) => {
    const { b, salida } = emite(() => error);
    await expect(salida).rejects.toThrow();
    expect(b.contenidos).toHaveLength(1);
  });
  it("sin nada puesto a mano tampoco", async () => {
    const { b, salida } = emite(() => MAL_FORMADO, "");
    await expect(salida).rejects.toThrow("Lo capturado no es válido");
    expect(b.contenidos).toHaveLength(1);
  });
  it("«Imprimir todas» nunca manda lo puesto a mano, y un rechazo no se repite", async () => {
    const b = base({ hojas: [], rechaza: () => MAL_FORMADO });
    await expect(generarSolicitudesJuntas(b.cliente, pedidos)).rejects.toThrow("no es válido");
    expect(b.contenidos).toHaveLength(1);
    expect(b.contenidos[0]).not.toHaveProperty("a_mano");
  });
});
