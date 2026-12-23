"use client";

import { useEffect, useState } from "react";
import {
  Aviso,
  Boton,
  EstadoVacio,
  Hoja,
  Icono,
  Insignia,
  Notificacion,
  clases,
  type Tono,
} from "@/componentes/ui";
import { ElegirFotoOPdf } from "@/componentes/fotos/ElegirFotoOPdf";
import { RecorteDocumento } from "@/componentes/fotos/RecorteDocumento";
import { useEsTelefono } from "@/componentes/quirofano";
import { CodigoYTexto } from "@/componentes/quirofano/CodigoYTexto";
import { PalabrasEnteras } from "@/componentes/quirofano/PalabrasEnteras";
import { PildoraIncapacidad } from "@/componentes/quirofano/Piezas";
import { RetirarSolicitud } from "@/componentes/quirofano/RetirarSolicitud";
import "@/componentes/quirofano/formulario/formulario.css";
import "@/componentes/quirofano/quirofano.css";
import type { ArchivoDeSolicitud, MiSolicitud } from "@/lib/datos/quirofano/solicitud-externa";
import { fechaCorta, fechaDiaMes, fechaLarga, mayuscula } from "@/lib/dominio/quirofano/dia";
import {
  agruparSolicitudes,
  estudiosPorRenovar,
  queNecesita,
  TITULO_GRUPO,
  type GrupoSolicitudes,
} from "@/lib/dominio/quirofano/mis-solicitudes";
import { nssCompleto } from "@/lib/dominio/nss";
import {
  ARCHIVOS_POR_PUNTO,
  ETIQUETA_ESTADO_SOLICITUD,
  ETIQUETA_RETIRADA,
  MENSAJE_ARCHIVOS,
  NOMBRE_RUTA,
  estadoVisible,
  sePuedeRetirar,
  textoEnCola,
  textoRetiro,
  type EstadoVisibleSolicitud,
} from "@/lib/dominio/quirofano/solicitud-externa";
import { TITULO_RECORTE, modoDeRecorteQuirofano } from "@/lib/dominio/quirofano/recorte-fotos";
import { ETIQUETA_TURNO } from "@/lib/dominio/quirofano/tipos";
import {
  NOMBRE_PUNTO,
  PUNTOS_PROTOCOLO,
  type PuntoProtocolo,
  type VigenciasMeses,
} from "@/lib/dominio/quirofano/vigencias";
import {
  abrirArchivoExterna,
  archivosDeSolicitudAccion,
  retirarSolicitudExterna,
} from "@/lib/servidor/quirofano/solicitud-externa";
import { archivoRecortado, esArchivoAdmitido, subirArchivoDePunto } from "./archivos";
import { RenovarEstudio } from "./RenovarEstudio";

const TONO: Record<EstadoVisibleSolicitud, Tono> = {
  en_cola: "acento",
  programada: "verde",
  suspendida: "naranja",
  realizada: "gris",
  cancelada: "gris",
  retirada: "gris",
};

const etiquetaEstado = (e: EstadoVisibleSolicitud) =>
  e === "retirada" ? ETIQUETA_RETIRADA : ETIQUETA_ESTADO_SOLICITUD[e];

/** «AAAA-MM-DD» del instante en la zona de la unidad. */
function diaEnZona(instante: string, zona: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: zona }).format(new Date(instante));
  } catch {
    return instante.slice(0, 10);
  }
}

