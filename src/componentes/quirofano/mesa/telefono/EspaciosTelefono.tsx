"use client";

import { servicioUnicoDeSala } from "@/lib/dominio/quirofano/mesa/salas";
import { useEffect, useState, useTransition, type CSSProperties, type ReactNode } from "react";
import { ControlSegmentado, Icono } from "@/componentes/ui";
import { colorDe } from "@/lib/dominio/quirofano/colores";
import {
  DIAS_SEMANA,
  DIAS_SEMANA_CORTOS,
  lunesDe,
  mayuscula,
  MESES,
  tituloMes,
} from "@/lib/dominio/quirofano/dia";
import { hhmm } from "@/lib/dominio/quirofano/mesa/cadena";
import { abrevTurno, rotuloTurno } from "@/lib/dominio/quirofano/mesa/horario";
import { lugarTexto } from "@/lib/dominio/quirofano/mesa/textos";
import type {
  CirugiaMesa,
  DiaMes,
  EspacioMesa,
  ItemCola,
  LecturaMesa,
  ServicioMesa,
  TurnoMesa,
} from "@/lib/dominio/quirofano/mesa/tipos";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { leerMesaMesAccion } from "@/lib/servidor/quirofano/mesa/mesa";
import { senalDeCirugia } from "@/lib/dominio/quirofano/mesa/extemporanea";
import { datosExtemporaneos } from "../autorizar/MarcaExtemporanea";
import { porQueNoAparta, puedePonerEn, siglasDueno } from "../util";
import { ContadorCompromisos } from "../compromisos/ContadorCompromisos";
import { IconoServicio } from "../iconos/IconoServicio";
import {
  avisosNaranjas,
  duracionDe,
  encaje,
  horasDe,
  libresDeLaSemana,
  libresDeSala,
  libresDelDia,
  otroMes,
  puedeApartarEn,
  salasConTurnos,
  semanasDelMes,
  servicioDe,
  textoEstado,
  turnoDe,
  TURNOS,
} from "./logica";
import type { useSemana } from "./useSemana";

export type VistaEspacios = "dia" | "semana" | "mes";

export interface PropsEspaciosTelefono {
  semana: ReturnType<typeof useSemana>;
  /** Con qué día abre («Ver en la mesa» de la lista de cirugías). */
  diaInicial?: string | null;
  /** Tocar un «+». Sin esto, la mesa es de solo lectura (apoyo, médico de base). */
  alTocarMas?: (t: TurnoMesa, e: EspacioMesa) => void;
  alTocarChip: (c: CirugiaMesa) => void;
  /** Lo que se tomó de la cola para ponerlo con un toque en un «+» resaltado. */
  tomada?: ItemCola | null;
  alSoltar?: () => void;
}

