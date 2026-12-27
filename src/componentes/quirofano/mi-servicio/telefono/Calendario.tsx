"use client";

import { Icono } from "@/componentes/ui";
import { paredEnZona } from "@/lib/dominio/fechas";
import { hhmm, textoHoras } from "@/lib/dominio/quirofano/mesa/cadena";
import { rotuloTurno, TURNOS } from "@/lib/dominio/quirofano/mesa/horario";
import type { Turno } from "@/lib/dominio/quirofano/mesa/tipos";
import { etiquetaAlergias } from "@/lib/dominio/quirofano/alergias";
import { textoMarca } from "@/lib/dominio/quirofano/mi-servicio/fechas";
import { claveDestino } from "@/lib/dominio/quirofano/mi-servicio/filas";
import {
  cirugiasDelDia,
  cirugiasFueraDeTurno,
  confirmadas,
  FUERA_DE_TURNO,
} from "@/lib/dominio/quirofano/mi-servicio/fuera-de-turno";
import type {
  CirugiaMs,
  ColegiadaMs,
  LecturaMiServicio,
  TurnoMs,
} from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { textoDeFalta } from "@/lib/dominio/quirofano/texto-falta";
import {
  destinoDeEspacios,
  duracionCal,
  lugaresDeTurno,
  tramosDeTurno,
  type CeldaCal,
  type ColumnaCal,
  type DiaTira,
  type FilaCal,
  type GrupoCal,
  type MarcaCal,
  type PiezaCal,
  type TarjetaCal,
} from "../../telefono";
import { CeldaPrestado } from "../prestamos/CeldaPrestado";
import { EtiquetaOfrecido } from "../prestamos/Etiquetas";
import { MarcaMaterial, textoDeMarca } from "@/componentes/material";
import { marcaMaterial } from "../marcaMaterial";
import { cambioTrasPublicar } from "../util";
import { diaCorto, plural, salaAbreElDia, turnoDeProgramacion, turnosALaVista } from "./logica";
import { etiquetaChip, type PropsInteraccion } from "./Vistas";

/**
 * De la semana de «Mi servicio» al calendario común del teléfono: tarjetas, lugares y préstamos de cada
 * turno. No decide nada: qué cabe viene de `destinosValidos` y qué se ofrece, de `mesa/lleno.ts`.
 */
export interface PropsCalendarioMs extends PropsInteraccion {
  /** La programada que se está arrastrando (para reordenar en su turno). */
  arrastrada: string | null;
  alVerColegiada: (fecha: string) => void;
  /** Una copia guardada (1470): se ve igual, sin nada que tocar. */
  copia?: boolean;
}

const nombreDe = (p: { nombre: string | null; iniciales: string; edad: number | null }) =>
  `${p.nombre ?? p.iniciales}${p.edad !== null ? `, ${p.edad} a` : ""}`;

const COLOR: Record<CirugiaMs["estadoChip"], string> = {
  programada: "var(--mst-serv)",
  operada: "var(--color-verde)",
  suspendida: "var(--color-rojo)",
  cancelada: "var(--color-rojo)",
};

