"use client";

import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { Icono } from "@/componentes/ui";
import { colorDe } from "@/lib/dominio/quirofano/colores";
import { etiquetaAlergias } from "@/lib/dominio/quirofano/alergias";
import { hhmm, textoHoras } from "@/lib/dominio/quirofano/mesa/cadena";
import { senalDeBloqueo, senalDeCirugia } from "@/lib/dominio/quirofano/mesa/extemporanea";
import type { CirugiaMesa, EspacioMesa, TurnoMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { enFecha } from "@/lib/dominio/quirofano/mesa/permisos";
import { BurbujaAlergias } from "../alergias/BurbujaAlergias";
import { Tocable } from "../Tocable";
import { datosExtemporaneos, FlechaPorAutorizar } from "./autorizar/MarcaExtemporanea";
import { ContadorCompromisos } from "./compromisos/ContadorCompromisos";
import { useMesa, type ContextoMesa } from "./contexto";
import { IconoServicio } from "./iconos/IconoServicio";
import {
  duracionTexto,
  enlaceMiServicio,
  marcasDe,
  MOTIVO_SALA_PROPIA,
  pacienteCorto,
  porQueNoAparta,
  puedeMover,
  puedePonerEn,
  revisarLugar,
  siglasDueno,
  claveTurno,
  type Tomada,
} from "./util";

const ESTADO: Record<CirugiaMesa["estado"], string> = {
  apartado: "apartada sin confirmar",
  propuesto: "propuesta por el moderador",
  confirmado: "confirmada",
  por_autorizar: "por autorizar",
};

export function estiloServicio(s: { color: number; opera: boolean } | undefined): CSSProperties {
  const c = colorDe(s ?? { color: -1, opera: false });
  return {
    ["--mesa-serv" as string]: `light-dark(${c.claro}, ${c.oscuro})`,
    ["--mesa-solido" as string]: c.claro,
  } as CSSProperties;
}

export interface PropsEspacio {
  turno: TurnoMesa;
  e: EspacioMesa;
  grande: boolean;
  /** Etiqueta del lugar para leer en voz alta: «Sala 1, lunes 11, matutino». */
  lugar: string;
  /** Este espacio funde el turno (turno completo). */
  completo?: boolean;
}

/** Un espacio de la mesa: «+» libre, chip de la cirugía, borrador o lugar bloqueado. */
export function Espacio({ turno, e, grande, lugar, completo = false }: PropsEspacio) {
  const m = useMesa();
  const nombre = completo
    ? "turno completo"
    : e.extra
      ? `espacio ${e.espacio} (extra)`
      : `espacio ${e.espacio}`;
  const propuesta = m.borrador.get(`${turno.salaId}|${turno.fecha}|${turno.turno}`)?.get(e.espacio);
  if (propuesta) {
    const s = m.servicios.get(propuesta.servicioHospitalId);
    const texto = `${s?.nombre ?? "Servicio"} · propuesta sin enviar · ${duracionTexto(propuesta.duracionMin)} de sala`;
    return (
      <span
        className="mesa-bl"
        data-estado="borrador"
        data-grande={grande || undefined}
        style={estiloServicio(s)}
        role="img"
        aria-label={`${lugar}, ${nombre}: ${texto}`}
        data-mesa-pista={texto}
      >
        <span className="mesa-bl-ctr">
          <span className="mesa-bl-ab">
            {!grande && s ? (
              <IconoServicio icono={s.icono} tamano={13} etiqueta={s.nombre} />
            ) : null}
            {s?.abreviatura ?? "—"}
          </span>
          {grande ? (
            <span className="mesa-bl-sub">Borrador · {duracionTexto(propuesta.duracionMin)}</span>
          ) : null}
        </span>
      </span>
    );
  }
  if (e.cirugia) {
    // S4: en una sala propia, lo de su dueño es de solo lectura; lo que otro tomó prestado, se marca.
    const dueno = siglasDueno(m.lectura, turno);
    const propia = !!dueno && e.cirugia.servicioHospitalId === turno.propiaDe;
    return (
      <Chip
        c={e.cirugia}
        grande={grande}
        lugar={`${lugar}, ${nombre}`}
        salaPropia={propia ? dueno : null}
        prestadoPor={!propia && dueno ? dueno : null}
      />
    );
  }
  if (e.bloqueo) return <Bloqueo e={e} grande={grande} lugar={`${lugar}, ${nombre}`} />;
  return <Libre turno={turno} e={e} grande={grande} lugar={lugar} nombre={nombre} />;
}

/** La cirugía de la semana con esa programación (para el lugar bloqueado: a dónde pidió ir). */
function buscarCirugia(m: ContextoMesa, id: string): CirugiaMesa | null {
  for (const t of m.lectura.turnos)
    for (const x of t.espacios) if (x.cirugia?.programacionId === id) return x.cirugia;
  return m.lectura.fueraDeTurno.find((c) => c.programacionId === id) ?? null;
}

/**
 * El lugar que dejó una cirugía al moverse después del cierre (mesa-decisiones §4.7): sigue siendo
 * suyo mientras el moderador decide, con el color de su servicio, aro ámbar, candado y la flecha
 * «Pidió moverse a …». Nadie lo toma; tocarlo abre la ficha de la cirugía movida.
 */
function Bloqueo({ e, grande, lugar }: { e: EspacioMesa; grande: boolean; lugar: string }) {
  const m = useMesa();
  const destino = e.bloqueo ? buscarCirugia(m, e.bloqueo.programacionId) : null;
  const s = destino ? m.servicios.get(destino.servicioHospitalId) : undefined;
  const senal = senalDeBloqueo(
    e,
    destino ? { ...destino, sala: m.salas.get(destino.salaId)?.nombre ?? null } : undefined,
  );
  const texto = `${senal?.texto ?? "Lugar guardado mientras el moderador decide un cambio"} · ${duracionTexto(e.bloqueo?.duracionMin ?? 0)}`;
  const contenido = (
    <>
      {senal ? (
        <span className="mesa-mk" data-mesa-ext>
          <FlechaPorAutorizar senal={senal} dentroDeControl={!!destino} />
        </span>
      ) : null}
      <span className="mesa-bl-ctr">
        <span className="mesa-bl-ab">
          <Icono nombre="candado" tamano={grande ? 16 : 13} />
          {s?.abreviatura ?? null}
        </span>
        {grande ? <span className="mesa-bl-sub">Se guarda mientras se autoriza</span> : null}
      </span>
    </>
  );
  if (!destino)
    return (
      <span
        className="mesa-bl"
        data-bloqueo
        data-grande={grande || undefined}
        role="img"
        aria-label={`${lugar}: ${texto}`}
        data-mesa-pista={texto}
      >
        {contenido}
      </span>
    );
  return (
    <Tocable
      quieta={m.copia}
      className="mesa-bl"
      data-bloqueo
      data-con-servicio
      data-grande={grande || undefined}
      style={estiloServicio(s)}
      {...datosExtemporaneos(senal)}
      aria-label={`${lugar}: ${texto}`}
      data-mesa-pista={texto}
      onClick={() => m.abrirFicha(destino)}
    >
      {contenido}
    </Tocable>
  );
}

function Libre({
  turno,
  e,
  grande,
  lugar,
  nombre,
}: {
  turno: TurnoMesa;
  e: EspacioMesa;
  grande: boolean;
  lugar: string;
  nombre: string;
}) {
  const m = useMesa();
  const quedan = turno.quedanMin;
  const conQuedan = quedan < turno.horario.L;
  const texto = e.extra
    ? `${duracionTexto(quedan)} libres`
    : conQuedan
      ? `Libre · quedan ${duracionTexto(quedan)}`
      : "Libre";
  const suya = enFecha(m.lectura, turno.fecha);
  const permiso = puedePonerEn(m.lectura, turno, m.hoy, e.espacio);
  const t: Tomada | null = m.tomada;
  const dueno = siglasDueno(m.lectura, turno);
  // S4: la marca discreta de lo que no es de la colegiada («Prestado», «Ofrecido», «🔒 TyO»).
  const marca =
    permiso.clase === "prestado"
      ? "Prestado"
      : permiso.clase === "ofrecido"
        ? "Ofrecido"
        : permiso.clase === "propia" || permiso.clase === "candado"
          ? dueno
          : null;
  const deQuien =
    permiso.clase === "prestado"
      ? `Prestado por ${dueno}: el primero que lo aparte se lo queda`
      : permiso.clase === "ofrecido"
        ? `${dueno} ofrece sus espacios libres`
        : null;
  if (!permiso.ok || m.copia) {
    // Libre aunque quien mira no aparte aquí: contorno verde fino, sin «+», con el porqué. En una sala
    // propia, con candado y sus siglas; su dueño va a «Mi servicio» desde aquí.
    const conCandado = permiso.clase === "propia" || permiso.clase === "candado";
    const pista = m.copia
      ? `${texto}${dueno ? ` · sala de ${dueno}` : ""}`
      : conCandado
        ? `${e.extra ? "Espacio extra libre" : "Libre"} · ${porQueNoAparta(suya, permiso.motivo)}`
        : `${marca ?? (e.extra ? "Espacio extra libre" : "Libre")} · ${porQueNoAparta(suya, permiso.motivo)}`;
    const contenido = (
      <>
        {conCandado ? <Icono nombre="candado" tamano={grande ? 15 : 12} /> : null}
        {marca ? (
          <span className="mesa-bl-lt" data-marca="">
            {marca}
          </span>
        ) : grande ? (
          <span className="mesa-bl-lt">{texto}</span>
        ) : null}
      </>
    );
    const comunes = {
      className: "mesa-bl",
      "data-libre": "",
      "data-tenue": "",
      "data-pasado": turno.fecha < m.hoy || undefined,
      "data-grande": grande || undefined,
      "data-propia": conCandado || undefined,
      "data-prestado": permiso.clase === "prestado" || undefined,
      "data-ofrecido": permiso.clase === "ofrecido" || permiso.clase === "candado" || undefined,
      "data-mesa-pista": pista,
    };
    if (!m.copia && permiso.motivo === MOTIVO_SALA_PROPIA && turno.fecha >= m.hoy)
      return (
        <Link
          {...comunes}
          href={enlaceMiServicio(turno.fecha)}
          aria-label={`${lugar}, ${nombre}: ${pista}`}
          data-mi-servicio=""
        >
          {contenido}
        </Link>
      );
    return (
      <span {...comunes} role="img" aria-label={`${lugar}, ${nombre}: ${pista}`}>
        {contenido}
      </span>
    );
  }
  let cabe: "si" | "forzar" | "no" | undefined;
  let pista = e.extra
    ? `Espacio extra: quedan ${duracionTexto(quedan)} libres en el turno`
    : `Libre · quedan ${duracionTexto(quedan)} en este turno`;
  if (deQuien) pista = `${deQuien} · ${pista}`;
  if (t) {
    const r = revisarLugar(m.lectura, turno, e.espacio, t);
    cabe = !r.valido ? "no" : r.cabe ? "si" : m.moderador ? "forzar" : "no";
    if (r.valido)
      pista = r.cabe
        ? `Cabe · ${textoHoras(r.inicioMin, r.terminaMin)}`
        : `No cabe: terminaría a las ${hhmm(r.terminaMin - 1)}${m.moderador ? " · puedes ponerla con aviso" : ""}`;
    else pista = r.motivo ?? "No se puede poner aquí";
    if (deQuien) pista = `${deQuien} · ${pista}`;
  }
  return (
    <button
      type="button"
      className="mesa-bl"
      data-libre
      data-extra={e.extra || undefined}
      data-cabe={cabe}
      data-grande={grande || undefined}
      data-prestado={permiso.clase === "prestado" || undefined}
      data-ofrecido={permiso.clase === "ofrecido" || undefined}
      aria-label={`${lugar}, ${nombre}: ${pista}`}
      data-mesa-pista={pista}
      disabled={m.ocupado}
      onClick={() => m.tocarEspacio(turno, e.espacio, e.extra)}
    >
      <Icono nombre="mas" tamano={grande ? 16 : 15} grosor={1.8} />
      {marca ? (
        <span className="mesa-bl-lt" data-marca="">
          {grande ? `${marca} · ${dueno}` : marca}
        </span>
      ) : grande ? (
        <span className="mesa-bl-lt">{texto}</span>
      ) : null}
    </button>
  );
}

/**
 * El chip de una cirugía: sólido del color del servicio, con siglas, horas, paciente y procedimiento
 * completo; marcas en la esquina. Tocarlo abre la ficha; arrastrarlo (ratón, o dedo mantenido) lo mueve.
 */
export function Chip({
  c,
  grande,
  lugar,
  salaPropia = null,
  prestadoPor = null,
}: {
  c: CirugiaMesa;
  grande: boolean;
  lugar: string;
  /** S4: siglas del dueño cuando la cirugía es suya en su sala propia (solo lectura en la mesa). */
  salaPropia?: string | null;
  /** S4: siglas del dueño de la sala propia que prestó u ofreció ese espacio. */
  prestadoPor?: string | null;
}) {
  const m = useMesa();
  const s = m.servicios.get(c.servicioHospitalId);
  const marcas = marcasDe(c);
  const horas = textoHoras(c.inicioMin, c.finMin);
  const extras = [
    marcas.textos.join(" · "),
    c.pediatrico ? "pediátrico" : "",
    c.horaFija ? "hora puesta en Mi servicio" : "",
    c.aceptacion === "desacuerdo" ? "el jefe prefiere otro lugar" : "",
    salaPropia ? `sala propia de ${salaPropia}: se cambia en Mi servicio` : "",
    prestadoPor ? `en un espacio de ${prestadoPor}` : "",
  ].filter(Boolean);
  const movible =
    !m.copia &&
    puedeMover(
      m.lectura,
      c,
      c.turno ? m.turnos.get(claveTurno(c.salaId, c.fecha, c.turno)) : undefined,
      m.hoy,
    );
  // Lo de quien modera se proyecta en la junta: ahí no salen (sí en su detalle).
  const alergias = m.moderador ? undefined : c.alergias;
  const pista = [
    s?.nombre ?? "Servicio",
    pacienteCorto(c.paciente),
    etiquetaAlergias(alergias),
    c.complemento,
    horas,
    `tiempo de sala ${duracionTexto(c.duracionMin)}`,
    ESTADO[c.estado],
    c.turnoCompleto ? "turno completo" : "",
    ...extras,
    movible ? "arrástrala para moverla" : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const esquina: { k: string; nodo: ReactNode }[] = [];
  if (salaPropia)
    esquina.push({
      k: "c",
      nodo: (
        <i className="mesa-mk-candado">
          <Icono nombre="candado" tamano={9} grosor={2.4} />
        </i>
      ),
    });
  if (marcas.aviso) esquina.push({ k: "a", nodo: <i className="mesa-mk-punto" /> });
  if (c.pediatrico) esquina.push({ k: "p", nodo: <i className="mesa-mk-letra">P</i> });
  if (c.horaFija)
    esquina.push({
      k: "h",
      nodo: (
        <i className="mesa-mk-reloj">
          <Icono nombre="reloj" tamano={9} grosor={2.6} />
        </i>
      ),
    });
  const atenuado = (m.resaltar && m.resaltar !== c.servicioHospitalId) || !!m.tomada;
  const senal = senalDeCirugia(c);
  return (
    <Tocable
      quieta={m.copia}
      className="mesa-bl"
      data-chip
      {...datosExtemporaneos(senal)}
      data-estado={c.estado}
      data-desacuerdo={c.aceptacion === "desacuerdo" || undefined}
      data-grande={grande || undefined}
      data-atenuado={atenuado || undefined}
      data-moviendo={m.moviendo === c.programacionId || undefined}
      data-ms-arrastrable={movible ? `chip:${c.programacionId}` : undefined}
      data-programacion={c.programacionId}
      data-servicio={s?.abreviatura}
      data-propia={salaPropia ? "" : undefined}
      data-prestado={prestadoPor ? "" : undefined}
      style={estiloServicio(s)}
      aria-label={`${lugar}: ${pista}`}
      data-mesa-pista={pista}
      onClick={() => m.abrirFicha(c)}
    >
      {esquina.length ? (
        <span className="mesa-mk" aria-hidden="true">
          {esquina.slice(0, 2).map((x) => (
            <span key={x.k} className="contents">
              {x.nodo}
            </span>
          ))}
        </span>
      ) : null}
      <BurbujaAlergias alergias={alergias} lugar="esquina" />
      {grande && s?.icono ? (
        <span className="mesa-bl-ic" aria-hidden="true">
          <IconoServicio icono={s.icono} tamano={20} etiqueta={s.nombre} />
        </span>
      ) : null}
      <span className="mesa-bl-ctr">
        <span className="mesa-bl-ab">
          {!grande && s ? <IconoServicio icono={s.icono} tamano={13} etiqueta={s.nombre} /> : null}
          {s?.abreviatura ?? "—"}
        </span>
        {grande ? (
          <span className="mesa-bl-sub" data-partible="">
            <span>
              {c.turnoCompleto ? "Completo" : pacienteCorto({ ...c.paciente, edad: null })} ·
            </span>
            <span>{horas}</span>
          </span>
        ) : (
          <span className="mesa-bl-sub" data-partible="">
            <span>{horas}</span>
            <span>{pacienteCorto(c.paciente)}</span>
          </span>
        )}
        {c.complemento ? <span className="mesa-bl-proc">{c.complemento}</span> : null}
      </span>
      <ContadorCompromisos programacionId={c.programacionId} className="mesa-bl-comp" />
    </Tocable>
  );
}
