"use client";

import "./calendario.css";

import { useEffect, useId, useMemo, useRef, useState } from "react";

import {
  Aviso,
  Boton,
  Icono as IconoUI,
  Insignia,
  Semaforo,
  type EstadoSemaforo,
  type Tono,
} from "@/componentes/ui";

import {
  calcularOcupacion,
  claveCelda,
  diasDeSemana,
  REGLAS_PREDETERMINADAS,
  resumir,
  sumarDias,
  TURNOS_PREDETERMINADOS,
  type AsignacionQuirofano,
  type AusenciaRejilla,
  type CeldaOcupacion,
  type CirugiaProgramada,
  type CirugiaRejilla,
  type NivelCupo,
  type Quirofano,
  type ReglasCupo,
  type TurnoQuirofano,
} from "./ocupacion";
import {
  CONSULTA_SIN_MOVIMIENTO,
  useConsultaMedia,
  useRelojDelCalendario,
} from "./useConsultaMedia";
import { instanteDeParedEn } from "./zona";

export interface HuecoElegido {
  /** Fecha del hospital AAAA-MM-DD. */
  fecha: string;
  /** Inicio del turno como instante ISO UTC ("…Z"). */
  inicio: string;
  quirofanoId: string;
  turno: string;
  /** Posición que ocuparía la nueva cirugía (1 = primera). */
  orden: number;
}

export interface PropsRejillaQuirofano {
  /** Cualquier fecha AAAA-MM-DD de la semana a mostrar. */
  semana: string;
  /** Días desde el lunes. 5 = lunes a viernes. */
  dias?: number;
  quirofanos: Quirofano[];
  turnos?: TurnoQuirofano[];
  cirugias: CirugiaRejilla[];
  ausencias?: AusenciaRejilla[];
  asignaciones?: AsignacionQuirofano[];
  reglas?: ReglasCupo;
  /**
   * Fija el "hoy" (AAAA-MM-DD). Por omisión, el del reloj del hospital,
   * igual que el `Calendario`, para que ambos coincidan.
   */
  hoy?: string;
  alElegirCirugia?: (cirugia: CirugiaRejilla) => void;
  alElegirHueco?: (hueco: HuecoElegido) => void;
  /** Si viene, se muestran flechas de semana; recibe el lunes nuevo. */
  alCambiarSemana?: (lunes: string) => void;
  etiqueta?: string;
}

