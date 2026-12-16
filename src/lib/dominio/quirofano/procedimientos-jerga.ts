/**
 * Diccionario del cirujano (capa 1 del buscador de procedimientos de Quirófano): cómo dice el
 * cirujano mexicano de ortopedia y traumatología una cirugía → qué códigos CIE-9-MC del catálogo
 * cargado (cat_cie9, 0883) le corresponden. Instantáneo, sin red y sin costo: corre en el servidor
 * junto a la búsqueda normal y sus opciones salen primero.
 *
 * Pedido del jefe (15-dic): «instrumentación transpedicular de T9 a T11», «artrodesis posterior
 * instrumentada», «RAFI de radio y cúbito» deben encontrar su código sin pelear con el texto
 * oficial («fusión dorsal y dorsolumbar, técnica posterior»).
 *
 * Cómo se lee una entrada:
 *  - `patrones`: cada patrón es una o varias partes unidas con « + »; el patrón se cumple si TODAS
 *    sus partes aparecen en lo escrito (en cualquier orden). Cada parte es una expresión sobre el
 *    texto normalizado (minúsculas, sin acentos, sin «de/la/con…»), que debe caer en palabras
 *    completas: «rafi», «reduccion abierta», «clavos?». `NIVEL` = un nivel vertebral (T9, L4L5).
 *  - `excluye`: si alguna de estas partes aparece, la entrada no aplica.
 *  - `grupo`: dentro de un mismo grupo solo cuenta la primera entrada que se cumpla (lo específico
 *    va antes que lo general: «revisión de prótesis de cadera» antes que «prótesis»).
 *  - `codigos`: fijos, por región (`porZona`), por nivel de columna (`porColumna`) o por el sitio
 *    del hueso / la fractura / la articulación (`esquema`: el último dígito del CIE-9 sale de la
 *    región escrita; 79.3 + radio = 79.32).
 *  - `prueba`: lo que escribiría un cirujano y el primer código que debe salir (lo comprueba la
 *    prueba, junto con que TODO código posible exista en el catálogo y sea quirúrgico).
 *
 * Los niveles («T9 a T11») y el lado no cambian el código: se quedan en el complemento. Si hay
 * duda sobre un código, no se pone: la búsqueda normal y las sugerencias cubren el resto.
 */
import { palabras } from "./procedimientos-quirurgicos";

// ── Regiones ─────────────────────────────────────────────────────────────────────

/** Nivel de columna que decide el código de las artrodesis. */
export type NivelColumna = "cervical" | "dorsal" | "lumbar";

/**
 * Sitio de cada región en los tres esquemas del CIE-9-MC:
 *  - hueso (77.x, 78.x): 1 escápula, clavícula y tórax · 2 húmero · 3 radio y cúbito · 4 carpo y
 *    metacarpo · 5 fémur · 6 rótula · 7 tibia y peroné · 8 tarso y metatarso · 9 otros (falanges,
 *    pelvis, columna);
 *  - fractura (79.0–79.6): 1 húmero · 2 radio y cúbito · 3 carpo y metacarpo · 4 falanges de mano ·
 *    5 fémur · 6 tibia y peroné · 7 tarso y metatarso · 8 falanges de pie · 9 otros (clavícula,
 *    escápula, rótula, pelvis);
 *  - articulación (80.x, 79.7–79.8): 1 hombro · 2 codo · 3 muñeca · 4 mano y dedos · 5 cadera ·
 *    6 rodilla · 7 tobillo · 8 pie y dedos · 9 otras.
 */
interface Zona {
  sinonimos: string[];
  hueso?: string[];
  fractura?: string[];
  articulacion?: string[];
  columna?: NivelColumna[];
}

