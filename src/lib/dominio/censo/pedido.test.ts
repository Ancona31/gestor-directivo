import { describe, expect, it } from "vitest";
import { formatoDelPrimerTiempo, textoRecabar } from "./ciclo";
import { textoBasePendiente } from "./etiquetas";
import {
  armarPedido,
  CATEGORIA_INICIAL,
  CATEGORIAS_ESCRITAS,
  categoriaDe,
  donacionDe,
  formatoDeAmbito,
  interconsultaDe,
  leyendaDonacion,
  nombreEscrito,
  nombreInterconsulta,
  servicioEnTexto,
  SERVICIOS_DE_FABRICA,
} from "./pedido";

const solicitud = {
  modo: "impresa" as const,
  folio: 1,
  formato: null,
  formatoEmitidoId: null,
  desde: "2026-12-04T10:00:00Z",
  por: null,
};

describe("tipos del pendiente escrito (u2, 4-dic; n1, 6-dic)", () => {
  it("son los diez de la lista, con «Pendiente simple» elegido al abrir (no «sin formato»)", () => {
    expect(CATEGORIAS_ESCRITAS.map((c) => c.titulo)).toEqual([
      "Pendiente simple",
      "Laboratorio",
      "Hb posquirúrgica",
      "Estudio de imagen",
      "Valoración o interconsulta",
      "Transfundir",
      "Curación",
      "Material de osteosíntesis",
      "Envío a otra unidad",
      "Donadores",
    ]);
    expect(CATEGORIA_INICIAL).toBe("simple");
    expect(CATEGORIAS_ESCRITAS.some((c) => /sin formato/i.test(c.titulo))).toBe(false);
  });

  it("«Solicitar PCR de tuberculosis» como Laboratorio sale con ese nombre y nace en dos tiempos", () => {
    const r = armarPedido({ texto: "  Solicitar PCR  de tuberculosis ", categoria: "laboratorio" });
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
    const r = armarPedido({ texto: "Llamar al familiar" });
    expect(r).toEqual({
      ok: true,
      // q1: también lleva la marca de escrito (admite varios abiertos; la clave del envío evita el
      // doble toque).
      valor: {
        tipo: "otro",
        descripcion: "Llamar al familiar",
        datos: { escrito: true },
        nombre: "Llamar al familiar",
      },
    });
    expect(categoriaDe({ tipo: "otro" })).toBe("simple");
    expect(formatoDelPrimerTiempo({ tipo: "otro" })).toBeNull();
  });

  it("imagen y envío a otra unidad: su hoja de siempre", () => {
    const img = armarPedido({ texto: "TAC de columna", categoria: "imagen" });
    const env = armarPedido({ texto: "Envío a Oncología", categoria: "otra_unidad" });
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
    expect(armarPedido({ texto: "Valorar anemia", categoria: "interconsulta" })).toEqual({
      ok: false,
      error: "Elige a qué servicio.",
    });
    const r = armarPedido({
      texto: "Valorar anemia",
      categoria: "interconsulta",
      interconsulta: { servicio: "Hematología", ambito: "fuera" },
    });
    expect(r.ok && r.valor.datos).toEqual({
      escrito: true,
      servicio: "Hematología",
      ambito: "fuera",
      formato: "referencia",
    });
    expect(r.ok && r.valor.nombre).toBe("Valorar anemia");
  });

  it("rechaza lo mal formado", () => {
    expect(armarPedido({ texto: "   " }).ok).toBe(false);
    expect(armarPedido({ texto: "x", categoria: "sin_formato" }).ok).toBe(false);
    expect(armarPedido(null).ok).toBe(false);
    expect(armarPedido({ tipo: "interconsulta" }).ok).toBe(false);
    // n1: ya no hay rápidos sin texto.
    expect(armarPedido({ tipo: "curacion" })).toEqual({
      ok: false,
      error: "Escribe el pendiente.",
    });
  });
});