export function tarjetaMs(
  c: CirugiaMs,
  p: PropsCalendarioMs,
  o: { corto?: boolean; turno?: TurnoMs; sala?: string } = {},
): TarjetaCal {
  const l = p.lectura;
  const noVa = c.estadoChip === "suspendida" || c.estadoChip === "cancelada";
  const movible =
    l.puedeProgramar &&
    !c.guardando &&
    c.estadoChip === "programada" &&
    c.fecha >= l.hoy &&
    c.servicioHospitalId === l.servicio.id;
  const cambio = cambioTrasPublicar(l, c);
  const marcas: MarcaCal[] = [];
  if (cambio)
    marcas.push({
      icono: "lapiz",
      texto: cambio,
      tono: "naranja",
      datos: { "data-cambio-chip": "" },
    });
  if (c.horaFija) marcas.push({ icono: "reloj", texto: "Hora fija" });
  if (c.protocoloIncompleto.length)
    marcas.push({
      icono: "atencion",
      texto: textoDeFalta(c.protocoloIncompleto),
      tono: "naranja",
    });
  const material = marcaMaterial(c, p.faltaUsado.has(c.cirugiaId));
  if (material) marcas.push(material);
  const etiquetas: NonNullable<TarjetaCal["etiquetas"]> = [];
  if (c.guardando) etiquetas.push({ texto: "Guardando", tono: "gris" });
  if (c.estadoChip === "operada") etiquetas.push({ texto: "Operada", tono: "verde" });
  if (noVa)
    etiquetas.push({
      texto: c.estadoChip === "cancelada" ? "Cancelada" : "Suspendida",
      tono: "rojo",
    });
  const completo = !noVa && (o.turno?.turnoCompleto ?? c.turnoCompleto);
  if (completo) etiquetas.push({ texto: "Turno completo", tono: "azul" });
  if (c.sinCodigo) etiquetas.push({ texto: "Sin código", tono: "naranja" });
  // Reordenar: solo encima de otra de su mismo turno; en los demás se suelta en el turno entero.
  const reordena =
    movible &&
    !!p.arrastrada &&
    p.arrastrada !== c.programacionId &&
    !o.turno?.espacios.some((e) => e.cirugia?.guardando) &&
    !!o.turno?.espacios.some((e) => e.cirugia?.programacionId === p.arrastrada);
  const clave =
    o.turno && c.espacio !== null
      ? claveDestino(o.turno.salaId, o.turno.fecha, o.turno.turno, c.espacio)
      : null;
  const hora = o.corto ? hhmm(c.inicioMin) : textoHoras(c.inicioMin, c.finMin);
  return {
    tipo: "tarjeta",
    clave: c.programacionId,
    color: COLOR[c.estadoChip],
    minutos: noVa ? 0 : completo && o.turno ? o.turno.horario.L : c.duracionMin,
    hora: o.sala ? `${o.sala} · ${hora}` : hora,
    titulo: nombreDe(c.paciente),
    alergias: c.alergias,
    diagnostico: c.diagnostico?.texto,
    cirugia: c.complemento,
    marcas,
    etiquetas,
    aspecto: noVa ? "apagada" : "normal",
    etiqueta: etiquetaChip(c, cambio, material?.texto),
    arrastre: movible ? `chip:${c.programacionId}` : undefined,
    soltar: reordena && clave ? `orden|${clave}|${c.programacionId}` : undefined,
    moviendo: p.moviendo === c.programacionId,
    clase: noVa ? "mst-nr" : undefined,
    datos: {
      "data-ms-chip": c.programacionId,
      "data-estado": c.estadoChip,
      "data-completo": completo ? "" : undefined,
      "data-ms-guardando": c.guardando ? "" : undefined,
    },
    alTocar: p.copia ? undefined : () => p.alTocarChip(c),
  };
}

function tarjetaColegiada(c: ColegiadaMs, p: PropsCalendarioMs, corto: boolean): TarjetaCal {
  const zona = p.lectura.zona;
  const hora = paredEnZona(new Date(c.inicio), zona).slice(11, 16);
  const fin = paredEnZona(new Date(new Date(c.fin).getTime() - 60_000), zona).slice(11, 16);
  const apartada = textoMarca(c.apartadaEn, zona);
  const quien = nombreDe(c.paciente);
  const material = c.materialPedido?.estado === "no_requiere" ? undefined : c.materialPedido;
  return {
    tipo: "tarjeta",
    clave: `col-${c.programacionId}`,
    color: "var(--color-gris)",
    minutos: Math.max(0, Math.round((Date.parse(c.fin) - Date.parse(c.inicio)) / 60_000)),
    hora: corto ? hora : `${hora}–${fin}`,
    titulo: quien,
    alergias: c.alergias,
    diagnostico: corto || !apartada ? c.salaNombre : `${c.salaNombre} · apartada ${apartada}`,
    cirugia: c.complemento,
    candado: true,
    marcas: material
      ? [{ nodo: <MarcaMaterial {...material} tamano={16} />, texto: textoDeMarca(material) }]
      : undefined,
    etiqueta: [
      `En la colegiada, solo lectura: ${hora}–${fin}`,
      quien,
      etiquetaAlergias(c.alergias),
      c.salaNombre,
      c.complemento,
      apartada ? `apartada ${apartada}` : null,
      material ? textoDeMarca(material) : null,
      p.copia ? null : "Abrir la mesa",
    ]
      .filter(Boolean)
      .join(" · "),
    datos: { "data-ms-franja": c.programacionId },
    alTocar: p.copia ? undefined : () => p.alVerColegiada(c.fecha),
  };
}

