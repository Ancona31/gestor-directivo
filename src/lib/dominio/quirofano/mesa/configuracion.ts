/**
 * Configuración de la colegiada (P5; mesa-decisiones §4.1, §6, §9, §15) y requisitos de una cirugía:
 * reglas puras para las pantallas. Quién puede qué lo vuelve a decidir la base.
 */
import { aMinutos, HORARIO_DE_FABRICA, rotuloTurno, TURNOS, validarHorario } from "./horario";
import { textoQuedan } from "./suma";
import type {
  ConfiguracionMesa,
  HorarioConfigurado,
  HorarioTurno,
  Jornada,
  ProtocoloMesa,
  RefCirugia,
  RolMesa,
  Turno,
} from "./tipos";

export const JORNADAS: readonly Jornada[] = ["entre_semana", "acumulada"];
export const NOMBRE_JORNADA: Record<Jornada, string> = {
  entre_semana: "Entre semana",
  acumulada: "Jornada acumulada (sáb y dom)",
};

/** Las horas que ofrecen los selectores: cada 30 min (y la guardada si no cae en media hora). */
export const HORAS_MEDIA_HORA: readonly string[] = Array.from({ length: 48 }, (_, i) => {
  const h = Math.floor(i / 2);
  return `${String(h).padStart(2, "0")}:${i % 2 ? "30" : "00"}`;
});
export function opcionesHora(actual: string): string[] {
  return HORAS_MEDIA_HORA.includes(actual)
    ? [...HORAS_MEDIA_HORA]
    : [...HORAS_MEDIA_HORA, actual].sort();
}

/** «5 h 30 aprovechables». */
export function textoAprovechable(h: HorarioTurno): string {
  return `${textoQuedan(aMinutos(h).L)} aprovechables`;
}

export type HorariosPorTurno = Record<Jornada, Record<Turno, HorarioTurno>>;

/** Los seis horarios (dos jornadas × tres turnos), de fábrica donde falten. */
export function horariosCompletos(
  lista: readonly HorarioConfigurado[] | null | undefined,
): HorariosPorTurno {
  const r = {
    entre_semana: { ...HORARIO_DE_FABRICA },
    acumulada: { ...HORARIO_DE_FABRICA },
  } as HorariosPorTurno;
  for (const h of lista ?? []) r[h.jornada][h.turno] = { ...h.horario };
  return r;
}

/** El horario que vale para una sala: el suyo si tiene horario propio; si no, el del hospital. */
export function horariosDeSala(config: ConfiguracionMesa, salaId: string): HorariosPorTurno {
  const s = config.salas.find((x) => x.salaId === salaId);
  return horariosCompletos(s?.propio ? s.horarios : config.hospital);
}

/** La mayor versión de las filas vivas de un alcance (lo que pide `fn_mesa_guardar_horario`). */
export function versionDeHorarios(lista: readonly HorarioConfigurado[]): number | undefined {
  const v = Math.max(0, ...lista.map((h) => h.version ?? 0));
  return v > 0 ? v : undefined;
}

/** Para guardar: las seis filas en la forma de la capa de datos. */
export function horariosParaGuardar(h: HorariosPorTurno) {
  return JORNADAS.flatMap((jornada) =>
    TURNOS.map((turno) => ({ jornada, turno, horario: h[jornada][turno] })),
  );
}

/** El primer problema de los seis horarios (con el turno que lo tiene), o null. */
export function errorDeHorarios(
  h: HorariosPorTurno,
): { jornada: Jornada; turno: Turno; texto: string } | null {
  for (const jornada of JORNADAS)
    for (const turno of TURNOS) {
      const texto = validarHorario(h[jornada][turno]);
      if (texto) return { jornada, turno, texto };
    }
  return null;
}

export function mismosHorarios(a: HorariosPorTurno, b: HorariosPorTurno): boolean {
  return JORNADAS.every((j) =>
    TURNOS.every((t) =>
      (Object.keys(a[j][t]) as (keyof HorarioTurno)[]).every((k) => a[j][t][k] === b[j][t][k]),
    ),
  );
}

/** «TM 08:00–13:30 · TV 15:00–20:30 · TN 21:00–07:00» (lo aprovechable, entre semana). */
export function resumenHorario(h: HorariosPorTurno, jornada: Jornada = "entre_semana"): string {
  const corto: Record<Turno, string> = { matutino: "TM", vespertino: "TV", nocturno: "TN" };
  return TURNOS.map((t) => `${corto[t]} ${h[jornada][t].primera}–${h[jornada][t].fin}`).join(" · ");
}

