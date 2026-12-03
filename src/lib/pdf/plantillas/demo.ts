/**
 * Datos de demostración para los formatos impresos. TODO es ficticio y se
 * nota: "Paciente Prueba NN", "Dr. Prueba Uno", NSS generados con verificador
 * válido, dominios .invalid. Nunca usar datos reales aquí.
 */
import { generarNssDePrueba } from "@/lib/dominio/nss";
import { estanciaProlongada } from "@/lib/dominio/laboratorios";
import { logoDePrueba } from "../logoDePrueba";
import type { Membrete } from "../membrete";
import type { MembreteCenso } from "../membrete-censo";
import { sumarDias } from "../formato";
import type {
  CirugiaDiaPrevio,
  DatosCenso,
  EstadoCenso,
  LaboratoriosCenso,
  PacienteCenso,
  TipoSangre,
  ValoracionCenso,
  ViaIngreso,
} from "./censo-datos";
import type { DatosHojaCirugia } from "./hoja-cirugia-datos";

export const LEYENDA_DEMO = "DATOS DE PRUEBA";
const COLOR_DEMO = "#1F5D50";

export function membreteDemo(): Membrete {
  return {
    color: COLOR_DEMO,
    logo: logoDePrueba(COLOR_DEMO),
    unidad: "Hospital General de Demostración",
    servicio: "Traumatología y Ortopedia · servicio de prueba",
    responsable: "Dr. Prueba Jefe · Jefe de servicio",
  };
}

/** Membrete institucional de demostración: dos logos genéricos y leyendas ficticias. */
export function membreteCensoDemo(): MembreteCenso {
  return {
    imagenIzquierda: { src: logoDePrueba(COLOR_DEMO), alto: 22 },
    imagenDerecha: { src: logoDePrueba("#7A5C1E"), alto: 22 },
    titulos: [
      "Institución de Salud de Demostración",
      "Órgano de Operación de Prueba",
      "Hospital General de Demostración",
    ],
    colorBanda: "#1F4E3D",
    organo: "Órgano de prueba",
    unidad: "Hospital General de Demostración",
    servicio: "Traumatología y Ortopedia",
    responsable: "Dr. Prueba Jefe",
  };
}

const MEDICOS = ["Dr. Prueba Uno", "Dra. Prueba Dos", "Dr. Prueba Tres"];

const nombre = (n: number) => `Paciente Prueba ${String(n).padStart(2, "0")}`;

/** Labs: [hb, tp, plaquetas, glucosa, tsh], cada uno [valor, díasAtrás] o null. */
type L = [number, number] | null;
interface Caso {
  dx: string;
  cie: string;
  com?: string[];
  estado: EstadoCenso;
  motivo?: string;
  qx?: number; // días a la cirugía programada
  pend: string[];
  labs: [L, L, L, L, L?];
  vpo?: [ValoracionCenso["resultado"], number | null, string | null];
  vpa?: [ValoracionCenso["resultado"], number | null, string | null];
  alergias?: string[];
  sac?: boolean;
  anticoag?: string;
  grave?: string;
  tercer?: [number, string];
  dias: number;
  edad: number;
  sexo: "M" | "F";
  sinNss?: boolean;
}

