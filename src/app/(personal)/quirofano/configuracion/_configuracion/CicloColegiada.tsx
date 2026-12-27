"use client";

import { useRef, useState } from "react";
import { Interruptor } from "@/componentes/ui";
import { EncabezadoCiclo, useEstadoColegiada } from "@/componentes/quirofano/EncabezadoCiclo";
import { useChoque } from "@/componentes/quirofano/useChoque";
import { congelar } from "@/lib/dominio/guardado";
import {
  textosAlQuitarJunta,
  textosDeJunta,
  vistaDeJunta,
  vistoDeJunta,
} from "@/lib/dominio/quirofano/choque-junta";
import {
  DIAS_JUNTA,
  HORAS_JUNTA,
  HORAS_LIMITE,
  mismoRango,
  nombreDiaIso,
  RANGOS_JUNTA,
  rangoAlMover,
  sieteQueSiguen,
  textoApertura,
  textoDias,
  textoRango,
  textoSiete,
  validarJunta,
  type EstadoColegiada,
  type Junta,
} from "@/lib/dominio/quirofano/ciclo";
import {
  abrirCicloAccion,
  guardarJuntaAccion,
  pausarColegiadaAccion,
  quitarJuntaAccion,
  type CambiosJunta,
} from "@/lib/servidor/quirofano/colegiada";
import { SIN_SABER_SI_SE_GUARDO } from "@/lib/dominio/quirofano/sin-respuesta";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { Pie, Titulo, Valor } from "./Piezas";
import { useAviso } from "./estado";
// También la usa /colegiada (el moderador sin jefatura edita ahí sus juntas): lleva su hoja.
import "./configuracion.css";

/** Aperturas que ofrece la lista (maqueta: «Lunes 08:00», «Martes 08:00», «Al cerrar la anterior»). */
const APERTURAS = [
  { clave: "1-08:00", apertura: "dia", dia: 1, hora: "08:00" },
  { clave: "2-08:00", apertura: "dia", dia: 2, hora: "08:00" },
  { clave: "al_cerrar", apertura: "al_cerrar", dia: null, hora: null },
] as const;

const sinRespuesta = (): Awaited<ReturnType<typeof guardarJuntaAccion>> => ({
  ok: false,
  error: SIN_SABER_SI_SE_GUARDO,
  codigo: null,
});

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * Configuración › Colegiada (maqueta `vConfig`, lista de ajustes): arriba el encabezado del ciclo
 * con los controles manuales; luego las juntas de la semana (día, hora y días que reparte), la carga
 * y el cierre (apertura y hora límite) y el control manual (abrir antes y pausa). Cada cambio se
 * guarda al elegirlo. Quien no modera lo ve en solo lectura.
 *
 * `plegable` (en /colegiada, decisión del jefe: el moderador que no es jefe también edita los días y
 * horas de la junta): el encabezado a la vista y los ajustes detrás de «Días y horas de la junta».
 */