// ── Reglas ──────────────────────────────────────────────────────────────────────
export const ESPACIOS_MIN = 1;
export const ESPACIOS_MAX = 4;
/** «Ofrecer espacio extra si sobran más de»: de 0 a 8 h, de media en media hora. */
export const EXTRA_MIN = 0;
export const EXTRA_MAX = 480;
export const EXTRA_PASO = 30;
export const textoExtra = (min: number): string => (min === 0 ? "0 min" : textoQuedan(min));
/** Tiempo de sala de fábrica (1200/1205: 30–600 min, 120 de fábrica), de 15 en 15 min. */
export const TIEMPO_SALA_MIN = 30;
export const TIEMPO_SALA_MAX = 600;
export const TIEMPO_SALA_PASO = 15;
export const TIEMPO_SALA_FABRICA = 120;
export const textoTiempoSala = (min: number): string => textoQuedan(min);

// ── Salas: días × turnos ───────────────────────────────────────────────────────
export const DIAS_SEMANA: readonly { dia: number; letra: string; nombre: string }[] = [
  { dia: 1, letra: "L", nombre: "lunes" },
  { dia: 2, letra: "M", nombre: "martes" },
  { dia: 3, letra: "X", nombre: "miércoles" },
  { dia: 4, letra: "J", nombre: "jueves" },
  { dia: 5, letra: "V", nombre: "viernes" },
  { dia: 6, letra: "S", nombre: "sábado" },
  { dia: 7, letra: "D", nombre: "domingo" },
];

export interface CeldaSala {
  dia: number;
  turno: Turno;
  abierto: boolean;
  /** El servicio dueño de ese tramo en la semana tipo (o el de la sala fija). */
  servicioHospitalId: string | null;
  /** Cirugías vivas de hoy en adelante en ese día de la semana y turno. */
  cirugias: number;
}
/** Un cierre por fecha de una sala (excepción «cerrada», 1205): el día completo o un turno. */
export interface CierreSala {
  id: string;
  version: number;
  fecha: string;
  /** null: todo el día. */
  turno: Turno | null;
  motivo: string | null;
}
export interface SalaConfigurada {
  salaId: string;
  nombre: string;
  version: number;
  /** Dato viejo (1200 lo convirtió en chips); ya no dice de quién es la sala. */
  fijaServicioHospitalId: string | null;
  admite: "todos" | "lista";
  permitidos: string[];
  celdas: CeldaSala[];
  /** Sala propia de ese servicio (chips de uno solo, 1205); null = de la colegiada. */
  propiaDe?: string | null;
  /** «Ofrecer los espacios libres en la mesa» (solo sala propia). */
  ofreceLibres?: boolean;
  /** Cierres por fecha de hoy en adelante. */
  cierres?: CierreSala[];
}

export const celdaDe = (celdas: readonly CeldaSala[], dia: number, turno: Turno) =>
  celdas.find((c) => c.dia === dia && c.turno === turno) ?? null;