/** Espacios del teléfono: Día (por defecto), Semana y Mes, con sus flechas y el selector de días. */
export function EspaciosTelefono({
  semana,
  diaInicial = null,
  alTocarMas,
  alTocarChip,
  tomada = null,
  alSoltar,
}: PropsEspaciosTelefono) {
  const { lectura, hoy } = semana;
  const [vista, setVista] = useState<VistaEspacios>("dia");
  const [elegido, setElegido] = useState<{ lunes: string; dia: string } | null>(
    diaInicial ? { lunes: lunesDe(diaInicial), dia: diaInicial } : null,
  );
  const dia =
    elegido && elegido.lunes === lectura.lunes
      ? elegido.dia
      : lectura.dias.includes(hoy)
        ? hoy
        : lectura.dias[0];
  const elegirDia = (d: string) => setElegido({ lunes: lectura.lunes, dia: d });

  const barra = (
    <div className="mt-barra">
      <ControlSegmentado
        etiqueta="Vista"
        valor={vista}
        alCambiar={(v) => setVista(v as VistaEspacios)}
        opciones={[
          { valor: "dia", etiqueta: "Día" },
          { valor: "semana", etiqueta: "Semana" },
          { valor: "mes", etiqueta: "Mes" },
        ]}
      />
      <span className="mt-hueco" />
      {vista !== "mes" ? (
        <>
          <button
            type="button"
            className="mt-ib"
            onClick={semana.anterior}
            disabled={semana.cargando}
            aria-label="Semana anterior"
            data-pista="Semana anterior"
          >
            <Icono nombre="chevron-derecha" tamano={19} className="rotate-180" />
          </button>
          <button
            type="button"
            className="mt-ib"
            onClick={semana.siguiente}
            disabled={semana.cargando}
            aria-label="Semana siguiente"
            data-pista="Semana siguiente"
          >
            <Icono nombre="chevron-derecha" tamano={19} />
          </button>
        </>
      ) : null}
    </div>
  );

  return (
    <div data-espacios={vista} aria-busy={semana.cargando || undefined}>
      {tomada ? <BarraTomada item={tomada} lectura={lectura} alSoltar={alSoltar} /> : null}
      {barra}
      {semana.error ? (
        <p className="mt-aviso" data-tono="error" role="alert">
          {semana.error}
        </p>
      ) : null}
      {vista === "mes" ? (
        <VistaMes
          lectura={lectura}
          hoy={hoy}
          alElegir={(f) => {
            semana.irA(lunesDe(f));
            setElegido({ lunes: lunesDe(f), dia: f });
            setVista("dia");
          }}
        />
      ) : vista === "semana" ? (
        <VistaSemana
          lectura={lectura}
          hoy={hoy}
          alTocarMas={alTocarMas}
          alTocarChip={alTocarChip}
          tomada={tomada}
          alElegirDia={(d) => {
            elegirDia(d);
            setVista("dia");
          }}
        />
      ) : (
        <VistaDia
          lectura={lectura}
          dia={dia}
          hoy={hoy}
          alElegirDia={elegirDia}
          alTocarMas={alTocarMas}
          alTocarChip={alTocarChip}
          tomada={tomada}
        />
      )}
    </div>
  );
}

function BarraTomada({
  item,
  lectura,
  alSoltar,
}: {
  item: ItemCola;
  lectura: LecturaMesa;
  alSoltar?: () => void;
}) {
  const s = servicioDe(lectura, item.servicioHospitalId);
  return (
    <div className="mt-tomada" data-tomada="" role="status">
      <span className="mt-item-t">
        <b>Toca un espacio resaltado</b>
        <span className="mt-l3">
          {s ? `${s.abreviatura} · ` : ""}
          {item.paciente.iniciales}
          {item.complemento ? ` · ${item.complemento}` : ""}
        </span>
      </span>
      <button
        type="button"
        className="mt-ib"
        onClick={alSoltar}
        aria-label="Cancelar"
        data-pista="Cancelar"
      >
        <Icono nombre="cruz" tamano={18} />
      </button>
    </div>
  );
}

// ── Día ───────────────────────────────────────────────────────────────────────

interface PropsVista {
  lectura: LecturaMesa;
  hoy: string;
  alTocarMas?: (t: TurnoMesa, e: EspacioMesa) => void;
  alTocarChip: (c: CirugiaMesa) => void;
  tomada: ItemCola | null;
}

