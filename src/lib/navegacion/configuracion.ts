import type { ColorSistema, DestinoNavegacion, NombreIcono } from "@/componentes/ui";
import { UMBRALES_EDITABLES } from "@/lib/dominio/configuracion";

/**
 * Configuración en siete partes (propuesta aprobada `docs/propuestas/configuracion-organizacion.md`;
 * maqueta `docs/maquetas/configuracion-organizacion.html`). Entrega 1: el marco, la parte Piso
 * repartida por grupos, Hospital e identidad y Mi cuenta montan las piezas de siempre; Personas y
 * acceso y Quirófano enlazan a sus pantallas actuales; Material y Avisos solo guardan su lugar.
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
    descripcion: "Camas, guardias, alertas, laboratorios e impresos",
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
    descripcion: "Claves, sistemas de osteosíntesis y contratos",
    rotulo: "Pronto",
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
    descripcion: "Tu PIN, tu tema y salir",
  },
];

export function parte(clave: ClaveParte): Parte {
  return PARTES.find((p) => p.clave === clave)!;
}

/** Grupos de la parte Piso (lo que antes era una sola pantalla «Servicio»). */
export type ClaveGrupoPiso =
  "camas" | "guardias" | "alertas" | "laboratorios" | "impresos" | "archivo" | "historial";

export interface GrupoPiso {
  clave: ClaveGrupoPiso;
  href: string;
  etiqueta: string;
  icono: NombreIcono;
  color: ColorSistema;
  descripcion: string;
}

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
    etiqueta: "Guardias y rol",
    icono: "reloj-arena",
    color: "indigo",
    descripcion: "Guardias de residentes, rol y entrega",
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

/** Páginas dentro de una parte que no son un grupo de Piso. */
export const RUTA_GUARDIAS_RESIDENTES = `${grupo("guardias")}/residentes`;
export const RUTA_ROL_TRATANTE = `${grupo("guardias")}/rol`;
export const RUTA_LOGO_MEMBRETE = `${RUTA_PARTE.hospital}/identidad`;
export const RUTA_HORARIO_JEFATURA = `${RUTA_PARTE.hospital}/horario`;
export const NOMBRE_HORARIO_JEFATURA = "Horario de atención de la jefatura";

/**
 * Pantallas de antes que pertenecen a una parte: siguen en su ruta (enlaces, acciones y avisos
 * del tablero no se rompen) y la barra marca su parte. Las de Piso y Hospital además tienen su
 * lugar nuevo dentro de /configuracion; las de Personas y acceso y Mi cuenta, todavía no.
 */
export const PANTALLAS_DE_PARTE: readonly { href: string; etiqueta: string; parte: ClaveParte }[] =
  [
    { href: "/jefatura/plantilla", etiqueta: "Médicos de base", parte: "personas" },
    { href: "/jefatura/residentes", etiqueta: "Residentes", parte: "personas" },
    { href: "/jefatura/accesos", etiqueta: "Accesos", parte: "personas" },
    { href: "/jefatura/dispositivos", etiqueta: "Dispositivos", parte: "personas" },
    { href: "/jefatura/servicio", etiqueta: "Servicio", parte: "piso" },
    { href: "/jefatura/guardias", etiqueta: "Guardias", parte: "piso" },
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
]);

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
    if (arriba === RUTA_CONFIGURACION)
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

/** El índice del buscador: los nombres de los ajustes tal como se ven en su pantalla. */
export const AJUSTES: readonly Ajuste[] = [
  ...ajustes("personas", "Personas y acceso", "/jefatura/plantilla", [
    "Médicos de base",
    "Alta de médicos de base",
    "Ausencias",
    "Nombrar suplente de jefatura",
    "Turno laboral",
  ]),
  ...ajustes("personas", "Personas y acceso", "/jefatura/residentes", [
    "Residentes",
    "Alta de residentes",
    "Grado de residencia",
  ]),
  ...ajustes("personas", "Personas y acceso", "/jefatura/accesos", [
    "Accesos",
    "PIN bloqueados",
    "Códigos de acceso",
    "Proveedores",
    "Agregar personas",
  ]),
  ...ajustes("personas", "Personas y acceso", "/jefatura/dispositivos", [
    "Dispositivos",
    "Equipos abiertos",
  ]),
  ...ajustes("personas", "Personas y acceso", "/colegiada", ["Colegiada", "Moderadores"]),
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
    "Guardias de residentes",
    "Rotación de guardias",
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
  ...ajustes("quirofano", "Quirófano", "/quirofano/configuracion", [
    "Salas",
    "Turnos del quirófano",
  ]),
  ...ajustes("quirofano", "Quirófano", "/quirofano/configuracion/servicios", [
    "Servicios del hospital",
  ]),
  ...ajustes("quirofano", "Quirófano", "/quirofano/configuracion/festivos", ["Festivos"]),
  ...ajustes("quirofano", "Quirófano", "/quirofano/configuracion/vigencias", [
    "Vigencias del protocolo",
  ]),
  ...ajustes("quirofano", "Quirófano", "/quirofano/configuracion/colegiada", ["Junta colegiada"]),
  ...ajustes("material", "Material", RUTA_PARTE.material, [
    "Catálogo de claves",
    "Sistemas de osteosíntesis",
    "Contratos de proveedores",
  ]),
  ...ajustes("avisos", "Avisos", RUTA_PARTE.avisos, ["Telegram", "Correo"]),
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
