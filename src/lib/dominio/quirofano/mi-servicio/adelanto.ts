/**
 * Pintar por adelantado en «Mi servicio»: al soltar una cirugía se ve en su lugar, «Guardando», mientras
 * la base contesta. No cambia lo leído: se dibuja ENCIMA de la lectura que haya en cada momento. Por eso
 * un aviso en vivo o una relectura a medio guardar ni la regresa ni la duplica, y si la base la rechaza
 * basta quitar el adelanto. Puro.
 */
import { horasDelTurno } from "../mesa/cadena";
import { espacioExtra } from "../mesa/extra";
import { turnoLleno } from "../mesa/lleno";
import { quedanMin } from "../mesa/suma";
import type { RefMs } from "./deshacer";
import { filasMs } from "./filas";
import type { CirugiaMs, ColaMs, ItemColaMs, LecturaMiServicio, LugarMs, TurnoMs } from "./tipos";

export interface Adelanto {
  clave: string;
  lugar: LugarMs;
  /** La cirugía como se pinta. */
  cirugia: CirugiaMs;
  /** De la cola: sale de ella. */
  ref: RefMs | null;
  /** La versión con que quedó en la base; null mientras se guarda. */
  version: number | null;
}

const enLugar = (c: CirugiaMs, l: LugarMs): CirugiaMs => ({
  ...c,
  salaId: l.salaId,
  fecha: l.fecha,
  turno: l.turno,
  espacio: l.completo ? 1 : l.espacio,
  turnoCompleto: !!l.completo,
  horaFija: false,
});

/** Mover una ya programada. */
export const adelantoDeMover = (clave: string, c: CirugiaMs, lugar: LugarMs): Adelanto => ({
  clave,
  lugar,
  cirugia: enLugar(c, lugar),
  ref: null,
  version: null,
});

/** Programar una de la cola: lo que se sabe de ella; lo demás llega al releer. */
export function adelantoDeProgramar(
  clave: string,
  i: ItemColaMs,
  lugar: LugarMs,
  duracionMin: number,
  servicioHospitalId: string,
): Adelanto {
  const cirugia = {
    programacionId: `adelanto-${clave}`,
    cirugiaId: i.ref.tipo === "cirugia" ? i.ref.id : `adelanto-${clave}`,
    version: 0,
    ref: i.ref,
    servicioHospitalId,
    paciente: i.paciente,
    codigo: i.codigo,
    complemento: i.complemento,
    cirujano: null,
    duracionMin,
    inicio: "",
    fin: "",
    inicioMin: 0,
    finMin: duracionMin,
    estado: "confirmado",
    origen: "mi_servicio",
    aceptacion: null,
    porAutorizar: null,
    forzada: false,
    horaFija: false,
    protocolo: i.protocolo,
    pediatrico: false,
    avisos: [],
    cedidaA: null,
    estadoChip: "programada",
    origenCola: i.ref.tipo === "estancia" ? "piso" : "externa",
    cama: i.cama,
    subidaEn: i.subidaEn,
    colocadaEn: null,
    colocadaPor: null,
    sinCodigo: i.sinCodigo,
    protocoloIncompleto: i.protocolo.completo ? [] : i.protocolo.falta,
    hojaImpresa: false,
    publicada: false,
    materialPedido: i.materialPedido,
    alergias: i.alergias,
  } as Partial<CirugiaMs> as CirugiaMs;
  return { clave, lugar, cirugia: enLugar(cirugia, lugar), ref: i.ref, version: null };
}

const esLaMisma = (a: Adelanto) => (c: CirugiaMs) =>
  c.programacionId === a.cirugia.programacionId ||
  c.cirugiaId === a.cirugia.cirugiaId ||
  (!!a.ref && c.ref.id === a.ref.id);

const vivas = (l: LecturaMiServicio): CirugiaMs[] => [
  ...l.turnos.flatMap((t) =>
    t.espacios.flatMap((e) => (e.cirugia && !e.prestamo ? [e.cirugia] : [])),
  ),
  ...l.fueraDeTurno,
];