export const ZONAS = {
  clavicula: {
    sinonimos: ["claviculas?", "clavicular", "acromioclavicular"],
    hueso: ["1"],
    fractura: ["9"],
    articulacion: ["1"],
  },
  escapula: {
    sinonimos: ["escapulas?", "escapular", "omoplato", "acromion", "glenoides"],
    hueso: ["1"],
    fractura: ["9"],
    articulacion: ["1"],
  },
  humero: { sinonimos: ["humeros?", "humeral", "troquiter"], hueso: ["2"], fractura: ["1"] },
  hombro: {
    sinonimos: ["hombros?", "glenohumeral", "subacromial"],
    hueso: ["2"],
    fractura: ["1"],
    articulacion: ["1"],
  },
  codo: { sinonimos: ["codos?"], hueso: ["2", "3"], fractura: ["1", "2"], articulacion: ["2"] },
  olecranon: {
    sinonimos: ["olecranon", "olecraneana"],
    hueso: ["3"],
    fractura: ["2"],
    articulacion: ["2"],
  },
  radio: {
    sinonimos: ["radio", "radial", "colles", "smith", "barton", "monteggia", "galeazzi"],
    hueso: ["3"],
    fractura: ["2"],
  },
  cubito: { sinonimos: ["cubito", "cubital", "ulna", "ulnar"], hueso: ["3"], fractura: ["2"] },
  antebrazo: {
    sinonimos: ["antebrazos?", "radiocubito", "radiocubital", "radioulnar"],
    hueso: ["3"],
    fractura: ["2"],
  },
  muneca: { sinonimos: ["munecas?"], hueso: ["3", "4"], fractura: ["2", "3"], articulacion: ["3"] },
  carpo: {
    sinonimos: ["carpos?", "carpianos?", "escafoides", "semilunar"],
    hueso: ["4"],
    fractura: ["3"],
    articulacion: ["3"],
  },
  metacarpo: {
    sinonimos: ["metacarpos?", "metacarpianos?", "boxer"],
    hueso: ["4"],
    fractura: ["3"],
    articulacion: ["4"],
  },
  mano: { sinonimos: ["manos?"], hueso: ["4"], fractura: ["3", "4"], articulacion: ["4"] },
  dedo_mano: {
    sinonimos: ["(dedos?|falanges?) mano", "pulgar"],
    hueso: ["9"],
    fractura: ["4"],
    articulacion: ["4"],
  },
  pelvis: {
    sinonimos: ["pelvis", "pelvico", "pelvica", "pubis", "iliaco", "iliaca", "sacroiliaca"],
    hueso: ["9"],
    fractura: ["9"],
    articulacion: ["9"],
  },
  acetabulo: {
    sinonimos: ["acetabulo", "acetabular"],
    hueso: ["9"],
    fractura: ["9"],
    articulacion: ["5"],
  },
  cadera: {
    sinonimos: [
      "caderas?",
      "subcapital",
      "transcervical",
      "cuello femoral",
      "intertrocanterica",
      "transtrocanterica",
      "pertrocanterica",
      "subtrocanterica",
      "trocanter",
    ],
    hueso: ["5"],
    fractura: ["5"],
    articulacion: ["5"],
  },
  femur: { sinonimos: ["femur", "femoral", "femorales"], hueso: ["5"], fractura: ["5"] },
  rodilla: {
    sinonimos: ["rodillas?"],
    hueso: ["7", "5", "6"],
    fractura: ["6", "5"],
    articulacion: ["6"],
  },
  rotula: {
    sinonimos: ["rotula", "rotuliana", "rotuliano", "patela", "patelar"],
    hueso: ["6"],
    fractura: ["9"],
    articulacion: ["6"],
  },
  tibia: {
    sinonimos: ["tibia", "tibial", "tibiales", "meseta tibial", "pilon", "plafon"],
    hueso: ["7"],
    fractura: ["6"],
  },
  perone: { sinonimos: ["perone", "fibula", "peroneo"], hueso: ["7"], fractura: ["6"] },
  pierna: { sinonimos: ["piernas?"], hueso: ["7"], fractura: ["6"] },
  tobillo: {
    sinonimos: ["tobillos?", "maleolos?", "maleolar", "bimaleolar", "trimaleolar"],
    hueso: ["7"],
    fractura: ["6"],
    articulacion: ["7"],
  },
  tarso: {
    sinonimos: ["tarsos?", "tarsianos?", "calcaneo", "astragalo", "talo", "lisfranc", "chopart"],
    hueso: ["8"],
    fractura: ["7"],
    articulacion: ["8"],
  },
  metatarso: {
    sinonimos: ["metatarsos?", "metatarsianos?"],
    hueso: ["8"],
    fractura: ["7"],
    articulacion: ["8"],
  },
  pie: { sinonimos: ["pies?"], hueso: ["8"], fractura: ["7", "8"], articulacion: ["8"] },
  dedo_pie: {
    sinonimos: ["(dedos?|falanges?) pie", "ortejos?", "hallux"],
    hueso: ["9"],
    fractura: ["8"],
    articulacion: ["8"],
  },
  cervical: { sinonimos: ["cervical", "cervicales"], hueso: ["9"], columna: ["cervical"] },
  dorsal: {
    sinonimos: ["dorsal", "dorsales", "toracica", "toracico", "toracicas"],
    hueso: ["9"],
    columna: ["dorsal"],
  },
  lumbar: {
    sinonimos: ["lumbar", "lumbares", "lumbosacra", "lumbosacro"],
    hueso: ["9"],
    columna: ["lumbar"],
  },
  toracolumbar: {
    sinonimos: ["toracolumbar", "dorsolumbar"],
    hueso: ["9"],
    columna: ["dorsal", "lumbar"],
  },
} satisfies Record<string, Zona>;

export type NombreZona = keyof typeof ZONAS;

// ── Entradas ─────────────────────────────────────────────────────────────────────

type Esquema = "hueso" | "fractura" | "articulacion";

export type CodigosJerga =
  | { fijos: string[] }
  | { porZona: Partial<Record<NombreZona, string[]>>; sinZona: string[] }
  | { porColumna: Record<NivelColumna | "toracolumbar" | "sin", string[]> }
  | { esquema: Esquema; prefijos: string[]; sinZona: string[]; despues?: string[] };

export interface EntradaJerga {
  id: string;
  patrones: string[];
  excluye?: string[];
  grupo?: string;
  codigos: CodigosJerga;
  prueba: [texto: string, primerCodigo: string];
}

const RETIRO = "retiro|retirar|extraccion|explante|rmo|rmos";

