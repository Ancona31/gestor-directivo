/**
 * El tablero colegiado con el MISMO lenguaje visual de «Mi servicio» (E4B; el jefe, 16 dic: tablero
 * al frente, una barra, Semana y Día como calendario): convierte lo que lee `app.tablero_colegiado`
 * (0989) a los tipos de vista del tablero del servicio (`../tablero/tipos.ts`), para que las vistas
 * Semana y Día, la tarjeta, el arrastre y la hoja de programar sean las mismas piezas.
 *
 * Lo propio de la colegiada viaja en `ContextoTablero.colegiado` (dueño de cada tramo y qué hueco
 * se puede tocar) y en `CirugiaTablero.colegiada` (servicio con su abreviatura y color, filtros).
 * Puro: sin DOM ni red.
 */
import { colorEn, coloresDelDia, servicioDe } from "./tablero";
import {
  claseDe,
  claveTramo,
  indiceTramos,
  marcaEstado,
  operaTramo,
  permisoEn,
  textoDueno,
  type CirugiaColegiada,
  type TableroColegiado,
  type TramoSala,
} from "./tablero";
import { PROLONGADA_DIAS_DE_FABRICA } from "../incapacidad";
import { VIGENCIAS_DE_FABRICA } from "../vigencias";
import type { TurnoQuirurgico } from "../tiempo";
import type { CirugiaTablero, ContextoTablero, DuenoTramo, SalaTablero } from "../tablero/tipos";

export interface FiltrosColegiado {
  /** Solo un servicio del hospital (los demás, atenuados). */
  servicio: string | null;
  /** Solo una sala. */
  sala: string | null;
  /** «Mis cirugías»: las de su servicio o donde tiene un compromiso. */
  mias: boolean;
  /** «Resaltar mi servicio»: lo propio a color, lo demás en gris. */
  resaltar: boolean;
}

export const SIN_FILTROS: FiltrosColegiado = {
  servicio: null,
  sala: null,
  mias: false,
  resaltar: false,
};

export function cuantosFiltros(f: FiltrosColegiado): number {
  return [f.servicio, f.sala, f.mias || null, f.resaltar || null].filter(Boolean).length;
}

export interface VistaColegiado {
  contexto: ContextoTablero;
  salas: SalaTablero[];
  cirugias: CirugiaTablero[];
  /** 1141: suspendidas y canceladas (solo informativas), con su servicio y los mismos filtros. */
  noRealizadas: CirugiaTablero[];
}

/** ¿Es de la sesión (su servicio) o tiene un compromiso suyo? */
export function esMia(t: Pick<TableroColegiado, "sesion">, c: CirugiaColegiada): boolean {
  return (
    (!!t.sesion.servicioHospitalId && c.servicioHospitalId === t.sesion.servicioHospitalId) ||
    c.misCompromisos
  );
}

/** El dueño de un tramo a la vista (abreviatura en la semana, nombre en el día) y su color. */
export function duenoDe(
  t: Pick<TableroColegiado, "servicios" | "sesion">,
  tramo: TramoSala | null | undefined,
): DuenoTramo | null {
  if (!operaTramo(tramo) || !tramo) return null;
  const propio = claseDe(tramo, t.sesion.servicioHospitalId) === "propio";
  if (tramo.asignacion === "colegiada")
    return { corto: "Col.", largo: "Colegiada", clase: "colegiada", hueco: "Libre" };
  const s = servicioDe(t, tramo.servicioHospitalId);
  const color = s ? colorEn(t, s.id, null) : null;
  return {
    corto: s?.abreviatura ?? "—",
    largo: textoDueno(t, tramo),
    clase: propio ? "propio" : tramo.ofrecido ? "disponible" : "ajeno",
    hueco: propio
      ? "Libre"
      : tramo.ofrecido
        ? "Disponible"
        : `Solo ${s?.abreviatura ?? "su servicio"}`,
    claro: color?.claro,
    oscuro: color?.oscuro,
  };
}

/**
 * Lo que se dibuja: las salas (filtro de sala), sus tramos que operan, y cada cirugía con su
 * servicio (color sin choque entre los que comparten sala ese día), estado y filtros.
 */
