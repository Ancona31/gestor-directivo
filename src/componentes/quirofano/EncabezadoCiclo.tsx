"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Alerta, Boton, BurbujaIcono, Icono, Modal, Notificacion } from "@/componentes/ui";
import { useEnVivoQuirofano } from "@/app/(personal)/quirofano/configuracion/_configuracion/en-vivo";
import {
  cuando,
  encabezadoCiclo,
  instanteEnZona,
  pared,
  type EstadoColegiada,
} from "@/lib/dominio/quirofano/ciclo";
import { sumarDias } from "@/lib/dominio/quirofano/dia";
import { congelar, type Visto } from "@/lib/dominio/guardado";
import { textosAlMover } from "@/lib/dominio/quirofano/choque-junta";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import {
  abrirCicloAccion,
  cerrarColegiadaAccion,
  iniciarJuntaAccion,
  moverJuntaAccion,
  pausarColegiadaAccion,
} from "@/lib/servidor/quirofano/colegiada";
import type { EnlaceDia } from "@/lib/dominio/quirofano/mesa/enlace-dia";
import { ResumenCierre } from "./CompartirEnlace";
import { useChoque } from "./useChoque";
import "./colegiada.css";
import { leerAparte } from "@/lib/navegacion/fila";

/** Lo más que se espera para volver a leer a la hora en que cambia sola la fase. */
const TOPE_ESPERA_MS = 6 * 3_600_000;

/**
 * El estado de la colegiada que se ve: el que pintó el servidor, puesto al día después de cada
 * control propio, de los cambios de otra sesión (canal `quirofano:<unidad>`) y a la hora en que la
 * fase cambia sola (`siguienteCambioEn`: la carga abre, empieza la junta, pasa la hora límite).
 * `oye`: false si la página ya se vuelve a pedir sola con esos cambios (`EnVivoConfiguracion`).
 */
export function useEstadoColegiada(inicial: EstadoColegiada, oye = true) {
  const [estado, setEstado] = useState(inicial);
  const turno = useRef(0);
  const porCambios = inicial.cursor !== undefined;
  const recargar = useCallback(async () => {
    const mio = ++turno.current;
    const e = await leerAparte(porCambios ? "cicloEnVivo" : "estadoDeLaColegiada").catch(
      fallaDeAccionCallada,
    );
    if (e && mio === turno.current) setEstado(e);
  }, [porCambios]);
  // Lo que pintó el servidor pudo leerse antes del último cambio de aquí y llegar después: se relee.
  const pintado = useRef(inicial);
  useEffect(() => {
    if (pintado.current === inicial) return;
    pintado.current = inicial;
    void recargar();
  }, [inicial, recargar]);
  useEnVivoQuirofano(recargar, { oye, porCambios, cursor: estado.cursor ?? null });
  const siguiente = estado.siguienteCambioEn;
  useEffect(() => {
    if (!siguiente) return;
    const espera = Math.min(
      Math.max(Date.parse(siguiente) - Date.now() + 1_000, 1_000),
      TOPE_ESPERA_MS,
    );
    const t = window.setTimeout(() => void recargar(), espera);
    return () => window.clearTimeout(t);
  }, [siguiente, recargar]);
  return { estado, recargar };
}

/**
 * Encabezado del ciclo de la colegiada (maqueta `quirofano-colegiada.html`, banda `.ciclo`): el
 * momento a simple vista («Carga preliminar · La junta es el jueves 17 a las 12:00») y la semana
 * que cubre; el detalle y por qué la sesión no carga, al tocar la «i». Al moderador, sus controles
 * manuales: abrir la carga antes, iniciar (con confirmación) o mover la junta, cerrar y reanudar.
 */