const soloTurno = (salaId: string, fecha: string, turno: string) => `${salaId}|${fecha}|${turno}`;

function celdaMs(
  t: TurnoMs | undefined,
  donde: { salaId: string; fecha: string; turno: Turno },
  p: PropsCalendarioMs,
  corto: boolean,
): CeldaCal {
  const l = p.lectura;
  const clave = soloTurno(donde.salaId, donde.fecha, donde.turno);
  const colocando = !!p.destinos;
  const de = (e: number) => claveDestino(donde.salaId, donde.fecha, donde.turno, e);
  if (!t || !t.abierto)
    return {
      clave,
      abierto: false,
      motivo: t?.cerrado ? "Cerrada" : "Sin turno",
      piezas: (t?.noRealizadas ?? []).map((c) => tarjetaMs(c, p, { corto })),
      soltar: t ? de(1) : undefined,
      destino: colocando ? "no" : undefined,
    };
  const pasado = t.fecha < l.hoy;
  const puede = l.puedeProgramar && !pasado;
  const suyo = p.arrastrada
    ? (t.espacios.find((e) => e.cirugia?.programacionId === p.arrastrada)?.espacio ?? null)
    : null;
  const piezas: PiezaCal[] = [];
  let mejor: { clave: string; ok: boolean } | null = null;
  const tramos = tramosDeTurno(t);
  for (const x of tramos) {
    if (x.tipo === "ocupado") {
      const e = x.e;
      // Lo prestado va primero: ya tomado trae también la cirugía de otro servicio (en lectura).
      if (e.prestamo)
        piezas.push({
          tipo: "nodo",
          clave: de(e.espacio),
          minutos: e.prestamo.turnoCompleto ? t.horario.L : l.reglas.tiempoSalaMin,
          nodo: (
            <CeldaPrestado
              prestamo={e.prestamo}
              tam={corto ? "semana" : "dia"}
              zona={l.zona}
              alTocar={p.copia ? undefined : () => p.alTocarPrestado(t, e.espacio)}
            />
          ),
        });
      else if (e.cirugia) piezas.push(tarjetaMs(e.cirugia, p, { corto, turno: t }));
      else
        piezas.push({
          tipo: "nodo",
          clave: de(e.espacio),
          minutos: l.reglas.tiempoSalaMin,
          nodo: (
            <span className="mst-apartado">
              <Icono nombre="candado" tamano={15} />
              Apartado mientras se decide un cambio
            </span>
          ),
        });
      continue;
    }
    const queda = duracionCal(t.quedanMin);
    if (!puede) {
      if (x.espacios.some((e) => !e.extra))
        piezas.push({
          tipo: "libre",
          clave: de(x.espacios[0].espacio),
          minutos: p.copia ? t.quedanMin : 0,
          texto: p.copia ? `Libre · ${queda}` : "Libre",
          etiqueta: pasado ? "Libre · día pasado" : `Libre · ${queda}`,
          datos: {
            "data-ms-libre": de(x.espacios[0].espacio),
            "data-copia": p.copia ? "" : undefined,
          },
        });
      continue;
    }
    // Con algo tomado, el primer espacio que lo recibe; el turno completo entra por el espacio 1.
    const claves = x.espacios.map((e) => de(e.espacio));
    const d = p.destinos
      ? (destinoDeEspacios(p.destinos, p.completo ? [de(1)] : claves) ?? {
          clave: claves[0],
          ok: false,
          motivo: p.completo ? "Solo con el turno vacío" : "No disponible",
        })
      : null;
    const destino = d ?? { clave: claves[0], ok: true };
    if (!mejor || (!mejor.ok && destino.ok)) mejor = destino;
    const espacio = Number(destino.clave.split("|")[3]);
    const extra = !!x.espacios.find((e) => e.espacio === espacio)?.extra;
    piezas.push({
      tipo: "libre",
      clave: destino.clave,
      minutos: t.quedanMin,
      texto: d && !d.ok ? d.motivo : corto ? queda : `Libre · ${queda}`,
      etiqueta: `${d ? (d.ok ? "Colocar aquí" : `No: ${d.motivo}`) : "Programar aquí"} · ${rotuloTurno(t.turno, t.jornada).toLowerCase()} · quedan ${queda}`,
      destino: d ? (d.ok ? "ok" : "no") : undefined,
      datos: {
        "data-ms-libre": destino.clave,
        "data-ms-destino": d ? (d.ok ? "ok" : "no") : undefined,
        // En su propio turno (o con dos huecos) se suelta en el «+»; si no, en todo el turno.
        "data-ms-soltar":
          suyo !== null || tramos.filter((y) => y.tipo === "libre").length > 1
            ? `espacio|${destino.clave}`
            : undefined,
      },
      alTocar: () =>
        p.alTocarLibre(
          t,
          espacio,
          extra,
          x.espacios.map((e) => e.espacio),
        ),
    });
  }
  for (const c of t.noRealizadas) piezas.push(tarjetaMs(c, p, { corto }));
  return {
    clave,
    abierto: true,
    rotulo: corto
      ? undefined
      : `${rotuloTurno(t.turno, t.jornada)} ${hhmm(t.horario.P)}–${hhmm(t.horario.F)}`,
    piezas,
    soltar: suyo !== null ? de(suyo) : (mejor?.clave ?? de(1)),
    destino: !colocando ? undefined : mejor?.ok ? "ok" : suyo !== null ? undefined : "no",
  };
}

