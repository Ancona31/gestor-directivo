import type { ColorSistema, NombreIcono } from "@/lib/dominio/iconos";
import type { DestinoNavegacion } from "@/lib/navegacion/destino";
import { UMBRALES_EDITABLES } from "@/lib/dominio/configuracion";

/**
 * Configuración en siete partes (propuesta aprobada `docs/propuestas/configuracion-organizacion.md`;
 * maqueta `docs/maquetas/configuracion-organizacion.html`). Entrega 1: el marco, la parte Piso
 * repartida por grupos, Hospital e identidad y Mi cuenta montan las piezas de siempre; Avisos solo
 * guarda su lugar. Entrega 2A: Personas y acceso en pestañas por tipo (con la ficha única de cada
 * persona) y Quirófano dentro del marco. Material (migraciones 1265–1282): sus tres secciones.
 *
 * Reglas puras: sin React ni red. No decide permisos: quién ve qué lo decide la sesión (el jefe y
 * su suplente ven las siete; el resto del personal, solo Mi cuenta) y la base vuelve a decidirlo.
 */

export const RUTA_CONFIGURACION = "/configuracion";

export type ClaveParte =
  "personas" | "hospital" | "piso" | "quirofano" | "material" | "avisos" | "cuenta";

export interface Parte extends DestinoNavegacion {
  clave: ClaveParte;
  /** Una línea: qué hay ahí (lista de partes del teléfono y resumen). */
  descripcion: string;
  /** Parte que aún no se construye en esta rama: se ve, con su rótulo, sin ajustes. */
  rotulo?: string;
}

const ruta = (clave: ClaveParte) => `${RUTA_CONFIGURACION}/${clave}`;

export const RUTA_PARTE: Record<ClaveParte, string> = {
  personas: ruta("personas"),
  hospital: ruta("hospital"),
  piso: ruta("piso"),
  quirofano: ruta("quirofano"),
  material: ruta("material"),
  avisos: ruta("avisos"),
  cuenta: ruta("cuenta"),
};

/** Las siete partes, en su orden. */
export const PARTES: readonly Parte[] = [
  {
    clave: "personas",
    href: RUTA_PARTE.personas,
    etiqueta: "Personas y acceso",
    icono: "personas",
    color: "azul",
    descripcion: "Quién entra, con qué papel y desde qué equipos",
  },
  {
    clave: "hospital",
    href: RUTA_PARTE.hospital,
    etiqueta: "Hospital e identidad",
    icono: "edificio",
    color: "gris",
    descripcion: "Logo, membrete, tipo de hospital y horario de la jefatura",
  },
  {
    clave: "piso",
    href: RUTA_PARTE.piso,
    etiqueta: "Piso",
    icono: "cama",
    color: "turquesa",
    descripcion: "Camas, rol, entrega, alertas, laboratorios e impresos",
  },
  {
    clave: "quirofano",
    href: RUTA_PARTE.quirofano,
    etiqueta: "Quirófano",
    icono: "bisturi",
    color: "morado",
    descripcion: "Salas, servicios, festivos, protocolo y junta colegiada",
  },
  {
    clave: "material",
    href: RUTA_PARTE.material,
    etiqueta: "Material",
    icono: "capas",
    color: "naranja",
    descripcion: "Proveedores y contratos, claves y sistemas",
  },
  {
    clave: "avisos",
    href: RUTA_PARTE.avisos,
    etiqueta: "Avisos",
    icono: "campana",
    color: "rojo",
    descripcion: "Telegram y correo: qué avisos salen y a quién",
    rotulo: "En planeación",
  },
  {
    clave: "cuenta",
    href: RUTA_PARTE.cuenta,
    etiqueta: "Mi cuenta",
    icono: "persona",
    color: "gris",
    descripcion: "Tu PIN, tus equipos, tu tema y salir",
  },
];

export function parte(clave: ClaveParte): Parte {
  return PARTES.find((p) => p.clave === clave)!;
}

