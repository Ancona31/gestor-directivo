import { describe, expect, it } from "vitest";
import { formatoDelPrimerTiempo, textoRecabar } from "./ciclo";
import { ETIQUETA_PENDIENTE, textoBasePendiente } from "./etiquetas";
import {
  armarPedido,
  CATEGORIA_INICIAL,
  CATEGORIAS_ESCRITAS,
  categoriaDe,
  donacionDe,
  formatoDeAmbito,
  interconsultaDe,
  leyendaDonacion,
  nombreInterconsulta,
  servicioEnTexto,
  SERVICIOS_DE_FABRICA,
} from "./pedido";

const etiqueta = (t: keyof typeof ETIQUETA_PENDIENTE) => ETIQUETA_PENDIENTE[t];
const solicitud = {
  modo: "impresa" as const,
  folio: 1,
  formato: null,
  formatoEmitidoId: null,
  desde: "2026-12-04T10:00:00Z",
  por: null,
};

describe("categorías del pendiente escrito (Ángel, 4-dic)", () => {
  it("son las cinco, con «Pendiente simple» elegida al abrir (no «sin formato»)", () => {
    expect(CATEGORIAS_ESCRITAS.map((c) => c.titulo)).toEqual([
      "Pendiente simple",
      "Laboratorio",
      "Estudio de imagen",
      "Interconsulta o valoración",
      "Envío a otra unidad",
    ]);
    expect(CATEGORIA_INICIAL).toBe("simple");
    expect(CATEGORIAS_ESCRITAS.some((c) => /sin formato/i.test(c.titulo))).toBe(false);
  });

  it("«Solicitar PCR de tuberculosis» como Laboratorio sale con ese nombre y nace en dos tiempos", () => {
    const r = armarPedido(
      { texto: "  Solicitar PCR  de tuberculosis ", categoria: "laboratorio" },
      etiqueta,
    );
    expect(r).toEqual({
      ok: true,
      valor: {
        tipo: "lab_especial",
        descripcion: "Solicitar PCR de tuberculosis",
        datos: { escrito: true },
        nombre: "Solicitar PCR de tuberculosis",
      },
    });
    if (!r.ok) return;
    const p = { tipo: r.valor.tipo, descripcion: r.valor.descripcion!, datos: r.valor.datos };
    expect(textoBasePendiente(p)).toBe("Solicitar PCR de tuberculosis");
    expect(formatoDelPrimerTiempo(p)).toBe("estudios");
    expect(textoBasePendiente({ ...p, solicitud })).toBe(
      "Recabar resultado: Solicitar PCR de tuberculosis",
    );
    expect(categoriaDe(p)).toBe("laboratorio");
  });

  it("sin categoría es un pendiente simple (lo de siempre, un solo paso)", () => {
    const r = armarPedido({ texto: "Llamar al familiar" }, etiqueta);
    expect(r).toEqual({
      ok: true,
      valor: { tipo: "otro", descripcion: "Llamar al familiar", nombre: "Llamar al familiar" },
    });
    expect(categoriaDe({ tipo: "otro" })).toBe("simple");
    expect(formatoDelPrimerTiempo({ tipo: "otro" })).toBeNull();
  });

  it("imagen y envío a otra unidad: su hoja de siempre", () => {
    const img = armarPedido({ texto: "TAC de columna", categoria: "imagen" }, etiqueta);
    const env = armarPedido({ texto: "Envío a Oncología", categoria: "otra_unidad" }, etiqueta);
    expect(img.ok && img.valor.tipo).toBe("rx_control");
    expect(env.ok && env.valor.tipo).toBe("otra_unidad");
    if (env.ok)
      expect(
        textoRecabar({
          tipo: "otra_unidad",
          descripcion: "Envío a Oncología",
          datos: env.valor.datos,
          solicitud,
        }),
      ).toBe("Esperar respuesta: Envío a Oncología");
  });

  it("la interconsulta escrita pide servicio y ámbito", () => {
    expect(armarPedido({ texto: "Valorar anemia", categoria: "interconsulta" }, etiqueta)).toEqual({
      ok: false,
      error: "Elige a qué servicio.",
    });
    const r = armarPedido(
      {
        texto: "Valorar anemia",
        categoria: "interconsulta",
        interconsulta: { servicio: "Hematología", ambito: "fuera" },
      },
      etiqueta,
    );
    expect(r.ok && r.valor.datos).toEqual({
      escrito: true,
      servicio: "Hematología",
      ambito: "fuera",
      formato: "referencia",
    });
    expect(r.ok && r.valor.nombre).toBe("Valorar anemia");
  });

  it("rechaza lo mal formado", () => {
    expect(armarPedido({ texto: "   " }, etiqueta).ok).toBe(false);
    expect(armarPedido({ texto: "x", categoria: "sin_formato" }, etiqueta).ok).toBe(false);
    expect(armarPedido(null, etiqueta).ok).toBe(false);
    expect(armarPedido({ tipo: "interconsulta" }, etiqueta).ok).toBe(false);
  });
});