const turnoSuelto = (t: { turno: Turno; jornada: TurnoMs["jornada"] }) =>
  rotuloTurno(t.turno, t.jornada);

/** Los libres de una sala o de un día, como se ven: un «+» por hueco. */
const lugaresDe = (l: LecturaMiServicio, f: (t: TurnoMs) => boolean) =>
  l.turnos.filter(f).reduce((n, t) => n + lugaresDeTurno(t, t.fecha < l.hoy), 0);

/** Cirugías sin un turno abierto donde pintarse: su propia franja. */
function grupoFuera(
  lista: CirugiaMs[],
  deColegiada: ColegiadaMs[],
  columnas: ColumnaCal[],
  columnaDe: (c: CirugiaMs | ColegiadaMs) => string,
  p: PropsCalendarioMs,
  corto: boolean,
): GrupoCal[] {
  const sinTurno = deColegiada.filter((c) => c.turno === null);
  if (!lista.length && !sinTurno.length) return [];
  const claves = columnas.map((c) => c.clave);
  const en = (c: CirugiaMs | ColegiadaMs) => Math.max(0, claves.indexOf(columnaDe(c)));
  return [
    {
      clave: "fuera",
      titulo: FUERA_DE_TURNO,
      filas: [
        {
          clave: "fuera",
          turno: null,
          rotulo: "",
          celdas: claves.map((k, i) => {
            const piezas = [
              ...lista.filter((c) => en(c) === i).map((c) => tarjetaMs(c, p, { corto })),
              ...sinTurno.filter((c) => en(c) === i).map((c) => tarjetaColegiada(c, p, corto)),
            ];
            return piezas.length
              ? {
                  clave: `fuera|${k}`,
                  abierto: true,
                  piezas,
                }
              : null;
          }),
        },
      ],
    },
  ];
}