export const JERGA: readonly EntradaJerga[] = [
  // ── Artroplastias ──
  {
    id: "revision-cadera",
    grupo: "artroplastia",
    patrones: [
      "(revision|recambio|reprotesis) + (artroplastia|protesis|reemplazo|ptc|atc|rtc|pth) + cadera",
      "(revision|recambio) + (ptc|atc|rtc|pth)",
    ],
    codigos: { fijos: ["81.53", "00.70", "00.71", "00.72", "00.73"] },
    prueba: ["revisión de artroplastia total de cadera", "81.53"],
  },
  {
    id: "revision-rodilla",
    grupo: "artroplastia",
    patrones: [
      "(revision|recambio|reprotesis) + (artroplastia|protesis|reemplazo|ptr|atr|rtr) + rodilla",
      "(revision|recambio) + (ptr|atr|rtr)",
    ],
    codigos: { fijos: ["81.55", "00.80", "00.81", "00.82", "00.83", "00.84"] },
    prueba: ["recambio de PTR", "81.55"],
  },
  {
    id: "revision-hombro-codo",
    grupo: "artroplastia",
    patrones: ["(revision|recambio) + (artroplastia|protesis|reemplazo) + (hombros?|codos?)"],
    codigos: { fijos: ["81.97"] },
    prueba: ["revisión de prótesis de hombro", "81.97"],
  },
  {
    id: "retiro-espaciador",
    grupo: "artroplastia",
    patrones: [`(${RETIRO}) + espaciador\\w*`],
    codigos: { fijos: ["84.57"] },
    prueba: ["retiro de espaciador de cemento", "84.57"],
  },
  {
    id: "espaciador",
    grupo: "artroplastia",
    patrones: ["espaciador\\w*"],
    codigos: { fijos: ["84.56"] },
    prueba: ["colocación de espaciador con antibiótico rodilla", "84.56"],
  },
  {
    id: "retiro-protesis",
    grupo: "artroplastia",
    patrones: [`(${RETIRO}) + (protesis|artroplastia)`],
    codigos: { esquema: "articulacion", prefijos: ["80.0"], sinZona: ["80.05", "80.06"] },
    prueba: ["retiro de prótesis de cadera infectada", "80.05"],
  },
  {
    id: "protesis-disco",
    grupo: "artroplastia",
    patrones: ["(protesis|artroplastia) + (disco|discal)"],
    codigos: {
      porColumna: {
        cervical: ["84.62", "84.61"],
        dorsal: ["84.63"],
        toracolumbar: ["84.63"],
        lumbar: ["84.65", "84.64"],
        sin: ["84.60"],
      },
    },
    prueba: ["prótesis de disco cervical C5-C6", "84.62"],
  },
  {
    id: "hemiartroplastia",
    grupo: "artroplastia",
    patrones: [
      "hemiartroplastia",
      "(protesis|artroplastia|reemplazo|sustitucion) + parcial",
      "(thompson|austin moore|moore|bipolar|unipolar)",
    ],
    codigos: {
      porZona: { hombro: ["81.81"], humero: ["81.81"], cadera: ["81.52"], femur: ["81.52"] },
      sinZona: ["81.52", "81.81"],
    },
    prueba: ["hemiartroplastia de cadera bipolar", "81.52"],
  },
  {
    id: "ptc",
    grupo: "artroplastia",
    patrones: ["(ptc|atc|rtc|pth|ath)"],
    codigos: { fijos: ["81.51"] },
    prueba: ["PTC derecha", "81.51"],
  },
  {
    id: "ptr",
    grupo: "artroplastia",
    patrones: ["(ptr|atr|rtr|ptk|atk)"],
    codigos: { fijos: ["81.54"] },
    prueba: ["ATR izquierda", "81.54"],
  },
  {
    id: "artroplastia-total",
    grupo: "artroplastia",
    patrones: [
      "(artroplastia|protesis|reemplazo|sustitucion) + (total|reversa|invertida)",
      "artroplastia",
      "protesis",
    ],
    codigos: {
      porZona: {
        cadera: ["81.51"],
        rodilla: ["81.54"],
        hombro: ["81.80"],
        codo: ["81.84"],
        tobillo: ["81.56"],
        muneca: ["81.73"],
        dedo_pie: ["81.57"],
        pie: ["81.57"],
        dedo_mano: ["81.71"],
        metacarpo: ["81.71"],
      },
      sinZona: ["81.51", "81.54", "81.80"],
    },
    prueba: ["artroplastia total de rodilla", "81.54"],
  },

  // ── Columna ──
  {
    id: "acdf",
    grupo: "columna",
    patrones: ["acdf", "(discectomia|disectomia) + (artrodesis|fusion) + (anterior|cervical)"],
    codigos: { fijos: ["81.02", "80.51", "84.51"] },
    prueba: ["ACDF C5-C6", "81.02"],
  },
  {
    id: "plif-tlif",
    grupo: "columna",
    patrones: ["(plif|tlif|mitlif)"],
    codigos: { fijos: ["81.08", "84.51", "80.51"] },
    prueba: ["TLIF L4-L5", "81.08"],
  },
  {
    id: "xlif",
    grupo: "columna",
    patrones: ["(xlif|olif|llif|dlif)"],
    codigos: { fijos: ["81.07", "84.51"] },
    prueba: ["XLIF L3 L4", "81.07"],
  },
  {
    id: "refusion",
    grupo: "columna",
    patrones: [
      "(revision|refusion|reintervencion|reinstrumentacion) + (artrodesis|fusion|instrumentacion)",
      "refusion",
      "reinstrumentacion",
    ],
    excluye: [RETIRO],
    codigos: {
      porColumna: {
        cervical: ["81.33", "81.32"],
        dorsal: ["81.35", "81.34"],
        toracolumbar: ["81.35", "81.38"],
        lumbar: ["81.38", "81.36"],
        sin: ["81.38", "81.35", "81.33", "81.30"],
      },
    },
    prueba: ["revisión de artrodesis lumbar L4-L5", "81.38"],
  },
  {
    id: "artrodesis-anterior",
    grupo: "columna",
    patrones: ["(artrodesis|fusion|instrumentacion) + anterior", "alif"],
    codigos: {
      porColumna: {
        cervical: ["81.02"],
        dorsal: ["81.04"],
        toracolumbar: ["81.04"],
        lumbar: ["81.06"],
        sin: ["81.02", "81.06", "81.04"],
      },
    },
    prueba: ["artrodesis cervical anterior", "81.02"],
  },
  {
    id: "artrodesis-posterior",
    grupo: "columna",
    patrones: [
      "instrumentacion",
      "transpediculares?",
      "(artrodesis|fusion) + (posterior|posterolateral|instrumentad[ao]|transpediculares?)",
      "(artrodesis|fusion) + (columna|vertebral|cervical|dorsal|toracica|lumbar|lumbosacra|toracolumbar|dorsolumbar)",
      "(artrodesis|fusion) + NIVEL",
    ],
    excluye: [RETIRO],
    codigos: {
      porColumna: {
        cervical: ["81.03"],
        dorsal: ["81.05"],
        toracolumbar: ["81.05"],
        lumbar: ["81.08"],
        sin: ["81.08", "81.05", "81.03"],
      },
    },
    prueba: ["instrumentación transpedicular de T9 a T11", "81.05"],
  },
  {
    id: "discectomia",
    patrones: [
      "(discectomia|disectomia|microdiscectomia|microdisectomia|discoidectomia)",
      "hernia + (disco|discal)",
    ],
    codigos: { fijos: ["80.51"] },
    prueba: ["microdiscectomía L5-S1", "80.51"],
  },
  {
    id: "laminectomia",
    patrones: [
      "(laminectomia|laminotomia|hemilaminectomia|foraminotomia|laminoplastia)",
      "descompresion + (medular|radicular|canal|raiz|columna|cervical|dorsal|lumbar|NIVEL)",
      "canal + estrecho",
    ],
    codigos: { fijos: ["03.09"] },
    prueba: ["laminectomía descompresiva L3 a L5", "03.09"],
  },
  {
    id: "vertebroplastia",
    patrones: ["vertebroplastia"],
    codigos: { fijos: ["81.65"] },
    prueba: ["vertebroplastia T12", "81.65"],
  },
  {
    id: "cifoplastia",
    patrones: ["cifoplastia"],
    codigos: { fijos: ["81.66"] },
    prueba: ["cifoplastia L1", "81.66"],
  },
  {
    id: "fractura-vertebral",
    patrones: ["fractura + (vertebral|vertebra|columna)"],
    codigos: { fijos: ["03.53"] },
    prueba: ["reparación de fractura vertebral", "03.53"],
  },

  // ── Fracturas: técnica + hueso ──
  {
    id: "dhs",
    grupo: "fractura",
    patrones: ["(dhs|tornillo dinamico cadera|tornillo deslizante|placa deslizante)"],
    excluye: [RETIRO],
    codigos: { fijos: ["79.35", "79.15"] },
    prueba: ["DHS cadera izquierda", "79.35"],
  },
  {
    id: "dcs",
    grupo: "fractura",
    patrones: ["(dcs|tornillo dinamico condilar|placa condilar)"],
    excluye: [RETIRO],
    codigos: { fijos: ["79.35"] },
    prueba: ["DCS fémur distal", "79.35"],
  },
  {
    id: "clavo-cefalomedular",
    grupo: "fractura",
    patrones: ["(cefalomedular|pfn|pfna|gamma|intertan|tfn)", "clavo + trocanterico"],
    excluye: [RETIRO],
    codigos: { fijos: ["79.15", "79.35"] },
    prueba: ["clavo cefalomedular PFNA", "79.15"],
  },
  {
    id: "clavo-centromedular",
    grupo: "fractura",
    patrones: [
      "(centromedular|endomedular|intramedular)",
      "(enclavado|enclavamiento|clavo bloqueado)",
    ],
    excluye: [RETIRO],
    codigos: {
      esquema: "fractura",
      prefijos: ["79.1", "79.3"],
      sinZona: ["79.15", "79.16", "79.11", "79.35", "79.36", "79.31"],
    },
    prueba: ["clavo centromedular de tibia", "79.16"],
  },
  {
    id: "rafi",
    grupo: "fractura",
    patrones: [
      "(rafi|orif)",
      "reduccion abierta",
      "(osteosintesis|osteosintetizar)",
      "(colocacion|fijacion) + placas?",
    ],
    excluye: [RETIRO, "luxacion", "sin fijacion"],
    codigos: {
      esquema: "fractura",
      prefijos: ["79.3"],
      sinZona: ["79.35", "79.36", "79.32", "79.31", "79.39"],
    },
    prueba: ["RAFI de radio y cúbito", "79.32"],
  },
  {
    id: "reduccion-abierta-sin-fijacion",
    grupo: "fractura",
    patrones: ["reduccion abierta + sin fijacion"],
    excluye: ["luxacion"],
    codigos: { esquema: "fractura", prefijos: ["79.2"], sinZona: ["79.20"] },
    prueba: ["reducción abierta sin fijación de húmero", "79.21"],
  },
  {
    id: "reduccion-cerrada-fijacion",
    grupo: "fractura",
    patrones: [
      "(crif|crpp)",
      "reduccion cerrada + (fijacion|clavillos?|kirschner|percutane[ao]s?|tornillos?|clavos?|osteosintesis)",
      "(clavillos?|kirschner)",
      "(fijacion|pines?) + percutane[ao]s?",
    ],
    excluye: [RETIRO, "luxacion", "sin fijacion"],
    codigos: {
      esquema: "fractura",
      prefijos: ["79.1"],
      sinZona: ["79.12", "79.13", "79.14", "79.11"],
    },
    prueba: ["reducción cerrada y fijación percutánea con clavillos de radio distal", "79.12"],
  },
  {
    id: "reduccion-cerrada",
    grupo: "fractura",
    patrones: ["reduccion cerrada"],
    excluye: ["luxacion"],
    codigos: {
      esquema: "fractura",
      prefijos: ["79.0", "79.1"],
      sinZona: ["79.02", "79.01", "79.06"],
    },
    prueba: ["reducción cerrada de antebrazo con aparato de yeso", "79.02"],
  },
  {
    id: "desbridamiento-fractura",
    patrones: [
      "(aseo|lavado|limpieza|desbridamiento|debridamiento) + (fractura|expuesta|expuestas)",
    ],
    codigos: {
      esquema: "fractura",
      prefijos: ["79.6"],
      sinZona: ["79.66", "79.62", "79.65", "79.60"],
      despues: ["86.22"],
    },
    prueba: ["aseo quirúrgico de fractura expuesta de tibia", "79.66"],
  },

  // ── Material, fijador, injerto, hueso ──
  {
    id: "retiro-material",
    patrones: [
      `(${RETIRO}) + (material|osteosintesis|placas?|tornillos?|clavos?|clavillos?|implantes?|instrumentacion|barras?|alambres?|cerclajes?|fijador\\w*|tutor\\w*)`,
      "(rmo|rmos)",
    ],
    codigos: {
      esquema: "hueso",
      prefijos: ["78.6"],
      sinZona: ["78.67", "78.65", "78.63", "78.62", "78.60"],
    },
    prueba: ["retiro de material de osteosíntesis de tibia", "78.67"],
  },
  {
    id: "fijador-circular",
    patrones: ["ilizarov", "(fijador|fijadores|tutor|tutores) + (circular|circulares|anillos?)"],
    excluye: [RETIRO],
    codigos: { fijos: ["84.72"] },
    prueba: ["fijador tipo Ilizarov", "84.72"],
  },
  {
    id: "fijador-externo",
    patrones: [
      "(fijador|fijadores|tutor|tutores) + externos?",
      "fijacion externa",
      "(fijador|tutor)",
    ],
    excluye: [RETIRO],
    codigos: {
      esquema: "hueso",
      prefijos: ["78.1"],
      sinZona: ["78.17", "78.15", "78.13", "78.12", "78.19"],
      despues: ["84.71"],
    },
    prueba: ["colocación de fijador externo en tibia", "78.17"],
  },
  {
    id: "toma-injerto",
    patrones: ["(toma|obtencion) + injerto"],
    codigos: { fijos: ["77.79"] },
    prueba: ["toma de injerto de cresta ilíaca", "77.79"],
  },
  {
    id: "injerto-oseo",
    patrones: [
      "injerto + (oseo|hueso|autologo|cresta|iliaca|aloinjerto|heterologo)",
      "(aloinjerto|autoinjerto)",
    ],
    excluye: ["piel", "tendon\\w*", "nervios?"],
    codigos: {
      esquema: "hueso",
      prefijos: ["78.0"],
      sinZona: ["78.07", "78.05", "78.03", "78.02", "78.00"],
    },
    prueba: ["injerto óseo en fémur", "78.05"],
  },
  {
    id: "hallux",
    patrones: [
      "(hallux valgus|juanetes?|bunionectomia|bunion)",
      "hallux + (osteotomia|correccion|cirugia)",
    ],
    codigos: { fijos: ["77.51", "77.59", "77.54", "77.52", "77.53"] },
    prueba: ["corrección de hallux valgus", "77.51"],
  },
  {
    id: "osteotomia",
    patrones: ["osteotomias?", "hto"],
    codigos: {
      esquema: "hueso",
      prefijos: ["77.2", "77.3"],
      sinZona: ["77.27", "77.25", "77.23", "77.37", "77.35"],
    },
    prueba: ["osteotomía tibial alta", "77.27"],
  },
  {
    id: "secuestrectomia",
    patrones: ["(secuestrectomia|osteomielitis)"],
    codigos: { esquema: "hueso", prefijos: ["77.0"], sinZona: ["77.07", "77.05", "77.00"] },
    prueba: ["secuestrectomía de fémur por osteomielitis", "77.05"],
  },
  {
    id: "biopsia-osea",
    patrones: ["biopsia + (osea|oseo|hueso)"],
    codigos: { esquema: "hueso", prefijos: ["77.4"], sinZona: ["77.40"] },
    prueba: ["biopsia ósea de fémur", "77.45"],
  },
  {
    id: "biopsia-blandos",
    patrones: ["biopsia + (blandos?|blandas?|musculo|muscular)"],
    codigos: { fijos: ["83.21"] },
    prueba: ["biopsia de tejidos blandos", "83.21"],
  },
  {
    id: "lesion-osea",
    patrones: [
      "(reseccion|exceresis|exeresis|excision|curetaje|legrado) + (oseo|osea|hueso|exostosis|osteocondroma|encondroma)",
      "(exostosis|osteocondroma|encondroma)",
    ],
    codigos: {
      esquema: "hueso",
      prefijos: ["77.6"],
      sinZona: ["77.67", "77.65", "77.62", "77.60"],
    },
    prueba: ["resección de osteocondroma de fémur", "77.65"],
  },
  {
    id: "tumor-blandos",
    patrones: [
      "(reseccion|exceresis|exeresis|excision) + (tumor|tumoracion|lesion|masa) + (blandos?|blandas?)",
    ],
    codigos: { fijos: ["83.39", "83.32"] },
    prueba: ["resección de tumor de partes blandas", "83.39"],
  },

  // ── Articulaciones y luxaciones ──
  {
    id: "bankart",
    patrones: [
      "(bankart|latarjet|bristow|capsulorrafia)",
      "luxacion + (recidivante|habitual|recurrente)",
      "inestabilidad + hombro",
    ],
    codigos: { fijos: ["81.82"] },
    prueba: ["Latarjet por luxación recidivante de hombro", "81.82"],
  },
  {
    id: "luxacion-abierta",
    grupo: "luxacion",
    patrones: ["reduccion abierta + luxacion"],
    excluye: ["recidivante|habitual|recurrente|latarjet|bankart"],
    codigos: { esquema: "articulacion", prefijos: ["79.8"], sinZona: ["79.85", "79.81", "79.80"] },
    prueba: ["reducción abierta de luxación de codo", "79.82"],
  },
  {
    id: "luxacion-cerrada",
    grupo: "luxacion",
    patrones: ["luxacion"],
    excluye: ["recidivante|habitual|recurrente|latarjet|bankart"],
    codigos: {
      esquema: "articulacion",
      prefijos: ["79.7", "79.8"],
      sinZona: ["79.71", "79.75", "79.70"],
    },
    prueba: ["reducción cerrada de luxación de cadera", "79.75"],
  },
  {
    id: "manguito",
    patrones: ["manguito", "(supraespinoso|infraespinoso|subescapular)"],
    codigos: { fijos: ["83.63"] },
    prueba: ["reparación artroscópica de manguito rotador", "83.63"],
  },
  {
    id: "acromioplastia",
    patrones: ["acromioplastia", "descompresion subacromial"],
    codigos: { fijos: ["81.83"] },
    prueba: ["acromioplastia artroscópica", "81.83"],
  },
  {
    id: "lca",
    patrones: ["(lca|lcp|lcap)", "cruzados?"],
    codigos: { fijos: ["81.45"] },
    prueba: ["plastia de LCA con injerto de isquiotibiales", "81.45"],
  },
  {
    id: "colateral",
    patrones: ["(lcm|lcl)", "colaterale?s?"],
    codigos: { fijos: ["81.46"] },
    prueba: ["reparación de ligamento colateral medial", "81.46"],
  },
  {
    id: "tobillo-ligamentos",
    patrones: ["brostrom", "(ligamento|ligamentos|ligamentaria) + tobillo"],
    codigos: { fijos: ["81.49", "81.94"] },
    prueba: ["Broström tobillo", "81.49"],
  },
  {
    id: "menisco-reparacion",
    grupo: "menisco",
    patrones: ["meniscorrafia", "(menisco|meniscos|meniscal) + (sutura|reparacion|reparar)"],
    codigos: { fijos: ["81.47", "80.6X"] },
    prueba: ["sutura de menisco medial", "81.47"],
  },
  {
    id: "meniscectomia",
    grupo: "menisco",
    patrones: ["(meniscectomia|menisectomia)", "(menisco|meniscos|meniscal)"],
    codigos: { fijos: ["80.6X", "81.47"] },
    prueba: ["meniscectomía parcial artroscópica", "80.6X"],
  },
  {
    id: "rotula-estabilizacion",
    patrones: [
      "(realineacion|estabilizacion) + (rotula|patela|patelar|rotuliana|rotuliano)",
      "mpfl",
    ],
    codigos: { fijos: ["81.44"] },
    prueba: ["reconstrucción de MPFL", "81.44"],
  },
  {
    id: "artrodesis-articular",
    patrones: ["(artrodesis|fusion)", "subastragalina", "triple + artrodesis"],
    excluye: [
      "posterior",
      "anterior",
      "instrumentad[ao]",
      "transpediculares?",
      "columna",
      "vertebral",
    ],
    codigos: {
      porZona: {
        tobillo: ["81.11"],
        tarso: ["81.13", "81.14"],
        metatarso: ["81.15"],
        pie: ["81.17", "81.12"],
        dedo_pie: ["81.16"],
        cadera: ["81.21"],
        rodilla: ["81.22"],
        hombro: ["81.23"],
        codo: ["81.24"],
        muneca: ["81.25"],
        carpo: ["81.25"],
        metacarpo: ["81.26", "81.27"],
        dedo_mano: ["81.28"],
      },
      sinZona: [],
    },
    prueba: ["artrodesis de tobillo", "81.11"],
  },
  {
    id: "artroscopia",
    patrones: ["(artroscopia|artroscopica|artroscopico|videoartroscopia)"],
    codigos: { esquema: "articulacion", prefijos: ["80.2"], sinZona: ["80.26", "80.21"] },
    prueba: ["artroscopia de hombro", "80.21"],
  },
  {
    id: "sinovectomia",
    patrones: ["sinovectomia"],
    codigos: { esquema: "articulacion", prefijos: ["80.7"], sinZona: ["80.76", "80.70"] },
    prueba: ["sinovectomía de rodilla", "80.76"],
  },
  {
    id: "artrotomia",
    patrones: ["artrotomia", "(lavado|aseo|limpieza|drenaje) + (articular|articulacion)"],
    codigos: { esquema: "articulacion", prefijos: ["80.1"], sinZona: ["80.16", "80.10"] },
    prueba: ["artrotomía y lavado de rodilla", "80.16"],
  },
  {
    id: "aseo-quirurgico",
    patrones: [
      "(aseo|lavado|limpieza) + quirurgic[oa]s?",
      "(desbridamiento|debridamiento|necrosectomia)",
    ],
    codigos: { fijos: ["86.22", "86.28"] },
    prueba: ["aseo quirúrgico y desbridamiento de herida", "86.22"],
  },

  // ── Mano, nervio, tendón ──
  {
    id: "tunel-carpo",
    patrones: ["tunel + (carpo|carpiano)", "stc", "liberacion + (carpo|carpiano|mediano)"],
    codigos: { fijos: ["04.43"] },
    prueba: ["liberación del túnel del carpo", "04.43"],
  },
  {
    id: "tunel-tarso",
    patrones: ["tunel + (tarso|tarsiano|tarsal)"],
    codigos: { fijos: ["04.44"] },
    prueba: ["liberación de túnel tarsal", "04.44"],
  },
  {
    id: "transposicion-cubital",
    patrones: ["transposicion + (nervio|cubital|ulnar)"],
    codigos: { fijos: ["04.6X", "04.49"] },
    prueba: ["transposición anterior del nervio cubital", "04.6X"],
  },
  {
    id: "neurolisis",
    patrones: ["neurolisis", "(tunel|canal) + (cubital|ulnar)", "liberacion + nervio"],
    codigos: { fijos: ["04.49"] },
    prueba: ["neurólisis de nervio radial", "04.49"],
  },
  {
    id: "neurorrafia",
    patrones: ["neurorrafia", "(sutura|reparacion) + nervio"],
    codigos: { fijos: ["04.3X"] },
    prueba: ["neurorrafia de nervio mediano", "04.3X"],
  },
  {
    id: "dedo-gatillo",
    patrones: ["(dedo|dedos|pulgar) + (gatillo|resorte)", "polea + a1", "quervain"],
    codigos: { fijos: ["82.01"] },
    prueba: ["liberación de dedo en gatillo", "82.01"],
  },
  {
    id: "dupuytren",
    patrones: ["dupuytren", "fasciectomia + palmar"],
    codigos: { fijos: ["82.35"] },
    prueba: ["fasciectomía por Dupuytren", "82.35"],
  },
  {
    id: "ganglion",
    patrones: ["(ganglion|gangliones)", "quiste + (sinovial|artrosinovial)"],
    codigos: { fijos: ["82.21", "83.31"] },
    prueba: ["resección de ganglión de muñeca", "82.21"],
  },
  {
    id: "tenorrafia-flexor",
    grupo: "tenorrafia",
    patrones: ["(tenorrafia|sutura|reparacion) + flexor\\w*"],
    codigos: { fijos: ["82.44", "82.42"] },
    prueba: ["tenorrafia de flexores de mano", "82.44"],
  },
  {
    id: "tenorrafia-extensor",
    grupo: "tenorrafia",
    patrones: ["(tenorrafia|sutura|reparacion) + extensor\\w*"],
    codigos: { fijos: ["82.45", "82.43"] },
    prueba: ["tenorrafia de extensor del índice", "82.45"],
  },
  {
    id: "tenorrafia",
    grupo: "tenorrafia",
    patrones: [
      "tenorrafia",
      "(sutura|reparacion|ruptura) + (tendon|tendinosa|aquiles|aquileo|rotuliano|cuadricipital)",
    ],
    codigos: {
      porZona: {
        mano: ["82.44", "82.45"],
        dedo_mano: ["82.44", "82.45"],
        muneca: ["82.44", "82.45"],
        metacarpo: ["82.45", "82.44"],
      },
      sinZona: ["83.64", "83.62"],
    },
    prueba: ["tenorrafia de tendón de Aquiles", "83.64"],
  },
  {
    id: "alargamiento-tendon",
    patrones: ["alargamiento + (aquiles|aquileo|tendon|tendinoso|tendones)"],
    codigos: { fijos: ["83.85"] },
    prueba: ["alargamiento de tendón de Aquiles", "83.85"],
  },
  {
    id: "tenotomia",
    patrones: ["tenotomia"],
    codigos: {
      porZona: { tobillo: ["83.11"], cadera: ["83.12"], mano: ["82.11"], dedo_mano: ["82.11"] },
      sinZona: ["83.13", "83.11"],
    },
    prueba: ["tenotomía de aductores de cadera", "83.12"],
  },
  {
    id: "transferencia-tendon",
    patrones: ["(transferencia|transposicion) + (tendon|tendones|tendinosa|tendinosas)"],
    codigos: {
      porZona: { mano: ["82.56"], dedo_mano: ["82.56"], muneca: ["82.56"] },
      sinZona: ["83.75"],
    },
    prueba: ["transferencia tendinosa de tibial posterior", "83.75"],
  },
  {
    id: "fasciotomia",
    patrones: ["fasciotomias?", "sindrome compartimental"],
    codigos: { porZona: { mano: ["82.12"] }, sinZona: ["83.14"] },
    prueba: ["fasciotomía de pierna por síndrome compartimental", "83.14"],
  },
  {
    id: "bursectomia",
    patrones: ["(bursectomia|bursa|bursitis)"],
    codigos: { fijos: ["83.5X"] },
    prueba: ["bursectomía olecraneana", "83.5X"],
  },
  {
    id: "dedo-martillo",
    patrones: ["(dedo|dedos|ortejo|ortejos) + martillo"],
    codigos: { porZona: { mano: ["82.84"], dedo_mano: ["82.84"] }, sinZona: ["77.56"] },
    prueba: ["corrección de dedo en martillo del pie", "77.56"],
  },
  {
    id: "dedo-garra",
    patrones: ["(dedo|dedos|ortejo|ortejos) + garra"],
    codigos: { fijos: ["77.57"] },
    prueba: ["corrección de dedos en garra", "77.57"],
  },

  // ── Amputaciones ──
  {
    id: "revision-munon",
    grupo: "amputacion",
    patrones: [
      "(munon|munones) + (revision|remodelacion|regularizacion|reamputacion)",
      "remodelacion + munon",
    ],
    codigos: { fijos: ["84.3X"] },
    prueba: ["remodelación de muñón", "84.3X"],
  },
  {
    id: "desarticulacion",
    grupo: "amputacion",
    patrones: ["desarticulacion"],
    codigos: {
      porZona: {
        cadera: ["84.18"],
        rodilla: ["84.16"],
        tobillo: ["84.13"],
        hombro: ["84.08"],
        codo: ["84.06"],
        muneca: ["84.04"],
        dedo_mano: ["84.01"],
        dedo_pie: ["84.11"],
      },
      sinZona: ["84.18", "84.16"],
    },
    prueba: ["desarticulación de rodilla", "84.16"],
  },
  {
    id: "amputacion-supracondilea",
    grupo: "amputacion",
    patrones: [
      "(amputacion|amputar) + (supracondilea|supracondileo|arriba|encima|transfemoral|muslo|femur|femoral)",
    ],
    codigos: { fijos: ["84.17"] },
    prueba: ["amputación supracondílea", "84.17"],
  },
  {
    id: "amputacion-infracondilea",
    grupo: "amputacion",
    patrones: [
      "(amputacion|amputar) + (infracondilea|infracondileo|debajo|abajo|transtibial|pierna|tibia|tibial)",
    ],
    codigos: { fijos: ["84.15"] },
    prueba: ["amputación infracondílea derecha", "84.15"],
  },
  {
    id: "amputacion-syme",
    grupo: "amputacion",
    patrones: ["syme"],
    codigos: { fijos: ["84.14"] },
    prueba: ["amputación tipo Syme", "84.14"],
  },
  {
    id: "amputacion-dedo-pie",
    grupo: "amputacion",
    patrones: ["(amputacion|amputar) + ((dedos?|falanges?) pie|ortejos?|hallux)"],
    codigos: { fijos: ["84.11"] },
    prueba: ["amputación del segundo dedo del pie", "84.11"],
  },
  {
    id: "amputacion-pie",
    grupo: "amputacion",
    patrones: [
      "(amputacion|amputar) + (transmetatarsiana|metatarsianos?|chopart|lisfranc|pie|antepie|mediopie)",
    ],
    codigos: { fijos: ["84.12"] },
    prueba: ["amputación transmetatarsiana", "84.12"],
  },
  {
    id: "amputacion-pulgar",
    grupo: "amputacion",
    patrones: ["(amputacion|amputar) + pulgar"],
    codigos: { fijos: ["84.02"] },
    prueba: ["amputación de pulgar", "84.02"],
  },
  {
    id: "amputacion-dedo-mano",
    grupo: "amputacion",
    patrones: ["(amputacion|amputar) + ((dedos?|falanges?) mano|dedos?|falanges?)"],
    codigos: { fijos: ["84.01"] },
    prueba: ["amputación de falange distal del índice de la mano", "84.01"],
  },
  {
    id: "amputacion-mano",
    grupo: "amputacion",
    patrones: ["(amputacion|amputar) + (manos?|transmetacarpiana)"],
    codigos: { fijos: ["84.03"] },
    prueba: ["amputación transmetacarpiana", "84.03"],
  },
  {
    id: "amputacion-antebrazo",
    grupo: "amputacion",
    patrones: ["(amputacion|amputar) + (antebrazo|transradial)"],
    codigos: { fijos: ["84.05"] },
    prueba: ["amputación de antebrazo", "84.05"],
  },
  {
    id: "amputacion-brazo",
    grupo: "amputacion",
    patrones: ["(amputacion|amputar) + (brazo|humero|humeral|transhumeral)"],
    codigos: { fijos: ["84.07"] },
    prueba: ["amputación transhumeral", "84.07"],
  },
  {
    id: "amputacion",
    grupo: "amputacion",
    patrones: ["(amputacion|amputar)"],
    codigos: { fijos: ["84.15", "84.17", "84.11", "84.12", "84.01"] },
    prueba: ["amputación", "84.15"],
  },
];