function VistaDia({
  lectura,
  dia,
  hoy,
  alElegirDia,
  ...resto
}: PropsVista & { dia: string; alElegirDia: (d: string) => void }) {
  const salas = salasConTurnos(lectura);
  const n = libresDelDia(lectura, dia);
  const finde = lectura.turnos.find((t) => t.fecha === dia)?.jornada === "acumulada";
  return (
    <>
      <div className="mt-dias" role="group" aria-label="Día">
        {lectura.dias.map((d) => {
          const libres = libresDelDia(lectura, d);
          const [, , dd] = d.split("-").map(Number);
          const corto = mayuscula(DIAS_SEMANA_CORTOS[new Date(`${d}T12:00:00Z`).getUTCDay()]);
          return (
            <button
              key={d}
              type="button"
              className="mt-dia"
              aria-pressed={d === dia}
              aria-label={`${nombreDia(d)} ${dd}: ${libres} ${libres === 1 ? "libre" : "libres"}`}
              onClick={() => alElegirDia(d)}
              data-dia={d}
            >
              <span>
                {corto} {dd}
              </span>
              <b data-cero={libres ? undefined : ""}>{libres}</b>
            </button>
          );
        })}
      </div>
      <div className="mt-grupo">
        <span>
          {mayuscula(nombreDia(dia))} {Number(dia.slice(8))} de {MESES[Number(dia.slice(5, 7)) - 1]}
          {finde ? " · jornada acumulada" : ""}
        </span>
        <span className="mt-libres" data-cero={n ? undefined : ""}>
          {n} {n === 1 ? "libre" : "libres"}
        </span>
      </div>
      {salas.length === 0 ? <p className="mt-calma">Sin salas abiertas esta semana.</p> : null}
      {salas.map((s) => {
        const libres = libresDeSala(lectura, s.id, dia);
        const turnos = TURNOS.map((t) => turnoDe(lectura, s.id, dia, t));
        if (turnos.every((t) => !t)) return null;
        const solo = servicioUnicoDeSala(turnos);
        const servSolo = servicioDe(lectura, solo);
        return (
          <section key={s.id} className="mt-sala" aria-label={s.nombre} data-sala={s.nombre}>
            <h3>
              <span>{s.nombre}</span>
              {servSolo ? <small>solo {servSolo.abreviatura}</small> : null}
              <span className="mt-hueco" />
              <span className="mt-libres" data-cero={libres ? undefined : ""}>
                {libres} {libres === 1 ? "libre" : "libres"}
              </span>
            </h3>
            <div className="mt-turnos">
              {TURNOS.map((tn, i) => {
                const t = turnos[i];
                const j = t?.jornada ?? "entre_semana";
                return (
                  <div key={tn} className="mt-col" data-turno={tn}>
                    <span className="mt-col-t">
                      {abrevTurno(tn, j)}
                      {t?.abierto ? (
                        <small>
                          {hhmm(t.horario.P)}–{hhmm(t.horario.F)}
                        </small>
                      ) : null}
                    </span>
                    <Celdas t={t} lectura={lectura} hoy={hoy} salaNombre={s.nombre} {...resto} />
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </>
  );
}

function nombreDia(fecha: string): string {
  return DIAS_SEMANA[new Date(`${fecha}T12:00:00Z`).getUTCDay()];
}

// ── Celdas de un turno ────────────────────────────────────────────────────────

const ALTO = 44;
const GAP = 6;

function Celdas({
  t,
  lectura,
  hoy,
  salaNombre,
  alTocarMas,
  alTocarChip,
  tomada,
}: PropsVista & { t: TurnoMesa | null; salaNombre: string }) {
  const n = lectura.reglas.espaciosPorTurno;
  const alto = n * ALTO + (n - 1) * GAP;
  if (!t || !t.abierto)
    return (
      <div className="mt-celda" data-tipo="sin" style={{ minHeight: alto }}>
        Sin turno
      </div>
    );
  const mi = lectura.miServicioHospitalId;
  const dueno = siglasDueno(lectura, t);
  const nodos: ReactNode[] = [];
  for (const e of [...t.espacios].sort((a, b) => a.espacio - b.espacio)) {
    if (e.cirugia) {
      nodos.push(
        <Chip
          key={e.espacio}
          c={e.cirugia}
          servicio={servicioDe(lectura, e.cirugia.servicioHospitalId)}
          alto={e.cirugia.turnoCompleto ? alto : ALTO}
          mio={!!mi && e.cirugia.servicioHospitalId === mi}
          propia={!!t.propiaDe && e.cirugia.servicioHospitalId === t.propiaDe}
          alTocar={() => alTocarChip(e.cirugia!)}
        />,
      );
      continue;
    }
    if (e.bloqueo) {
      nodos.push(
        <span
          key={e.espacio}
          className="mt-celda"
          data-tipo="bloqueo"
          role="img"
          aria-label={`Espacio ${e.espacio}: bloqueado mientras el moderador decide un cambio`}
          data-pista="Bloqueado: por autorizar"
        >
          <Icono nombre="candado" tamano={15} />
        </span>,
      );
      continue;
    }
    const puede = !!alTocarMas && puedeApartarEn(lectura, t, hoy, e.espacio);
    // S4: lo que no es de la colegiada lleva su marca («Prestado», «Ofrecido», candado del dueño).
    const permiso = puedePonerEn(lectura, t, hoy, e.espacio);
    const marca =
      permiso.clase === "prestado"
        ? "Prestado"
        : permiso.clase === "ofrecido"
          ? "Ofrecido"
          : permiso.clase === "propia" || permiso.clase === "candado"
            ? dueno
            : null;
    if (!puede) {
      // Libre aunque quien mira no aparte aquí (junta, lectura, apoyo): se ve libre, sin «+».
      if (!e.extra || t.propiaDe)
        nodos.push(
          <LibreFijo
            key={e.espacio}
            motivo={porQueNoAparta(lectura, permiso.motivo)}
            pasado={t.fecha < hoy}
            marca={marca}
            candado={permiso.clase === "propia" || permiso.clase === "candado"}
            alto={t.turnoCompleto ? alto : undefined}
          />,
        );
      continue;
    }
    const lugar = lugarTexto(salaNombre, t.fecha, t.turno, t.jornada, e.espacio, e.extra, false);
    let resaltado = false;
    let noCabe = false;
    if (tomada) {
      const x = encaje(t, n, { espacio: e.espacio }, duracionDe(tomada));
      resaltado = x.cabe || lectura.rol === "moderador";
      noCabe = !resaltado;
    }
    nodos.push(
      <button
        key={e.espacio}
        type="button"
        className="mt-celda"
        data-tipo="mas"
        data-extra={e.extra ? "" : undefined}
        data-resaltado={resaltado ? "" : undefined}
        data-no-cabe={noCabe ? "" : undefined}
        data-espacio={`${t.salaId}|${t.fecha}|${t.turno}|${e.espacio}`}
        data-prestado={permiso.clase === "prestado" ? "" : undefined}
        style={t.turnoCompleto ? { minHeight: alto } : undefined}
        aria-label={`Apartar: ${lugar}${e.extra ? " (extra)" : ""}${marca ? ` · ${permiso.clase === "prestado" ? `prestado por ${dueno}` : `ofrecido por ${dueno}`}` : ""}${noCabe ? " · no cabe" : ""}`}
        data-pista={marca ? `${marca} por ${dueno}` : e.extra ? "Espacio extra" : "Apartar aquí"}
        onClick={() => alTocarMas!(t, e)}
      >
        <Icono nombre="mas" tamano={17} />
        {marca ? <span className="mt-celda-marca">{marca}</span> : null}
      </button>,
    );
  }
  if (!nodos.length)
    nodos.push(<span key="v" className="mt-celda" data-tipo="vacio" aria-hidden="true" />);
  return <>{nodos}</>;
}

/** Un libre que no se toma: tocarlo muestra un momento, dentro de la celda, por qué. */
function LibreFijo({
  motivo,
  pasado,
  marca = null,
  candado = false,
  alto,
}: {
  motivo: string;
  pasado: boolean;
  /** S4: «Prestado», «Ofrecido» o las siglas del dueño de la sala propia. */
  marca?: string | null;
  candado?: boolean;
  alto?: number;
}) {
  const [ver, setVer] = useState(false);
  useEffect(() => {
    if (!ver) return;
    const t = window.setTimeout(() => setVer(false), 2400);
    return () => window.clearTimeout(t);
  }, [ver]);
  return (
    <button
      type="button"
      className="mt-celda"
      data-tipo="libre"
      data-pasado={pasado || undefined}
      data-ver={ver || undefined}
      data-propia={candado || undefined}
      style={alto ? { minHeight: alto } : undefined}
      aria-disabled="true"
      aria-label={`${marca && !candado ? marca : "Libre"} · ${motivo}`}
      onClick={() => setVer(true)}
    >
      {ver ? (
        <span className="mt-celda-motivo">{motivo}</span>
      ) : marca ? (
        <span className="mt-celda-marca">
          {candado ? <Icono nombre="candado" tamano={12} /> : null}
          {marca}
        </span>
      ) : null}
    </button>
  );
}

function Chip({
  c,
  servicio,
  alto,
  mio,
  propia = false,
  alTocar,
}: {
  c: CirugiaMesa;
  servicio: ServicioMesa | null;
  alto: number;
  mio: boolean;
  /** S4: la cirugía de su dueño en su sala propia (solo lectura en la mesa). */
  propia?: boolean;
  alTocar: () => void;
}) {
  const color = colorDe({ color: servicio?.color ?? 0, opera: servicio?.opera ?? true });
  const estilo = {
    ["--mesa-serv" as string]: `light-dark(${color.claro}, ${color.oscuro})`,
    ["--mesa-solido" as string]: color.claro,
    minHeight: alto,
  } as CSSProperties;
  const avisos = avisosNaranjas(c);
  const nombre = servicio?.nombre ?? "Servicio";
  const etiqueta = [
    nombre,
    textoEstado(c),
    c.paciente.iniciales,
    horasDe(c),
    c.turnoCompleto ? "turno completo" : null,
    c.pediatrico ? "pediátrico" : null,
    propia ? "sala propia: se cambia en Mi servicio" : null,
    ...avisos,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <button
      type="button"
      className="mt-celda"
      data-tipo="chip"
      {...datosExtemporaneos(senalDeCirugia(c))}
      data-estado={c.estado}
      data-completo={c.turnoCompleto ? "" : undefined}
      data-propia={propia ? "" : undefined}
      data-pediatrico={c.pediatrico ? "" : undefined}
      data-mio={mio && c.estado !== "propuesto" ? "" : undefined}
      data-programacion={c.programacionId}
      style={estilo}
      aria-label={etiqueta}
      data-pista={avisos[0] ?? `${servicio?.abreviatura ?? ""} · ${horasDe(c)}`}
      onClick={alTocar}
    >
      <IconoServicio icono={servicio?.icono ?? null} tamano={14} etiqueta={nombre} />
      <span className="mt-siglas" aria-hidden="true">
        {servicio?.abreviatura ?? "?"}
      </span>
      {propia ? <Icono nombre="candado" tamano={12} /> : null}
      {avisos.length ? <span className="mt-marca" data-marca="aviso" aria-hidden="true" /> : null}
      {c.pediatrico ? (
        <span className="mt-marca" data-marca="pediatrico" aria-hidden="true">
          P
        </span>
      ) : null}
      <ContadorCompromisos programacionId={c.programacionId} className="mt-comp" />
    </button>
  );
}

// ── Semana ────────────────────────────────────────────────────────────────────

function VistaSemana({
  lectura,
  alElegirDia,
  ...resto
}: PropsVista & { alElegirDia: (d: string) => void }) {
  const salas = salasConTurnos(lectura);
  const libres = libresDeLaSemana(lectura);
  const [, m1, d1] = lectura.dias[0].split("-").map(Number);
  const [, m2, d2] = lectura.dias[6].split("-").map(Number);
  const titulo =
    m1 === m2
      ? `${d1}–${d2} ${MESES[m2 - 1].slice(0, 3)}`
      : `${d1} ${MESES[m1 - 1].slice(0, 3)} – ${d2} ${MESES[m2 - 1].slice(0, 3)}`;
  return (
    <>
      <div className="mt-grupo">
        <span>Semana {titulo}</span>
        <span className="mt-libres" data-cero={libres ? undefined : ""}>
          {libres} {libres === 1 ? "libre" : "libres"}
        </span>
      </div>
      <div
        className="mt-semana"
        data-semana-rejilla=""
        tabIndex={0}
        aria-label="Semana: desliza para ver más días"
      >
        <div className="mt-rej">
          <div className="mt-rej-esq" aria-hidden="true" />
          {lectura.dias.map((d) => {
            const n = libresDelDia(lectura, d);
            return (
              <div key={d} className="mt-rej-dia">
                <button
                  type="button"
                  onClick={() => alElegirDia(d)}
                  aria-label={`Ver ${nombreDia(d)} ${Number(d.slice(8))}`}
                >
                  {mayuscula(DIAS_SEMANA_CORTOS[new Date(`${d}T12:00:00Z`).getUTCDay()])}{" "}
                  {Number(d.slice(8))}
                </button>
                <span className="mt-libres" data-cero={n ? undefined : ""}>
                  {n}
                </span>
              </div>
            );
          })}
          {lectura.dias.flatMap((d) => {
            const j = lectura.turnos.find((t) => t.fecha === d)?.jornada ?? "entre_semana";
            return TURNOS.map((tn, i) => (
              <div
                key={`${d}-${tn}`}
                className="mt-rej-tur"
                data-primero={i === 0 ? "" : undefined}
                aria-label={rotuloTurno(tn, j)}
              >
                {abrevTurno(tn, j)}
              </div>
            ));
          })}
          {salas.map((s) => (
            <SalaSemana key={s.id} sala={s} lectura={lectura} {...resto} />
          ))}
        </div>
      </div>
    </>
  );
}

function SalaSemana({
  sala,
  lectura,
  ...resto
}: Omit<PropsVista, "lectura"> & { lectura: LecturaMesa; sala: { id: string; nombre: string } }) {
  const solo = servicioUnicoDeSala(lectura.turnos.filter((t) => t.salaId === sala.id));
  const servSolo = servicioDe(lectura, solo ?? null);
  return (
    <>
      <div className="mt-rej-sala" data-sala={sala.nombre}>
        {sala.nombre}
        {servSolo ? <small>solo {servSolo.abreviatura}</small> : null}
      </div>
      {lectura.dias.flatMap((d) =>
        TURNOS.map((tn, i) => {
          const t = turnoDe(lectura, sala.id, d, tn);
          return (
            <div
              key={`${d}-${tn}`}
              className="mt-rej-cel"
              data-primero={i === 0 ? "" : undefined}
              data-finde={t?.jornada === "acumulada" ? "" : undefined}
            >
              <Celdas t={t} lectura={lectura} salaNombre={sala.nombre} {...resto} />
            </div>
          );
        }),
      )}
    </>
  );
}

// ── Mes ───────────────────────────────────────────────────────────────────────

function VistaMes({
  lectura,
  hoy,
  alElegir,
}: {
  lectura: LecturaMesa;
  hoy: string;
  alElegir: (fecha: string) => void;
}) {
  const [mes, setMes] = useState(`${lectura.lunes.slice(0, 7)}-01`);
  const [datos, setDatos] = useState<{ mes: string; dias: DiaMes[] } | null>(null);
  const [cargando, iniciar] = useTransition();
  useEffect(() => {
    iniciar(async () => {
      const dias = await leerMesaMesAccion({ mes }).catch(siFallaLaAccion((): DiaMes[] => []));
      setDatos({ mes, dias });
    });
  }, [mes, lectura.generadoEn]);
  const porFecha = new Map((datos?.mes === mes ? datos.dias : []).map((d) => [d.fecha, d]));
  const semanas = semanasDelMes(mes);
  return (
    <div aria-busy={cargando || undefined} data-mes={mes}>
      <div className="mt-barra">
        <button
          type="button"
          className="mt-ib"
          onClick={() => setMes(otroMes(mes, -1))}
          aria-label="Mes anterior"
          data-pista="Mes anterior"
        >
          <Icono nombre="chevron-derecha" tamano={19} className="rotate-180" />
        </button>
        <span className="mt-hueco mt-l2" style={{ textAlign: "center" }}>
          {tituloMes(mes)} · libres por día
        </span>
        <button
          type="button"
          className="mt-ib"
          onClick={() => setMes(otroMes(mes, 1))}
          aria-label="Mes siguiente"
          data-pista="Mes siguiente"
        >
          <Icono nombre="chevron-derecha" tamano={19} />
        </button>
      </div>
      <div className="mt-mes">
        {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((d) => (
          <span key={d} className="mt-mes-cab" aria-hidden="true">
            {d}
          </span>
        ))}
        {semanas.flat().map((f, i) => {
          if (!f) return <span key={`v${i}`} aria-hidden="true" />;
          const d = porFecha.get(f);
          const libres = d?.libres ?? null;
          const servicios = d
            ? Object.entries(d.porServicio)
                .filter(([, n]) => n > 0)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 4)
            : [];
          return (
            <button
              key={f}
              type="button"
              className="mt-mes-dia"
              data-fecha={f}
              data-hoy={f === hoy ? "" : undefined}
              data-semana={lectura.dias.includes(f) ? "" : undefined}
              onClick={() => alElegir(f)}
              aria-label={`${mayuscula(nombreDia(f))} ${Number(f.slice(8))}${libres === null ? "" : `: ${libres} ${libres === 1 ? "libre" : "libres"}`}`}
            >
              <span>{Number(f.slice(8))}</span>
              <b data-cero={libres ? undefined : ""}>{libres ?? "–"}</b>
              {servicios.length ? (
                <span className="mt-mes-tira" aria-hidden="true">
                  {servicios.map(([id]) => {
                    const s = servicioDe(lectura, id);
                    const c = colorDe({ color: s?.color ?? 0, opera: s?.opera ?? true });
                    return (
                      <i
                        key={id}
                        style={
                          {
                            ["--mesa-serv" as string]: `light-dark(${c.claro}, ${c.oscuro})`,
                            ["--mesa-solido" as string]: c.claro,
                          } as CSSProperties
                        }
                      />
                    );
                  })}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
