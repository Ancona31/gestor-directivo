import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { armarHistorico, type HistoricoCrudo } from "@/lib/dominio/historico-labs";
import { armarPendientesDeHoy, type LecturaPendientesDeHoy } from "@/lib/dominio/pendientes-de-hoy";
import { PlantillaCenso } from "./plantillas/censo";
import { datosCensoDemo } from "./plantillas/demo";
import { PlantillaHistoricoLabs } from "./plantillas/historico-labs";
import { PlantillaPendientesDeHoy } from "./plantillas/pendientes-de-hoy";

/** Las 16:30 UTC: 10:30 en el centro y 08:30 en Tijuana. */
const GENERADO = new Date("2026-11-28T16:30:00Z");

const comunes = {
  unidad: "Unidad de prueba",
  servicio: "Servicio de prueba",
  generadoEn: GENERADO,
};

const PAPELES: Record<string, (zona: string | null) => string> = {
  "el censo": (zona) =>
    renderToStaticMarkup(
      createElement(PlantillaCenso, { datos: { ...datosCensoDemo("2026-11-28", GENERADO), zona } }),
    ),
  "el histórico de laboratorios": (zona) =>
    renderToStaticMarkup(
      createElement(PlantillaHistoricoLabs, {
        datos: { ...comunes, historico: armarHistorico({ zona } as HistoricoCrudo), leyenda: null },
      }),
    ),
  "los pendientes": (zona) =>
    renderToStaticMarkup(
      createElement(PlantillaPendientesDeHoy, {
        datos: {
          ...comunes,
          lista: { ...armarPendientesDeHoy(VACIA), zona },
          dia: "Sábado 28 nov",
          alcance: "Todo el servicio",
          leyenda: null,
        },
      }),
    ),
};

const VACIA = {
  fecha: "2026-11-28",
  zona: null,
  generadoEn: GENERADO.toISOString(),
  servicio: null,
  pacientes: [],
  pedidos: [],
} as unknown as LecturaPendientesDeHoy;

describe.each(Object.entries(PAPELES))("%s", (_, papel) => {
  it("sale con la hora de su hospital, sin decir de dónde es", () => {
    const tijuana = papel("America/Tijuana");
    expect(tijuana).toContain("28/11/2026 08:30");
    expect(tijuana).not.toContain("28/11/2026 10:30");
    expect(tijuana).not.toContain("hora de Mérida");
    expect(papel("America/Mexico_City")).toContain("28/11/2026 10:30");
  });

  it("sin la hora de su hospital, no pone la de otro", () => {
    expect(papel(null)).not.toMatch(/28\/11\/2026 \d\d:\d\d/);
  });
});
