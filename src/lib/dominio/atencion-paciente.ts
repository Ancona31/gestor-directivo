/**
 * Atención a pacientes, del lado del paciente (docs/especificacion/atencion-a-pacientes.md §3): lo que escribe para entrar, su
 * contacto y todo lo que puede leer. Puro. La base vuelve a comprobar cada dato (1439).
 */
import {
  cuandoFue,
  horaCorta,
  leerFaltas,
  leerVencidos,
  horarioCorto,
  leerTurnosDeHoy,
  lista,
  objeto,
  porQueSinTurno,
  siHay,
  type DireccionDeHoja,
  type EstadoDeCirugia,
  type Falta,
  type Vencido,
} from "./atencion";
import {
  COMPROBANTE_VACIO,
  conLosDeFabrica,
  esOpcion,
  leerComprobantes,
  leerTextosGuardados,
  type Comprobante,
  type DatosDelComprobante,
  type Opcion,
  type Textos,
  type TipoDeComprobante,
} from "./atencion-incapacidad";
import { normalizarAgregado, validarAgregado } from "./agregado";
import { normalizarCurp, validarCurp } from "./curp";
import { validarNssCaptura } from "./nss";

/** Lo que abre «Aviso de privacidad», debajo de los datos. Es el texto que aprobó Ángel (27-dic): no se cambia ni se le agrega. */
export const AVISO_DE_PRIVACIDAD = [
  "Esta es una herramienta de la jefatura de servicio para brindarle una mejor atención, con más calidad y rapidez.",
  "Los datos que usted escribe aquí se usan para hacer las consultas correspondientes en los servicios del hospital, como laboratorio y rayos X, acceder a los resultados y darle mejor información sobre usted o su paciente. También ayudan a mejorar la calidad de la atención.",
  "Dar sus datos es voluntario. Si prefiere no darlos, no podrá usar esta herramienta: puede esperar a ser atendido o acudir a las áreas de atención al paciente, como el TAOD, para resolver directamente su problema.",
];

export const RUTA_PACIENTE = "/atencion";
export const RUTA_DOCUMENTO = `${RUTA_PACIENTE}/documento`;
export const esRutaPaciente = (ruta: string) =>
  ruta === RUTA_PACIENTE || ruta.startsWith(`${RUTA_PACIENTE}/`);

export interface DatosDelPaciente {
  nombre: string;
  afiliacion: string;
  curp: string;
}
export type CampoDelPaciente = keyof DatosDelPaciente;

/** Lo primero que falta, en palabras de quien lo escribe; null, está completo. */
export function errorDeDatos(
  d: DatosDelPaciente,
): { campo: CampoDelPaciente; texto: string } | null {
  const nombre = d.nombre.trim().replace(/\s+/g, " ");
  if (nombre.length < 5 || !nombre.includes(" "))
    return { campo: "nombre", texto: "Escriba el nombre completo, con apellidos." };
  const junto = normalizarAgregado(d.afiliacion);
  // El agregado también empieza con número: se aparta desde el final.
  const [, numeros, agregado] = /^(.*?)(\d[MF]\d{4}[A-Z]{2})?$/.exec(junto)!;
  if (!numeros) return { campo: "afiliacion", texto: "Escriba el número de afiliación." };
  if (!validarNssCaptura(numeros).valido || (agregado && !validarAgregado(agregado).valido))
    return {
      campo: "afiliacion",
      texto: "Revise el número: cópielo tal como viene en la cartilla.",
    };
  const curp = validarCurp(d.curp);
  if (!curp.valida) {
    const largo = normalizarCurp(d.curp).length;
    return {
      campo: "curp",
      texto:
        largo === 18
          ? "Revise la CURP: alguna letra o número no coincide."
          : "La CURP lleva 18 letras y números.",
    };
  }
  return null;
}

export const LARGO_TELEFONO = 10;
/** Solo números y nunca más de diez: es lo único que deja escribir. */
export const soloTelefono = (texto: string) => texto.replace(/\D/g, "").slice(0, LARGO_TELEFONO);

export function errorDeTelefono(telefono: string): string | null {
  const faltan = LARGO_TELEFONO - soloTelefono(telefono).length;
  if (faltan <= 0) return null;
  if (faltan === LARGO_TELEFONO) return "Escriba su teléfono, a 10 números.";
  return faltan === 1 ? "Falta 1 número." : `Faltan ${faltan} números.`;
}