const FORMATO_DIA_LARGO = new Intl.DateTimeFormat("es-MX", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});
const FORMATO_SEMANA_CORTO = new Intl.DateTimeFormat("es-MX", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const FORMATO_DIA_SEMANA = new Intl.DateTimeFormat("es-MX", { weekday: "short", timeZone: "UTC" });
const FORMATO_NUMERO = new Intl.DateTimeFormat("es-MX", { day: "numeric", timeZone: "UTC" });

const aFecha = (f: string) => new Date(`${f}T00:00:00Z`);
const capitalizar = (s: string) => s.charAt(0).toLocaleUpperCase("es-MX") + s.slice(1);
const sinPunto = (s: string) => s.replace(".", "");

const SEMAFORO_NIVEL: Record<NivelCupo, { estado: EstadoSemaforo; etiqueta: string }> = {
  libre: { estado: "verde", etiqueta: "Libre" },
  disponible: { estado: "verde", etiqueta: "Con lugar" },
  completo: { estado: "gris", etiqueta: "Completo" },
  aviso: { estado: "amarillo", etiqueta: "Aviso" },
  excedido: { estado: "rojo", etiqueta: "Sobrecupo" },
};

const ESTADO_CIRUGIA: Record<CirugiaRejilla["estado"], { etiqueta: string; tono: Tono }> = {
  programada: { etiqueta: "Programada", tono: "neutro" },
  lista: { etiqueta: "Lista", tono: "verde" },
  falta_material: { etiqueta: "Falta material", tono: "rojo" },
  realizada: { etiqueta: "Realizada", tono: "verde" },
  suspendida: { etiqueta: "Suspendida", tono: "gris" },
};

function lugares(n: number) {
  return n === 1 ? "1 lugar libre" : `${n} lugares libres`;
}

function IndicadorCupo({ celda, reglas }: { celda: CeldaOcupacion; reglas: ReglasCupo }) {
  const marcas = Math.max(reglas.sinAviso, celda.ocupadas);
  const llenoPorAlta = celda.libres === 0 && celda.ocupadas < reglas.sinAviso;
  return (
    <div className={`cal-cupo cal-cupo--${celda.nivel}`}>
      <Semaforo
        estado={SEMAFORO_NIVEL[celda.nivel].estado}
        etiqueta={SEMAFORO_NIVEL[celda.nivel].etiqueta}
      />
      <span className="cal-cupo-marcas" aria-hidden="true">
        {Array.from({ length: marcas }, (_, i) => (
          <span
            key={i}
            className={
              i < celda.ocupadas || llenoPorAlta
                ? i >= reglas.sinAviso
                  ? "cal-cupo-marca cal-cupo-marca--extra"
                  : "cal-cupo-marca cal-cupo-marca--llena"
                : "cal-cupo-marca"
            }
          />
        ))}
      </span>
      <span className="cal-solo-lector">
        {celda.ocupadas} {celda.ocupadas === 1 ? "cirugía" : "cirugías"}, {lugares(celda.libres)}.
      </span>
    </div>
  );
}

function FilaCirugia({
  cirugia,
  asignadoId,
  alElegir,
}: {
  cirugia: CirugiaProgramada;
  asignadoId: string | undefined;
  alElegir?: (c: CirugiaRejilla) => void;
}) {
  const contenido = (
    <>
      <span className="cal-cx-hora">{cirugia.horaEstimada ?? "—"}</span>
      <span className="cal-cx-texto">
        <span className="cal-cx-paciente">{cirugia.paciente}</span>
        <span className="cal-cx-detalle">
          {cirugia.procedimiento}
          {cirugia.cirujanoId !== asignadoId ? ` · ${cirugia.cirujano}` : ""}
        </span>
      </span>
      <span className="cal-cx-insignias">
        {cirugia.complejidad !== "mayor" ? (
          <Insignia tono={cirugia.complejidad === "alta" ? "acento" : "neutro"}>
            {cirugia.complejidad === "alta" ? "Alta complejidad" : "Menor"}
          </Insignia>
        ) : null}
        <Insignia tono={ESTADO_CIRUGIA[cirugia.estado].tono}>
          {ESTADO_CIRUGIA[cirugia.estado].etiqueta}
        </Insignia>
      </span>
    </>
  );
  const clase = `cal-cx cal-cx--${cirugia.estado}${cirugia.cuenta ? "" : " cal-cx--no-cuenta"}`;
  return (
    <li>
      {alElegir ? (
        <button type="button" className={clase} onClick={() => alElegir(cirugia)}>
          {contenido}
        </button>
      ) : (
        <div className={clase}>{contenido}</div>
      )}
    </li>
  );
}

function Celda({
  celda,
  reglas,
  alElegirCirugia,
  alElegirHueco,
  etiquetaHueco,
  inicioTurno,
  zona,
}: {
  celda: CeldaOcupacion;
  inicioTurno: string;
  zona: string;
  reglas: ReglasCupo;
  alElegirCirugia?: (c: CirugiaRejilla) => void;
  alElegirHueco?: (h: HuecoElegido) => void;
  etiquetaHueco: string;
}) {
  const ausente = celda.ausentes.length > 0;
  return (
    <div className={`cal-celda cal-celda--${celda.nivel}${ausente ? " cal-celda--ausente" : ""}`}>
      <div className="cal-celda-cabeza">
        <IndicadorCupo celda={celda} reglas={reglas} />
        {celda.asignado ? (
          <span className="cal-celda-asignado">{celda.asignado.cirujano}</span>
        ) : null}
      </div>

      {celda.ausentes.map((a) => (
        <p key={a.personaId} className="cal-celda-ausente">
          <IconoUI nombre="persona" tamano={16} />
          <span>
            <strong>{a.persona}</strong> ausente{a.motivo ? ` · ${a.motivo}` : ""}
          </span>
        </p>
      ))}

      {celda.cirugias.length > 0 ? (
        <ol className="cal-celda-lista">
          {celda.cirugias.map((c) => (
            <FilaCirugia
              key={c.id}
              cirugia={c}
              asignadoId={celda.asignado?.cirujanoId}
              alElegir={alElegirCirugia}
            />
          ))}
        </ol>
      ) : null}

      {Array.from({ length: celda.libres }, (_, i) =>
        alElegirHueco ? (
          <button
            key={i}
            type="button"
            className="cal-hueco"
            onClick={() =>
              alElegirHueco({
                fecha: celda.fecha,
                inicio: instanteDeParedEn(celda.fecha, inicioTurno, zona),
                quirofanoId: celda.quirofanoId,
                turno: celda.turno,
                orden: celda.cirugias.length + i + 1,
              })
            }
          >
            <IconoUI nombre="mas" tamano={16} /> Lugar libre
            <span className="cal-solo-lector">, {etiquetaHueco}</span>
          </button>
        ) : (
          <div key={i} className="cal-hueco">
            Lugar libre
          </div>
        ),
      )}

      {celda.avisos.length > 0 ? (
        <Aviso tono={celda.nivel === "excedido" ? "error" : "atencion"} className="cal-celda-aviso">
          <ul className="cal-celda-avisos">
            {celda.avisos.map((a) => (
              <li key={a.codigo}>{a.texto}</li>
            ))}
          </ul>
        </Aviso>
      ) : null}
    </div>
  );
}

export function RejillaQuirofano({
  semana,
  dias: cantidadDias = 5,
  quirofanos,
  turnos = TURNOS_PREDETERMINADOS,
  cirugias,
  ausencias,
  asignaciones,
  reglas = REGLAS_PREDETERMINADAS,
  hoy: hoyFijo,
  alElegirCirugia,
  alElegirHueco,
  alCambiarSemana,
  etiqueta = "Ocupación de quirófano",
}: PropsRejillaQuirofano) {
  const idTitulo = useId();
  const sinMovimiento = useConsultaMedia(CONSULTA_SIN_MOVIMIENTO);
  const pista = useRef<HTMLDivElement>(null);

  const dias = useMemo(() => diasDeSemana(semana, cantidadDias), [semana, cantidadDias]);
  const celdas = useMemo(
    () =>
      calcularOcupacion({ dias, quirofanos, turnos, cirugias, ausencias, asignaciones, reglas }),
    [dias, quirofanos, turnos, cirugias, ausencias, asignaciones, reglas],
  );
  const resumen = useMemo(() => resumir(celdas.values()), [celdas]);

  const { hoy, zona } = useRelojDelCalendario(hoyFijo);
  const indiceHoy = dias.indexOf(hoy);
  /* `null` = nadie ha elegido día: se abre en hoy (si cae en la semana). */
  const [diaActivo, setDiaActivo] = useState<number | null>(null);
  const activo = Math.min(diaActivo ?? Math.max(0, indiceHoy), dias.length - 1);

  /* Al montar (o cambiar de semana), el carrusel del móvil abre en el día activo. */
  useEffect(() => {
    const el = pista.current;
    if (el && el.clientWidth > 0) el.scrollLeft = activo * el.clientWidth;
    // Solo al cambiar de semana o al conocerse hoy: el desplazamiento manual ya mueve `activo`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [semana, indiceHoy]);

  /* Si cambia el ancho (giro del teléfono, ventana que se redimensiona) el
     desplazamiento queda a media página: se recoloca en el día activo. */
  const activoRef = useRef(activo);
  useEffect(() => {
    activoRef.current = activo;
  }, [activo]);
  useEffect(() => {
    const el = pista.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observador = new ResizeObserver(() => {
      if (el.clientWidth > 0) el.scrollLeft = activoRef.current * el.clientWidth;
    });
    observador.observe(el);
    return () => observador.disconnect();
  }, []);

  const irADia = (i: number) => {
    const el = pista.current;
    const destino = Math.max(0, Math.min(dias.length - 1, i));
    setDiaActivo(destino);
    el?.scrollTo({ left: destino * el.clientWidth, behavior: sinMovimiento ? "auto" : "smooth" });
  };

  const alDesplazar = () => {
    const el = pista.current;
    if (!el || el.clientWidth === 0) return;
    // Solo cuenta cuando la pista reposa en una página (scroll-snap): los
    // desplazamientos intermedios o los de un cambio de tamaño no mueven el día.
    const i = Math.round(el.scrollLeft / el.clientWidth);
    if (Math.abs(el.scrollLeft - i * el.clientWidth) > 2) return;
    if (i !== activo) setDiaActivo(i);
  };

  const alTeclaEnPestanas = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const nuevo = activo + (e.key === "ArrowRight" ? 1 : -1);
    irADia(nuevo);
    const botones = e.currentTarget.querySelectorAll<HTMLButtonElement>("button");
    botones[Math.max(0, Math.min(dias.length - 1, nuevo))]?.focus();
  };

  const celda = (fecha: string, q: Quirofano, t: TurnoQuirofano) =>
    celdas.get(claveCelda(fecha, q.id, t.clave))!;
  const etiquetaHueco = (fecha: string, q: Quirofano, t: TurnoQuirofano) =>
    `${q.nombre}, turno ${t.etiqueta.toLocaleLowerCase("es-MX")}, ${FORMATO_DIA_LARGO.format(aFecha(fecha))}`;

  const rango = `${FORMATO_SEMANA_CORTO.format(aFecha(dias[0]))} – ${FORMATO_SEMANA_CORTO.format(aFecha(dias[dias.length - 1]))}`;

  return (
    <section className="cal-raiz cal-rejilla" aria-labelledby={idTitulo} data-hoy={hoy}>
      <div className="cal-barra">
        <div className="cal-navegacion">
          {alCambiarSemana ? (
            <Boton
              variante="secundario"
              tamano="compacto"
              icono="flecha-izquierda"
              aria-label="Semana anterior"
              onClick={() => {
                setDiaActivo(null);
                alCambiarSemana(sumarDias(dias[0], -7));
              }}
            />
          ) : null}
          {alCambiarSemana ? (
            <Boton
              variante="secundario"
              tamano="compacto"
              icono="flecha-derecha"
              aria-label="Semana siguiente"
              onClick={() => {
                setDiaActivo(null);
                alCambiarSemana(sumarDias(dias[0], 7));
              }}
            />
          ) : null}
          <h2 className="cal-titulo" id={idTitulo}>
            {etiqueta}
            <span className="cal-titulo-rango">{rango}</span>
          </h2>
        </div>
        <p className="cal-resumen" aria-live="polite">
          <span>
            <strong>{resumen.libres}</strong>{" "}
            {resumen.libres === 1 ? "lugar libre" : "lugares libres"}
          </span>
          {resumen.conAviso > 0 ? (
            <span className="cal-resumen--aviso">
              <strong>{resumen.conAviso}</strong>{" "}
              {resumen.conAviso === 1 ? "turno con aviso" : "turnos con aviso"}
            </span>
          ) : null}
          {resumen.conAusente > 0 ? (
            <span className="cal-resumen--ausente">
              <strong>{resumen.conAusente}</strong> con cirujano ausente
            </span>
          ) : null}
        </p>
      </div>

      {/* Escritorio: tabla días × (quirófano, turno). */}
      <div className="cal-rejilla-tabla-marco">
        <table className="cal-rejilla-tabla">
          <caption className="cal-solo-lector">
            {etiqueta}, {rango}. Filas: quirófano y turno. Columnas: días.
          </caption>
          <thead>
            <tr>
              <th scope="col" colSpan={2} className="cal-rejilla-esquina">
                <span className="cal-solo-lector">Quirófano y turno</span>
              </th>
              {dias.map((d) => (
                <th
                  key={d}
                  scope="col"
                  className={d === hoy ? "cal-rejilla-dia cal-rejilla-dia--hoy" : "cal-rejilla-dia"}
                >
                  <span className="cal-rejilla-dia-nombre">
                    {capitalizar(sinPunto(FORMATO_DIA_SEMANA.format(aFecha(d))))}
                  </span>
                  <span className="cal-rejilla-dia-numero">{FORMATO_NUMERO.format(aFecha(d))}</span>
                  {d === hoy ? <span className="cal-solo-lector"> (hoy)</span> : null}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {quirofanos.map((q) =>
              turnos.map((t, i) => (
                <tr
                  key={`${q.id}-${t.clave}`}
                  className={
                    i === 0 ? "cal-rejilla-fila cal-rejilla-fila--primera" : "cal-rejilla-fila"
                  }
                >
                  {i === 0 ? (
                    <th scope="rowgroup" rowSpan={turnos.length} className="cal-rejilla-quirofano">
                      {q.nombre}
                    </th>
                  ) : null}
                  <th scope="row" className="cal-rejilla-turno">
                    {t.etiqueta}
                    <span className="cal-rejilla-turno-hora">{t.inicio}</span>
                  </th>
                  {dias.map((d) => (
                    <td
                      key={d}
                      className={
                        d === hoy ? "cal-rejilla-td cal-rejilla-td--hoy" : "cal-rejilla-td"
                      }
                    >
                      <Celda
                        celda={celda(d, q, t)}
                        reglas={reglas}
                        alElegirCirugia={alElegirCirugia}
                        alElegirHueco={alElegirHueco}
                        etiquetaHueco={etiquetaHueco(d, q, t)}
                        inicioTurno={t.inicio}
                        zona={zona}
                      />
                    </td>
                  ))}
                </tr>
              )),
            )}
          </tbody>
        </table>
      </div>

      {/* Móvil: un día a la vez, con deslizamiento nativo (scroll-snap). */}
      <div className="cal-rejilla-movil">
        <div className="cal-pestanas" role="group" aria-label="Día" onKeyDown={alTeclaEnPestanas}>
          {dias.map((d, i) => (
            <button
              key={d}
              type="button"
              className={d === hoy ? "cal-pestana cal-pestana--hoy" : "cal-pestana"}
              aria-pressed={i === activo}
              tabIndex={i === activo ? 0 : -1}
              onClick={() => irADia(i)}
            >
              <span className="cal-pestana-nombre">
                {capitalizar(sinPunto(FORMATO_DIA_SEMANA.format(aFecha(d))))}
              </span>
              <span className="cal-pestana-numero">{FORMATO_NUMERO.format(aFecha(d))}</span>
              <span className="cal-solo-lector">{d === hoy ? " (hoy)" : ""}</span>
            </button>
          ))}
        </div>
        <div className="cal-pista" ref={pista} onScroll={alDesplazar}>
          {dias.map((d, i) => (
            <section
              key={d}
              className="cal-pagina"
              aria-label={capitalizar(FORMATO_DIA_LARGO.format(aFecha(d)))}
              aria-hidden={i !== activo}
              inert={i !== activo}
            >
              <h3 className="cal-pagina-titulo">
                {capitalizar(FORMATO_DIA_LARGO.format(aFecha(d)))}
              </h3>
              {quirofanos.map((q) => (
                <div key={q.id} className="cal-pagina-quirofano">
                  <h4 className="cal-pagina-quirofano-nombre">{q.nombre}</h4>
                  {turnos.map((t) => (
                    <div key={t.clave} className="cal-pagina-turno">
                      <p className="cal-pagina-turno-nombre">
                        {t.etiqueta} <span className="cal-rejilla-turno-hora">{t.inicio}</span>
                      </p>
                      <Celda
                        celda={celda(d, q, t)}
                        reglas={reglas}
                        alElegirCirugia={alElegirCirugia}
                        alElegirHueco={alElegirHueco}
                        etiquetaHueco={etiquetaHueco(d, q, t)}
                        inicioTurno={t.inicio}
                        zona={zona}
                      />
                    </div>
                  ))}
                </div>
              ))}
            </section>
          ))}
        </div>
        <p className="cal-solo-lector" aria-live="polite">
          {capitalizar(FORMATO_DIA_LARGO.format(aFecha(dias[activo])))}
        </p>
      </div>
    </section>
  );
}