/** Grupos de la parte Piso (lo que antes era una sola pantalla «Servicio»). */
export type ClaveGrupoPiso =
  "camas" | "guardias" | "alertas" | "laboratorios" | "impresos" | "archivo" | "historial";

/** Un grupo de ajustes dentro de una parte (Piso, Quirófano): su página, con icono y una línea. */
export interface GrupoDeParte<C extends string = string> {
  clave: C;
  href: string;
  etiqueta: string;
  icono: NombreIcono;
  color: ColorSistema;
  descripcion: string;
}

export type GrupoPiso = GrupoDeParte<ClaveGrupoPiso>;

const grupo = (clave: ClaveGrupoPiso) => `${RUTA_PARTE.piso}/${clave}`;

export const GRUPOS_PISO: readonly GrupoPiso[] = [
  {
    clave: "camas",
    href: grupo("camas"),
    etiqueta: "Camas y censo",
    icono: "cama",
    color: "azul",
    descripcion: "Camas, médico tratante y unidades de destino",
  },
  {
    clave: "guardias",
    href: grupo("guardias"),
    etiqueta: "Rol y entrega",
    icono: "reloj-arena",
    color: "indigo",
    descripcion: "Rol de médico tratante y hora de corte",
  },
  {
    clave: "alertas",
    href: grupo("alertas"),
    etiqueta: "Alertas y umbrales",
    icono: "bandera",
    color: "naranja",
    descripcion: "Cuándo avisa el censo",
  },
  {
    clave: "laboratorios",
    href: grupo("laboratorios"),
    etiqueta: "Laboratorios",
    icono: "matraz",
    color: "verde",
    descripcion: "Rangos, cortes, tarjeta del pase y vigencia",
  },
  {
    clave: "impresos",
    href: grupo("impresos"),
    etiqueta: "Impresos y formatos",
    icono: "imprimir",
    color: "turquesa",
    descripcion: "Censo impreso y catálogos de los formatos",
  },
  {
    clave: "archivo",
    href: grupo("archivo"),
    etiqueta: "Archivo",
    icono: "bandeja",
    color: "gris",
    descripcion: "Espacio de adjuntos y censos anteriores",
  },
  {
    clave: "historial",
    href: grupo("historial"),
    etiqueta: "Historial de cambios",
    icono: "documento",
    color: "gris",
    descripcion: "Cada versión de la configuración",
  },
];

export function grupoPiso(clave: ClaveGrupoPiso): GrupoPiso {
  return GRUPOS_PISO.find((g) => g.clave === clave)!;
}

/**
 * Pestañas de Personas y acceso (decisión de Ángel, 17-dic: pestañas por tipo, no una lista única).
 * Solicitudes es la página de la parte: el aviso del tablero («N personas esperan tu autorización»)
 * y la barra llevan ahí.
 */
export type ClavePestanaPersonas =
  "solicitudes" | "medicos" | "residentes" | "colegiada" | "proveedores" | "equipos";

export interface PestanaPersonas {
  clave: ClavePestanaPersonas;
  href: string;
  etiqueta: string;
}

const pestana = (clave: Exclude<ClavePestanaPersonas, "solicitudes">) =>
  `${RUTA_PARTE.personas}/${clave}`;

export const PESTANAS_PERSONAS: readonly PestanaPersonas[] = [
  { clave: "solicitudes", href: RUTA_PARTE.personas, etiqueta: "Solicitudes" },
  { clave: "medicos", href: pestana("medicos"), etiqueta: "Médicos de base" },
  { clave: "residentes", href: pestana("residentes"), etiqueta: "Residentes" },
  { clave: "colegiada", href: pestana("colegiada"), etiqueta: "Colegiada" },
  { clave: "proveedores", href: pestana("proveedores"), etiqueta: "Proveedores" },
  { clave: "equipos", href: pestana("equipos"), etiqueta: "Equipos" },
];

export function pestanaPersonas(clave: ClavePestanaPersonas): PestanaPersonas {
  return PESTANAS_PERSONAS.find((p) => p.clave === clave)!;
}

