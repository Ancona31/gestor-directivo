/** Fila del censo ficticia para pruebas ("Paciente Prueba", NSS que empiezan con 99). */
import type { FilaCenso } from "./fila";

export const AHORA = new Date("2026-11-29T18:00:00Z");
export const horasAntes = (h: number) => new Date(AHORA.getTime() - h * 3_600_000).toISOString();

export function filaPrueba(cambios: Partial<FilaCenso> = {}): FilaCenso {
  return {
    estancia_id: "e-1",
    version: 1,
    paciente: {
      id: "p-1",
      nombre: "Paciente Prueba 01",
      nss: "9900000001",
      nss_completo: "99000000019",
      agregado: "1M1980OR",
      sexo: "M",
      fecha_nacimiento: null,
      edad: 46,
      tipo_sangre: null,
      alergias: [],
      sin_alergias_conocidas: true,
      provisional: false,
    },
    cama: "101",
    via_ingreso: "urgencias",
    via_ingreso_detalle: null,
    ingreso_en: horasAntes(30),
    dias_estancia: 1,
    dias_esperados: 7,
    diagnostico: { cie10: "S72.0", descripcion: "Fractura del cuello del fémur", texto: null },
    comorbilidades: [],
    comorbilidad_otra: null,
    estudios_imagen: [],
    anticoagulante: false,
    anticoagulante_detalle: null,
    grave: false,
    grave_motivo: null,
    grave_desde: null,
    impedimentos: [],
    estado: "recien_ingresado",
    estado_desde: horasAntes(30),
    estado_motivo: null,
    estado_manual: false,
    prealta_hasta: null,
    medico_tratante: { id: "m-1", nombre: "Dr. Prueba Uno" },
    reingreso: null,
    envio_tercer_nivel: null,
    horas_alta_demorada: null,
    labs: { hb: null, tp: null, plaquetas: null, glucosa: null, tsh: null },
    hb_posquirurgica: null,
    valoraciones: { vpo: null, vpa: null },
    pendientes: [],
    a_cargo_otro_servicio: null,
    semaforo: {
      color: "amarillo",
      motivos: [{ clave: "falta_hb", nivel: "amarillo", texto: "Falta hemoglobina" }],
    },
    cirugia: null,
    meta_tiempo: { nombre: "Fractura de cadera", horas_amarillo: 24, horas_rojo: 48 },
    ...cambios,
  };
}
