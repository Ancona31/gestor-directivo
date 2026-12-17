/**
 * Lista de evaluación de las sugerencias de procedimientos (capa 2 del buscador de Quirófano):
 * frases FICTICIAS como las escribe un cirujano (siglas, epónimos, jerga y faltas de ortografía),
 * de varias especialidades, con lo que debería salir.
 *
 * `esperado` admite códigos completos («51.23») o categorías («60.2», cualquier código que empiece
 * así). Un acierto en primer lugar es que la primera sugerencia caiga en alguno; «en los seis», que
 * alguna de las seis caiga. La prueba (evaluacion-sugerencias.test.ts) comprueba contra el
 * catálogo de la migración que todo lo esperado EXISTE y es quirúrgico; el script
 * `npm run evaluar:sugerencias` la corre contra la API real solo si hay llave en el entorno.
 *
 * No es una lista de jerga para el diccionario: sirve para medir si el prompt de dos modos
 * entiende al cirujano de cualquier especialidad.
 */
export interface CasoEvaluacion {
  frase: string;
  especialidad:
    | "ortopedia"
    | "cirugía general"
    | "urología"
    | "ginecología"
    | "vascular"
    | "neurocirugía"
    | "oftalmología"
    | "otorrinolaringología"
    | "plástica";
  esperado: readonly string[];
}