// ── Búsqueda ─────────────────────────────────────────────────────────────────────

/** Lo más que da el diccionario para una búsqueda. */
export const MAXIMO_JERGA = 6;

const NIVEL = "[ctdls][0-9]{1,2}(?:[ctdls]?[0-9]{1,2})?";

/** Texto normalizado sin palabras vacías, con espacios al borde para buscar palabras completas. */
function preparar(texto: string): string {
  return ` ${palabras(texto).join(" ")} `;
}

const expresiones = new Map<string, RegExp>();
function parte(fuente: string): RegExp {
  let re = expresiones.get(fuente);
  if (!re) {
    re = new RegExp(` (?:${fuente.replaceAll("NIVEL", NIVEL)})(?= )`);
    expresiones.set(fuente, re);
  }
  return re;
}

function cumple(patron: string, t: string): boolean {
  return patron.split(" + ").every((p) => parte(p.trim()).test(t));
}

/** Regiones que aparecen en lo escrito, en el orden en que aparecen. */
export function zonasEn(texto: string): NombreZona[] {
  const t = preparar(texto);
  const halladas: { zona: NombreZona; en: number }[] = [];
  for (const [nombre, z] of Object.entries(ZONAS) as [NombreZona, Zona][]) {
    let en = Infinity;
    for (const s of z.sinonimos) {
      const m = parte(s).exec(t);
      if (m && m.index < en) en = m.index;
    }
    if (en < Infinity) halladas.push({ zona: nombre, en });
  }
  // «dedo de la mano» / «dedo del pie» ya dicen la región: no se repite como mano o pie.
  const nombres = new Set(halladas.map((h) => h.zona));
  return halladas
    .filter((h) => !(h.zona === "mano" && nombres.has("dedo_mano")))
    .filter((h) => !(h.zona === "pie" && nombres.has("dedo_pie")))
    .sort((a, b) => a.en - b.en)
    .map((h) => h.zona);
}