/** La bandeja del registro con enlace: la pestaña Solicitudes. */
export const RUTA_SOLICITUDES = RUTA_PARTE.personas;

/** Ficha única de una persona del servicio (médico de base o residente). */
export function rutaFichaPersona(tipo: "medico_base" | "residente", id: string): string {
  return `${pestanaPersonas(tipo === "residente" ? "residentes" : "medicos").href}/${id}`;
}

/** Grupos de la parte Quirófano (lo que antes era «Ajustes de quirófano», con sus pestañas). */
export type ClaveGrupoQuirofano = "salas" | "servicios" | "festivos" | "vigencias" | "colegiada";

export const GRUPOS_QUIROFANO: readonly GrupoDeParte<ClaveGrupoQuirofano>[] = [
  // S5 (Mi servicio por bloques): UNA sola configuración de salas para «Mi servicio» y la mesa
  // (horario del hospital, reglas de los espacios y cada sala). Reemplaza a «Salas y turnos del
  // quirófano» (sala fija, semana tipo, excepciones, preparación) en la misma dirección.
  {
    clave: "salas",
    href: `${RUTA_PARTE.quirofano}/salas`,
    etiqueta: "Salas y horario",
    icono: "bisturi",
    color: "rosa",
    descripcion:
      "Horario del hospital, espacios por turno y cada sala: quién la usa y qué días abre",
  },
  {
    clave: "servicios",
    href: `${RUTA_PARTE.quirofano}/servicios`,
    etiqueta: "Servicios del hospital",
    icono: "edificio",
    color: "azul",
    descripcion: "Abreviatura, color y si operan o asisten",
  },
  {
    clave: "festivos",
    href: `${RUTA_PARTE.quirofano}/festivos`,
    etiqueta: "Festivos",
    icono: "calendario",
    color: "rojo",
    descripcion: "Días sin cirugía programada",
  },
  {
    clave: "vigencias",
    href: `${RUTA_PARTE.quirofano}/vigencias`,
    etiqueta: "Vigencias del protocolo",
    icono: "reloj",
    color: "gris",
    descripcion: "Cuánto vale cada estudio de consulta externa",
  },
  // Correcciones de Ángel (19-dic): la colegiada en UN grupo (antes «Junta colegiada» y «Mesa de la
  // colegiada»; /configuracion/quirofano/mesa redirige aquí, next.config.ts). Desde S5 queda solo
  // con la junta: el horario, las reglas y las salas viven en «Salas y horario».
  {
    clave: "colegiada",
    href: `${RUTA_PARTE.quirofano}/colegiada`,
    etiqueta: "Colegiada",
    icono: "personas",
    color: "indigo",
    descripcion: "Junta, actas y enlace, servicios de apoyo, iconos y siglas",
  },
];

/**
 * La configuración de la colegiada para quien entra por /colegiada (el moderador sin jefatura, que
 * no abre /configuracion): la misma pieza que Configuración › Quirófano › Colegiada. Punto de
 * enganche de la mesa (su engrane lleva aquí); a la jefatura la página la manda al grupo.
 */
export const RUTA_CONFIGURACION_MESA_COLEGIADA = "/colegiada/configuracion";

export function grupoQuirofano(clave: ClaveGrupoQuirofano): GrupoDeParte<ClaveGrupoQuirofano> {
  return GRUPOS_QUIROFANO.find((g) => g.clave === clave)!;
}

/** Las tres secciones de Material, del mismo peso y en este orden (Ángel, 10-dic). */
export type ClaveGrupoMaterial = "proveedores" | "claves" | "sistemas";

export const GRUPOS_MATERIAL: readonly GrupoDeParte<ClaveGrupoMaterial>[] = [
  {
    clave: "proveedores",
    href: `${RUTA_PARTE.material}/proveedores`,
    etiqueta: "Proveedores y contratos",
    icono: "edificio",
    color: "naranja",
    descripcion: "Empresas, contratos y precios",
  },
  {
    clave: "claves",
    href: `${RUTA_PARTE.material}/claves`,
    etiqueta: "Catálogo de claves",
    icono: "etiqueta",
    color: "naranja",
    descripcion: "El catálogo nacional con los nombres del servicio",
  },
  {
    clave: "sistemas",
    href: `${RUTA_PARTE.material}/sistemas`,
    etiqueta: "Sistemas de osteosíntesis",
    icono: "documento",
    color: "naranja",
    descripcion: "Lo que el médico elige al pedir",
  },
];