describe("«Valoración o interconsulta» con su servicio", () => {
  it("dentro → 4-30-200; fuera → 4-30-8", () => {
    expect(formatoDeAmbito("dentro")).toBe("servicios");
    expect(formatoDeAmbito("fuera")).toBe("referencia");
  });

  it("se llama con el servicio en todas partes", () => {
    const r = armarPedido(
      { tipo: "interconsulta", interconsulta: { servicio: "Medicina Interna", ambito: "dentro" } },
      etiqueta,
    );
    expect(r).toEqual({
      ok: true,
      valor: {
        tipo: "interconsulta",
        descripcion: "Medicina Interna",
        datos: { servicio: "Medicina Interna", ambito: "dentro", formato: "servicios" },
        nombre: "Interconsulta a Medicina Interna",
      },
    });
    if (!r.ok) return;
    const p = {
      tipo: "interconsulta" as const,
      descripcion: "Medicina Interna",
      datos: r.valor.datos,
    };
    expect(textoBasePendiente(p)).toBe("Interconsulta a Medicina Interna");
    expect(formatoDelPrimerTiempo(p)).toBe("servicios");
    expect(textoBasePendiente({ ...p, solicitud })).toBe(
      "Revisar si ya contestó la interconsulta a Medicina Interna",
    );
    const fuera = {
      ...p,
      datos: { servicio: "Cardiología", ambito: "fuera", formato: "referencia" },
    };
    expect(formatoDelPrimerTiempo(fuera)).toBe("referencia");
    expect(nombreInterconsulta("Cardiología", "fuera")).toBe(
      "Interconsulta a Cardiología · fuera de la unidad",
    );
    // Las de antes (solo texto): pendiente de su tipo, con la 4-30-200.
    expect(formatoDelPrimerTiempo({ tipo: "interconsulta", datos: {} })).toBe("servicios");
    expect(interconsultaDe({ servicio: "Neurología" })).toBeNull();
  });

  it("prellena el servicio que ya viene en el texto", () => {
    expect(servicioEnTexto("Solicitar valoración por medicina interna", SERVICIOS_DE_FABRICA)).toBe(
      "Medicina interna",
    );
    expect(servicioEnTexto("Llamar al familiar", SERVICIOS_DE_FABRICA)).toBeNull();
  });
});

describe("donadores: cuántos paquetes", () => {
  it("«Se requieren 2 paquetes globulares, gestionar donación de sangre»", () => {
    expect(leyendaDonacion(2)).toBe(
      "Se requieren 2 paquetes globulares · gestionar donación de sangre",
    );
    expect(leyendaDonacion(1, "O+")).toBe(
      "Se requieren 1 paquete globular · gestionar donación de sangre · tipo O+",
    );
  });

  it("pide 1 a 10 y el tipo de sangre solo si se dijo", () => {
    const r = armarPedido(
      { tipo: "donadores", donacion: { paquetes: 3, tipoSangre: "A-" } },
      etiqueta,
    );
    expect(r.ok && r.valor).toEqual({
      tipo: "donadores",
      datos: { paquetes: 3, tipo_sangre: "A-" },
      nombre: "Donadores de sangre · 3 paquetes globulares · A-",
    });
    expect(armarPedido({ tipo: "donadores", donacion: { paquetes: 0 } }, etiqueta).ok).toBe(false);
    expect(armarPedido({ tipo: "donadores", donacion: { paquetes: 11 } }, etiqueta).ok).toBe(false);
    expect(
      armarPedido({ tipo: "donadores", donacion: { paquetes: 2, tipoSangre: "Z" } }, etiqueta).ok,
    ).toBe(false);
    expect(donacionDe({ paquetes: 4 })).toEqual({ paquetes: 4, tipoSangre: null });
    expect(donacionDe({})).toBeNull();
    expect(
      textoRecabar({ tipo: "donadores", descripcion: null, datos: { paquetes: 4 }, solicitud }),
    ).toBe("Confirmar donadores · 4 paquetes globulares");
  });

  it("un rápido sin preguntas sigue igual", () => {
    expect(armarPedido({ tipo: "curacion" }, etiqueta)).toEqual({
      ok: true,
      valor: { tipo: "curacion", nombre: ETIQUETA_PENDIENTE.curacion },
    });
  });
});