/** Vacío sí se puede. */
export function errorDeCorreo(correo: string): string | null {
  const c = correo.trim();
  if (!c) return null;
  if (/\s/.test(c)) return "El correo no lleva espacios.";
  const [antes, despues, ...mas] = c.split("@");
  if (despues === undefined) return "Falta el @, como en nombre@correo.com";
  if (mas.length) return "El correo lleva un solo @.";
  if (!antes) return "Falta lo que va antes del @.";
  if (!despues) return "Falta lo que va después del @, como correo.com";
  if (!/^[^\s@]+\.[^\s@.]{2,}$/.test(despues)) return "Falta el final, como .com o .mx";
  return c.length > 120 ? "El correo es demasiado largo." : null;
}

export const LARGO_TEXTO = 600;
export const LARGO_CAMBIO = 400;

/**
 * Todo lo que sale de aquí al paciente. Es la lista completa: lo que escribió al entrar, lo que contestó el jefe, su turno, sus últimos cuatro números, los
 * médicos del servicio para elegir al suyo, lo que se lee en Incapacidad, sus comprobantes y en qué paso va su cirugía.
 */
export interface InicioDelPaciente {
  nombre: string;
  /** El número que escribió al entrar; null, entró antes de que se guardara. */
  afiliacion: string | null;
  /** Los últimos cuatro; null, todavía no lo deja. */
  telefono: string | null;
  respuesta: { texto: string; en: string } | null;
  turno: { numero: number; quien: string; pasa: boolean; antes: number } | null;
  /** Hay turno para hoy y entró con el QR de hoy. */
  haySuTurno: boolean;
  /** Lo único que se le contesta, si es el caso. */
  mensaje: string | null;
  /** Entró con el QR de hoy. */
  conQr: boolean;
  /** Por qué no puede sacarlo, si no puede. */
  sinTurno: string | null;
  medicos: { id: string; nombre: string }[];
  textos: Textos;
  comprobantes: Comprobante[];
  /** La que acaba de mandar. */
  queja: SuQueja | null;
  /** En qué paso va su cirugía; null, no se encontró. */
  cirugia: {
    estado: EstadoDeCirugia;
    fecha: string | null;
    /** La programada, «08:00», si ya tiene fecha. */
    hora: string | null;
    /** Su solicitud trae un teléfono al cual llamarle; no se dice cuál. */
    llamar: boolean;
    /** Puede pedir su fecha. */
    pide: boolean;
    faltan: Falta[];
    /** De consulta externa: lo que ya se venció. No se repite en `faltan`. */
    vencidos: Vencido[];
    /** Hoy ya dijo que la quiere. */
    pidio: boolean;
  } | null;
  /**
   * De quien está internado, o se acaba de ir; null, no aparece. Qué se dice lo decide la base: `aviso`, de su estancia;
   * `va`, de su cirugía.
   */
  piso: {
    aviso: AvisoDeSuEstancia | null;
    /** Su médico tratante, o quien lo suple hoy. */
    medico: string | null;
    /** El día en que se fue. */
    egreso: string | null;
    /** Su protocolo, de verdad: no si el jefe lo dejó pasar. */
    completo: boolean;
    /** Le falta algo, aunque no se diga qué. */
    incompleto: boolean;
    faltan: Falta[];
    /** De qué servicios, si falta `int`; nulo, no está en el catálogo. */
    valoraciones: (string | null)[];
    /** Lo de su cirugía; null, no hay ninguna que decir. `actualizado`: «hoy, 7:40». */
    va: {
      estado: EstadoDeCirugia;
      actualizado: string;
      ya: Falta[];
      /** Piso lo da por listo, no le falta nada y espera fecha. */
      listo: boolean;
      fecha: string | null;
      hora: string | null;
    } | null;
  } | null;
  /** Hoy ya entró con el jefe, y su turno terminó. */
  paso: boolean;
  /** El jefe quitó su turno de hoy, y no ha sacado otro. */
  quitado: boolean;
  /** Se encontró, y no tiene ninguna cirugía ni ingreso que decir. */
  sinPendientes: boolean;
  /** «De 8:00 a 11:00»; null, el servicio no da turnos. */
  horario: string | null;
}