export const CASOS_EVALUACION: readonly CasoEvaluacion[] = [
  // Ortopedia
  { frase: "RAFI de radio distal", especialidad: "ortopedia", esperado: ["79.32"] },
  {
    frase: "artroscopia de rodilla con meniscectomía",
    especialidad: "ortopedia",
    esperado: ["80.6X", "80.26"],
  },
  {
    frase: "clavo centromedular de fémur",
    especialidad: "ortopedia",
    esperado: ["79.35", "79.15"],
  },
  { frase: "PTC derecha por coxartrosis", especialidad: "ortopedia", esperado: ["81.51"] },
  { frase: "PTR izquierda", especialidad: "ortopedia", esperado: ["81.54"] },
  { frase: "liberación de túnel del carpo", especialidad: "ortopedia", esperado: ["04.43"] },
  {
    frase: "reparación artroscópica de manguito rotador",
    especialidad: "ortopedia",
    esperado: ["83.63"],
  },
  { frase: "Bankart artroscópico", especialidad: "ortopedia", esperado: ["81.82"] },
  { frase: "hemiartroplastia tipo Thompson", especialidad: "ortopedia", esperado: ["81.52"] },
  {
    frase: "instrumentación transpedicular T9 a T11",
    especialidad: "ortopedia",
    esperado: ["81.05"],
  },
  { frase: "amputación supracondílea", especialidad: "ortopedia", esperado: ["84.17"] },
  { frase: "osteotomía tibial alta", especialidad: "ortopedia", esperado: ["77.37"] },
  // Cirugía general
  { frase: "cole lap", especialidad: "cirugía general", esperado: ["51.23"] },
  { frase: "LAPE", especialidad: "cirugía general", esperado: ["54.11"] },
  { frase: "plastia inguinal", especialidad: "cirugía general", esperado: ["53.0", "53.1"] },
  {
    frase: "plastia inguinal tipo Lichtenstein con malla",
    especialidad: "cirugía general",
    esperado: ["53.0", "53.1"],
  },
  { frase: "apendicectomía laparoscópica", especialidad: "cirugía general", esperado: ["47.01"] },
  { frase: "apendicetomia abierta", especialidad: "cirugía general", esperado: ["47.09"] },
  {
    frase: "hemorroidectomía Milligan Morgan",
    especialidad: "cirugía general",
    esperado: ["49.46"],
  },
  { frase: "plastia umbilical", especialidad: "cirugía general", esperado: ["53.4"] },
  { frase: "hemicolectomia derecha", especialidad: "cirugía general", esperado: ["45.73"] },
  { frase: "tiroidectomía total", especialidad: "cirugía general", esperado: ["06.4X"] },
  {
    frase: "cole lap y plastia umbilical",
    especialidad: "cirugía general",
    esperado: ["51.23", "53.4"],
  },
  // Urología
  { frase: "RTUP", especialidad: "urología", esperado: ["60.2"] },
  { frase: "RTU de vejiga", especialidad: "urología", esperado: ["57.4"] },
  { frase: "prostatectomía radical", especialidad: "urología", esperado: ["60.5X"] },
  { frase: "vasectomia", especialidad: "urología", esperado: ["63.73"] },
  { frase: "circunsición", especialidad: "urología", esperado: ["64.0X"] },
  { frase: "nefrectomía total", especialidad: "urología", esperado: ["55.5"] },
  // Ginecología
  { frase: "histerectomía total abdominal", especialidad: "ginecología", esperado: ["68.4"] },
  { frase: "OTB posparto", especialidad: "ginecología", esperado: ["66.2", "66.3"] },
  { frase: "cesárea tipo Kerr", especialidad: "ginecología", esperado: ["74.1X"] },
  { frase: "OTB", especialidad: "ginecología", esperado: ["66.2", "66.3"] },
  { frase: "LUI por aborto incompleto", especialidad: "ginecología", esperado: ["69.0"] },
  { frase: "LUI", especialidad: "ginecología", esperado: ["69.0"] },
  { frase: "HVAL", especialidad: "ginecología", esperado: ["68.51"] },
  // Vascular
  { frase: "safenectomía", especialidad: "vascular", esperado: ["38.59", "38.5"] },
  { frase: "endarterectomía carotídea", especialidad: "vascular", esperado: ["38.12"] },
  { frase: "bypass femoropoplíteo", especialidad: "vascular", esperado: ["39.29"] },
  { frase: "amputación infracondílea", especialidad: "vascular", esperado: ["84.15"] },
  // Neurocirugía
  {
    frase: "craneotomía para drenaje de hematoma subdural",
    especialidad: "neurocirugía",
    esperado: ["01.24", "01.31"],
  },
  {
    frase: "válvula de derivación ventrículo peritoneal",
    especialidad: "neurocirugía",
    esperado: ["02.34"],
  },
  { frase: "laminectomía descompresiva lumbar", especialidad: "neurocirugía", esperado: ["03.09"] },
  { frase: "discectomía L4-L5", especialidad: "neurocirugía", esperado: ["80.51"] },
  // Oftalmología
  { frase: "faco + LIO", especialidad: "oftalmología", esperado: ["13.41", "13.71"] },
  { frase: "vitrectomía vía pars plana", especialidad: "oftalmología", esperado: ["14.74"] },
  // Otorrinolaringología
  {
    frase: "amigdalectomía con adenoidectomía",
    especialidad: "otorrinolaringología",
    esperado: ["28.3X"],
  },
  { frase: "septoplastia", especialidad: "otorrinolaringología", esperado: ["21.5X"] },
  { frase: "tubos de ventilación", especialidad: "otorrinolaringología", esperado: ["20.01"] },
  { frase: "CENS", especialidad: "otorrinolaringología", esperado: ["22.6"] },
  // Plástica
  { frase: "mastectomía simple", especialidad: "plástica", esperado: ["85.41", "85.42"] },
  { frase: "injerto de piel", especialidad: "plástica", esperado: ["86.6"] },
  { frase: "abdominoplastía", especialidad: "plástica", esperado: ["86.83"] },
  {
    frase: "aumento mamario con implantes",
    especialidad: "plástica",
    esperado: ["85.53", "85.54"],
  },
];

/** ¿Este código cae en lo esperado (código exacto o dentro de una categoría)? */
export function caeEnEsperado(codigo: string, esperado: readonly string[]): boolean {
  return esperado.some((e) => codigo === e || codigo.startsWith(e));
}