export function vistaColegiado(t: TableroColegiado, f: FiltrosColegiado): VistaColegiado {
  const indice = indiceTramos(t);
  const tramoDe = (salaId: string, fecha: string, turno: TurnoQuirurgico) =>
    indice.get(claveTramo(salaId, fecha, turno)) ?? null;
  const puedeCargar = t.sesion.moderador || !!t.sesion.servicioHospitalId;
  const contexto: ContextoTablero = {
    hoy: t.hoy,
    turnos: t.turnos,
    preparacionMin: t.preparacionMin,
    festivos: t.festivos,
    sinQuirofano: t.cerrados,
    tramos: new Set(t.tramos.filter(operaTramo).map((x) => claveTramo(x.salaId, x.fecha, x.turno))),
    vigencias: VIGENCIAS_DE_FABRICA,
    esperaDiasHabiles: 20,
    prolongadaDias: PROLONGADA_DIAS_DE_FABRICA,
    puedeProgramar: puedeCargar,
    cirujanos: [],
    desde: t.desde,
    hasta: t.hasta,
    servicio: "la colegiada",
    colegiado: {
      dueno: (salaId, fecha, turno) => duenoDe(t, tramoDe(salaId, fecha, turno)),
      // Se toca donde se puede cargar y, tras el cierre, donde el servicio puede SOLICITAR agregar
      // (§5.1: de mañana en adelante; la base lo vuelve a revisar).
      huecoActivo: ({ salaId, fecha, turno }) => {
        if (!puedeCargar || fecha < t.hoy) return false;
        const p = permisoEn(
          t,
          tramoDe(salaId, fecha, turno),
          t.sesion.moderador
            ? (tramoDe(salaId, fecha, turno)?.servicioHospitalId ?? t.sesion.servicioHospitalId)
            : t.sesion.servicioHospitalId,
        );
        return p.ok || (!!p.solicitud && fecha > t.hoy);
      },
    },
  };
  const salas: SalaTablero[] = t.salas
    .filter((s) => !f.sala || s.id === f.sala)
    .map((s) => ({ id: s.id, nombre: s.nombre, turnos: s.turnos, finDeSemana: s.finDeSemana }));
  const colores = new Map<string, Map<string, number>>();
  const coloresDe = (fecha: string) => {
    let m = colores.get(fecha);
    if (!m) colores.set(fecha, (m = coloresDelDia(t, fecha)));
    return m;
  };
  const cirugias = t.cirugias
    .filter((c) => !f.sala || c.salaId === f.sala)
    .map((c) => cirugiaVista(t, c, f, coloresDe(c.fecha)));
  const noRealizadas = (t.noRealizadas ?? [])
    .filter((n) => !f.sala || n.cirugia.salaId === f.sala)
    .map(({ cirugia, datos }) => ({
      ...cirugiaVista(t, cirugia, f, coloresDe(cirugia.fecha)),
      estado: datos.tipo,
      noRealizada: datos,
    }));
  return { contexto, salas, cirugias, noRealizadas };
}

/** Una cirugía del tablero colegiado como tarjeta del tablero. */
export function cirugiaVista(
  t: TableroColegiado,
  c: CirugiaColegiada,
  f: FiltrosColegiado,
  colores: Map<string, number> | null,
): CirugiaTablero {
  const s = servicioDe(t, c.servicioHospitalId);
  const gris =
    f.resaltar &&
    !!t.sesion.servicioHospitalId &&
    c.servicioHospitalId !== t.sesion.servicioHospitalId;
  const color = colorEn(t, c.servicioHospitalId, colores, gris);
  const marca = marcaEstado(c);
  return {
    id: c.id,
    salaId: c.salaId,
    fecha: c.fecha,
    inicioMin: c.inicioMin,
    duracionMin: c.duracionMin,
    estado:
      c.estado === "realizada"
        ? "realizada"
        : c.estado === "propuesta"
          ? "propuesta"
          : marca.texto === "Autorizada"
            ? "autorizada"
            : "programada",
    origen: c.hospitalizado ? "piso" : "externa",
    paciente: c.paciente,
    edad: c.edad ?? 0,
    nss: c.nss,
    agregado: c.agregado,
    diagnostico: c.diagnostico,
    diagnosticoCie10: c.diagnosticoCie10,
    procedimiento: c.procedimiento,
    procedimientoCie9: c.procedimientoCie9,
    cirujano: c.cirujano,
    cama: c.hospitalizado?.cama ?? undefined,
    diasEstancia: c.hospitalizado?.dias,
    material: c.material,
    sangre: c.sangre,
    labsAlterados: c.labsAlterados,
    version: c.version,
    colegiada: {
      servicioId: c.servicioHospitalId,
      abreviatura: s?.abreviatura ?? "—",
      servicio: s?.nombre ?? "Otro servicio",
      claro: color.claro,
      oscuro: color.oscuro,
      atenuada: (!!f.servicio && c.servicioHospitalId !== f.servicio) || (f.mias && !esMia(t, c)),
      gris,
      cambioPosterior: c.cambioPosterior,
      compromisos: c.compromisos,
      solicitud: !!c.solicitud,
    },
  };
}

/** La sala, el día y el turno de una cirugía para el texto («Sala 2 · jue 17 · 09:30»). */
export function estadoEnTexto(c: CirugiaColegiada): string {
  return marcaEstado(c).texto;
}