const CASOS: Caso[] = [
  {
    dx: "Fractura transtrocantérica de fémur derecho, Tronzo III, por caída de su propia altura",
    cie: "S72.1",
    com: ["HAS", "DM2", "ERC KDIGO 3b"],
    estado: "en_evolucion",
    motivo: "Manejo conjunto con medicina interna: desaturación, probable TEP",
    pend: [
      "Angiotomografía de tórax",
      "Interconsulta a medicina interna: actualizar plan",
      "Donadores de sangre (2)",
    ],
    labs: [
      [8.4, 0],
      [16.2, 0],
      [138000, 0],
      [246, 0],
    ],
    vpo: ["no_apto", 1, "Goldman III"],
    vpa: ["pendiente", null, null],
    anticoag: "Enoxaparina 60 mg c/24 h",
    grave: "Desaturación al 86 %, en vigilancia estrecha",
    dias: 11,
    edad: 84,
    sexo: "F",
  },
  {
    dx: "Fractura expuesta de tibia y peroné izquierdos, Gustilo IIIA, politrauma por accidente en motocicleta",
    cie: "S82.2",
    estado: "en_evolucion",
    motivo: "Aseo quirúrgico seriado",
    pend: [
      "Aseo quirúrgico y desbridamiento",
      "Cultivo de herida",
      "Curación diaria",
      "Transfundir 1 PG",
    ],
    labs: [
      [7.6, 0],
      [13.4, 0],
      [212000, 0],
      [128, 0],
    ],
    vpo: ["apto_con_recomendaciones", 2, "Goldman II"],
    vpa: ["apto", 2, "ASA III"],
    alergias: ["Penicilina"],
    grave: "Choque hipovolémico resuelto; vigilar Hb cada 12 h",
    dias: 4,
    edad: 29,
    sexo: "M",
  },
  {
    dx: "Fractura de radio distal derecho, AO 23-C2",
    cie: "S52.5",
    estado: "programado",
    qx: 1,
    pend: ["Confirmar material con proveedor"],
    labs: [[13.1, 1], [12.2, 1], [254000, 1], null],
    vpo: ["no_requiere", null, null],
    vpa: ["apto", 1, "ASA I"],
    sac: true,
    dias: 2,
    edad: 38,
    sexo: "F",
  },
  {
    dx: "Gonartrosis primaria bilateral grado IV de Kellgren-Lawrence, predominio derecho",
    cie: "M17.0",
    com: ["HAS", "Obesidad grado II"],
    estado: "listo_para_programar",
    pend: ["Asignar fecha de cirugía"],
    labs: [
      [12.7, 2],
      [11.8, 2],
      [301000, 2],
      [143, 2],
    ],
    vpo: ["apto", 1, "Goldman I"],
    vpa: ["apto", 1, "ASA II"],
    sac: true,
    dias: 3,
    edad: 67,
    sexo: "F",
  },
  {
    dx: "Fractura de cuello femoral izquierdo, Garden IV",
    cie: "S72.0",
    com: ["Hipotiroidismo", "Fibrilación auricular"],
    estado: "recien_ingresado",
    pend: [
      "Tomar TSH",
      "Tele de tórax",
      "Electrocardiograma",
      "Valoración por medicina interna",
      "Suspender anticoagulante y control de TP",
    ],
    labs: [
      [11.2, 0],
      [18.9, 0],
      [176000, 0],
      [112, 0],
      [7.8, 0],
    ],
    vpo: ["pendiente", null, null],
    vpa: ["pendiente", null, null],
    anticoag: "Acenocumarol (suspendido 27/11)",
    dias: 0,
    edad: 79,
    sexo: "F",
  },
  {
    dx: "Infección de herida quirúrgica posterior a osteosíntesis de tobillo derecho",
    cie: "T84.6",
    com: ["DM2 descontrolada"],
    estado: "en_evolucion",
    motivo: "Antibiótico IV día 9 de 14",
    pend: ["Curación", "Control de glucosa con medicina interna", "Retiro de material: programar"],
    labs: [
      [10.4, 1],
      [12.9, 1],
      [389000, 1],
      [287, 0],
    ],
    vpo: ["apto_con_recomendaciones", 4, "Goldman II"],
    vpa: ["pendiente", null, null],
    alergias: ["Sulfas", "Látex"],
    dias: 15,
    edad: 58,
    sexo: "M",
  },
  {
    dx: "Luxación anterior de hombro izquierdo irreductible con fractura de troquíter",
    cie: "S43.0",
    estado: "prealta",
    motivo: "Posoperado 27/11; alta al cumplir 24 h",
    pend: ["Radiografía de control posquirúrgica"],
    labs: [[13.8, 2], [12.0, 2], [228000, 2], null],
    vpo: ["no_requiere", null, null],
    vpa: ["apto", 3, "ASA I"],
    sac: true,
    dias: 3,
    edad: 31,
    sexo: "M",
  },
  {
    dx: "Fractura diafisaria de húmero derecho, AO 12-A2, con neuropraxia radial",
    cie: "S42.3",
    estado: "listo_para_programar",
    pend: ["Asignar fecha de cirugía", "Valorar EMG en consulta externa"],
    labs: [[12.2, 1], [11.6, 1], [196000, 1], null],
    vpo: ["no_requiere", null, null],
    vpa: ["apto", 1, "ASA I"],
    sac: true,
    dias: 4,
    edad: 26,
    sexo: "M",
  },
  {
    dx: "Pseudoartrosis atrófica de fémur izquierdo, falla de clavo centromedular",
    cie: "M84.1",
    com: ["Tabaquismo intenso"],
    estado: "en_evolucion",
    motivo: "En espera de traslado a otra unidad",
    pend: ["Traslado a otra unidad: confirmar fecha de recepción", "Donadores de sangre"],
    labs: [[11.9, 6], [12.4, 6], [244000, 6], null],
    vpo: ["apto", 7, "Goldman I"],
    vpa: ["apto", 7, "ASA II"],
    sac: true,
    tercer: [3, "TR-2026-0418"],
    dias: 19,
    edad: 45,
    sexo: "M",
  },
  {
    dx: "Fractura de meseta tibial derecha, Schatzker V",
    cie: "S82.1",
    com: ["HAS"],
    estado: "programado",
    qx: 2,
    pend: ["Material en camino: placa en L 4.5", "Tomografía de rodilla"],
    labs: [
      [9.6, 1],
      [12.7, 1],
      [168000, 1],
      [132, 1],
    ],
    vpo: ["apto", 1, "Goldman I"],
    vpa: ["apto", 1, "ASA II"],
    alergias: ["Metamizol"],
    dias: 5,
    edad: 52,
    sexo: "F",
  },
  {
    dx: "Fractura de cadera derecha, transcervical, en paciente con demencia avanzada",
    cie: "S72.0",
    com: ["Demencia mixta", "EPOC"],
    estado: "alta_demorada",
    motivo: "Familiar no acude; trabajo social localizando",
    pend: ["Trabajo social: contacto con familiar", "Curación"],
    labs: [
      [10.1, 3],
      [12.1, 3],
      [201000, 3],
      [98, 3],
    ],
    vpo: ["apto", 12, "Goldman II"],
    vpa: ["apto", 12, "ASA III"],
    sac: true,
    dias: 21,
    edad: 91,
    sexo: "F",
  },
  {
    dx: "Lesión del ligamento cruzado anterior de rodilla izquierda con lesión meniscal medial en asa de balde",
    cie: "S83.5",
    estado: "listo_para_alta",
    pend: [],
    labs: [[14.1, 3], [11.4, 3], [265000, 3], null],
    vpo: ["no_requiere", null, null],
    vpa: ["apto", 4, "ASA I"],
    sac: true,
    dias: 3,
    edad: 24,
    sexo: "M",
  },
  {
    dx: "Fractura de pelvis tipo B2 de Tile, con hematoma retroperitoneal",
    cie: "S32.8",
    estado: "en_evolucion",
    motivo: "Manejo conservador; reposo y analgesia",
    pend: ["Control de Hb mañana", "Tomografía de control"],
    labs: [
      [9.1, 0],
      [14.6, 0],
      [143000, 0],
      [121, 0],
    ],
    vpo: ["pendiente", null, null],
    vpa: ["pendiente", null, null],
    sac: true,
    dias: 9,
    edad: 63,
    sexo: "M",
  },
  {
    dx: "Fractura de olécranon izquierdo, Mayo IIA",
    cie: "S52.0",
    estado: "programado",
    qx: 1,
    pend: [],
    labs: [[13.5, 1], [11.9, 1], [233000, 1], null],
    vpo: ["no_requiere", null, null],
    vpa: ["apto", 1, "ASA I"],
    sac: true,
    dias: 1,
    edad: 42,
    sexo: "F",
  },
  {
    dx: "Espondilodiscitis L4-L5 en estudio",
    cie: "M46.4",
    com: ["DM2", "Hipotiroidismo"],
    estado: "recien_ingresado",
    pend: [
      "Resonancia magnética de columna lumbar",
      "Hemocultivos",
      "Tomar TSH",
      "Valoración por infectología",
    ],
    labs: [[11.0, 0], null, [412000, 0], [233, 0], null],
    vpo: ["pendiente", null, null],
    vpa: ["pendiente", null, null],
    alergias: ["Ciprofloxacino"],
    dias: 1,
    edad: 56,
    sexo: "M",
    sinNss: true,
  },
  {
    dx: "Fractura de tobillo derecho bimaleolar, Weber B",
    cie: "S82.8",
    estado: "listo_para_programar",
    pend: ["Asignar fecha de cirugía", "Vigilar flictenas"],
    labs: [
      [12.9, 2],
      [12.3, 2],
      [187000, 2],
      [104, 2],
    ],
    vpo: ["no_requiere", null, null],
    vpa: ["apto_con_recomendaciones", 1, "ASA II"],
    sac: true,
    dias: 6,
    edad: 44,
    sexo: "F",
  },
  {
    dx: "Artroplastía total de cadera izquierda con luxación protésica recidivante",
    cie: "T84.0",
    com: ["Obesidad"],
    estado: "en_evolucion",
    motivo: "Valorando revisión de componente acetabular",
    pend: ["Tomografía de pelvis", "Sesión de servicio: definir plan"],
    labs: [
      [12.4, 4],
      [12.6, 4],
      [219000, 4],
      [118, 4],
    ],
    vpo: ["apto", 5, "Goldman II"],
    vpa: ["pendiente", null, null],
    sac: true,
    dias: 8,
    edad: 71,
    sexo: "F",
  },
  {
    dx: "Fractura de clavícula derecha tercio medio desplazada",
    cie: "S42.0",
    estado: "prealta",
    motivo: "Posoperado 27/11",
    pend: ["Radiografía de control posquirúrgica"],
    labs: [[14.6, 2], [11.2, 2], [276000, 2], null],
    vpo: ["no_requiere", null, null],
    vpa: ["apto", 2, "ASA I"],
    sac: true,
    dias: 2,
    edad: 19,
    sexo: "M",
  },
  {
    dx: "Fractura subtrocantérica de fémur derecho patológica, probable metástasis de primario desconocido",
    cie: "M84.4",
    com: ["Pérdida de peso"],
    estado: "en_evolucion",
    motivo: "Estudio oncológico en curso",
    pend: ["Traslado a otra unidad (oncología ortopédica)", "Gammagrama óseo", "Transfundir 2 PG"],
    labs: [
      [8.9, 0],
      [13.2, 0],
      [121000, 0],
      [95, 0],
    ],
    vpo: ["apto_con_recomendaciones", 3, "Goldman II"],
    vpa: ["pendiente", null, null],
    anticoag: "Profilaxis con enoxaparina 40 mg",
    tercer: [1, "TR-2026-0431"],
    dias: 13,
    edad: 68,
    sexo: "M",
  },
  {
    dx: "Fractura de escafoides izquierdo con desplazamiento",
    cie: "S62.0",
    estado: "listo_para_programar",
    pend: ["Asignar fecha de cirugía"],
    labs: [[15.2, 1], [11.7, 1], [258000, 1], null],
    vpo: ["no_requiere", null, null],
    vpa: ["apto", 1, "ASA I"],
    sac: true,
    dias: 2,
    edad: 33,
    sexo: "M",
  },
  {
    dx: "Síndrome compartimental de pierna derecha posterior a fractura de tibia, fasciotomías",
    cie: "T79.6",
    estado: "en_evolucion",
    motivo: "Cierre diferido de fasciotomías",
    pend: ["Curación con sistema de presión negativa", "Programar cierre de heridas"],
    labs: [
      [10.2, 1],
      [13.0, 1],
      [181000, 1],
      [139, 1],
    ],
    vpo: ["apto", 5, "Goldman I"],
    vpa: ["apto", 5, "ASA II"],
    alergias: ["Ketorolaco"],
    dias: 7,
    edad: 36,
    sexo: "M",
  },
  {
    dx: "Fractura de vértebra L1 por compresión, osteoporótica",
    cie: "M80.0",
    com: ["Osteoporosis"],
    estado: "listo_para_alta",
    pend: ["Faja toracolumbar"],
    labs: [
      [12.0, 2],
      [11.5, 2],
      [209000, 2],
      [101, 2],
    ],
    vpo: ["no_requiere", null, null],
    vpa: ["no_requiere", null, null],
    sac: true,
    dias: 5,
    edad: 74,
    sexo: "F",
  },
  {
    dx: "Fractura de rótula derecha conminuta",
    cie: "S82.0",
    estado: "programado",
    qx: 3,
    pend: ["Donadores de sangre"],
    labs: [
      [11.7, 1],
      [12.5, 1],
      [149000, 1],
      [176, 1],
    ],
    vpo: ["apto", 1, "Goldman I"],
    vpa: ["apto", 1, "ASA II"],
    sac: true,
    dias: 3,
    edad: 61,
    sexo: "M",
  },
  {
    dx: "Amputación traumática de 2.º y 3.er dedos de mano izquierda",
    cie: "S68.2",
    estado: "en_evolucion",
    motivo: "Vigilancia de colgajos",
    pend: ["Curación", "Interconsulta a cirugía plástica"],
    labs: [[13.0, 2], [11.9, 2], [240000, 2], null],
    vpo: ["no_requiere", null, null],
    vpa: ["apto", 3, "ASA I"],
    sac: true,
    dias: 3,
    edad: 27,
    sexo: "M",
  },
];