/** «Todos los días», «Sin nocturno», «Solo matutino», «De lunes a viernes»…: lo que abre una sala. */
export function resumenDias(celdas: readonly CeldaSala[]): string {
  const abiertas = celdas.filter((c) => c.abierto);
  if (!abiertas.length) return "Cerrada";
  const turnos = TURNOS.filter((t) => abiertas.some((c) => c.turno === t));
  const dias = [...new Set(abiertas.map((c) => c.dia))].sort((a, b) => a - b);
  // Los mismos días en todos sus turnos: se puede decir en llano; si no, la cuenta.
  if (abiertas.length !== turnos.length * dias.length)
    return `${abiertas.length} turnos a la semana`;
  const nombre = (t: Turno) => rotuloTurno(t, "entre_semana").toLowerCase();
  const cuales =
    turnos.length === TURNOS.length
      ? null
      : turnos.length === 1
        ? `solo ${nombre(turnos[0])}`
        : `sin ${nombre(TURNOS.find((t) => !turnos.includes(t))!)}`;
  const cuando =
    dias.length === 7
      ? null
      : dias.join() === "1,2,3,4,5"
        ? "de lunes a viernes"
        : dias.map((d) => DIAS_SEMANA.find((x) => x.dia === d)?.nombre).join(", ");
  const texto = [cuando, cuales].filter(Boolean).join(", ") || "todos los días";
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** Las casillas abiertas tras abrir o cerrar una. */
export function abiertasTrasAlternar(
  celdas: readonly CeldaSala[],
  dia: number,
  turno: Turno,
): { dia: number; turno: Turno }[] {
  return celdas
    .filter((c) => (c.dia === dia && c.turno === turno ? !c.abierto : c.abierto))
    .map((c) => ({ dia: c.dia, turno: c.turno }));
}

/** Por qué no se cierra una casilla (lo vuelve a decir la base), o null. */
export function porQueNoCierra(c: CeldaSala | null): string | null {
  if (!c?.abierto || c.cirugias === 0) return null;
  return c.cirugias === 1
    ? "Tiene 1 cirugía de hoy en adelante: muévela o libérala antes de cerrar."
    : `Tiene ${c.cirugias} cirugías de hoy en adelante: muévelas o libéralas antes de cerrar.`;
}

// ── Sala propia o de la colegiada (miservicio-decisiones §2) ───────────────────────────────────
/**
 * La etiqueta llana debajo de los chips «Servicios que pueden usarla»: una sala con UN solo servicio
 * es su sala propia (se programa directo en su «Mi servicio»); con «Todos» o varios, es de la
 * colegiada (se reparte en la mesa). Lo mismo que `app.sala_propia_de`.
 */
export function etiquetaDeSala(
  sala: Pick<SalaConfigurada, "admite" | "permitidos">,
  siglasDe: (id: string) => string | undefined,
): { propia: string | null; titulo: string; texto: string } {
  const propia =
    sala.admite === "lista" && sala.permitidos.length === 1 ? sala.permitidos[0] : null;
  if (propia) {
    const s = siglasDe(propia) ?? "su servicio";
    return {
      propia,
      titulo: `Sala propia de ${s}`,
      texto: `Se programa directo en «Mi servicio» de ${s}, sin junta. En la mesa sale ocupada, en lectura.`,
    };
  }
  const lista = sala.permitidos.map(siglasDe).filter(Boolean);
  return {
    propia: null,
    titulo: "Sala de la colegiada",
    texto:
      sala.admite === "todos" || lista.length === 0
        ? "Se reparte en la mesa entre todos los servicios. No sale en ningún «Mi servicio»."
        : `Se reparte en la mesa entre ${lista.join(", ")}. No sale en ningún «Mi servicio».`,
  };
}

/** Los chips tras tocar uno («Todos» o un servicio). Sin ninguno, vuelve a «Todos». */
export function chipsTrasTocar(
  sala: Pick<SalaConfigurada, "admite" | "permitidos">,
  tocado: string | "todos",
): { todos: boolean; servicios: string[]; quitado: string | null } {
  if (tocado === "todos") return { todos: true, servicios: [], quitado: null };
  if (sala.admite === "todos") return { todos: false, servicios: [tocado], quitado: null };
  const ya = sala.permitidos.includes(tocado);
  const servicios = ya ? sala.permitidos.filter((x) => x !== tocado) : [...sala.permitidos, tocado];
  return {
    todos: servicios.length === 0,
    servicios,
    quitado: ya && servicios.length > 0 ? tocado : null,
  };
}

/** «vie 25 dic · Vespertino» / «lun 4 ene · Todo el día» (fecha ISO del cierre, sin zona). */
export function textoCierre(c: Pick<CierreSala, "fecha" | "turno">): string {
  const [a, m, d] = c.fecha.split("-").map(Number);
  const f = new Date(Date.UTC(a, m - 1, d));
  const dia = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"][f.getUTCDay()];
  const mes = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"][
    m - 1
  ];
  const jornada = f.getUTCDay() === 0 || f.getUTCDay() === 6 ? "acumulada" : "entre_semana";
  const turno = c.turno ? rotuloTurno(c.turno, jornada) : "Todo el día";
  return `${dia} ${d} ${mes} · ${turno}`;
}

// ── Requisitos de una cirugía ──────────────────────────────────────────────────
export type ClaveRequisito = "vpo" | "vpa" | "labs" | "material" | "donacion";
export interface Requisito {
  clave: ClaveRequisito;
  nombre: string;
  /** null: no se sabe por separado (Piso da un solo juicio). */
  cumplido: boolean | null;
  /** Sin él no se aparta. */
  bloquea: boolean;
  /** Burbuja: de dónde sale. */
  fuente: string;
}

export const NOMBRE_REQUISITO: Record<ClaveRequisito, string> = {
  vpo: "Valoración preoperatoria",
  vpa: "Valoración de anestesia",
  labs: "Laboratorios",
  material: "Material",
  donacion: "Donación de hemocomponentes",
};