/** Las horas, lo que queda, si está lleno y el espacio extra, como los calcula `app.mesa_horas`. */
function recalcular(t: TurnoMs, reglas: LecturaMiServicio["reglas"]): TurnoMs {
  const filas = filasMs(t, reglas.tiempoSalaMin);
  const n = reglas.espaciosPorTurno;
  const lleno = turnoLleno(t.horario, filas);
  const quedan = quedanMin(t.horario, filas);
  const horas = horasDelTurno(t.horario, filas, n);
  const extra = lleno ? null : espacioExtra(t.horario, filas, n, reglas.extraSiSobranMin);
  const por = new Map(t.espacios.map((e) => [e.espacio, e]));
  const conAlgo = t.espacios.filter((e) => e.cirugia || e.prestamo || e.bloqueo);
  const max = Math.max(lleno ? 0 : n, extra ?? 0, ...conAlgo.map((e) => e.espacio));
  const espacios: TurnoMs["espacios"] = [];
  for (let e = 1; e <= max; e++) {
    const x = por.get(e);
    const algo = !!(x?.cirugia || x?.prestamo || x?.bloqueo);
    // Sin tiempo no hay lugar que ofrecer.
    if (!algo && (lleno || !quedan)) continue;
    const h = horas.get(e);
    espacios.push({
      espacio: e,
      extra: e > n,
      cirugia:
        x?.cirugia && h
          ? { ...x.cirugia, inicioMin: h.inicio, finMin: h.fin }
          : (x?.cirugia ?? null),
      prestamo: x?.prestamo ?? null,
      bloqueo: x?.bloqueo ?? null,
      inicioMin: h?.inicio ?? null,
      finMin: h?.fin ?? null,
    });
  }
  return { ...t, espacios, turnoCompleto: lleno, quedanMin: quedan, extraLibre: extra };
}

const es = (t: TurnoMs, l: LugarMs) =>
  t.salaId === l.salaId && t.fecha === l.fecha && t.turno === l.turno;

/** La lectura con lo adelantado puesto en su lugar (y quitado de donde estaba). */
export function conAdelantos(
  l: LecturaMiServicio,
  adelantos: readonly Adelanto[],
): LecturaMiServicio {
  let out = l;
  for (const a of adelantos) {
    // Ya confirmada y la lectura ya la trae: manda la lectura.
    if (a.version !== null) {
      const { version } = a;
      if (
        vivas(out).some(
          (c) => c.programacionId === a.cirugia.programacionId && c.version >= version,
        )
      )
        continue;
    }
    const destino = out.turnos.find((t) => es(t, a.lugar) && t.abierto);
    // El lugar es de esta semana pero ya no abre: se deja como lo dice la base.
    if (!destino && out.dias.includes(a.lugar.fecha)) continue;
    const suya = esLaMisma(a);
    out = {
      ...out,
      fueraDeTurno: out.fueraDeTurno.filter((c) => !suya(c)),
      turnos: out.turnos.map((t) => {
        const estaba = t.espacios.some((e) => e.cirugia && !e.prestamo && suya(e.cirugia));
        const llega = es(t, a.lugar) && t.abierto;
        if (!estaba && !llega) return t;
        let espacios = t.espacios.map((e) =>
          e.cirugia && !e.prestamo && suya(e.cirugia) ? { ...e, cirugia: null } : e,
        );
        if (llega) {
          const pedido = a.cirugia.espacio ?? 1;
          const tomado = espacios.some(
            (e) => e.espacio === pedido && (e.cirugia || e.prestamo || e.bloqueo),
          );
          // Si otro ya está ahí, no se encima: va después de lo último hasta que la base conteste.
          const espacio = tomado ? Math.max(...espacios.map((e) => e.espacio)) + 1 : pedido;
          espacios = [
            ...espacios.filter((e) => e.espacio !== espacio),
            {
              espacio,
              extra: false,
              cirugia: { ...a.cirugia, espacio, guardando: a.version === null },
              prestamo: null,
              bloqueo: null,
              inicioMin: null,
              finMin: null,
            },
          ];
        }
        return recalcular({ ...t, espacios }, out.reglas);
      }),
    };
  }
  return out;
}

/** La cola sin las que ya se pintaron en su lugar. */
export function colaSinAdelantos(cola: ColaMs, adelantos: readonly Adelanto[]): ColaMs {
  const ids = new Set(adelantos.flatMap((a) => (a.ref ? [a.ref.id] : [])));
  if (!ids.size) return cola;
  const sin = (l: ItemColaMs[]) => l.filter((i) => !ids.has(i.ref.id));
  return {
    piso: sin(cola.piso),
    externa: sin(cola.externa),
    suspendidas: sin(cola.suspendidas),
  };
}

/**
 * La versión con la que se manda mover una que esperó su turno: guardar la anterior pudo recorrerle la
 * hora (y subirle la versión). Si sigue donde se tomó, la de ahora; si no, la que se veía, y que la base
 * la rechace.
 */
export function versionAlMandar(
  vista: Pick<CirugiaMs, "programacionId" | "version" | "salaId" | "fecha" | "turno" | "espacio">,
  ahora: LecturaMiServicio | null,
): number {
  const c = ahora && vivas(ahora).find((x) => x.programacionId === vista.programacionId);
  return c &&
    c.salaId === vista.salaId &&
    c.fecha === vista.fecha &&
    c.turno === vista.turno &&
    c.espacio === vista.espacio
    ? c.version
    : vista.version;
}