describe("«Valoración o interconsulta» con su servicio", () => {
  it("dentro → 4-30-200; fuera → 4-30-8", () => {
    expect(formatoDeAmbito("dentro")).toBe("servicios");
    expect(formatoDeAmbito("fuera")).toBe("referencia");
  });

  it("las de antes (rápidas: el servicio era su texto) se siguen llamando con el servicio", () => {
    const r = {
      ok: true as const,
      valor: { datos: { servicio: "Medicina Interna", ambito: "dentro", formato: "servicios" } },
    };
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

  it("pide 1 a 10 y el tipo de sangre solo si se dijo; el texto lleva sus paquetes", () => {
    const pedir = (donacion: unknown) =>
      armarPedido({
        texto: "Donadores para la cirugía del lunes",
        categoria: "donadores",
        donacion,
      });
    const r = pedir({ paquetes: 3, tipoSangre: "A-" });
    expect(r.ok && r.valor).toEqual({
      tipo: "donadores",
      descripcion: "Donadores para la cirugía del lunes",
      datos: { escrito: true, paquetes: 3, tipo_sangre: "A-" },
      nombre: "Donadores para la cirugía del lunes · 3 paquetes globulares · A-",
    });
    if (r.ok) {
      const p = {
        tipo: "donadores" as const,
        descripcion: r.valor.descripcion,
        datos: r.valor.datos,
      };
      expect(textoBasePendiente(p)).toBe(
        "Donadores para la cirugía del lunes · 3 paquetes globulares · A-",
      );
      expect(textoBasePendiente({ ...p, solicitud })).toBe(
        "Confirmar que llegaron: Donadores para la cirugía del lunes",
      );
    }
    expect(pedir({ paquetes: 0 }).ok).toBe(false);
    expect(pedir({ paquetes: 11 }).ok).toBe(false);
    expect(pedir(undefined)).toEqual({ ok: false, error: "Elige cuántos paquetes (1 a 10)." });
    expect(pedir({ paquetes: 2, tipoSangre: "Z" }).ok).toBe(false);
    expect(donacionDe({ paquetes: 4 })).toEqual({ paquetes: 4, tipoSangre: null });
    expect(donacionDe({})).toBeNull();
    // Los de antes (rápidos, sin texto) se siguen leyendo igual.
    expect(
      textoBasePendiente({ tipo: "donadores", descripcion: null, datos: { paquetes: 4 } }),
    ).toBe("Donadores de sangre · 4 paquetes globulares");
    expect(
      textoRecabar({ tipo: "donadores", descripcion: null, datos: { paquetes: 4 }, solicitud }),
    ).toBe("Confirmar donadores · 4 paquetes globulares");
  });
});

describe("cada tipo con su texto (n1): lo que todos leen", () => {
  it("el texto tal cual; con conector o número, el nombre del tipo delante", () => {
    expect(nombreEscrito("curacion", "De herida quirúrgica cada 24 h")).toBe(
      "Curación de herida quirúrgica cada 24 h",
    );
    expect(nombreEscrito("curacion", "Curación de herida con foto")).toBe(
      "Curación de herida con foto",
    );
    expect(nombreEscrito("transfundir", "2 paquetes globulares antes de la cirugía")).toBe(
      "Transfundir 2 paquetes globulares antes de la cirugía",
    );
    expect(nombreEscrito("hb_posquirurgica", "a las 6 h del posquirúrgico")).toBe(
      "Hb posquirúrgica a las 6 h del posquirúrgico",
    );
    expect(nombreEscrito("laboratorio", "Solicitar PCR de tuberculosis")).toBe(
      "Solicitar PCR de tuberculosis",
    );
    expect(nombreEscrito("simple", "de nuevo llamar al familiar")).toBe(
      "de nuevo llamar al familiar",
    );
    expect(nombreEscrito("material", "Para placa LCP de 8 orificios")).toBe(
      "Material de osteosíntesis para placa LCP de 8 orificios",
    );
  });

  it("curación, transfundir, material y Hb se guardan con su tipo, su texto y la marca de escrito", () => {
    const casos = [
      ["curacion", "curacion"],
      ["transfundir", "transfundir"],
      ["material", "material_osteosintesis"],
      ["hb_posquirurgica", "hb_posquirurgica"],
    ] as const;
    for (const [categoria, tipo] of casos) {
      const r = armarPedido({ texto: "Lo que dijo el jefe", categoria });
      expect(r).toEqual({
        ok: true,
        valor: {
          tipo,
          descripcion: "Lo que dijo el jefe",
          datos: { escrito: true },
          nombre: "Lo que dijo el jefe",
        },
      });
      if (r.ok) expect(categoriaDe({ tipo, datos: r.valor.datos })).toBe(categoria);
    }
  });

  it("ninguno se lee solo por su tipo: en el segundo tiempo sigue el texto", () => {
    const escrito = { escrito: true };
    expect(
      textoBasePendiente({
        tipo: "transfundir",
        descripcion: "Transfundir 2 paquetes globulares",
        datos: escrito,
        solicitud,
      }),
    ).toBe("Transfundir 2 paquetes globulares · solicitud impresa, en espera de paquetes");
    expect(
      textoBasePendiente({
        tipo: "hb_posquirurgica",
        descripcion: "Hb de control a las 6 h",
        datos: escrito,
        solicitud,
      }),
    ).toBe("Recabar resultado: Hb de control a las 6 h");
    expect(
      textoBasePendiente({
        tipo: "material_osteosintesis",
        descripcion: "Placa LCP 4.5",
        datos: escrito,
        solicitud,
      }),
    ).toBe("Confirmar que llegó: Placa LCP 4.5");
    expect(
      textoBasePendiente({ tipo: "curacion", descripcion: "Curación de herida", datos: escrito }),
    ).toBe("Curación de herida");
    // Los de antes, sin texto, se siguen leyendo por su tipo.
    expect(textoBasePendiente({ tipo: "curacion", descripcion: null })).toBe("Curación");
    expect(textoBasePendiente({ tipo: "transfundir", descripcion: null, solicitud })).toBe(
      "Transfundir · solicitud impresa, en espera de paquetes",
    );
  });
});