export function EncabezadoCiclo({
  estado,
  recargar,
  controles = true,
}: {
  estado: EstadoColegiada;
  recargar: () => Promise<void>;
  /** false: solo se mira (los controles viven en otra parte de la pantalla). */
  controles?: boolean;
}) {
  const e = encabezadoCiclo(estado);
  const c = estado.vigente;
  const p = estado.permisos;
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmarCierre, setConfirmarCierre] = useState(false);
  const [confirmarInicio, setConfirmarInicio] = useState(false);
  const [mover, setMover] = useState(false);
  const choque = useChoque(estado.zona);
  /** El resumen tras cerrar: autorizadas y, si el enlace está encendido, copiarlo o compartirlo. */
  const [cerrada, setCerrada] = useState<{
    autorizadas: number;
    enlace: EnlaceDia | null;
  } | null>(null);
  const [aviso, setAviso] = useState<{ titulo: string; tono: "verde" | "rojo"; n: number } | null>(
    null,
  );

  async function hacer(accion: () => Promise<{ ok: boolean; error?: string }>) {
    setOcupado(true);
    setError(null);
    const r = await accion();
    if (!r.ok) setError(r.error ?? "No se pudo. Vuelve a intentarlo.");
    // Ocupado hasta tener la versión nueva: otro toque con la vieja chocaría.
    await recargar();
    setOcupado(false);
    return r.ok;
  }

  const abierto = c && c.fase !== "cerrada";
  const detalle = [e.detalle, p.motivo && !estado.moderador ? p.motivo : null].filter(Boolean);
  const botones: React.ReactNode[] = [];
  if (controles && estado.moderador) {
    if (estado.pausa)
      botones.push(
        <Boton
          key="reanudar"
          variante="tintado"
          tamano="compacto"
          cargando={ocupado}
          onClick={() => void hacer(() => pausarColegiadaAccion(false))}
        >
          Reanudar
        </Boton>,
      );
    else if (abierto && p.iniciar)
      botones.push(
        <Boton
          key="iniciar"
          variante="tintado"
          tamano="compacto"
          cargando={ocupado}
          onClick={() => setConfirmarInicio(true)}
        >
          Iniciar la junta
        </Boton>,
      );
    else if (abierto && p.cerrar)
      botones.push(
        <Boton
          key="cerrar"
          tamano="compacto"
          cargando={ocupado}
          onClick={() => setConfirmarCierre(true)}
        >
          Cerrar colegiada
        </Boton>,
      );
    else if (p.abrir)
      botones.push(
        <Boton
          key="abrir"
          variante="tintado"
          tamano="compacto"
          cargando={ocupado}
          onClick={() => void hacer(() => abrirCicloAccion(estado.proximo))}
        >
          Abrir la carga ahora
        </Boton>,
      );
    if (!estado.pausa && abierto && p.moverJunta)
      botones.push(
        <Boton
          key="mover"
          variante="gris"
          tamano="compacto"
          disabled={ocupado}
          onClick={() => setMover(true)}
        >
          Mover la junta
        </Boton>,
      );
  }

  return (
    <section className="qc-ciclo" aria-label="Ciclo de la colegiada" data-fase={e.fase}>
      <span className="qc-fase" data-fase={e.fase}>
        {e.fase === "en_sesion" ? <i className="qc-vivo" aria-hidden="true" /> : null}
        {e.pildora}
      </span>
      <div className="qc-tx">
        <b>{e.titulo}</b>
        {e.semana ? <small>Cubre {e.semana}</small> : null}
      </div>
      <BurbujaIcono
        titulo={e.pildora}
        texto={detalle.map((t) => (
          <span key={t} className="qc-burbuja-renglon">
            {t}
          </span>
        ))}
        datos={{ "data-burbuja-de": "ciclo" }}
        className="qc-info"
      >
        <Icono nombre="info" />
      </BurbujaIcono>
      {botones.length ? <div className="qc-controles">{botones}</div> : null}
      {error ? (
        <p className="qc-error" role="alert">
          {error}
        </p>
      ) : null}

      {c ? (
        <AlertaIniciarJunta
          abierto={confirmarInicio}
          alCerrar={() => setConfirmarInicio(false)}
          alIniciar={() => {
            setConfirmarInicio(false);
            void hacer(() => iniciarJuntaAccion(c.id, c.version));
          }}
        />
      ) : null}
      {c ? (
        <Alerta
          abierto={confirmarCierre}
          alCerrar={() => setConfirmarCierre(false)}
          icono="candado"
          titulo="¿Cerrar la colegiada?"
          mensaje={
            c.propuestas === 1
              ? "La cirugía propuesta queda autorizada. Después, los cambios se piden y quedan marcados «cambio posterior»."
              : `${c.propuestas === 0 ? "No hay cirugías propuestas" : `Las ${c.propuestas} cirugías propuestas quedan autorizadas`}. Después, los cambios se piden y quedan marcados «cambio posterior».`
          }
          acciones={[
            { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setConfirmarCierre(false) },
            {
              etiqueta: "Cerrar",
              alElegir: () => {
                setConfirmarCierre(false);
                void hacer(async () => {
                  const r = await cerrarColegiadaAccion(c.id, c.version);
                  if (r.ok) setCerrada({ autorizadas: r.autorizadas, enlace: r.enlace });
                  return r;
                });
              },
            },
          ]}
        />
      ) : null}
      <ResumenCierre
        abierto={!!cerrada}
        autorizadas={cerrada?.autorizadas ?? 0}
        enlace={cerrada?.enlace ?? null}
        alCerrar={() => setCerrada(null)}
        alAviso={(titulo, tono = "verde") => setAviso({ titulo, tono, n: Date.now() })}
      />
      {aviso ? (
        <Notificacion
          key={aviso.n}
          visible
          alCerrar={() => setAviso(null)}
          titulo={aviso.titulo}
          icono={aviso.tono === "verde" ? "exito" : "error"}
          tono={aviso.tono}
          duracion={3200}
        />
      ) : null}
      {c && mover ? (
        <MoverJunta
          estado={estado}
          alCerrar={() => setMover(false)}
          alGuardar={async (instante, alAbrir) => {
            let cerrar = false;
            await hacer(async () => {
              const r = await choque.guardar({
                envio: [c.id, instante],
                visto: alAbrir,
                lanzar: (visto, clave) =>
                  moverJuntaAccion(c.id, instante, c.version, { visto, clave }),
                textos: (d, visto) => textosAlMover(d, instante, visto, estado.zona, estado.hoy),
              });
              // «Dejar…»: se cierra y el encabezado enseña la de ahora. Con la X, lo elegido sigue en la hoja.
              cerrar = r.ok || r.dejo === true;
              return !r.ok && r.choque ? { ok: true } : r;
            });
            if (cerrar) setMover(false);
          }}
          ocupado={ocupado}
          error={error}
        />
      ) : null}
      {choque.tarjeta}
    </section>
  );
}

