"use client";

import { useContext, useEffect, useState, useTransition, type ReactNode } from "react";
import { Boton, Icono } from "@/componentes/ui";
import { colorDe } from "@/lib/dominio/quirofano/colores";
import {
  DIAS_SEMANA,
  DIAS_SEMANA_CORTOS,
  diaSemana,
  inicioDeMes,
  mayuscula,
  sumarDias,
  tituloMes,
} from "@/lib/dominio/quirofano/dia";
import { etiquetaAlergias } from "@/lib/dominio/quirofano/alergias";
import { hhmm } from "@/lib/dominio/quirofano/mesa/cadena";
import { senalDeBloqueo } from "@/lib/dominio/quirofano/mesa/extemporanea";
import { rotuloTurno, TURNOS } from "@/lib/dominio/quirofano/mesa/horario";
import { lugarTexto } from "@/lib/dominio/quirofano/mesa/textos";
import type { CirugiaMesa, DiaMes, TurnoMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { enFecha } from "@/lib/dominio/quirofano/mesa/permisos";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import {
  BotonIcono,
  CalendarioTelefono,
  MesTelefono,
  TiraDias,
  type CeldaCal,
  type ColumnaCal,
  type DiaTira,
  type FilaCal,
  type GrupoCal,
  type PiezaCal,
  type TarjetaCal,
  type VistaCal,
} from "../../telefono";
import { Tocable } from "../../Tocable";
import { ContextoCompromisos } from "../compromisos/contexto";
import { claveTurno, porQueNoAparta, puedeMover, siglasDueno, type Tomada } from "../util";
import {
  destinoEnTurno,
  lugaresLibres,
  piezasDeTurno,
  rotuloDeTurno,
  salasEnOrden,
  turnosDelDia,
  turnosDeSala,
  turnosQueAbren,
} from "./calendario";
import {
  avisosNaranjas,
  cirugiaPorProgramacion,
  horasDe,
  otroMes,
  semanasDelMes,
  servicioDe,
  textoDuracion,
  textoEstado,
  turnoDe,
} from "./logica";
import { quienEs } from "./piezas";
import type { useSemana } from "./useSemana";
import { leerAparte } from "@/lib/navegacion/fila";

export type VistaTelefono = VistaCal;

export interface PropsCalendarioColegiada {
  semana: Pick<ReturnType<typeof useSemana>, "lectura" | "hoy" | "cargando" | "error">;
  vista: VistaTelefono;
  dia: string;
  /** Lo que se está moviendo por toques o con el dedo: pinta dónde cabe. */
  activa?: Tomada | null;
  /** La que se soltó y espera a que la mesa se vuelva a leer. */
  moviendo?: string | null;
  /** Se puede levantar con el dedo (jefe lo suyo; moderador, todo lo que las reglas dejan). */
  puedeArrastrar?: boolean;
  alDia: (fecha: string) => void;
  alVista: (v: VistaTelefono) => void;
  /** Tocar un «+». Sin él, la mesa es de solo lectura (apoyo, médico de base). */
  alTocarMas?: (t: TurnoMesa, espacio: number) => void;
  /** Sin él, las cirugías no se tocan. */
  alTocarCirugia?: (c: CirugiaMesa) => void;
  /** Una copia guardada (1470): se ve igual, sin nada que tocar ni contar los libres. */
  copia?: boolean;
}

const nombreDia = (f: string) => mayuscula(DIAS_SEMANA[diaSemana(f)]);
const cortoDia = (f: string) => mayuscula(DIAS_SEMANA_CORTOS[diaSemana(f)]);
const libresTexto = (n: number) => (n ? `${n} ${n === 1 ? "libre" : "libres"}` : null);

/**
 * El calendario de la colegiada en el teléfono: la tira de días y Día (salas en columnas), Semana
 * (días en columnas, por sala) o Mes. Usa las piezas comunes del bloque Quirófano; aquí solo se decide
 * qué dice cada cirugía (siglas, hora, iniciales y procedimiento) y qué hace cada «+».
 */
export function CalendarioColegiada(props: PropsCalendarioColegiada) {
  const { semana, vista, dia, alDia } = props;
  const { lectura, hoy } = semana;
  const tira = (desde: string, conDatos: boolean): DiaTira[] =>
    Array.from({ length: 7 }, (_, i) => {
      const fecha = sumarDias(desde, i);
      const pasado = fecha < hoy;
      const n = conDatos ? lugaresLibres(lectura, turnosDelDia(lectura, fecha), hoy) : 0;
      return {
        fecha,
        nombre: cortoDia(fecha),
        numero: Number(fecha.slice(8)),
        hoy: fecha === hoy,
        pasado,
        nota: !conDatos || pasado ? undefined : n ? `${n} lib.` : "lleno",
        tono: n ? "verde" : "gris",
        etiqueta: `${nombreDia(fecha)} ${Number(fecha.slice(8))}${conDatos && !pasado ? `: ${n ? `${n} ${n === 1 ? "lugar libre" : "lugares libres"}` : "sin lugar"}` : ""}`,
      };
    });
  const pasar = (paso: -1 | 1) => alDia(sumarDias(dia, 7 * paso));
  return (
    <>
      {vista === "mes" ? null : (
        <TiraDias
          dias={tira(lectura.lunes, true)}
          anterior={tira(sumarDias(lectura.lunes, -7), false)}
          siguiente={tira(sumarDias(lectura.lunes, 7), false)}
          elegido={dia}
          alElegir={alDia}
          alSemana={pasar}
        />
      )}
      {semana.error ? (
        <p className="mt-aviso" data-tono="error" role="alert">
          {semana.error}
        </p>
      ) : null}
      {vista === "mes" ? (
        <Mes {...props} />
      ) : lectura.turnos.length === 0 ? (
        <p className="mt-calma">Sin salas abiertas esta semana.</p>
      ) : (
        <RejillaColegiada {...props} />
      )}
    </>
  );
}

// ── Una cirugía ───────────────────────────────────────────────────────────────

function useTarjetas({
  semana: { lectura, hoy },
  activa = null,
  moviendo = null,
  puedeArrastrar = false,
  alTocarCirugia,
}: PropsCalendarioColegiada) {
  const compromisos = useContext(ContextoCompromisos);
  return (c: CirugiaMesa, t: TurnoMesa | null, conSala = false): TarjetaCal => {
    const s = servicioDe(lectura, c.servicioHospitalId);
    // Lo de quien modera se proyecta en la junta: ahí no salen (sí en su detalle).
    const alergias = lectura.rol === "moderador" ? undefined : c.alergias;
    const color = colorDe({ color: s?.color ?? 0, opera: s?.opera ?? true });
    const avisos = avisosNaranjas(c);
    const n = compromisos?.porCirugia.get(c.programacionId) ?? 0;
    const propia = !!t?.propiaDe && t.propiaDe === c.servicioHospitalId;
    const sala = lectura.salas.find((x) => x.id === c.salaId)?.nombre ?? "Sala";
    const levantada =
      moviendo === c.programacionId ||
      (activa?.tipo === "mover" && activa.cirugia.programacionId === c.programacionId);
    const compromisosTexto = `${n} ${n === 1 ? "compromiso" : "compromisos"}`;
    return {
      tipo: "tarjeta",
      clave: c.programacionId,
      color: `light-dark(${color.claro}, ${color.oscuro})`,
      minutos: c.turnoCompleto && t ? t.horario.L : c.duracionMin,
      hora: conSala ? `${hhmm(c.inicioMin)} · ${sala}` : hhmm(c.inicioMin),
      siglas: s?.abreviatura ?? "?",
      titulo: quienEs(c.paciente),
      alergias,
      cirugia: c.complemento || c.codigo || "Sin complemento",
      candado: propia,
      aspecto: c.porAutorizar || c.estado === "por_autorizar" ? "rayada" : "normal",
      etiquetas: [
        ...(c.turnoCompleto ? [{ texto: "Turno completo", tono: "azul" as const }] : []),
        ...(c.porAutorizar || c.estado === "por_autorizar"
          ? [{ texto: "Por autorizar", tono: "naranja" as const }]
          : c.estado === "propuesto"
            ? [{ texto: "Propuesta", tono: "azul" as const }]
            : []),
        ...(c.pediatrico ? [{ texto: "Pediátrico", tono: "gris" as const }] : []),
      ],
      marcas: [
        ...(avisos.length
          ? [{ icono: "atencion" as const, texto: avisos.join(" · "), tono: "naranja" as const }]
          : []),
        ...(n ? [{ icono: "gota" as const, texto: compromisosTexto, valor: String(n) }] : []),
      ],
      etiqueta: [
        s?.nombre ?? "Servicio",
        quienEs(c.paciente),
        etiquetaAlergias(alergias),
        c.complemento,
        horasDe(c),
        textoEstado(c),
        c.turnoCompleto ? "turno completo" : null,
        c.pediatrico ? "pediátrico" : null,
        propia ? "sala propia: se cambia en Mi servicio" : null,
        n ? compromisosTexto : null,
        ...avisos,
      ]
        .filter(Boolean)
        .join(" · "),
      arrastre:
        puedeArrastrar && puedeMover(lectura, c, t ?? undefined, hoy)
          ? `chip:${c.programacionId}`
          : undefined,
      moviendo: levantada,
      datos: {
        "data-programacion": c.programacionId,
        "data-estado": c.porAutorizar ? "por_autorizar" : c.estado,
        "data-pediatrico": c.pediatrico ? "" : undefined,
      },
      alTocar: alTocarCirugia ? () => alTocarCirugia(c) : undefined,
    };
  };
}

/** Un libre que quien mira no toma: tocarlo dice por qué, ahí mismo. */
function LibreQuieto({
  texto,
  motivo,
  candado,
}: {
  texto: string;
  motivo: string;
  candado: boolean;
}) {
  const [ver, setVer] = useState(false);
  useEffect(() => {
    if (!ver) return;
    const r = window.setTimeout(() => setVer(false), 2600);
    return () => window.clearTimeout(r);
  }, [ver]);
  return (
    <button
      type="button"
      className="mt-quieto"
      data-tipo="libre"
      data-ver={ver || undefined}
      aria-label={`${texto} · ${motivo}`}
      onClick={() => setVer(true)}
    >
      {ver ? (
        motivo
      ) : (
        <>
          {candado ? <Icono nombre="candado" tamano={15} /> : null}
          {texto}
        </>
      )}
    </button>
  );
}

// ── Día y Semana ──────────────────────────────────────────────────────────────

export function RejillaColegiada(props: PropsCalendarioColegiada) {
  const {
    semana,
    vista,
    dia,
    activa = null,
    alDia,
    alVista,
    alTocarMas,
    alTocarCirugia,
    copia,
  } = props;
  const { lectura, hoy } = semana;
  const tarjeta = useTarjetas(props);
  const salas = salasEnOrden(lectura);
  const enDia = vista === "dia";

  const celda = (salaId: string, fecha: string, t: TurnoMesa | null, clave: string): CeldaCal => {
    if (!t || !t.abierto) return { clave, abierto: false, motivo: "Sin turno", piezas: [] };
    const sala = lectura.salas.find((s) => s.id === salaId)?.nombre ?? "Sala";
    const dueno = siglasDueno(lectura, t);
    const cae = activa ? destinoEnTurno(lectura, t, activa, hoy) : null;
    const piezas = piezasDeTurno(lectura, t, hoy).flatMap((p): PiezaCal[] => {
      if (p.tipo === "ocupado") {
        if (p.e.cirugia) return [tarjeta(p.e.cirugia, t)];
        return [
          {
            tipo: "nodo",
            clave: `bloqueo-${p.e.espacio}`,
            minutos: p.e.bloqueo?.duracionMin ?? 60,
            nodo: (
              <LugarGuardado
                texto={lugarGuardado(p.e.bloqueo?.programacionId ?? "", p.e)}
                alTocar={
                  alTocarCirugia
                    ? () => {
                        const c = cirugiaPorProgramacion(
                          lectura,
                          p.e.bloqueo?.programacionId ?? "",
                        );
                        if (c) alTocarCirugia(c);
                      }
                    : undefined
                }
              />
            ),
          },
        ];
      }
      const espacio = p.espacios[0];
      const enClave = `${clave}|${espacio}`;
      const cuanto = textoDuracion(t.quedanMin);
      const marca =
        p.clase === "prestado"
          ? `Prestado por ${dueno}`
          : p.clase === "ofrecido"
            ? `Ofrecido por ${dueno}`
            : null;
      if (!p.puede || !alTocarMas) {
        if (fecha < hoy) return [];
        const candado = p.clase === "propia" || p.clase === "candado";
        const texto = candado ? `De ${dueno}` : (marca ?? `Libre · ${cuanto}`);
        return [
          {
            tipo: "nodo",
            clave: `libre-${espacio}`,
            minutos: 1,
            nodo: copia ? (
              <span className="mt-quieto" data-tipo="libre">
                {candado ? <Icono nombre="candado" tamano={15} /> : null}
                {texto}
              </span>
            ) : (
              <LibreQuieto
                texto={texto}
                motivo={porQueNoAparta(enFecha(lectura, fecha), p.motivo)}
                candado={candado}
              />
            ),
          },
        ];
      }
      // Con algo tomado, el «+» que lo recibe dice si cabe; tocarlo lo pone ahí.
      const destino = cae ? (cae.ok ? ("ok" as const) : ("no" as const)) : undefined;
      return [
        {
          tipo: "libre",
          clave: `libre-${espacio}`,
          minutos: t.quedanMin,
          texto: marca ?? (enDia ? `Libre · ${cuanto}` : cuanto),
          etiqueta: `Apartar: ${lugarTexto(sala, fecha, t.turno, t.jornada, null, false, false)} · quedan ${cuanto}${marca ? ` · ${marca.toLowerCase()}` : ""}${cae && !cae.ok ? ` · ${cae.motivo}` : ""}`,
          destino,
          datos: {
            "data-tipo": "mas",
            "data-espacio": enClave,
            "data-prestado": p.clase === "prestado" ? "" : undefined,
            "data-resaltado": destino === "ok" ? "" : undefined,
            // Soltar aquí cae en este lugar aunque su cirugía esté en el mismo turno.
            "data-ms-soltar": `espacio|${enClave}`,
          },
          alTocar: () =>
            alTocarMas(t, cae?.ok && p.espacios.includes(cae.espacio) ? cae.espacio : espacio),
        },
      ];
    });
    return {
      clave,
      abierto: true,
      rotulo: enDia ? rotuloDeTurno(t) : undefined,
      piezas,
      soltar: `${clave}|${cae?.espacio ?? 1}`,
      destino: cae ? (cae.ok ? "ok" : "no") : undefined,
    };
  };
  const lugarGuardado = (id: string, e: Parameters<typeof senalDeBloqueo>[0]) => {
    const c = cirugiaPorProgramacion(lectura, id);
    return (
      senalDeBloqueo(
        e,
        c ? { ...c, sala: lectura.salas.find((s) => s.id === c.salaId)?.nombre } : undefined,
      )?.texto ?? "Lugar guardado mientras el moderador decide un cambio"
    );
  };

  const solo = (id: string | null): ReactNode =>
    id ? `solo ${servicioDe(lectura, id)?.abreviatura ?? ""}` : undefined;
  const filas = (columnas: { sala: string; fecha: string }[], clave: string): FilaCal[] => {
    const con: FilaCal[] = turnosQueAbren((tn) =>
      columnas.map((c) => turnoDe(lectura, c.sala, c.fecha, tn)),
    ).map((tn) => ({
      clave: `${clave}-${tn}`,
      turno: tn,
      rotulo: rotuloTurno(
        tn,
        enDia ? (turnosDelDia(lectura, dia)[0]?.jornada ?? "entre_semana") : "entre_semana",
      ),
      celdas: columnas.map((c) =>
        celda(
          c.sala,
          c.fecha,
          turnoDe(lectura, c.sala, c.fecha, tn),
          claveTurno(c.sala, c.fecha, tn),
        ),
      ),
    }));
    // Lo que Mi servicio puso fuera de los turnos de la mesa también se ve.
    const fuera = columnas.map((c) =>
      lectura.fueraDeTurno.filter((x) => x.salaId === c.sala && x.fecha === c.fecha),
    );
    if (fuera.some((l) => l.length))
      con.push({
        clave: `${clave}-fuera`,
        turno: null,
        rotulo: "Fuera de turno",
        celdas: columnas.map((c, i) =>
          fuera[i].length
            ? {
                clave: `${c.sala}|${c.fecha}|fuera`,
                abierto: true,
                piezas: fuera[i].map((x) => tarjeta(x, null)),
              }
            : null,
        ),
      });
    return con;
  };

  const columnas: ColumnaCal[] = enDia
    ? salas.map((s) => ({
        clave: s.id,
        titulo: s.nombre,
        sub: solo(s.solo),
        libres: libresTexto(lugaresLibres(lectura, turnosDeSala(lectura, s.id, dia), hoy)),
        datos: { "data-sala": s.nombre },
      }))
    : lectura.dias.map((f) => ({
        clave: f,
        titulo: `${cortoDia(f)} ${Number(f.slice(8))}`,
        sub: f === hoy && !copia ? "hoy" : undefined,
        hoy: f === hoy && !copia,
        etiqueta: `Abrir ${nombreDia(f).toLowerCase()} ${Number(f.slice(8))}`,
        alTocar: copia
          ? undefined
          : () => {
              alDia(f);
              alVista("dia");
            },
      }));
  const grupos: GrupoCal[] = enDia
    ? [
        {
          clave: "dia",
          filas: filas(
            salas.map((s) => ({ sala: s.id, fecha: dia })),
            "dia",
          ),
        },
      ]
    : salas.map((s) => ({
        clave: s.id,
        titulo: s.nombre,
        sub: solo(s.solo),
        datos: { "data-sala": s.nombre },
        filas: filas(
          lectura.dias.map((f) => ({ sala: s.id, fecha: f })),
          s.id,
        ),
      }));
  return (
    <CalendarioTelefono
      key={enDia ? "dia" : `semana-${lectura.lunes}`}
      etiqueta={
        enDia ? `${nombreDia(dia)} ${Number(dia.slice(8))} por salas` : "La semana por salas"
      }
      columnas={columnas}
      grupos={grupos}
      ancho={enDia ? 0.66 : 0.56}
      activa={enDia ? null : dia}
      alVer={enDia ? undefined : alDia}
      enfocar={
        activa
          ? activa.tipo === "cola"
            ? `${activa.item.ref.id}|${activa.completo}|${activa.duracionMin}`
            : `${activa.cirugia.programacionId}|${activa.completo}`
          : null
      }
      datos={{ "data-espacios": vista, "aria-busy": semana.cargando ? "true" : undefined } as never}
    />
  );
}

/** El lugar que dejó una cirugía al pedir moverse: nadie lo toma mientras el moderador decide. */
function LugarGuardado({ texto, alTocar }: { texto: string; alTocar?: () => void }) {
  return (
    <Tocable quieta={!alTocar} className="mt-quieto" data-tipo="bloqueo" onClick={alTocar}>
      <Icono nombre="candado" tamano={15} />
      <span>{texto}</span>
    </Tocable>
  );
}

// ── Mes ───────────────────────────────────────────────────────────────────────

function Mes(props: PropsCalendarioColegiada) {
  const { semana, dia, alDia, alVista } = props;
  const { lectura, hoy } = semana;
  const tarjeta = useTarjetas(props);
  const mes = inicioDeMes(dia);
  const [datos, setDatos] = useState<{ mes: string; dias: DiaMes[] } | null>(null);
  const [cargando, iniciar] = useTransition();
  useEffect(() => {
    let vivo = true;
    iniciar(async () => {
      const dias = await leerAparte("mesDeLaMesa", { mes }).catch(
        siFallaLaAccion((): DiaMes[] => []),
      );
      if (vivo) setDatos({ mes, dias });
    });
    return () => {
      vivo = false;
    };
  }, [mes, lectura.generadoEn]);
  const porFecha = new Map((datos?.mes === mes ? datos.dias : []).map((d) => [d.fecha, d]));
  const orden = new Map(salasEnOrden(lectura).map((s, i) => [s.id, i]));
  const deLaSemana = lectura.dias.includes(dia) && !semana.cargando;
  const delDia = TURNOS.flatMap((tn) =>
    turnosDelDia(lectura, dia)
      .filter((t) => t.turno === tn)
      .sort((a, b) => (orden.get(a.salaId) ?? 0) - (orden.get(b.salaId) ?? 0))
      .flatMap((t) => t.espacios.flatMap((e) => (e.cirugia ? [tarjeta(e.cirugia, t, true)] : []))),
  );
  return (
    <>
      <div className="mt-mes-nav">
        <BotonIcono
          icono="flecha-izquierda"
          etiqueta="Mes anterior"
          onClick={() => alDia(otroMes(mes, -1))}
        />
        <b>{tituloMes(mes)}</b>
        <BotonIcono
          icono="flecha-derecha"
          etiqueta="Mes siguiente"
          onClick={() => alDia(otroMes(mes, 1))}
        />
      </div>
      <MesTelefono
        mes={mes}
        cargando={cargando}
        elegido={dia}
        alElegir={alDia}
        titulo={`${nombreDia(dia)} ${Number(dia.slice(8))}`}
        accion={
          <Boton variante="gris" tamano="compacto" onClick={() => alVista("dia")}>
            Abrir día
          </Boton>
        }
        tarjetas={deLaSemana ? delDia : null}
        dias={semanasDelMes(mes)
          .flat()
          .map((f, i) => {
            const d = f ? porFecha.get(f) : undefined;
            const n = d?.libres ?? 0;
            return {
              fecha: f ?? `fuera-${i}`,
              numero: f ? Number(f.slice(8)) : 0,
              fuera: !f,
              hoy: f === hoy,
              ocupacion: {},
              nota: {
                texto: d && f && f >= hoy ? (n ? `${n} lib.` : "lleno") : "",
                tono: n ? ("verde" as const) : ("gris" as const),
              },
              etiqueta: f
                ? `${nombreDia(f)} ${Number(f.slice(8))}${d ? `: ${n} ${n === 1 ? "espacio libre" : "espacios libres"}` : ""}`
                : "",
            };
          })}
      />
    </>
  );
}