/** Nivel de columna: de las palabras (cervical, dorsal…) o de los niveles escritos (C5, T9, L4). */
export function columnaEn(texto: string): NivelColumna | "toracolumbar" | "sin" {
  const niveles = new Set<NivelColumna>();
  for (const z of zonasEn(texto)) for (const c of (ZONAS[z] as Zona).columna ?? []) niveles.add(c);
  for (const p of palabras(texto)) {
    const m = /^([ctdls])[0-9]{1,2}(?:[ctdls]?[0-9]{1,2})?$/.exec(p);
    if (!m) continue;
    niveles.add(m[1] === "c" ? "cervical" : m[1] === "t" || m[1] === "d" ? "dorsal" : "lumbar");
  }
  if (niveles.has("dorsal") && niveles.has("lumbar")) return "toracolumbar";
  if (niveles.has("dorsal")) return "dorsal";
  if (niveles.has("lumbar")) return "lumbar";
  if (niveles.has("cervical")) return "cervical";
  return "sin";
}

function codigosDe(c: CodigosJerga, texto: string): string[] {
  if ("fijos" in c) return c.fijos;
  if ("porColumna" in c) return c.porColumna[columnaEn(texto)];
  const zonas = zonasEn(texto);
  if ("porZona" in c) {
    const r = zonas.flatMap((z) => c.porZona[z] ?? []);
    return r.length ? r : c.sinZona;
  }
  const r = c.prefijos.flatMap((pre) =>
    zonas.flatMap((z) => ((ZONAS[z] as Zona)[c.esquema] ?? []).map((sitio) => pre + sitio)),
  );
  return [...(r.length ? r : c.sinZona), ...(c.despues ?? [])];
}