export function grupoMaterial(clave: ClaveGrupoMaterial): GrupoDeParte<ClaveGrupoMaterial> {
  return GRUPOS_MATERIAL.find((g) => g.clave === clave)!;
}

/** Páginas dentro de una parte que no son un grupo de Piso. */
/** Guardias y rotación de los residentes (pedido 120): antes en Piso y en /jefatura/guardias, que llevan aquí. */
export const RUTA_GUARDIAS = `${pestana("residentes")}/guardias`;
export const RUTA_ROL_TRATANTE = `${grupo("guardias")}/rol`;
export const RUTA_LOGO_MEMBRETE = `${RUTA_PARTE.hospital}/identidad`;
export const RUTA_HORARIO_JEFATURA = `${RUTA_PARTE.hospital}/horario`;
export const NOMBRE_HORARIO_JEFATURA = "Horario de atención de la jefatura";

/**
 * Pantallas de antes que pertenecen a una parte: siguen en su ruta (enlaces, acciones y avisos
 * del tablero no se rompen) y la barra marca su parte. Todas tienen ya su lugar nuevo dentro de
 * /configuracion (Personas y acceso desde la entrega 2A); la navegación lleva ahí. Dispositivos y
 * los ajustes del quirófano (salvo las vigencias de solo lectura del médico) redirigen
 * (next.config.ts).
 */
export const PANTALLAS_DE_PARTE: readonly { href: string; etiqueta: string; parte: ClaveParte }[] =
  [
    { href: "/jefatura/plantilla", etiqueta: "Médicos de base", parte: "personas" },
    { href: "/jefatura/residentes", etiqueta: "Residentes", parte: "personas" },
    { href: "/jefatura/accesos", etiqueta: "Accesos", parte: "personas" },
    { href: "/jefatura/dispositivos", etiqueta: "Dispositivos", parte: "personas" },
    { href: "/jefatura/servicio", etiqueta: "Servicio", parte: "piso" },
    { href: "/jefatura/guardias", etiqueta: "Guardias y rotación", parte: "personas" },
    { href: "/jefatura/rol", etiqueta: "Rol", parte: "piso" },
    { href: "/jefatura/turnos", etiqueta: NOMBRE_HORARIO_JEFATURA, parte: "hospital" },
    { href: "/jefatura/identidad", etiqueta: "Identidad de la unidad", parte: "hospital" },
    { href: "/jefatura/mi-pin", etiqueta: "PIN de la computadora", parte: "cuenta" },
  ];

function dentro(r: string, base: string): boolean {
  return r === base || r.startsWith(`${base}/`);
}