function labs(fecha: string, l: Caso["labs"]): LaboratoriosCenso {
  const m = (x: L | undefined) => (x ? { valor: x[0], fecha: sumarDias(fecha, -x[1]) } : null);
  return { hb: m(l[0]), tp: m(l[1]), plaquetas: m(l[2]), glucosa: m(l[3]), tsh: m(l[4]) };
}

function valoracion(fecha: string, v: Caso["vpo"]): ValoracionCenso | null {
  if (!v) return null;
  return { resultado: v[0], fecha: v[1] === null ? null : sumarDias(fecha, -v[1]), riesgo: v[2] };
}

const SANGRE: TipoSangre[] = ["O+", "A+", "O+", "B+", "O-", "A-", "AB+", "O+"];

/** Pacientes hospitalizados por otro servicio que también lleva ortopedia. */
const OTRO_SERVICIO: Record<number, string> = { 13: "Cirugía general", 22: "Medicina interna" };

function viaDemo(n: number, c: Caso): ViaIngreso {
  if (OTRO_SERVICIO[n]) return "otro_servicio";
  if (c.estado === "prealta") return "posquirurgico";
  if (n === 4 || n === 12 || n === 20) return "consulta_externa";
  return "urgencias";
}

export function pacientesDemo(fechaBitacora: string): PacienteCenso[] {
  return CASOS.map((c, i) => {
    const n = i + 1;
    return {
      id: `demo-${n}`,
      // Sin cama asignada todavía: dos ingresos recientes.
      cama: n === 5 || n === 24 ? null : `${201 + Math.floor(i / 2)}-${i % 2 ? "B" : "A"}`,
      // Cada cuarto NSS se capturó sin el verificador (10 dígitos), como permite la especificación.
      nss: c.sinNss
        ? null
        : n % 4 === 0
          ? generarNssDePrueba(`censo-demo-${n}`).slice(0, 10)
          : generarNssDePrueba(`censo-demo-${n}`),
      agregado: c.sinNss
        ? null
        : `${(n % 3) + 1}${c.sexo}${2026 - c.edad}${n % 7 === 0 ? "PE" : "OR"}`,
      viaIngreso: viaDemo(n, c),
      otroServicio: OTRO_SERVICIO[n] ?? null,
      tipoSangre: SANGRE[i % SANGRE.length],
      estudiosImagen:
        n % 5 === 0
          ? ["radiografia", "tac"]
          : n % 9 === 0
            ? ["radiografia", "rm"]
            : n === 15
              ? []
              : ["radiografia"],
      nombre: nombre(n),
      edad: c.edad,
      sexo: c.sexo,
      ingreso: sumarDias(fechaBitacora, -c.dias),
      diasEstancia: c.dias,
      diagnostico: { texto: c.dx, cie10: c.cie, comorbilidades: c.com ?? [] },
      medicoTratante: MEDICOS[i % MEDICOS.length],
      estado: c.estado,
      estadoMotivo: c.motivo ?? null,
      fechaCirugia: c.qx === undefined ? null : sumarDias(fechaBitacora, c.qx),
      grave: Boolean(c.grave),
      graveMotivo: c.grave ?? null,
      alergias: c.alergias ?? [],
      sinAlergiasConocidas: Boolean(c.sac),
      anticoagulante: c.anticoag ?? null,
      pendientes: c.pend,
      laboratorios: labs(fechaBitacora, c.labs),
      vpo: valoracion(fechaBitacora, c.vpo),
      vpa: valoracion(fechaBitacora, c.vpa),
      tercerNivel: c.tercer
        ? { fecha: sumarDias(fechaBitacora, -c.tercer[0]), folio: c.tercer[1] }
        : null,
    };
  });
}

