import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { datosDelImpreso } from "@/lib/datos/censo/impreso";
import { armarCenso } from "@/lib/datos/censo/lectura";
import { armarTablero } from "../tablero";
import type { CensoCrudo, HoyEnElPisoCrudo, OcupacionCruda } from "./fila";
import { AHORA, filaPrueba } from "./fixtura.test-util";
import { ocupacionDe } from "./ocupacion";

/**
 * Ata SQL y TypeScript (cierre de Piso, hallazgo 9): la prueba SQL
 * supabase/tests/243_ocupacion_una_definicion.sql comprueba que app.ocupacion_servicio da EXACTAMENTE
 * el JSON entre $fixtura$ … $fixtura$ para su escenario (un paciente en cada situación). Aquí se lee
 * ese mismo texto del archivo SQL y se comprueba que el tablero, el encabezado del censo y el impreso
 * muestran esas cifras sin recontar nada. Si alguien cambia la definición en la base, cambia el JSON
 * y esta prueba obliga a revisar las cuatro pantallas.
 */
const SQL = readFileSync(
  new URL("../../../../supabase/tests/243_ocupacion_una_definicion.sql", import.meta.url),
  "utf8",
);
const FIXTURA = JSON.parse(
  /\$fixtura\$(\{[\s\S]*?)\$fixtura\$::jsonb/.exec(SQL)![1],
) as Required<OcupacionCruda>;

// Ocho pacientes del escenario (las filas solo importan para contar hospitalizados).
const filas = Array.from({ length: 8 }, (_, i) => filaPrueba({ estancia_id: `e${i}` }));
const censo: CensoCrudo = {
  fecha_bitacora: "2026-11-30",
  desde: "2026-11-30T13:00:00Z",
  hasta: "2026-12-01T13:00:00Z",
  generado_en: AHORA.toISOString(),
  servicio: { id: "s", nombre: "Ortopedia Prueba" },
  config: {},
  ocupacion: FIXTURA,
  contadores_base: { ingresos: 0, egresos: 0, cirugias_realizadas: 0 },
  pacientes: filas,
  egresos_del_dia: [],
  cirugias_dia_previo: [],
};
const hoy: HoyEnElPisoCrudo = {
  guardia: { fecha: "2026-11-30", desde: "2026-11-30T13:00:00Z", hasta: "2026-12-01T13:00:00Z" },
  generado_en: AHORA.toISOString(),
  graves: [],
  ingresos: { total: 0, con_pendientes: 0, sin_cama: 0, lista: [] },
  cirugias_hoy: { programadas: 0, realizadas: 0, suspendidas: 0, por_operar: 0, lista: [] },
  pendientes_por_tipo: [],
  salidas: { por_egresar: [], altas_detenidas: [], prealtas: [] },
  preparar_manana: [],
  ocupacion: FIXTURA,
};

describe("ocupación: una sola definición (0243) en tablero, encabezado e impreso", () => {
  it("la fixtura es la del escenario SQL: 8 a cargo, carga real 7 de 4, camas propias 3 de 4", () => {
    expect(FIXTURA).toMatchObject({
      pacientes: 8,
      carga_real: 7,
      carga_real_pct: 175,
      camas_propias_ocupadas: 3,
      camas_propias_pct: 75,
      camas_censables: 4,
    });
  });

  it("el tablero muestra lo de la base", () => {
    const t = armarTablero(hoy, censo, [], new Map());
    expect(t.cargaReal).toEqual({
      porcentaje: 175,
      aCargo: 7,
      enPiso: 3,
      // Prestadas = de otro servicio (1) + a cargo de otro (1) + fuera del catálogo (1).
      prestadas: 3,
      enUrgencias: 1,
      enRecuperacion: 0,
      enOtroLugar: 0,
      fueraSinCama: 1,
      camasPropias: { ocupadas: 3, censables: 4, porcentaje: 75 },
    });
    expect(t.ocupacion).toMatchObject({
      ocupadas: 3,
      censables: 4,
      porcentaje: 75,
      sobreocupacion: 75,
      enEspera: 1,
      enOtroServicio: 2,
      total: 8,
    });
  });

  it("el encabezado del censo y el impreso dicen lo mismo", () => {
    const c = armarCenso(censo, AHORA);
    expect(c.contadores).toMatchObject({
      hospitalizados: 8,
      enCamaAjena: 2,
      enEsperaDeCama: 1,
      fueraSinCama: 1,
      ocupacion: { ocupadas: 3, camas: 4, porcentaje: 75, cargaReal: 175, sobreocupacion: 75 },
    });
    const d = datosDelImpreso(c, { unidad: null, guardia: null, ahora: AHORA });
    expect(d.contadores).toMatchObject({
      hospitalizados: 8,
      enCamaAjena: 2,
      enEsperaDeCama: 1,
      camas: 4,
      camasPropiasOcupadas: 3,
    });
  });

  it("las reglas: el que espera no ocupa cama propia; la cama fuera del catálogo es prestada", () => {
    const o = ocupacionDe(FIXTURA);
    expect(o.camasPropias).toBe(FIXTURA.en_cama_propia + FIXTURA.fuera_cama_guardada);
    expect(o.prestadas).toBe(
      FIXTURA.prestadas + FIXTURA.a_cargo_de_otro + FIXTURA.fuera_de_catalogo,
    );
    expect(o.cargaReal).toBe(FIXTURA.pacientes - FIXTURA.fuera_sin_cama);
    expect(o.enUrgencias).toBe(1);
  });
});