function limpia(ruta: string): string {
  return (ruta.split(/[?#]/)[0] || "/").replace(/\/+$/, "") || "/";
}

/** ¿La ruta es del marco nuevo (/configuracion o algo dentro)? */
export function esRutaConfiguracion(ruta: string): boolean {
  return dentro(limpia(ruta), RUTA_CONFIGURACION);
}

/** La parte a la que pertenece una ruta (para marcarla en la barra); null si ninguna. */
export function parteDeRuta(ruta: string): ClaveParte | null {
  const r = limpia(ruta);
  const p = PARTES.find((x) => dentro(r, x.href));
  if (p) return p.clave;
  return PANTALLAS_DE_PARTE.find((x) => dentro(r, x.href))?.parte ?? null;
}

/** Nombre de las páginas interiores de una parte, para su «‹ volver». */
const NOMBRES: Record<string, string> = Object.fromEntries([
  ...PARTES.map((p) => [p.href, p.etiqueta]),
  ...GRUPOS_PISO.map((g) => [g.href, g.etiqueta]),
  ...GRUPOS_QUIROFANO.map((g) => [g.href, g.etiqueta]),
  ...GRUPOS_MATERIAL.map((g) => [g.href, g.etiqueta]),
  ...PESTANAS_PERSONAS.map((p) => [p.href, p.etiqueta]),
]);

/** ¿Es una pestaña de Personas y acceso (no Solicitudes, que es la página de la parte)? */
function esPestanaPersonas(r: string): boolean {
  return PESTANAS_PERSONAS.some((p) => p.clave !== "solicitudes" && p.href === r);
}

/**
 * Padre de una pantalla de Configuración (teléfono: «‹ Configuración», «‹ Piso»…). La raíz no
 * tiene; una parte vuelve a Configuración (solo en el teléfono: en escritorio la barra ya lista las
 * partes); lo de dentro de una parte vuelve a su página de arriba. Las pantallas de antes vuelven a
 * su parte (solo en el teléfono) y lo que cuelga de ellas, a ellas. null si la ruta no es de aquí.
 */
export function padreEnConfiguracion(
  ruta: string,
): { href: string; etiqueta: string; soloTelefono: boolean } | null {
  const r = limpia(ruta);
  if (r === RUTA_CONFIGURACION) return null;
  if (dentro(r, RUTA_CONFIGURACION)) {
    const arriba = r.slice(0, r.lastIndexOf("/"));
    // Las pestañas de Personas y acceso son la misma pantalla que Solicitudes: vuelven, como ella,
    // a Configuración (solo en el teléfono).
    if (arriba === RUTA_CONFIGURACION || esPestanaPersonas(r))
      return { href: RUTA_CONFIGURACION, etiqueta: "Configuración", soloTelefono: true };
    return {
      href: arriba,
      etiqueta: NOMBRES[arriba] ?? "Configuración",
      soloTelefono: arriba.split("/").length === 3,
    };
  }
  const pantalla = PANTALLAS_DE_PARTE.find((x) => dentro(r, x.href));
  if (!pantalla) return null;
  if (r === pantalla.href) {
    const p = parte(pantalla.parte);
    return { href: p.href, etiqueta: p.etiqueta, soloTelefono: true };
  }
  return { href: pantalla.href, etiqueta: pantalla.etiqueta, soloTelefono: false };
}

/** Un ajuste que el buscador encuentra por su nombre y que lleva a su lugar. */
export interface Ajuste {
  titulo: string;
  parte: ClaveParte;
  /** «Piso › Alertas y umbrales»: dónde vive. */
  donde: string;
  href: string;
}

function ajustes(
  parteClave: ClaveParte,
  donde: string,
  href: string,
  titulos: readonly string[],
): Ajuste[] {
  return titulos.map((titulo) => ({ titulo, parte: parteClave, donde, href }));
}

const PISO = (g: ClaveGrupoPiso) => `Piso › ${grupoPiso(g).etiqueta}`;
const QUIROFANO = (g: ClaveGrupoQuirofano) => `Quirófano › ${grupoQuirofano(g).etiqueta}`;
const MATERIAL = (g: ClaveGrupoMaterial) => `Material › ${grupoMaterial(g).etiqueta}`;
const PERSONAS = (p: ClavePestanaPersonas) => `Personas y acceso › ${pestanaPersonas(p).etiqueta}`;

/** El índice del buscador: los nombres de los ajustes tal como se ven en su pantalla. */
export const AJUSTES: readonly Ajuste[] = [
  ...ajustes("personas", PERSONAS("solicitudes"), RUTA_SOLICITUDES, [
    "Solicitudes",
    "Esperan tu autorización",
    "Autorizar solicitudes",
    "Invitar con un enlace",
    "Enlace y QR del servicio",
    "Avisos de acceso",
  ]),
  ...ajustes("personas", PERSONAS("medicos"), pestanaPersonas("medicos").href, [
    "Médicos de base",
    "Enlace de registro",
    "Restablecer PIN",
    "Ya crearon su PIN",
    "Mandar código",
    "Turno laboral",
    "Días de quirófano y consulta",
    "Nombrar suplente de jefatura",
    "Ausencias",
    "Dar de baja",
  ]),
  ...ajustes("personas", PERSONAS("residentes"), pestanaPersonas("residentes").href, [
    "Residentes",
    "Grado de residencia",
    "Guardia del residente",
    "Rotación · acceso hasta",
  ]),
  ...ajustes("personas", `${PERSONAS("residentes")} › Guardias y rotación`, RUTA_GUARDIAS, [
    "Guardias y rotación",
    "Guardias de residentes",
    "Rotación de guardias",
    "Ausencias de residentes",
  ]),
  ...ajustes("personas", PERSONAS("colegiada"), pestanaPersonas("colegiada").href, [
    "Colegiada",
    "Moderadores",
    "Nombrar moderador",
    "Personas de la colegiada",
  ]),
  ...ajustes("personas", PERSONAS("proveedores"), pestanaPersonas("proveedores").href, [
    "Proveedores",
    "Agregar proveedores",
  ]),
  ...ajustes("personas", PERSONAS("equipos"), pestanaPersonas("equipos").href, [
    "Equipos",
    "Dispositivos",
    "Computadora del piso",
    "Equipos abiertos",
  ]),
  ...ajustes("personas", "Personas y acceso", "/jefatura/accesos", [
    "Accesos",
    "PIN bloqueados",
    "Códigos de acceso",
    "Entregar códigos a los que faltan",
  ]),
  ...ajustes("hospital", "Hospital e identidad", RUTA_LOGO_MEMBRETE, [
    "Logo y membrete",
    "Logo principal",
    "Logo secundario",
    "Institución",
    "Unidad",
    "Delegación",
    "Ciudad",
  ]),
  ...ajustes("hospital", "Hospital e identidad", RUTA_PARTE.hospital, [
    "Tipo de hospital",
    "Nivel de atención",
    "Dirección para entrar",
  ]),
  ...ajustes("hospital", "Hospital e identidad", RUTA_HORARIO_JEFATURA, [
    NOMBRE_HORARIO_JEFATURA,
    "Turnos de atención",
  ]),
  ...ajustes("piso", PISO("camas"), grupoPiso("camas").href, [
    "Camas censables",
    "Carga real",
    "Camas del piso",
    "Cómo se asigna el médico tratante",
    "Carga por médico",
    "Unidades de destino",
    "Retirados por error y anulados",
  ]),
  ...ajustes("piso", PISO("guardias"), grupoPiso("guardias").href, [
    "Rol de médico tratante",
    "Hora de corte de la entrega de guardia",
  ]),
  ...ajustes("piso", PISO("alertas"), grupoPiso("alertas").href, [
    ...UMBRALES_EDITABLES.map((u) => u.titulo),
    "Pendientes antiguos",
    "Fuera de la unidad",
    "Esperando cama",
  ]),
  ...ajustes("piso", PISO("laboratorios"), grupoPiso("laboratorios").href, [
    "Rangos de laboratorio",
    "Cortes del servicio",
    "Unidad de la PCR",
    "Laboratorios de la tarjeta del pase",
    "Vigencia de laboratorios prequirúrgicos",
  ]),
  ...ajustes("piso", PISO("impresos"), grupoPiso("impresos").href, [
    "Censo impreso",
    "Catálogos de los formatos",
    "Riesgos y beneficios",
    "Laboratorio y prequirúrgicos",
  ]),
  ...ajustes("piso", PISO("archivo"), grupoPiso("archivo").href, [
    "Espacio para estudios y fotos",
    "Archivo de censos · límite",
    "Censos anteriores",
    "Depurar censos anteriores",
  ]),
  ...ajustes("piso", PISO("historial"), grupoPiso("historial").href, [
    "Historial de cambios",
    "Versiones de la configuración",
  ]),
  ...ajustes("quirofano", QUIROFANO("salas"), grupoQuirofano("salas").href, [
    "Salas",
    "Horario del hospital",
    "Horario de los turnos del quirófano",
    "Primera cirugía",
    "Fin aprovechable",
    "Segunda cirugía no antes de",
    "Espacios por turno",
    "Espacio extra",
    "Tiempo de sala",
    "Preparación entre cirugías",
    "Horario propio de una sala",
    "Días y turnos de una sala",
    "Abrir o cerrar turnos de una sala",
    "Servicios que pueden usar una sala",
    "Sala propia de un servicio",
    "Ofrecer los espacios libres en la mesa",
    "Cerrar una sala por fecha",
    "Agregar o quitar salas",
  ]),
  ...ajustes("quirofano", QUIROFANO("servicios"), grupoQuirofano("servicios").href, [
    "Servicios del hospital",
  ]),
  ...ajustes("quirofano", QUIROFANO("festivos"), grupoQuirofano("festivos").href, ["Festivos"]),
  ...ajustes("quirofano", QUIROFANO("vigencias"), grupoQuirofano("vigencias").href, [
    "Vigencias del protocolo",
  ]),
  ...ajustes("quirofano", QUIROFANO("colegiada"), grupoQuirofano("colegiada").href, [
    "Configuración de la colegiada",
    "Junta colegiada",
    "Ciclo de la colegiada",
    "Mesa de la colegiada",
    "Servicios de apoyo",
    "Iconos de los servicios",
    "Actas de la colegiada",
    "Enlace público de la programación",
  ]),
  ...ajustes("material", MATERIAL("proveedores"), grupoMaterial("proveedores").href, [
    "Proveedores y contratos",
    "Contratos de proveedores",
    "Precios del contrato",
    "Subir el Excel del contrato",
  ]),
  ...ajustes("material", MATERIAL("claves"), grupoMaterial("claves").href, [
    "Catálogo de claves",
    "Nombre corto de una clave",
  ]),
  ...ajustes("material", MATERIAL("sistemas"), grupoMaterial("sistemas").href, [
    "Sistemas de osteosíntesis",
    "Crear sistema",
    "Juegos completos de tornillería",
  ]),
  ...ajustes("avisos", "Avisos", RUTA_PARTE.avisos, ["Telegram", "Correo"]),
  ...ajustes("cuenta", "Mi cuenta", RUTA_PARTE.cuenta, ["Mi cuenta", "Mi acceso"]),
  ...ajustes("cuenta", "Mi cuenta", "/jefatura/mi-pin", ["PIN de la computadora"]),
  ...ajustes("cuenta", "Mi cuenta", "/tema", ["Tema"]),
  ...ajustes("cuenta", "Mi cuenta", RUTA_PARTE.cuenta, ["Salir de la jefatura"]),
];

/** Minúsculas y sin acentos: «laboratorio» encuentra «Laboratorios»; «penon» no tiene que ser exacto. */
export function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

/**
 * Ajustes cuyo nombre (o el de su lugar) contiene todas las palabras buscadas, sin repetir el
 * mismo nombre en el mismo lugar. Vacío sin consulta.
 */
export function buscarAjustes(consulta: string, limite = 12): Ajuste[] {
  const palabras = normalizar(consulta).split(/\s+/).filter(Boolean);
  if (!palabras.length) return [];
  const vistos = new Set<string>();
  const hallados: Ajuste[] = [];
  for (const a of AJUSTES) {
    const texto = normalizar(`${a.titulo} ${a.donde}`);
    if (!palabras.every((p) => texto.includes(p))) continue;
    const clave = `${a.titulo}|${a.href}`;
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    hallados.push(a);
  }
  // Primero los que empiezan con lo buscado (por nombre), luego el resto en su orden.
  const inicio = normalizar(consulta);
  return hallados
    .map((a, i) => ({ a, i, primero: normalizar(a.titulo).startsWith(inicio) ? 0 : 1 }))
    .sort((x, y) => x.primero - y.primero || x.i - y.i)
    .slice(0, limite)
    .map((x) => x.a);
}