function horaEnZona(instante: string, zona: string): string {
  try {
    return new Intl.DateTimeFormat("es-MX", {
      timeZone: zona,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(new Date(instante));
  } catch {
    return "";
  }
}

/** «En cola desde…», «Programada para el jueves 17 de diciembre, turno matutino, 08:30». */
function textoEstado(s: MiSolicitud, espera: number, zona: string): string {
  if (s.retiro) return textoRetiro(s.retiro, diaEnZona(s.retiro.en, zona));
  if (s.estado === "en_cola") return textoEnCola(s.enviadaEl, s.esperaDiasHabiles ?? 0, espera);
  if (s.estado === "programada") {
    if (!s.programada) return "Programada. La fecha la verás aquí en cuanto quede en el tablero.";
    const turno =
      s.programada.turno && s.programada.turno in ETIQUETA_TURNO
        ? `, turno ${ETIQUETA_TURNO[s.programada.turno as keyof typeof ETIQUETA_TURNO].toLowerCase()}`
        : "";
    const hora = s.programada.inicio ? `, ${horaEnZona(s.programada.inicio, zona)}` : "";
    return `Programada para el ${fechaLarga(s.programada.fecha)}${turno}${hora}`;
  }
  if (s.estado === "suspendida")
    return s.suspension
      ? `Suspendida: ${s.suspension.causa}${s.suspension.queFalta ? `. Falta: ${s.suspension.queFalta}` : ""}. La jefatura la reprograma sin volver a capturar.`
      : "Suspendida. La jefatura la reprograma sin volver a capturar.";
  if (s.estado === "realizada") return "Ya se operó.";
  return s.suspension ? `Cancelada: ${s.suspension.causa}.` : "Cancelada.";
}

/**
 * «Mis solicitudes» (maqueta `quirofano-servicio.html`): los pacientes que mandó quien mira, con
 * su estado (en cola con su espera, programada con día y turno, suspendida, retirada…). Al tocar uno
 * se ven sus archivos del protocolo y se pueden subir los que faltaron; si un estudio venció, se pone
 * la fecha del nuevo (1264); mientras no tenga fecha, se retira con su motivo (QX).
 */
export function MisSolicitudes({
  solicitudes,
  hoy,
  espera,
  prolongada,
  vigencias,
  zona,
}: {
  solicitudes: MiSolicitud[];
  hoy: string;
  espera: number;
  prolongada: number;
  vigencias: VigenciasMeses;
  zona: string;
}) {
  const telefono = useEsTelefono();
  // Por id: al guardar algo, el detalle abierto se queda con lo recién leído.
  const [abiertaId, setAbiertaId] = useState<string | null>(null);
  const abierta = solicitudes.find((s) => s.solicitudId === abiertaId) ?? null;
  const setAbierta = (s: MiSolicitud | null) => setAbiertaId(s?.solicitudId ?? null);
  const [retirada, setRetirada] = useState<string | null>(null);
  if (!solicitudes.length)
    return (
      <EstadoVacio
        icono="bandeja"
        titulo="Aún no mandas pacientes"
        descripcion="Usa «Solicitar cirugía» para mandar a un paciente de la consulta a la cola."
      />
    );
  return (
    <div className="qx flex flex-col gap-4 pb-10">
      {telefono ? (
        <GruposTelefono
          grupos={agruparSolicitudes(solicitudes, hoy, vigencias)}
          hoy={hoy}
          espera={espera}
          prolongada={prolongada}
          zona={zona}
          alAbrir={setAbierta}
        />
      ) : (
        <ul
          role="list"
          className="esquina-continua flex list-none flex-col overflow-hidden rounded-grupo bg-superficie pl-0 max-[760px]:hidden"
          data-mis-solicitudes=""
        >
          {solicitudes.map((s) => (
            <li
              key={s.solicitudId}
              className="relative after:absolute after:right-0 after:bottom-0 after:left-4 after:h-(--grosor-linea) after:bg-separador after:content-[''] last:after:hidden"
            >
              <button
                type="button"
                onClick={() => setAbierta(s)}
                className="flex w-full items-start gap-3 px-4 py-3 text-left active:bg-resaltado [@media(hover:hover)]:hover:bg-superficie-presionada/60"
                data-solicitud={s.solicitudId}
                data-estado={estadoVisible(s)}
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex flex-wrap items-center gap-2">
                    <b className="text-cuerpo text-texto">{s.paciente}</b>
                    <span className="text-pie text-texto-secundario">{s.edad} años</span>
                    {s.incapacidad ? (
                      <PildoraIncapacidad
                        incapacidad={s.incapacidad}
                        hoy={hoy}
                        umbral={prolongada}
                      />
                    ) : null}
                    {s.archivos ? (
                      <span className="inline-flex items-center gap-0.5 text-pie text-texto-secundario">
                        <Icono nombre="clip" tamano={13} />
                        <span className="sr-only">Archivos:</span>
                        {s.archivos}
                      </span>
                    ) : null}
                  </span>
                  <span
                    className="text-pie break-words text-texto-secundario"
                    data-procedimiento=""
                  >
                    <CodigoYTexto codigo={s.procedimientoCie9} texto={s.procedimiento} />
                  </span>
                  <span className="text-pie text-texto" data-estado-texto="">
                    {textoEstado(s, espera, zona)}
                  </span>
                  {estudiosPorRenovar(s, hoy, vigencias).map((x) => (
                    <span
                      key={x.punto}
                      className="text-pie font-semibold text-rojo-texto"
                      data-necesita=""
                    >
                      {x.texto}
                    </span>
                  ))}
                </span>
                <Insignia tono={TONO[estadoVisible(s)]} className="mt-0.5 shrink-0">
                  {etiquetaEstado(estadoVisible(s))}
                </Insignia>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="px-4 text-pie text-texto-secundario">
        Las fechas las da la jefatura. Aquí ves cada paciente en cola, programado con su fecha o
        suspendido. Mientras no tenga fecha, puedes retirarlo.
      </p>
      <Hoja
        abierto={abierta !== null}
        alCerrar={() => setAbierta(null)}
        titulo={abierta?.paciente ?? ""}
        tituloLargo
        descripcion={abierta ? `NSS ${nssCompleto(abierta.nss)} · ${abierta.agregado}` : undefined}
        tamano="mediano"
      >
        {abierta ? (
          <DetalleSolicitud
            key={abierta.solicitudId}
            s={abierta}
            necesita={queNecesita(abierta, hoy, vigencias)}
            hoy={hoy}
            vigencias={vigencias}
            espera={espera}
            zona={zona}
            alRetirar={() => {
              setRetirada(abierta.paciente);
              setAbierta(null);
            }}
          />
        ) : null}
      </Hoja>
      <Notificacion
        visible={retirada !== null}
        alCerrar={() => setRetirada(null)}
        titulo={`${retirada ?? ""} · retirada`}
        mensaje="Ya no está en la cola de la jefatura."
        icono="exito"
        tono="verde"
      />
    </div>
  );
}

/** «Mié 23 dic · 08:00», «12 de 20 días hábiles», «Suspendida · faltó material». */
function estadoCorto(s: MiSolicitud, espera: number, zona: string): string {
  if (s.retiro) return textoRetiro(s.retiro, diaEnZona(s.retiro.en, zona));
  if (s.estado === "en_cola") return `${s.esperaDiasHabiles ?? 0} de ${espera} días hábiles`;
  if (s.estado === "programada") {
    if (!s.programada) return "Programada";
    return [
      mayuscula(fechaCorta(s.programada.fecha)),
      s.programada.inicio ? horaEnZona(s.programada.inicio, zona) : null,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  return [etiquetaEstado(s.estado), s.suspension?.causa].filter(Boolean).join(" · ");
}

/**
 * Teléfono (maqueta de celular, 23-dic): en grupos, primero lo que necesita algo del médico, y el
 * estado en pocas palabras. Lo demás (diagnóstico, archivos, retirar) sigue en el detalle.
 */
function GruposTelefono({
  grupos,
  hoy,
  espera,
  prolongada,
  zona,
  alAbrir,
}: {
  grupos: GrupoSolicitudes<MiSolicitud>[];
  hoy: string;
  espera: number;
  prolongada: number;
  zona: string;
  alAbrir: (s: MiSolicitud) => void;
}) {
  return (
    <div className="flex flex-col gap-5" data-mis-solicitudes="">
      {grupos.map((g) => (
        <section key={g.clave} aria-label={TITULO_GRUPO[g.clave]} data-grupo={g.clave}>
          <h2 className="px-4 pb-1.5 text-pie font-semibold text-texto-secundario">
            {TITULO_GRUPO[g.clave]}
          </h2>
          <ul
            role="list"
            className="esquina-continua flex list-none flex-col divide-y divide-separador overflow-hidden rounded-grupo bg-superficie pl-0"
          >
            {g.solicitudes.map(({ s, necesita }) => (
              <li key={s.solicitudId}>
                <button
                  type="button"
                  onClick={() => alAbrir(s)}
                  className="flex min-h-11 w-full items-center gap-3 px-4 py-3 text-left active:bg-resaltado"
                  data-solicitud={s.solicitudId}
                  data-estado={estadoVisible(s)}
                >
                  <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <b className="min-w-0 text-cuerpo break-words text-texto">
                        <PalabrasEnteras texto={s.paciente} />
                      </b>
                      {s.incapacidad ? (
                        <PildoraIncapacidad
                          incapacidad={s.incapacidad}
                          hoy={hoy}
                          umbral={prolongada}
                        />
                      ) : null}
                    </span>
                    <span
                      className="text-subencabezado break-words text-texto"
                      data-procedimiento=""
                    >
                      <CodigoYTexto codigo={s.procedimientoCie9} texto={s.procedimiento} />
                    </span>
                    {necesita.map((t) => (
                      <span
                        key={t}
                        className="rounded-lg bg-rojo-suave px-2.5 py-1 text-pie font-semibold text-rojo-texto"
                        data-necesita=""
                      >
                        {t}
                      </span>
                    ))}
                    <span
                      className={clases(
                        "rounded-lg px-2.5 py-1 text-pie font-semibold",
                        s.estado === "programada" && !s.retiro
                          ? "bg-verde-suave text-verde-texto"
                          : s.estado === "suspendida" && !s.retiro
                            ? "bg-naranja-suave text-naranja-texto"
                            : "bg-relleno text-texto-secundario",
                      )}
                      data-estado-texto=""
                    >
                      {estadoCorto(s, espera, zona)}
                    </span>
                  </span>
                  <Icono
                    nombre="chevron-derecha"
                    tamano={14}
                    className="shrink-0 text-texto-terciario"
                  />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function DetalleSolicitud({
  s,
  necesita,
  hoy,
  vigencias,
  espera,
  zona,
  alRetirar,
}: {
  s: MiSolicitud;
  /** Lo que el médico tiene que resolver: arriba de todo. */
  necesita: string[];
  hoy: string;
  vigencias: VigenciasMeses;
  espera: number;
  zona: string;
  alRetirar: () => void;
}) {
  const [archivos, setArchivos] = useState<ArchivoDeSolicitud[] | null>(null);
  const [retirando, setRetirando] = useState(false);
  const [guardado, setGuardado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState<PuntoProtocolo | null>(null);
  const [recarga, setRecarga] = useState(0);
  // Foto recién elegida, en el paso de recorte (el mismo de Piso); el PDF se sube tal cual.
  const [recortar, setRecortar] = useState<{ punto: PuntoProtocolo; original: File } | null>(null);

  useEffect(() => {
    let vigente = true;
    archivosDeSolicitudAccion(s.solicitudId).then((r) => {
      if (!vigente) return;
      if (r.ok) setArchivos(r.valor);
      else setError(r.error);
    });
    return () => {
      vigente = false;
    };
  }, [s.solicitudId, recarga]);

  async function ver(id: string) {
    const r = await abrirArchivoExterna(id);
    if (r.ok) window.open(r.valor.url, "_blank", "noopener,noreferrer");
    else setError(r.error);
  }

  async function subir(punto: PuntoProtocolo, f: File) {
    if (!esArchivoAdmitido(f)) {
      setError("Sube un PDF o una imagen.");
      return;
    }
    setError(null);
    setSubiendo(punto);
    const e = await subirArchivoDePunto(s.solicitudId, punto, f);
    setSubiendo(null);
    if (e) setError(e);
    setRecarga((n) => n + 1);
  }

  // Como en Piso: la foto pasa por el recorte; el PDF, directo.
  function elegir(punto: PuntoProtocolo, f: File) {
    if (f.type.startsWith("image/")) setRecortar({ punto, original: f });
    else void subir(punto, f);
  }

  const deEstePunto = (k: PuntoProtocolo) =>
    (archivos ?? []).filter((a) => a.punto === k && !a.anulado);

  return (
    <div className="flex flex-col gap-5 pb-4" data-detalle-solicitud="">
      {necesita.length ? (
        <Aviso tono="error" titulo="Necesita algo de ti">
          {necesita.map((t) => (
            <span key={t} className="block">
              {t}
            </span>
          ))}
        </Aviso>
      ) : null}
      {guardado ? (
        <Aviso tono="exito" anunciar="cortes">
          {guardado}
        </Aviso>
      ) : null}
      {s.protocolo
        ? estudiosPorRenovar(s, hoy, vigencias).map(({ punto }) => (
            <RenovarEstudio
              key={punto}
              cirugiaId={s.cirugiaId}
              punto={punto}
              anterior={s.protocolo![punto]}
              hoy={hoy}
              vigencias={vigencias}
              cabenArchivos={
                archivos !== null &&
                subiendo === null &&
                deEstePunto(punto).length < ARCHIVOS_POR_PUNTO
              }
              alAdjuntar={(f) => elegir(punto, f)}
              alGuardar={setGuardado}
            />
          ))
        : null}
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-subencabezado">
        <dt className="text-texto-secundario">Estado</dt>
        <dd className="text-texto">{textoEstado(s, espera, zona)}</dd>
        <dt className="text-texto-secundario">Diagnóstico</dt>
        <dd className="text-texto" data-diagnostico="">
          <CodigoYTexto codigo={s.diagnosticoCie10} texto={s.diagnostico} />
        </dd>
        <dt className="text-texto-secundario">Operación</dt>
        <dd className="text-texto" data-procedimiento="">
          <CodigoYTexto codigo={s.procedimientoCie9} texto={s.procedimiento} />
        </dd>
        <dt className="text-texto-secundario">Prioridad</dt>
        <dd className="text-texto">{s.prioritaria ? "Prioritario" : "Puede esperar"}</dd>
        <dt className="text-texto-secundario">Ruta</dt>
        <dd className="text-texto">{NOMBRE_RUTA[s.ruta]}</dd>
        <dt className="text-texto-secundario">La mandaste</dt>
        <dd className="text-texto">el {fechaDiaMes(s.enviadaEl)}</dd>
      </dl>

      <section className="flex flex-col gap-2" aria-label="Archivos del protocolo">
        <h3 className="text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase">
          Archivos del protocolo
        </h3>
        {archivos === null && !error ? (
          <p className="text-pie text-texto-secundario">Cargando…</p>
        ) : null}
        {archivos !== null
          ? PUNTOS_PROTOCOLO.map((k) => {
              const delPunto = deEstePunto(k);
              return (
                <div
                  key={k}
                  className="flex flex-wrap items-center gap-2 rounded-xl bg-relleno/60 px-3 py-2"
                  data-archivos-punto={k}
                >
                  {/* Con ancho mínimo: si el nombre y los botones no caben juntos, los botones bajan
                      al siguiente renglón en vez de encimarse sobre el nombre. */}
                  <span className="min-w-40 flex-1 text-subencabezado text-texto">
                    {NOMBRE_PUNTO[k]}
                  </span>
                  {delPunto.map((a, i) => (
                    <button
                      key={a.archivoId}
                      type="button"
                      onClick={() => ver(a.archivoId)}
                      className="relative inline-flex min-h-[32px] items-center gap-1 rounded-full bg-superficie px-2.5 max-md:min-h-11 max-md:px-3.5 text-pie font-semibold text-acento"
                    >
                      <Icono nombre="documento" tamano={14} />
                      Ver {delPunto.length > 1 ? i + 1 : ""}
                    </button>
                  ))}
                  {delPunto.length < ARCHIVOS_POR_PUNTO &&
                  (s.estado === "en_cola" ||
                    s.estado === "programada" ||
                    s.estado === "suspendida") ? (
                    subiendo === k ? (
                      <span
                        className="inline-flex min-h-[32px] items-center px-2.5 text-pie text-texto-secundario"
                        aria-live="polite"
                      >
                        Subiendo…
                      </span>
                    ) : (
                      <ElegirFotoOPdf
                        etiqueta={`Subir ${NOMBRE_PUNTO[k].toLowerCase()}`}
                        deshabilitado={subiendo !== null}
                        data-subir-despues={k}
                        alElegir={([f]) => elegir(k, f)}
                      />
                    )
                  ) : null}
                </div>
              );
            })
          : null}
        <p className="text-pie text-texto-secundario">{MENSAJE_ARCHIVOS}</p>
        <RecorteDocumento
          foto={recortar?.original ?? null}
          titulo={recortar ? TITULO_RECORTE[recortar.punto] : undefined}
          modoInicial={recortar ? modoDeRecorteQuirofano(recortar.punto) : undefined}
          ladoSalida={2000}
          alUsar={(recortada) => {
            setRecortar(null);
            if (recortar)
              void subir(recortar.punto, archivoRecortado(recortada, recortar.original.name));
          }}
          alCancelar={() => setRecortar(null)}
        />
        {error ? (
          <Aviso tono="error" anunciar="urgente">
            {error}
          </Aviso>
        ) : null}
      </section>

      {sePuedeRetirar(s) ? (
        retirando ? (
          <RetirarSolicitud
            paciente={s.paciente}
            quien="medico"
            alCancelar={() => setRetirando(false)}
            alRetirar={async (motivo) => {
              const r = await retirarSolicitudExterna(s.cirugiaId, motivo);
              if (!r.ok) return r.error;
              alRetirar();
              return null;
            }}
          />
        ) : (
          <Boton
            variante="peligro-tintado"
            ancho="completo"
            forma="redondeada"
            onClick={() => setRetirando(true)}
            data-retirar-solicitud=""
          >
            Retirar solicitud
          </Boton>
        )
      ) : null}
    </div>
  );
}
