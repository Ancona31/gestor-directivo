import { describe, expect, it } from "vitest";
import { AHORA, filaPrueba, horasAntes } from "@/lib/dominio/censo/fixtura.test-util";
import type { CensoCrudo } from "@/lib/dominio/censo";
import { armarCensoCongelado } from "./historial";
import { datosDelImpreso } from "./impreso";

function crudo(): CensoCrudo {
  return {
    fecha_bitacora: "2026-11-29",
    desde: "2026-11-29T13:00:00Z",
    hasta: "2026-11-30T13:00:00Z",
    generado_en: AHORA.toISOString(),
    servicio: { id: "s", nombre: "Ortopedia de prueba" },
    config: {},
    ocupacion: { estancias_activas: 1, en_cama_ajena: 0, camas_censables: 10, porcentaje: 10 },
    contadores_base: { ingresos: 1, egresos: 0, cirugias_realizadas: 0 },
    pacientes: [filaPrueba({ ingreso_en: horasAntes(48) })],
    egresos_del_dia: [],
    cirugias_dia_previo: [],
  };
}

describe("historial de censos: la copia se arma como el censo de entonces", () => {
  it("con «ahora» = la hora de la toma y las lecturas guardadas", () => {
    const tomado = AHORA.toISOString();
    const { censo, guardia } = armarCensoCongelado(
      {
        censo: crudo(),
        asignaciones: [],
        solicitudes: [],
        prioritarios: { activos: [] },
        hilos: {},
        altas: [],
        guardia: { configurada: false },
      },
      tomado,
    );
    expect(censo.servicio?.nombre).toBe("Ortopedia de prueba");
    expect(censo.pacientes).toHaveLength(1);
    expect(censo.contadores.hospitalizados).toBe(1);
    expect(guardia).toBeNull();
    // El papel de la copia sale de lo mismo que el del censo de hoy.
    const datos = datosDelImpreso(censo, { unidad: null, guardia, ahora: new Date(tomado) });
    expect(datos.pacientes[0].nombre).toBe(censo.pacientes[0].paciente.nombre);
    expect(datos.generadoEn?.toISOString()).toBe(tomado);
  });

  it("sin contenido del censo no inventa nada", () => {
    expect(() => armarCensoCongelado({}, AHORA.toISOString())).toThrow();
    expect(() => armarCensoCongelado(null, AHORA.toISOString())).toThrow();
  });
});
