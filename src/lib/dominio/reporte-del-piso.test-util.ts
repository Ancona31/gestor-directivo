/**
 * Un piso ficticio para probar el reporte del piso (y dejar su muestra): `n` pacientes con un poco
 * de todo (camas propias, prestadas, espera en urgencias, graves, manejo conjunto, VPO y VPA,
 * material, listos, programados, altas, traslados, estancias largas). Datos de prueba: «Paciente
 * Prueba», NSS que empiezan con 99, nombres de personal inventados. Determinista (sin azar).
 */
import { filaPrueba } from "./censo/fixtura.test-util";
import type { CensoCrudo, FilaCenso, HoyEnElPisoCrudo, PendienteAbierto } from "./censo/fila";
import type { NodoHilo } from "./censo/hilo";
import type { MovimientoCrudo } from "./reporte-del-piso";

export const CORTE = "2026-12-05T13:40:00.000Z"; // 07:40 en Mérida

const horasAntes = (h: number) => new Date(Date.parse(CORTE) - h * 3_600_000).toISOString();

function pendiente(id: string, tipo: PendienteAbierto["tipo"]): PendienteAbierto {
  return {
    id,
    tipo,
    descripcion: null,
    origen: "manual",
    datos: {},
    creado_en: horasAntes(20),
    anterior_id: null,
  };
}

export interface PisoDePrueba {
  hoy: HoyEnElPisoCrudo;
  censo: CensoCrudo;
  hilos: Map<string, NodoHilo>;
  movimiento: MovimientoCrudo;
}