/** Las entradas que reconocen lo escrito (respetando los grupos). */
export function entradasPara(texto: string): EntradaJerga[] {
  const t = preparar(texto);
  if (t.trim() === "") return [];
  const grupos = new Set<string>();
  const r: EntradaJerga[] = [];
  for (const e of JERGA) {
    if (e.grupo && grupos.has(e.grupo)) continue;
    if (e.excluye?.some((x) => parte(x).test(t))) continue;
    if (!e.patrones.some((p) => cumple(p, t))) continue;
    if (codigosDe(e.codigos, texto).length === 0) continue;
    if (e.grupo) grupos.add(e.grupo);
    r.push(e);
  }
  return r;
}

/**
 * Los códigos que el diccionario propone para lo escrito, en orden y sin repetir (hasta
 * MAXIMO_JERGA). Todavía sin validar: la capa de datos los busca en el catálogo y les pasa el
 * filtro quirúrgico antes de mostrarlos.
 */
export function codigosDeJerga(texto: string): string[] {
  const vistos = new Set<string>();
  const r: string[] = [];
  for (const e of entradasPara(texto)) {
    for (const c of codigosDe(e.codigos, texto)) {
      if (vistos.has(c)) continue;
      vistos.add(c);
      r.push(c);
    }
  }
  return r.slice(0, MAXIMO_JERGA);
}