export function calendarioDelDia(
  p: PropsCalendarioMs,
  dia: string,
): { columnas: ColumnaCal[]; grupos: GrupoCal[] } {
  const l = p.lectura;
  const salas = l.salas.filter((s) => salaAbreElDia(l, s.id, dia));
  const deColegiada = l.franjaColegiada.filter((c) => c.fecha === dia);
  const fuera = cirugiasFueraDeTurno(l, dia);
  const columnas: ColumnaCal[] = salas.map((s) => {
    const n = lugaresDe(l, (t) => t.salaId === s.id && t.fecha === dia);
    return {
      clave: s.id,
      titulo: s.nombre,
      sub: <EtiquetaOfrecido ofrece={s.ofreceLibres} fase={l.faseJunta} compacta />,
      libres: n && (l.puedeProgramar || p.copia) ? plural(n, "libre", "libres") : null,
      datos: { "data-ms-sala": s.id },
    };
  });
  if (!salas.length && fuera.length) columnas.push({ clave: "fuera", titulo: diaCorto(dia) });
  if (deColegiada.length)
    columnas.push({
      clave: "colegiada",
      titulo: "En la colegiada",
      sub: "solo lectura",
      datos: { "data-ms-franja-dia": dia },
    });
  const deTurno = (turno: Turno) =>
    l.turnos.find((t) => t.fecha === dia && t.turno === turno)?.jornada ?? "entre_semana";
  const filas: FilaCal[] = TURNOS.filter(
    (turno) =>
      salas.some((s) => turnosALaVista(l, s.id, dia).some((t) => t.turno === turno)) ||
      deColegiada.some((c) => c.turno === turno),
  ).map((turno) => ({
    clave: turno,
    turno,
    rotulo: turnoSuelto({ turno, jornada: deTurno(turno) }),
    celdas: columnas.map((c): CeldaCal | null => {
      if (c.clave === "fuera") return null;
      if (c.clave === "colegiada") {
        const suyas = deColegiada.filter((x) => x.turno === turno);
        return suyas.length
          ? {
              clave: `colegiada|${dia}|${turno}`,
              abierto: true,
              piezas: suyas.map((x) => tarjetaColegiada(x, p, false)),
            }
          : null;
      }
      return celdaMs(
        l.turnos.find((t) => t.salaId === c.clave && t.fecha === dia && t.turno === turno),
        { salaId: c.clave, fecha: dia, turno },
        p,
        false,
      );
    }),
  }));
  return {
    columnas,
    grupos: [
      { clave: "dia", filas },
      ...grupoFuera(
        fuera,
        deColegiada,
        columnas,
        (c) => ("salaId" in c ? c.salaId : "colegiada"),
        p,
        false,
      ),
    ],
  };
}