/** `n` pacientes en un servicio de `censables` camas. */
export function pisoDePrueba(n: number, censables = 30): PisoDePrueba {
  const filas: FilaCenso[] = [];
  const hilos = new Map<string, NodoHilo>();
  let propia = 0;
  for (let i = 0; i < n; i++) {
    const id = `e-${i + 1}`;
    const pend: PendienteAbierto[] = [];
    const tipo = i % 10;
    let cama: string | null;
    let cama_ajena = false;
    let espera_cama: FilaCenso["espera_cama"] = null;
    if (tipo === 7 && i % 3 === 0) {
      cama = null;
      espera_cama = { id: `w-${i}`, lugar: "urgencias", detalle: null, desde: horasAntes(4 + i) };
    } else if (propia < censables && tipo !== 8) {
      cama = String(200 + propia + (propia >= 15 ? 85 : 0));
      propia++;
    } else {
      cama = String(400 + i);
      cama_ajena = true;
    }
    if (i % 4 === 1) pend.push(pendiente(`vpo-${i}`, "vpo"));
    if (i % 5 === 2) pend.push(pendiente(`vpa-${i}`, "vpa"));
    if (i % 9 === 3) pend.push(pendiente(`mat-${i}`, "material_osteosintesis"));
    if (i % 23 === 5) pend.push(pendiente(`ref-${i}`, "otra_unidad"));
    if (i % 8 === 1) {
      hilos.set(`vpo-${i}`, {
        pendienteId: `vpo-${i}`,
        estanciaId: id,
        tipo: "vpo",
        madre: true,
        madreId: `vpo-${i}`,
        madreTipo: "vpo",
        nivel: 0,
        padreId: null,
        fase: "espera",
        quien: "Medicina interna",
        dueno: "Medicina interna",
        pelota: null,
        ultima: null,
        espera: [{ tipo: "otro", descripcion: "Ecocardiograma" } as NodoHilo["espera"][number]],
        vueltas: [{ respuesta: "no_apto" } as NodoHilo["vueltas"][number]],
        pedidoPor: null,
        valora: false,
        nacioEn: horasAntes(30 + i),
      });
    }
    const estado: FilaCenso["estado"] =
      tipo === 2
        ? "listo_para_alta"
        : tipo === 4
          ? "alta_demorada"
          : tipo === 6
            ? "en_evolucion"
            : "recien_ingresado";
    filas.push(
      filaPrueba({
        estancia_id: id,
        paciente: { ...filaPrueba().paciente, id: `p-${i}`, nombre: `Paciente Prueba ${i + 1}` },
        cama,
        cama_ajena,
        cama_censable: cama_ajena ? false : cama ? true : null,
        espera_cama,
        grave: i % 13 === 4,
        estado,
        dias_estancia: (i * 7) % 26,
        pendientes: pend,
        manejo_conjunto:
          i % 17 === 6
            ? {
                id: `mc-${i}`,
                servicio: "Medicina interna",
                motivo: null,
                origen: "pasa",
                desde: horasAntes(40),
              }
            : null,
        envio_tercer_nivel: i % 29 === 11 ? { fecha: null, folio: null, destino: null } : null,
        programar:
          i % 6 === 5
            ? {
                pendiente_id: `pg-${i}`,
                desde: horasAntes(50),
                condicion: "listo",
                motivos: [],
                ahora: { cumple: true, motivos: [] },
                listo_desde: horasAntes(30),
                le_falta_desde: null,
                detenciones: [],
              }
            : null,
        cirugia:
          i % 11 === 10
            ? {
                id: `cx-${i}`,
                estado: "programada",
                entrada_quirofano: null,
                salida_quirofano: null,
                sangrado_ml: null,
                procedimiento: null,
                fecha_programada: "2026-12-07",
                salida: null,
              }
            : null,
      }),
    );
  }
  const urgencias = filas.filter((f) => f.espera_cama).length;
  const prestadas = filas.filter((f) => f.cama_ajena).length;
  const aCargo = filas.length;
  const breve = (f: FilaCenso) => ({ estancia_id: f.estancia_id, nombre: "", cama: f.cama });
  const ocupacion = {
    estancias_activas: propia,
    en_cama_ajena: prestadas,
    camas_censables: censables,
    porcentaje: Math.round((1000 * propia) / censables) / 10,
    en_espera_cama: urgencias,
    en_espera_recuperacion: 0,
    en_espera_otro_lugar: 0,
    sobreocupacion: Math.max(0, Math.round((100 * aCargo) / censables) - 100),
    pacientes: aCargo,
    carga_real: aCargo,
    carga_real_pct: Math.round((100 * aCargo) / censables),
    camas_propias_ocupadas: propia,
    camas_propias_pct: Math.round((100 * propia) / censables),
    fuera_de_catalogo: 0,
    fuera_sin_cama: 0,
  };
  const ingresos = (total: number) => ({ total, con_pendientes: 0, sin_cama: 0, lista: [] });
  const hoy: HoyEnElPisoCrudo = {
    guardia: { fecha: "2026-12-05", desde: horasAntes(0.67), hasta: horasAntes(-23.3) },
    generado_en: CORTE,
    guardia_anterior: {
      fecha: "2026-12-04",
      desde: horasAntes(24.67),
      hasta: horasAntes(0.67),
      ingresos: ingresos(Math.min(6, n)),
      cirugias: { programadas: 0, realizadas: 0, suspendidas: 0, por_operar: 0, lista: [] },
    },
    graves: filas.filter((f) => f.grave).map((f) => ({ ...breve(f), motivo: null, desde: null })),
    ingresos: ingresos(Math.min(1, n)),
    cirugias_hoy: { programadas: 0, realizadas: 0, suspendidas: 0, por_operar: 0, lista: [] },
    pendientes_por_tipo: [],
    salidas: {
      por_egresar: filas
        .filter((f) => f.estado === "listo_para_alta")
        .map((f) => ({
          ...breve(f),
          estado: f.estado,
          desde: horasAntes(3),
          ambulancia_sugerida: false,
        })),
      altas_detenidas: filas
        .filter((f) => f.estado === "alta_demorada")
        .map((f, i) => ({
          ...breve(f),
          causa: i % 2 ? null : "Espera familiar",
          dias_cama_perdidos: 1,
        })),
      prealtas: [],
    },
    preparar_manana: [],
    ocupacion,
  };
  const censo: CensoCrudo = {
    fecha_bitacora: "2026-12-05",
    desde: hoy.guardia.desde,
    hasta: hoy.guardia.hasta,
    generado_en: CORTE,
    zona_horaria: "America/Mexico_City",
    servicio: { id: "s-1", nombre: "Traumatología y Ortopedia" },
    config: {},
    ocupacion,
    contadores_base: { ingresos: Math.min(6, n), egresos: 0, cirugias_realizadas: 0 },
    pacientes: filas,
    egresos_del_dia: [],
    cirugias_dia_previo: [],
  };
  const egresos = (altas: number, defunciones: number) => ({
    fecha: "2026-12-04",
    desde: horasAntes(24.67),
    hasta: horasAntes(0.67),
    altas,
    altas_voluntarias: 0,
    defunciones,
    traslados: 0,
    cambio_servicio: 0,
  });
  const movimiento: MovimientoCrudo = {
    dia: "2026-12-05",
    zona_horaria: "America/Mexico_City",
    generado_en: CORTE,
    ayer: egresos(Math.min(5, n), 0),
    hoy: { ...egresos(0, 0), fecha: "2026-12-05" },
    // Una serie viva cada 9 pacientes; cada 18, sin hacer en su último periodo (2 seguidas de 3).
    series: filas
      .filter((_, i) => i % 9 === 0)
      .map((f, j) => ({
        estancia_id: f.estancia_id,
        omisiones: j % 2 === 0 ? 3 : 0,
        seguidas: j % 2 === 0 ? 2 : 0,
      })),
    firma: { nombre: "Dr. Jefe de Prueba", suplente: false },
  };
  return { hoy, censo, hilos, movimiento };
}