/** Todo código que el diccionario podría proponer (para la prueba contra el catálogo). */
export function todosLosCodigosDeJerga(): string[] {
  const r = new Set<string>();
  for (const e of JERGA) {
    const c = e.codigos;
    if ("fijos" in c) c.fijos.forEach((x) => r.add(x));
    else if ("porColumna" in c)
      Object.values(c.porColumna)
        .flat()
        .forEach((x) => r.add(x));
    else if ("porZona" in c) {
      Object.values(c.porZona)
        .flat()
        .forEach((x) => r.add(x as string));
      c.sinZona.forEach((x) => r.add(x));
    } else {
      for (const pre of c.prefijos)
        for (const z of Object.values(ZONAS) as Zona[])
          for (const sitio of z[c.esquema] ?? []) r.add(pre + sitio);
      c.sinZona.forEach((x) => r.add(x));
      c.despues?.forEach((x) => r.add(x));
    }
  }
  return [...r].sort();
}

/**
 * Palabras del catálogo que corresponden a la jerga, para buscar candidatos amplios antes de
 * pedir sugerencias («rafi» → reducción abierta, fijación interna). Solo amplía la búsqueda: no
 * decide ningún código.
 */
export const EXPANSIONES: Readonly<Record<string, string[]>> = {
  rafi: ["reduccion", "abierta", "fijacion", "interna"],
  orif: ["reduccion", "abierta", "fijacion", "interna"],
  crif: ["reduccion", "cerrada", "fijacion"],
  osteosintesis: ["fijacion", "interna"],
  clavillos: ["fijacion", "cerrada"],
  instrumentacion: ["fusion", "vertebral"],
  transpedicular: ["fusion", "posterior"],
  artrodesis: ["fusion", "artrodesis"],
  artroplastia: ["sustitucion", "artroplastia"],
  protesis: ["sustitucion", "protesis"],
  hemiartroplastia: ["sustitucion", "parcial"],
  aseo: ["desbridamiento"],
  lavado: ["desbridamiento", "artrotomia"],
  rmo: ["extraccion", "dispositivos", "implantados"],
  retiro: ["extraccion"],
  material: ["dispositivos", "implantados"],
  tenorrafia: ["sutura", "tendon"],
  menisco: ["semilunar"],
  meniscectomia: ["semilunar"],
  lca: ["cruzados"],
  manguito: ["rotadores"],
  fijador: ["fijador", "externo"],
  tutor: ["fijador", "externo"],
  cubito: ["cubito"],
  radiocubito: ["radio", "cubito"],
  rotula: ["rotula"],
  patela: ["rotula"],
  perone: ["perone"],
  dorsal: ["dorsal", "dorsolumbar"],
  toracica: ["dorsal"],
  toracolumbar: ["dorsolumbar"],
  dhs: ["femur", "fijacion"],
  pfna: ["femur", "fijacion"],
  centromedular: ["fijacion", "interna"],
};

/** Palabras para buscar candidatos amplios: lo escrito (sin niveles ni números) + expansiones. */
export function palabrasParaCandidatos(texto: string): string[] {
  const propias = palabras(texto).filter(
    (p) => p.length >= 4 && !/\d/.test(p) && !/^[ctdls]\d/.test(p),
  );
  const r = new Set<string>();
  for (const p of propias) {
    r.add(p);
    for (const x of EXPANSIONES[p] ?? []) r.add(x);
  }
  return [...r];
}