export function calendarioDeSemana(
  p: PropsCalendarioMs,
  alVerDia: (f: string) => void,
): { columnas: ColumnaCal[]; grupos: GrupoCal[] } {
  const l = p.lectura;
  const columnas: ColumnaCal[] = l.dias.map((d) => ({
    clave: d,
    titulo: diaCorto(d),
    sub: l.festivos[d] ?? (d === l.hoy ? "hoy" : undefined),
    hoy: d === l.hoy,
    etiqueta: `Ver ${diaCorto(d)} en Día`,
    alTocar: () => alVerDia(d),
    datos: { "data-ms-dia": d },
  }));
  const jornada = (turno: Turno) =>
    // El riel es de toda la semana: el nombre de entre semana.
    turnoSuelto({ turno, jornada: "entre_semana" });
  const grupos: GrupoCal[] = l.salas.map((s) => {
    const abre = TURNOS.filter((tn) =>
      l.turnos.some((t) => t.salaId === s.id && t.turno === tn && t.abierto),
    );
    return {
      clave: s.id,
      titulo: s.nombre,
      sub: <EtiquetaOfrecido ofrece={s.ofreceLibres} fase={l.faseJunta} compacta />,
      datos: { "data-ms-sala": s.id },
      filas: (abre.length ? abre : (["matutino"] as const)).map((turno) => ({
        clave: `${s.id}-${turno}`,
        turno,
        rotulo: jornada(turno),
        celdas: l.dias.map((fecha) =>
          celdaMs(
            l.turnos.find((t) => t.salaId === s.id && t.fecha === fecha && t.turno === turno),
            { salaId: s.id, fecha, turno },
            p,
            true,
          ),
        ),
      })),
    };
  });
  if (l.franjaColegiada.some((c) => c.turno))
    grupos.push({
      clave: "colegiada",
      titulo: "En la colegiada",
      sub: "solo lectura",
      filas: TURNOS.filter((t) => l.franjaColegiada.some((c) => c.turno === t)).map((turno) => ({
        clave: `colegiada-${turno}`,
        turno,
        rotulo: jornada(turno),
        celdas: l.dias.map((d) => {
          const suyas = l.franjaColegiada.filter((c) => c.fecha === d && c.turno === turno);
          return suyas.length
            ? {
                clave: `colegiada|${d}|${turno}`,
                abierto: true,
                piezas: suyas.map((x) => tarjetaColegiada(x, p, true)),
              }
            : null;
        }),
      })),
    });
  return {
    columnas,
    grupos: [
      ...grupos,
      ...grupoFuera(cirugiasFueraDeTurno(l), l.franjaColegiada, columnas, (c) => c.fecha, p, true),
    ],
  };
}

/** Las cirugías de un día para la lista del Mes, por hora y sala (también las no realizadas). */
export function tarjetasDelDia(p: PropsCalendarioMs, dia: string): TarjetaCal[] {
  const l = p.lectura;
  const sala = (id: string) => l.salas.find((s) => s.id === id)?.nombre ?? "Sala";
  return [
    ...cirugiasDelDia(l, dia),
    ...l.turnos.filter((t) => t.fecha === dia).flatMap((t) => t.noRealizadas),
  ]
    .sort((a, b) => a.inicioMin - b.inicioMin || sala(a.salaId).localeCompare(sala(b.salaId)))
    .map((c) =>
      tarjetaMs(c, p, {
        sala: sala(c.salaId),
        turno: turnoDeProgramacion(l, c.programacionId)?.turno,
      }),
    );
}

/** Los siete días de la tira; sin lectura de esa semana, solo el número. */
export function diasDeTira(dias: string[], hoy: string, l: LecturaMiServicio | null): DiaTira[] {
  return dias.map((f) => {
    const base = {
      fecha: f,
      nombre: diaCorto(f).split(" ")[0],
      numero: Number(f.slice(8)),
      hoy: f === hoy,
      pasado: f < hoy,
    };
    if (!l?.dias.includes(f)) return { ...base, etiqueta: diaCorto(f) };
    const fest = l.festivos[f];
    const abre = l.turnos.some((t) => t.fecha === f && t.abierto);
    const n = lugaresDe(l, (t) => t.fecha === f);
    const nota = base.pasado ? "" : fest ? "fest." : !abre ? "no abre" : n ? `${n} lib.` : "lleno";
    return {
      ...base,
      nota,
      tono: fest ? "naranja" : n ? "verde" : "gris",
      etiqueta: [
        diaCorto(f),
        fest,
        base.pasado
          ? plural(confirmadas(cirugiasDelDia(l, f)).length, "cirugía", "cirugías")
          : abre
            ? plural(n, "lugar libre", "lugares libres")
            : "ninguna sala propia abre",
      ]
        .filter(Boolean)
        .join(" · "),
    } satisfies DiaTira;
  });
}