const AVISOS = [
  "delicado",
  "evolucion",
  "prealta",
  "alta",
  "tramite",
  "ambulancia",
  "traslado",
  "otro_servicio",
  "egreso",
] as const;
/** `alta`: ya se puede ir. `tramite`: ya de alta, y al hospital le falta algo. `ambulancia`: ya de alta, la espera. `otro_servicio`: ya no lo lleva este. */
export type AvisoDeSuEstancia = (typeof AVISOS)[number];
const esAviso = (x: unknown): x is AvisoDeSuEstancia => (AVISOS as readonly unknown[]).includes(x);

export interface SuQueja {
  medico: string;
  /** Ya pidió cambiar de médico. */
  cambio: boolean;
  /** La dirección de esa solicitud, mientras no vence. */
  solicitud: string | null;
}

export const PAGINA_APAGADA = {
  titulo: "Por el momento esta página no está disponible",
  texto: "Pregunte en jefatura.",
};

export type LoDelPaciente =
  /** «apagada»: la jefatura la apagó (1526). */
  | { estado: "no_disponible" | "espera" | "apagada" }
  | { estado: "abierta"; servicio: string; hospital: string; inicio: InicioDelPaciente | null };

/** Lo que la pantalla del paciente le pide al servidor. `sesion`: la que contestó la vez anterior. */
export type PeticionDelPaciente = { token: string; sesion: string | null } & (
  | { que: "abrir"; sello: string | null }
  | { que: "entrar"; datos: DatosDelPaciente }
  | { que: "contacto"; telefono: string; correo: string }
  | { que: "escribir"; texto: string; conTurno: boolean }
  | { que: "comprobante"; tipo: TipoDeComprobante; datos: DatosDelComprobante }
  | { que: "turno"; opcion: Opcion | "queja" | "piso" }
  | { que: "queja"; medico: string; texto: string }
  | { que: "cambio"; texto: string }
  /** Abrió «Mi fecha de cirugía». */
  | { que: "fecha" }
  | { que: "quiero" }
);

export interface RespuestaAlPaciente {
  sesion: string | null;
  lo: LoDelPaciente;
  /** No se hizo, y por qué. */
  error?: string;
  hecho?: true;
}

/** Lo que llega de fuera, ya con su forma; null, no se entiende. */
export function leerPeticion(cuerpo: unknown): PeticionDelPaciente | null {
  const o = objeto(cuerpo);
  const letras = (x: unknown) => (typeof x === "string" ? x.slice(0, 1000) : "");
  const base = { token: letras(o.token), sesion: siHay(o.sesion) };
  const d = objeto(o.datos);
  switch (o.que) {
    case "abrir":
      return { ...base, que: "abrir", sello: siHay(o.sello) };
    case "entrar":
      return {
        ...base,
        que: "entrar",
        datos: { nombre: letras(d.nombre), afiliacion: letras(d.afiliacion), curp: letras(d.curp) },
      };
    case "contacto":
      return { ...base, que: "contacto", telefono: letras(o.telefono), correo: letras(o.correo) };
    case "escribir":
      return { ...base, que: "escribir", texto: letras(o.texto), conTurno: o.conTurno === true };
    case "comprobante":
      if (!esOpcion(o.tipo) || o.tipo === "pago") return null;
      return {
        ...base,
        que: "comprobante",
        tipo: o.tipo,
        datos: {
          ...COMPROBANTE_VACIO,
          medico: letras(d.medico),
          detalle: letras(d.detalle),
          empresa: letras(d.empresa),
          de: letras(d.de),
          a: letras(d.a),
        },
      };
    case "turno":
      return esOpcion(o.opcion) || o.opcion === "queja" || o.opcion === "piso"
        ? { ...base, que: "turno", opcion: o.opcion }
        : null;
    case "queja":
      return { ...base, que: "queja", medico: letras(o.medico), texto: letras(o.texto) };
    case "cambio":
      return { ...base, que: "cambio", texto: letras(o.texto) };
    case "fecha":
    case "quiero":
      return { ...base, que: o.que };
    default:
      return null;
  }
}

const leerSuQueja = (q: ReturnType<typeof objeto>, direccion: DireccionDeHoja): SuQueja => ({
  medico: String(q.medico),
  cambio: q.cambio === true,
  solicitud: q.version_clave ? direccion(String(q.id), Number(q.version_clave)) : null,
});