function fuenteProtocolo(ref: RefCirugia): string {
  if (ref.tipo === "estancia") return "Lo calcula Piso con las valoraciones y los laboratorios";
  if (ref.tipo === "cirugia") return "Viene de la solicitud de consulta externa y sus vigencias";
  return "Lo palomea el servicio dueño de la cirugía";
}

/** La lista que se ve (mesa-decisiones §6), en su orden. */
export function requisitosDe(ref: RefCirugia, p: ProtocoloMesa): Requisito[] {
  const fuente = fuenteProtocolo(ref);
  // Piso da un solo juicio: si no está completo, no se sabe cuál de los tres falta.
  const juicio = (v: boolean | null): boolean | null =>
    v !== null ? v : ref.tipo === "estancia" ? (p.completo ? true : null) : false;
  return [
    { clave: "vpo", nombre: NOMBRE_REQUISITO.vpo, cumplido: juicio(p.vpo), bloquea: true, fuente },
    { clave: "vpa", nombre: NOMBRE_REQUISITO.vpa, cumplido: juicio(p.vpa), bloquea: true, fuente },
    {
      clave: "labs",
      nombre: NOMBRE_REQUISITO.labs,
      cumplido: juicio(p.labs),
      bloquea: true,
      fuente,
    },
    {
      clave: "material",
      nombre: NOMBRE_REQUISITO.material,
      cumplido: p.material === "sin_confirmar" ? false : true,
      bloquea: false,
      fuente:
        p.material === "no_requiere"
          ? "No pide material"
          : p.material === "confirmado"
            ? "El proveedor confirmó el material"
            : "Pide material y aún no está confirmado: no impide apartar, se avisa en naranja",
    },
    {
      clave: "donacion",
      nombre: NOMBRE_REQUISITO.donacion,
      cumplido: p.donadores >= 1,
      bloquea: false,
      fuente:
        "Cada paciente programado debe traer 1 o 2 donadores para el banco de sangre. No impide apartar.",
    },
  ];
}

/** Lo que falta para poder apartar (solo lo que bloquea), en texto: «Falta: …». null si nada. */
export function textoFaltaParaApartar(p: ProtocoloMesa): string | null {
  if (p.completo) return null;
  // Lo de Piso ya viene redactado («Falta la valoración…»): sin repetir «Falta».
  const items = p.falta.map((f) => {
    const t = f.replace(/^falta(?:n)?\s+(?:el |la |los |las )?/i, "").trim();
    return t.charAt(0).toUpperCase() + t.slice(1);
  });
  return items.length ? `Falta: ${items.join(", ")}` : "Falta completar el protocolo";
}

/** Quién palomea qué (lo vuelve a decidir la base, `fn_mesa_requisitos`). */
export function edicionRequisitos(
  quien: { rol: RolMesa; miServicioHospitalId: string | null },
  servicioHospitalId: string,
  p: ProtocoloMesa,
): { protocolo: boolean; donadores: boolean } {
  const suyo =
    (quien.rol === "jefe" || quien.rol === "moderador") &&
    !!quien.miServicioHospitalId &&
    quien.miServicioHospitalId === servicioHospitalId;
  return {
    // VPO/VPA/labs: solo en pendientes de servicios sin Piso, y solo su servicio.
    protocolo: p.editable && suyo,
    // Donación: su servicio o el moderador.
    donadores: suyo || quien.rol === "moderador",
  };
}

/** El protocolo tras palomear algo (para pintar de inmediato; la base devuelve el definitivo). */
export function protocoloTras(
  p: ProtocoloMesa,
  cambio: Partial<Pick<ProtocoloMesa, "vpo" | "vpa" | "labs" | "donadores">>,
): ProtocoloMesa {
  const n = { ...p, ...cambio };
  if (!p.editable) return n;
  const falta = [
    ...(n.vpo ? [] : [NOMBRE_REQUISITO.vpo]),
    ...(n.vpa ? [] : [NOMBRE_REQUISITO.vpa]),
    ...(n.labs ? [] : [NOMBRE_REQUISITO.labs]),
    ...p.falta.filter(
      (f) =>
        f !== NOMBRE_REQUISITO.vpo && f !== NOMBRE_REQUISITO.vpa && f !== NOMBRE_REQUISITO.labs,
    ),
  ];
  return { ...n, falta, completo: falta.length === 0 };
}