/**
 * «¿Iniciar la junta?»: les quita a todos los servicios el apartar y mover, así que siempre se
 * confirma (en pantalla grande, en Configuración y en la mesa del teléfono).
 */
export function AlertaIniciarJunta({
  abierto,
  alCerrar,
  alIniciar,
}: {
  abierto: boolean;
  alCerrar: () => void;
  alIniciar: () => void;
}) {
  return (
    <Alerta
      abierto={abierto}
      alCerrar={alCerrar}
      icono="atencion"
      tonoIcono="naranja"
      titulo="¿Iniciar la junta?"
      mensaje="Desde ese momento los servicios ya no apartan ni mueven: solo los moderadores."
      acciones={[
        { etiqueta: "Todavía no", estilo: "cancelar", alElegir: alCerrar },
        { etiqueta: "Sí, iniciar", alElegir: alIniciar },
      ]}
    />
  );
}

/** «Mover la junta»: adelantarla o retrasarla a otro día y hora (en la zona de la unidad). */
function MoverJunta({
  estado,
  alCerrar,
  alGuardar,
  ocupado,
  error,
}: {
  estado: EstadoColegiada;
  alCerrar: () => void;
  alGuardar: (instante: string, visto: Visto<{ junta_en: string }>) => Promise<void>;
  ocupado: boolean;
  error: string | null;
}) {
  const c = estado.vigente!;
  // La hora de cuando se abrió, aunque el encabezado se ponga al día mientras se elige.
  const [visto] = useState(() => congelar({ junta_en: c.juntaEn }));
  const actual = pared(c.juntaEn, estado.zona);
  const [fecha, setFecha] = useState(actual.fecha);
  const [hora, setHora] = useState(actual.hora);
  const limite = pared(c.limiteEn, estado.zona);
  // El límite se corre lo mismo que la junta.
  const duracion = Date.parse(c.limiteEn) - Date.parse(c.juntaEn);
  const nuevoLimite =
    fecha && hora
      ? pared(
          new Date(instanteEnZona(fecha, hora, estado.zona).getTime() + duracion).toISOString(),
          estado.zona,
        )
      : limite;
  return (
    <Modal
      abierto
      alCerrar={alCerrar}
      tamano="chico"
      titulo="Mover la junta"
      descripcion={`La junta está ${cuando(c.juntaEn, estado.zona, estado.hoy)}.`}
      acciones={
        <>
          <Boton
            ancho="completo"
            cargando={ocupado}
            disabled={!fecha || !hora}
            onClick={() =>
              void alGuardar(instanteEnZona(fecha, hora, estado.zona).toISOString(), visto)
            }
          >
            Mover
          </Boton>
          <Boton ancho="completo" variante="gris" onClick={alCerrar}>
            Cancelar
          </Boton>
        </>
      }
    >
      <div className="qc-mover">
        <label>
          Día
          <input
            type="date"
            className="qc-campo"
            value={fecha}
            min={estado.hoy}
            max={sumarDias(c.hasta, -1)}
            onChange={(ev) => setFecha(ev.target.value)}
          />
        </label>
        <label>
          Hora
          <input
            type="time"
            className="qc-campo"
            step={300}
            value={hora}
            onChange={(ev) => setHora(ev.target.value)}
          />
        </label>
        <p className="qc-nota">La hora límite para cerrar pasa a las {nuevoLimite.hora}.</p>
        {error ? (
          <p className="qc-error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

/**
 * El encabezado del ciclo por su cuenta (en `/colegiada`, el lugar reservado de Quirófano): se pone
 * al día solo. Con `controles`, los del moderador.
 */
export function CicloVivo({
  inicial,
  controles = true,
}: {
  inicial: EstadoColegiada;
  controles?: boolean;
}) {
  const { estado, recargar } = useEstadoColegiada(inicial);
  return <EncabezadoCiclo estado={estado} recargar={recargar} controles={controles} />;
}