/**
 * Lo que lee quien no se encontró con esos datos. No dice por qué ni si esa persona existe.
 */
export const REVISE_SUS_DATOS = {
  titulo: "Revise bien el nombre y el número",
  texto: "No hay nada que mostrar con estos datos.",
  otraVez: "Tampoco hay nada que mostrar con estos datos.",
  informes: "Si están bien, pregunte en el módulo de informes.",
};

/** El mensaje general: nada más que con quién ir (Ángel, 30-dic). */
export const SIN_INFORMACION = "Pase con su médico tratante a recibir informes.";

/**
 * Lo que contesta app.atencion_inicio; null, no es de esta dirección. `conQr`: trae el QR de hoy. `direccion`: la que abre
 * cada comprobante. `queja`: lo que contesta app.atencion_su_queja.
 */
export function leerInicio(
  datos: unknown,
  conQr: boolean,
  direccion: DireccionDeHoja = () => null,
  queja: unknown = null,
): InicioDelPaciente | null {
  if (!datos) return null;
  const o = objeto(datos);
  const t = leerTurnosDeHoy(o);
  const r = objeto(o.respuesta);
  const [turno] = lista([o.turno].filter(Boolean));
  const [cirugia] = lista([o.cirugia].filter(Boolean));
  const [piso] = lista([o.piso].filter(Boolean));
  // Lo decide la base, y no se dice por qué.
  const general = o.general === true;
  const sinTurno = general && o.con_turno !== true;
  return {
    nombre: String(o.nombre),
    afiliacion: siHay(o.afiliacion),
    telefono: siHay(o.telefono),
    respuesta: r.texto ? { texto: String(r.texto), en: String(r.en) } : null,
    turno: turno
      ? {
          numero: Number(turno.numero),
          quien: String(turno.quien),
          pasa: turno.pasa === true,
          antes: Number(turno.antes),
        }
      : null,
    medicos: lista(o.medicos).map((m) => ({ id: String(m.id), nombre: String(m.nombre) })),
    textos: conLosDeFabrica(leerTextosGuardados(o.textos)),
    comprobantes: leerComprobantes(o.comprobantes, direccion),
    queja: queja ? leerSuQueja(objeto(queja), direccion) : null,
    cirugia: cirugia
      ? {
          estado: cirugia.estado as EstadoDeCirugia,
          fecha: siHay(cirugia.fecha),
          hora: siHay(cirugia.hora),
          llamar: cirugia.llamar === true,
          pide: cirugia.pide !== false,
          faltan: leerFaltas(cirugia.faltan),
          vencidos: leerVencidos(cirugia.vencidos),
          pidio: cirugia.pidio === true,
        }
      : null,
    piso: piso
      ? {
          aviso: esAviso(piso.aviso) ? piso.aviso : null,
          medico: siHay(piso.medico),
          egreso: siHay(piso.egreso),
          completo: piso.completo === true,
          incompleto: piso.incompleto === true,
          faltan: leerFaltas(piso.faltan),
          valoraciones: (Array.isArray(piso.valoraciones) ? piso.valoraciones : []).map(siHay),
          va: siHay(piso.estado)
            ? {
                estado: piso.estado as EstadoDeCirugia,
                actualizado: `${cuandoFue(String(piso.actualizado).slice(0, 10), t.hoy)}, ${horaCorta(String(piso.actualizado).slice(11))}`,
                ya: leerFaltas(piso.ya),
                listo: piso.listo === true,
                fecha: siHay(piso.fecha),
                hora: siHay(piso.hora),
              }
            : null,
        }
      : null,
    paso: o.paso === true,
    quitado: o.quitado === true,
    sinPendientes: o.conocido === true && !piso && !cirugia,
    horario: t.config ? horarioCorto(t.config).replace("de", "De") : null,
    conQr,
    mensaje: general ? SIN_INFORMACION : null,
    haySuTurno: conQr && !sinTurno && !porQueSinTurno(t),
    sinTurno: sinTurno
      ? SIN_INFORMACION
      : !conQr
        ? "Para hablar con el jefe, saque su turno en el hospital, con el QR de la pantalla."
        : porQueSinTurno(t),
  };
}

/** «Es el siguiente», «1 persona», «3 personas». */
export const antesDeUsted = (n: number) =>
  n === 0 ? "Es el siguiente" : n === 1 ? "1 persona" : `${n} personas`;