const CIRUGIAS: CirugiaDiaPrevio[] = [
  {
    id: "cx-1",
    cama: "204-A",
    paciente: nombre(7),
    planeada: "Reducción abierta y fijación interna de troquíter con tornillos canulados",
    fueLaPlaneada: true,
    realizada: null,
    cirujano: "Dr. Prueba Uno",
    sangradoMl: 80,
    complicaciones: [],
    material: ["Tornillo canulado 4.0 mm (2)", "Arandela (2)"],
    salida: "prealta",
    salidaMotivo: null,
  },
  {
    id: "cx-2",
    cama: "209-B",
    paciente: nombre(18),
    planeada: "Reducción abierta y fijación interna de clavícula con placa de reconstrucción",
    fueLaPlaneada: false,
    realizada:
      "Reducción abierta y fijación interna con placa anatómica precontorneada de clavícula 3.5",
    cirujano: "Dra. Prueba Dos",
    sangradoMl: 150,
    complicaciones: [],
    material: ["Placa anatómica de clavícula 3.5, 8 orificios", "Tornillos corticales 3.5 (7)"],
    salida: "prealta",
    salidaMotivo: null,
  },
  {
    id: "cx-3",
    cama: "202-B",
    paciente: nombre(2),
    planeada: "Aseo quirúrgico y desbridamiento de fractura expuesta de tibia",
    fueLaPlaneada: true,
    realizada: null,
    cirujano: "Dr. Prueba Tres",
    sangradoMl: 420,
    complicaciones: ["Sangrado mayor al esperado"],
    material: ["Fijador externo tubular (recolocación de barra)"],
    salida: "en_evolucion",
    salidaMotivo: "Aseos seriados; vigilar Hb",
  },
  {
    id: "cx-4",
    cama: null,
    paciente: nombre(25),
    planeada: "Retiro de material de osteosíntesis de peroné izquierdo",
    fueLaPlaneada: true,
    realizada: null,
    cirujano: "Dr. Prueba Uno",
    sangradoMl: 20,
    complicaciones: [],
    material: [],
    salida: "alta",
    salidaMotivo: "Ambulatoria; egresó el mismo día",
  },
];

