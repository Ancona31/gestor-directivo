/**
 * «Mis solicitudes» en el teléfono (maqueta de celular, 23-dic): separa lo que necesita algo del
 * médico de lo que ya tiene fecha y de lo que solo espera. Lógica sin pantalla.
 *
 * Necesita algo del médico: una suspendida que dice qué falta, o un punto del protocolo vencido (o
 * que vence antes de su cirugía). Las cerradas (operada, cancelada, retirada) van al final.
 */
import type { MiSolicitud } from "@/lib/datos/quirofano/solicitud-externa";
import type { SolicitudServicio } from "./concentrado";
import { fechaDiaMes } from "./dia";
import { semaforoEspera } from "./dias-habiles";
import { diasDeIncapacidad } from "./incapacidad";
import { estadoVisible, type EstadoSolicitud, type RetiroSolicitud } from "./solicitud-externa";
import {
  PUNTOS_PROTOCOLO,
  venceEl,
  type ProtocoloExterna,
  type PuntoProtocolo,
  type VigenciasMeses,
} from "./vigencias";

export interface SolicitudParaAgrupar {
  estado: EstadoSolicitud;
  programada: { fecha: string } | null;
  retiro: RetiroSolicitud | null;
  suspension: { queFalta: string | null } | null;
  /** Fechas declaradas; null si no se pudieron leer (no se inventa que algo venció). */
  protocolo: ProtocoloExterna | null;
}

const VENCIDO: Record<PuntoProtocolo, string> = {
  laboratorios: "Laboratorios vencidos",
  vpo: "Valoración preoperatoria vencida",
  vpa: "Valoración preanestésica vencida",
};
const VENCE_ANTES: Record<PuntoProtocolo, string> = {
  laboratorios: "Los laboratorios vencen antes de la cirugía",
  vpo: "La valoración preoperatoria vence antes de la cirugía",
  vpa: "La valoración preanestésica vence antes de la cirugía",
};

/** Un estudio que ya no vale (o no valdrá el día de la cirugía), con su aviso. */
export interface EstudioPorRenovar {
  punto: PuntoProtocolo;
  texto: string;
}

/** Los estudios que el médico tiene que renovar (1264), en el orden del protocolo. */
export function estudiosPorRenovar(
  s: SolicitudParaAgrupar,
  hoy: string,
  vigencias: VigenciasMeses,
): EstudioPorRenovar[] {
  const estado = estadoVisible(s);
  const p = s.protocolo;
  if (!p || !hoy) return [];
  if (estado !== "en_cola" && estado !== "programada" && estado !== "suspendida") return [];
  const cirugia = estado === "programada" ? s.programada?.fecha : undefined;
  return PUNTOS_PROTOCOLO.flatMap((punto) => {
    const vence = venceEl(p[punto], vigencias[punto]);
    if (vence <= hoy) return [{ punto, texto: VENCIDO[punto] }];
    return cirugia && vence <= cirugia ? [{ punto, texto: VENCE_ANTES[punto] }] : [];
  });
}

/**
 * Por qué no sirve la fecha del estudio nuevo; null = sirve. Cortesía de la pantalla: la regla es la
 * de la base (app.fn_renovar_estudio_externa).
 */
export function problemaDeRenovacion(
  punto: PuntoProtocolo,
  fecha: string,
  anterior: string,
  hoy: string,
  vigencias: VigenciasMeses,
): string | null {
  if (fecha > hoy) return "Esa fecha es futura.";
  if (fecha <= anterior) return `Tiene que ser después del ${fechaDiaMes(anterior)}.`;
  const vence = venceEl(fecha, vigencias[punto]);
  return vence <= hoy ? `Con esa fecha también venció, el ${fechaDiaMes(vence)}.` : null;
}

/** Lo que el médico tiene que resolver, un renglón por cosa; vacío = nada. */
export function queNecesita(
  s: SolicitudParaAgrupar,
  hoy: string,
  vigencias: VigenciasMeses,
): string[] {
  const estado = estadoVisible(s);
  if (estado !== "en_cola" && estado !== "programada" && estado !== "suspendida") return [];
  const falta = estado === "suspendida" ? s.suspension?.queFalta?.trim() : null;
  return [
    ...(falta ? [`Falta: ${falta}`] : []),
    ...estudiosPorRenovar(s, hoy, vigencias).map((x) => x.texto),
  ];
}

export type ClaveGrupoSolicitudes = "tuyas" | "con_fecha" | "en_espera" | "terminadas";

export const TITULO_GRUPO: Record<ClaveGrupoSolicitudes, string> = {
  tuyas: "Necesita algo de ti",
  con_fecha: "Con fecha",
  en_espera: "En espera",
  terminadas: "Terminadas",
};

export interface GrupoSolicitudes<S> {
  clave: ClaveGrupoSolicitudes;
  solicitudes: { s: S; necesita: string[] }[];
}

/**
 * Los grupos con algo dentro, en su orden; «Con fecha» va por fecha y los demás como llegan. Con
 * `comoLlegan` (se eligió un orden), también «Con fecha».
 */