export function CicloColegiada({
  inicial,
  plegable = false,
  enVivo = false,
}: {
  inicial: EstadoColegiada;
  /** La página ya se pide sola cuando otra persona cambia algo (`EnVivoConfiguracion`). */
  enVivo?: boolean;
  plegable?: boolean;
}) {
  const { estado, recargar } = useEstadoColegiada(inicial, !enVivo);
  const [abiertos, setAbiertos] = useState(!plegable);
  const { avisar, aviso } = useAviso();
  const [guardando, setGuardando] = useState<string | null>(null);
  // La junta a la que se le acaba de cambiar el día: se ofrece repartir los siete que la siguen.
  const [ofrece, setOfrece] = useState<string | null>(null);
  const puede = estado.permisos.configurar;
  const varias = estado.juntas.length > 1;
  const choque = useChoque(estado.zona);
  const nombreDe = (j: Junta) =>
    varias ? `Junta ${estado.juntas.findIndex((x) => x.id === j.id) + 1}` : "La junta";
  // Una lista desplegada sigue enseñando lo de cuando se abrió, aunque la pantalla se ponga al día.
  const alAbrir = useRef<Junta | null>(null);

  async function guardar(j: Junta | null, cambios: CambiosJunta, llave: string) {
    const vista = j && alAbrir.current?.id === j.id ? alAbrir.current : j;
    alAbrir.current = null;
    if (j) {
      const nueva = {
        ...j,
        ...cambios,
        rango: cambios.rango ?? rangoAlMover(j, cambios.dia ?? j.dia),
      };
      const error = validarJunta(
        nueva,
        estado.juntas.filter((x) => x.id !== j.id),
      );
      if (error) return avisar({ titulo: "No se guardó", mensaje: error, tono: "naranja" });
    }
    setGuardando(llave);
    const r = await choque.guardar({
      envio: [j?.id ?? null, cambios],
      visto: vista ? vistoDeJunta(vista, cambios) : congelar({}),
      lanzar: (visto, clave) =>
        guardarJuntaAccion(j?.id ?? null, cambios, j?.version ?? null, {
          visto: j ? visto : undefined,
          clave,
        }).catch(siFallaLaAccion(sinRespuesta)),
      textos: (c, visto) =>
        textosDeJunta(c, { ...j!, ...cambios }, visto, j ? nombreDe(j) : "La junta"),
    });
    // Sigue ocupado hasta tener la versión nueva: otro cambio con la vieja chocaría.
    await recargar();
    setGuardando(null);
    // Se dejó lo de la otra persona: ya se enseña.
    if (!r.ok && r.choque) return;
    if (!r.ok) return avisar({ titulo: "No se guardó", mensaje: r.error, tono: "naranja" });
    if (j) setOfrece(cambios.dia ? j.id : null);
    avisar({
      titulo: j ? "Guardado" : "Se agregó otra junta",
      mensaje: j ? undefined : "Ajusta su día, hora y días que reparte.",
    });
  }

  async function quitar(j: Junta) {
    setGuardando(`quitar-${j.id}`);
    const r = await choque.guardar({
      envio: [j.id, "quitar"],
      visto: congelar({ junta: vistaDeJunta(j) }),
      lanzar: (visto, clave) =>
        quitarJuntaAccion(j.id, j.version, { visto, clave }).catch(siFallaLaAccion(sinRespuesta)),
      textos: (c, visto) => textosAlQuitarJunta(c, visto, nombreDe(j)),
    });
    // Sigue ocupado hasta tener la versión nueva: otro cambio con la vieja chocaría.
    await recargar();
    setGuardando(null);
    if (!r.ok && r.choque) return;
    if (!r.ok) return avisar({ titulo: "No se quitó", mensaje: r.error, tono: "naranja" });
    avisar({ titulo: "Junta quitada" });
  }

  async function pausar(pausa: boolean) {
    setGuardando("pausa");
    const r = await pausarColegiadaAccion(pausa);
    // Sigue ocupado hasta tener la versión nueva: otro cambio con la vieja chocaría.
    await recargar();
    setGuardando(null);
    if (!r.ok) return avisar({ titulo: "No se pudo", mensaje: r.error, tono: "naranja" });
    avisar({
      titulo: pausa ? "Colegiada en pausa" : "Colegiada reanudada",
      mensaje: pausa ? "Las semanas en pausa no abren ciclo." : undefined,
      tono: pausa ? "naranja" : "verde",
    });
  }

  async function abrirAntes() {
    setGuardando("abrir");
    const r = await abrirCicloAccion(estado.proximo);
    // Sigue ocupado hasta tener la versión nueva: otro cambio con la vieja chocaría.
    await recargar();
    setGuardando(null);
    if (!r.ok) return avisar({ titulo: "No se abrió", mensaje: r.error, tono: "naranja" });
    avisar({ titulo: "Se abrió la carga preliminar" });
  }

  const proximo = estado.proximo;

  return (
    <div className="qc-config">
      {aviso}
      {choque.tarjeta}
      <EncabezadoCiclo estado={estado} recargar={recargar} />
      {plegable ? (
        <div className="cq-grupo qc-plegable">
          <button
            type="button"
            className="cq-fila qc-tocable"
            aria-expanded={abiertos}
            aria-controls="qc-ajustes"
            onClick={() => setAbiertos((v) => !v)}
          >
            <span className="cq-k">
              Días y horas de la junta
              <small>Juntas, carga, cierre y pausa</small>
            </span>
            <span className="qc-chevron" aria-hidden="true" data-abierto={abiertos || undefined} />
          </button>
        </div>
      ) : null}
      {abiertos ? (
        <div id="qc-ajustes" className="qc-ajustes">
          {!puede ? (
            <div className="cq-aviso" data-tono="info" role="note">
              <span>
                <b>La configuración de la colegiada es del moderador.</b>
                La ves como consulta.
              </span>
            </div>
          ) : null}

          <Titulo>Juntas de la semana</Titulo>
          {estado.juntas.map((j, i) => {
            const nombre = varias ? `Junta ${i + 1}` : "La junta";
            const siete = { clave: "siete", dias: sieteQueSiguen(j.dia), texto: textoSiete(j.dia) };
            const rangos = [...RANGOS_JUNTA, siete];
            const rangoSuyo = rangos.find((r) => mismoRango(r.dias, j.rango));
            const conSiete = rangoSuyo?.clave === "siete";
            const claveApertura =
              j.apertura === "al_cerrar" ? "al_cerrar" : `${j.aperturaDia}-${j.aperturaHora}`;
            const aperturaPropia = !APERTURAS.some((a) => a.clave === claveApertura);
            const ocupado = guardando !== null;
            return (
              <div
                key={j.id}
                className="qc-junta"
                data-junta={i + 1}
                onPointerDownCapture={() => {
                  alAbrir.current = j;
                }}
                onBlurCapture={() => {
                  alAbrir.current = null;
                }}
              >
                <div className="cq-grupo" role="group" aria-label={nombre}>
                  {varias ? (
                    <div className="cq-fila">
                      <span className="cq-k qc-nombre">
                        <b>{nombre}</b>
                      </span>
                      {puede ? (
                        <button
                          type="button"
                          className="qc-quitar"
                          disabled={ocupado}
                          onClick={() => void quitar(j)}
                        >
                          Quitar
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                  <label className="cq-fila">
                    <span className="cq-k">
                      Día de la junta
                      <small>De lunes a viernes</small>
                    </span>
                    <Valor texto={mayuscula(nombreDiaIso(j.dia))}>
                      <select
                        className="cq-campo qc-selector"
                        value={j.dia}
                        disabled={!puede || ocupado}
                        onChange={(e) =>
                          void guardar(j, { dia: Number(e.target.value) }, `dia-${j.id}`)
                        }
                      >
                        {DIAS_JUNTA.map((d) => (
                          <option key={d} value={d}>
                            {mayuscula(nombreDiaIso(d))}
                          </option>
                        ))}
                      </select>
                    </Valor>
                  </label>
                  <label className="cq-fila">
                    <span className="cq-k">
                      Hora de la junta
                      <small>A esta hora empieza «En sesión» y se corta la carga</small>
                    </span>
                    <Valor texto={j.hora}>
                      <select
                        className="cq-campo qc-selector"
                        value={j.hora}
                        disabled={!puede || ocupado}
                        onChange={(e) => void guardar(j, { hora: e.target.value }, `hora-${j.id}`)}
                      >
                        {[...new Set([...HORAS_JUNTA, j.hora])].sort().map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </Valor>
                  </label>
                  {puede && !varias && !conSiete && ofrece === j.id ? (
                    <div
                      className="cq-fila qc-ofrece"
                      role="group"
                      aria-label="Cambiar lo que reparte"
                    >
                      <span className="cq-k">
                        ¿Que reparta {siete.texto.toLowerCase()}?
                        <small>Los siete días que siguen a la junta</small>
                      </span>
                      <span className="qc-ofrece-b">
                        <button type="button" disabled={ocupado} onClick={() => setOfrece(null)}>
                          Dejar igual
                        </button>
                        <button
                          type="button"
                          data-si=""
                          disabled={ocupado}
                          onClick={() => void guardar(j, { rango: siete.dias }, `rango-${j.id}`)}
                        >
                          Sí, cambiar
                        </button>
                      </span>
                    </div>
                  ) : null}
                  <label className="cq-fila">
                    <span className="cq-k">
                      Días que reparte
                      <small className="max-[760px]:hidden">{textoRango(j.rango)}</small>
                    </span>
                    <Valor texto={conSiete ? siete.texto : textoRango(j.rango)}>
                      <select
                        className="cq-campo qc-selector"
                        aria-label="Días que reparte"
                        value={rangoSuyo?.clave ?? "propio"}
                        disabled={!puede || ocupado}
                        onChange={(e) => {
                          const r = rangos.find((x) => x.clave === e.target.value);
                          if (r) void guardar(j, { rango: r.dias }, `rango-${j.id}`);
                        }}
                      >
                        {rangoSuyo ? null : <option value="propio">{textoRango(j.rango)}</option>}
                        {rangos.map((r) => (
                          <option key={r.clave} value={r.clave}>
                            {r.texto}
                          </option>
                        ))}
                      </select>
                    </Valor>
                  </label>
                </div>
                <Titulo>{varias ? `Carga y cierre · junta ${i + 1}` : "Carga y cierre"}</Titulo>
                <div
                  className="cq-grupo"
                  role="group"
                  aria-label={`Carga y cierre de ${nombre.toLowerCase()}`}
                >
                  <label className="cq-fila">
                    <span className="cq-k">Apertura de la carga preliminar</span>
                    <Valor texto={mayuscula(textoApertura(j))}>
                      <select
                        className="cq-campo qc-selector"
                        value={claveApertura}
                        disabled={!puede || ocupado}
                        onChange={(e) => {
                          const a = APERTURAS.find((x) => x.clave === e.target.value);
                          if (!a) return;
                          void guardar(
                            j,
                            a.apertura === "al_cerrar"
                              ? { apertura: "al_cerrar" }
                              : { apertura: "dia", aperturaDia: a.dia, aperturaHora: a.hora },
                            `apertura-${j.id}`,
                          );
                        }}
                      >
                        {aperturaPropia ? (
                          <option value={claveApertura}>{textoApertura(j)}</option>
                        ) : null}
                        {APERTURAS.map((a) => (
                          <option key={a.clave} value={a.clave}>
                            {a.apertura === "al_cerrar"
                              ? "Al cerrar la junta anterior"
                              : `${mayuscula(nombreDiaIso(a.dia))} ${a.hora}`}
                          </option>
                        ))}
                      </select>
                    </Valor>
                  </label>
                  <label className="cq-fila">
                    <span className="cq-k">
                      Hora límite para cerrar
                      <small>
                        Si a esta hora no se ha cerrado, la carga se congela y se avisa a los
                        moderadores; nada se autoriza solo
                      </small>
                    </span>
                    <Valor texto={j.limiteHora}>
                      <select
                        className="cq-campo qc-selector"
                        value={j.limiteHora}
                        disabled={!puede || ocupado}
                        onChange={(e) =>
                          void guardar(j, { limiteHora: e.target.value }, `limite-${j.id}`)
                        }
                      >
                        {[...new Set([...HORAS_LIMITE, j.limiteHora])].sort().map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </Valor>
                  </label>
                </div>
              </div>
            );
          })}
          {puede && estado.juntas.reduce((n, j) => n + j.rango.length, 0) < 7 ? (
            <div className="cq-grupo">
              <button
                type="button"
                className="qc-agregar"
                disabled={guardando !== null}
                onClick={() => void guardar(null, {}, "nueva")}
              >
                Agregar otra junta
              </button>
            </div>
          ) : null}
          <Pie>
            Lo normal es una junta por semana, antes de los días que reparte. Al cambiar los días,
            lo ya abierto o cerrado no se mueve. El ciclo es automático: abre, empieza y congela
            solo; solo el cierre lo hace el moderador.
          </Pie>

          <Titulo>Control manual</Titulo>
          <div className="cq-grupo">
            {puede && proximo && !estado.pausa ? (
              <button
                type="button"
                className="cq-fila qc-tocable"
                disabled={guardando !== null}
                onClick={() => void abrirAntes()}
              >
                <span className="cq-k">
                  Abrir la carga antes
                  <small>Abre ya la carga de {textoDias(proximo.desde, proximo.hasta)}</small>
                </span>
              </button>
            ) : null}
            <div className="cq-fila">
              <Interruptor
                etiqueta="Pausar por tiempo indefinido"
                descripcion="Las semanas en pausa no abren ciclo; las salas colegiadas quedan sin autorizar hasta reanudar"
                checked={Boolean(estado.pausa)}
                disabled={!puede || guardando !== null}
                onChange={(e) => void pausar(e.target.checked)}
                className="qc-interruptor"
              />
            </div>
          </div>
          <Pie>Adelantar, retrasar o iniciar la junta se hace desde el encabezado del ciclo.</Pie>
        </div>
      ) : null}
    </div>
  );
}
