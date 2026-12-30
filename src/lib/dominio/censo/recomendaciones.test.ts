import { describe, expect, it } from "vitest";
import {
  avisoLabs,
  estadoProgramar,
  evidenciaProgramar,
  leyendaDetencion,
  leyendasDeListo,
  MOTIVOS_DETENCION,
  recomendacionesDe,
  textoDetencion,
  textoRecomendaciones,
} from "./recomendaciones";
import { rutaProgramar } from "./programacion";
import type { DetencionProgramar, JuicioProtocolo } from "./fila";
import type { VigenciaLabs } from "./vigencia";

const val = (
  resultado: "apto" | "apto_con_recomendaciones" | "no_apto",
  nota: string | null = null,
) => ({ valoracion_id: "v1", resultado, fecha: "2026-12-02", riesgo: null, nota });
const vig = (restantes: number | null, vence_el: string | null = "2026-12-28"): VigenciaLabs => ({
  aplica: true,
  dias: 30,
  labs: {},
  vence_el,
  restantes,
  vencidos: [],
});
const det = (d: Partial<DetencionProgramar>): DetencionProgramar => ({
  id: "d",
  motivo: "material",
  texto: null,
  desde: "2026-11-30T15:00:00Z",
  por: null,
  pendiente_id: "p",
  bloquea: false,
  puede_deshacer: false,
  ...d,
});

describe("recomendaciones (entrega 1)", () => {
  it("solo las de «Apto con recomendaciones», con su texto escrito", () => {
    const r = recomendacionesDe({
      vpo: val("apto"),
      vpa: { ...val("apto_con_recomendaciones", "  2 paquetes globulares "), fecha: "2026-12-03" },
    });
    expect(r).toEqual([
      {
        tipo: "vpa",
        titulo: "VPA · Anestesiología",
        dia: "3 dic",
        texto: "2 paquetes globulares",
        valoracionId: "v1",
      },
    ]);
    expect(textoRecomendaciones(r)).toBe("VPA: 2 paquetes globulares");
  });
  it("las de antes sin texto lo dicen; sin valoraciones, nada", () => {
    const r = recomendacionesDe({ vpo: val("apto_con_recomendaciones"), vpa: null });
    expect(r[0].texto).toBeNull();
    expect(textoRecomendaciones(r)).toBe("VPO: sin texto capturado");
    expect(recomendacionesDe(null)).toEqual([]);
  });
});

describe("programar sin pregunta (entrega 2)", () => {
  it("la evidencia del renglón", () => {
    expect(
      evidenciaProgramar({
        valoraciones: {
          vpo: val("apto"),
          vpa: { ...val("apto_con_recomendaciones", "x"), fecha: "2026-12-03" },
        },
        vigencia_labs: vig(25),
      }),
    ).toBe("VPO apto 2 dic · VPA apto c/rec. 3 dic · labs vigentes hasta el 28 dic");
    expect(evidenciaProgramar({ valoraciones: { vpo: null, vpa: null } })).toBe(
      "Protocolo completo",
    );
    const protocolo = { sin_protocolo_completo: {} } as Pick<
      JuicioProtocolo,
      "sin_protocolo_completo"
    >;
    expect(evidenciaProgramar({ valoraciones: { vpo: null, vpa: null }, protocolo })).toBe(
      "Sin protocolo completo",
    );
  });
  it("aviso de labs que vencen pronto (vencidos no: eso ya lo hace la base)", () => {
    expect(avisoLabs(vig(3))).toBe("Labs vencen en 3 días");
    expect(avisoLabs(vig(1))).toBe("Labs vencen mañana");
    expect(avisoLabs(vig(0))).toBe("Labs vencen hoy");
    expect(avisoLabs(vig(4))).toBeNull();
    expect(avisoLabs(vig(-1))).toBeNull();
    expect(avisoLabs({ ...vig(2), aplica: false })).toBeNull();
    expect(avisoLabs(null)).toBeNull();
  });
  it("leyendas por días de calendario de la unidad, no por horas", () => {
    // 30 nov 09:00 de Mérida → 3 dic 08:00: 3 días.
    expect(leyendaDetencion(det({}), "2026-12-03T14:00:00Z")).toBe("Espera material · 3 d");
    expect(
      leyendaDetencion(
        det({ motivo: "piel_infeccion", desde: "2026-12-03T13:00:00Z" }),
        "2026-12-03T23:00:00Z",
      ),
    ).toBe("Piel o infección · hoy");
  });
  it("listo o le falta: protocolo vivo y lo que bloquea; material no saca de Listos", () => {
    const base = {
      condicion: "listo" as const,
      motivos: [],
      ahora: { cumple: true, motivos: [] },
    };
    expect(estadoProgramar({ ...base, detenciones: [det({})] })).toEqual({
      condicion: "listo",
      falta: [],
    });
    expect(
      estadoProgramar({
        ...base,
        detenciones: [det({ motivo: "piel_infeccion", texto: "curación diaria", bloquea: true })],
      }),
    ).toEqual({ condicion: "le_falta", falta: ["Piel o infección en el sitio: curación diaria"] });
    expect(
      estadoProgramar({ ...base, ahora: { cumple: false, motivos: ["Laboratorios vencidos"] } }),
    ).toEqual({ condicion: "le_falta", falta: ["Laboratorios vencidos"] });
    expect(
      leyendasDeListo(
        { detenciones: [det({}), det({ motivo: "otro", texto: "x", bloquea: true })] },
        "2026-12-03T14:00:00Z",
      ),
    ).toEqual(["Espera material · 3 d"]);
    // «Sin tiempo quirúrgico» ya no es un motivo (0466).
    expect(MOTIVOS_DETENCION.map((m) => m.motivo)).toEqual(["material", "piel_infeccion", "otro"]);
    expect(textoDetencion({ motivo: "material", texto: null })).toBe(
      MOTIVOS_DETENCION.find((m) => m.motivo === "material")!.titulo,
    );
  });
  it("la ruta del renglón es la ficha en su pendiente", () => {
    expect(rutaProgramar({ estancia_id: "e", pendiente_id: "p" })).toBe(
      "/censo?paciente=e&pendiente=p",
    );
  });
});