export function agruparSolicitudes<S extends SolicitudParaAgrupar>(
  lista: readonly S[],
  hoy: string,
  vigencias: VigenciasMeses,
  comoLlegan = false,
): GrupoSolicitudes<S>[] {
  const g: Record<ClaveGrupoSolicitudes, { s: S; necesita: string[] }[]> = {
    tuyas: [],
    con_fecha: [],
    en_espera: [],
    terminadas: [],
  };
  for (const s of lista) {
    const estado = estadoVisible(s);
    const necesita = queNecesita(s, hoy, vigencias);
    const clave: ClaveGrupoSolicitudes = necesita.length
      ? "tuyas"
      : estado === "programada"
        ? "con_fecha"
        : estado === "en_cola" || estado === "suspendida"
          ? "en_espera"
          : "terminadas";
    g[clave].push({ s, necesita });
  }
  if (!comoLlegan)
    g.con_fecha.sort((a, b) =>
      (a.s.programada?.fecha ?? "9999").localeCompare(b.s.programada?.fecha ?? "9999"),
    );
  return (Object.keys(g) as ClaveGrupoSolicitudes[])
    .filter((clave) => g[clave].length)
    .map((clave) => ({ clave, solicitudes: g[clave] }));
}

/** «AAAA-MM-DD» del instante en la zona de la unidad. */
function diaEn(instante: string | null | undefined, zona: string): string | null {
  if (!instante) return null;
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: zona }).format(new Date(instante));
  } catch {
    return instante.slice(0, 10);
  }
}

/**
 * Una solicitud propia como renglón de la tabla de «Solicitudes» (la misma pieza). Lo que
 * `app.mis_solicitudes` no manda (material, sangre, sala, historial y la espera de las que no están
 * en la cola) queda sin dato: la pantalla no lo enseña ni lo supone.
 */
function renglonDeSolicitud(
  s: MiSolicitud,
  c: {
    hoy: string;
    zona: string;
    espera: number;
    vigencias: VigenciasMeses;
  },
): SolicitudServicio {
  const visible = estadoVisible(s);
  // Igual que la base (1298): lo que quitó la jefatura cuenta como cancelada.
  const estado =
    visible === "realizada"
      ? "operada"
      : visible === "retirada"
        ? s.retiro?.porMi
          ? "retirada"
          : "cancelada"
        : visible;
  const enCola = estado === "en_cola";
  // Una fecha propuesta puede cambiar: el médico no la ve hasta que sea firme.
  const firme = s.programada?.propuesta ? null : s.programada;
  const p = s.protocolo;
  return {
    solicitudId: s.solicitudId,
    cirugiaId: s.cirugiaId,
    version: 0,
    pacienteId: "",
    paciente: s.paciente,
    edad: s.edad,
    nss: s.nss,
    agregado: s.agregado,
    estado,
    cerradaPor: s.retiro
      ? s.retiro.porMi
        ? "medico"
        : "jefatura"
      : estado === "cancelada"
        ? "quirofano"
        : null,
    motivo: s.retiro?.motivo ?? s.suspension?.causa ?? null,
    queFalta: s.suspension?.queFalta ?? null,
    medicoId: "",
    medico: "",
    mia: true,
    cirujano: null,
    enviadaEl: s.enviadaEl,
    enviadaEn: s.enviadaEl,
    programadaEl: null,
    fechaCirugia: firme?.fecha ?? null,
    turno: firme?.turno ?? null,
    inicio: firme?.inicio ?? null,
    propuesta: false,
    sala: null,
    operadaEl: null,
    suspendidaEl: estado === "suspendida" ? diaEn(s.suspension?.en, c.zona) : null,
    cerradaEl: diaEn(s.retiro?.en ?? (estado === "cancelada" ? s.suspension?.en : null), c.zona),
    espera: enCola ? s.esperaDiasHabiles : null,
    esperaCorre: enCola || estado === "suspendida",
    semaforo:
      enCola && s.esperaDiasHabiles !== null ? semaforoEspera(s.esperaDiasHabiles, c.espera) : null,
    incapacidad: s.incapacidad
      ? {
          ...s.incapacidad,
          dias: diasDeIncapacidad(s.incapacidad, c.hoy),
          prolongada: s.prolongada,
        }
      : null,
    diagnosticoCie10: s.diagnosticoCie10,
    diagnostico: s.diagnostico,
    diagnosticoComplemento: null,
    diagnosticoCatalogo: "",
    diagnosticoGrupo: s.diagnosticoCie10.slice(0, 3),
    diagnosticoGrupoTexto: "",
    procedimientoCie9: s.procedimientoCie9,
    procedimiento: s.procedimiento,
    procedimientoComplemento: null,
    procedimientoCatalogo: "",
    prioritaria: s.prioritaria,
    ruta: s.ruta,
    protocolo: p
      ? {
          laboratorios: {
            fecha: p.laboratorios,
            vence: venceEl(p.laboratorios, c.vigencias.laboratorios),
          },
          vpo: { fecha: p.vpo, vence: venceEl(p.vpo, c.vigencias.vpo) },
          vpa: { fecha: p.vpa, vence: venceEl(p.vpa, c.vigencias.vpa) },
        }
      : null,
    archivos: s.archivos,
    requiereMaterial: false,
    material: null,
    sangre: null,
    vecesSuspendida: 0,
    historial: [],
  };
}

/**
 * La lista completa. Llega de la más reciente a la más antigua y sin la hora: el lugar va en
 * `enviadaEn` (que solo sirve para ordenar) y así las del mismo día conservan su orden.
 */
export function renglonesDeSolicitudes(
  lista: readonly MiSolicitud[],
  c: Parameters<typeof renglonDeSolicitud>[1],
): SolicitudServicio[] {
  return lista.map((s, i) => ({
    ...renglonDeSolicitud(s, c),
    enviadaEn: `${s.enviadaEl} ${String(lista.length - i).padStart(6, "0")}`,
  }));
}