/** Censo de demostración: 24 pacientes, 2 graves, 4 cirugías del día previo. */
export function datosCensoDemo(fechaBitacora: string, generadoEn = new Date()): DatosCenso {
  const pacientes = pacientesDemo(fechaBitacora);
  return {
    membrete: membreteCensoDemo(),
    fechaBitacora,
    leyenda: LEYENDA_DEMO,
    generadoEn,
    pacientes,
    cirugiasDiaPrevio: CIRUGIAS,
    contadores: {
      hospitalizados: pacientes.length,
      enCamaAjena: pacientes.filter((p) => p.viaIngreso === "otro_servicio").length,
      ingresos: pacientes.filter((p) => p.diasEstancia <= 1).length,
      egresos: 3,
      pendientesDeEgresar: pacientes.filter(
        (p) => p.estado === "listo_para_alta" || p.estado === "alta_demorada",
      ).length,
      estanciaProlongada: pacientes.filter((p) => estanciaProlongada(p.diasEstancia)).length,
      cirugiasRealizadas: CIRUGIAS.length,
      camas: 30,
    },
  };
}

/** Hoja de programación quirúrgica de demostración. */
export function datosHojaCirugiaDemo(
  fechaCirugia: string,
  generadoEn = new Date(),
): DatosHojaCirugia {
  return {
    membrete: membreteDemo(),
    folio: "CX-2026-000123",
    urlCierre: "https://gestor.invalid/cierre/DEMO-0123-TOKEN",
    paciente: {
      nombre: "Paciente Prueba 10",
      nss: generarNssDePrueba("censo-demo-10"),
      agregado: "2F1974OR",
      edad: 52,
      sexo: "F",
      cama: "205-B",
    },
    diagnostico: {
      texto: "Fractura de meseta tibial derecha, Schatzker V, cerrada",
      cie10: "S82.1",
    },
    cirugiaPlaneada:
      "Reducción abierta y fijación interna de meseta tibial derecha con placa en L de soporte 4.5 y tornillos canulados",
    fecha: fechaCirugia,
    turno: "matutino",
    horario: { inicio: "08:00", fin: "10:30" },
    duracionMin: 150,
    quirofano: "Quirófano 2",
    cirujano: { nombre: "Dr. Prueba Uno Ejemplo Ficticio", matricula: "99000001" },
    ayudantes: [
      { nombre: "Dra. Prueba Dos Ejemplo", matricula: "99000002" },
      { nombre: "Dr. Residente Prueba R3", matricula: null },
    ],
    material: [
      {
        nombre: "Placa en L de soporte para meseta tibial 4.5 mm, 6 orificios, derecha",
        clave: "DEMO-OS-0451",
        cantidad: 1,
      },
      { nombre: "Tornillo cortical 4.5 mm (surtido 30–60 mm)", clave: "DEMO-OS-0102", cantidad: 8 },
      { nombre: "Tornillo canulado 6.5 mm rosca parcial", clave: "DEMO-OS-0218", cantidad: 2 },
      { nombre: "Injerto óseo liofilizado 10 cc", clave: "DEMO-OS-0907", cantidad: 1 },
    ],
    alergias: ["Metamizol"],
    sinAlergiasConocidas: false,
    anticoagulante: null,
    notas: "Lado derecho. Decúbito supino, torniquete neumático. Fluoroscopio en sala.",
    leyenda: LEYENDA_DEMO,
    generadoEn,
  };
}
