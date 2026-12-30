"use client";

import { useState, type ReactNode } from "react";
import { Boton, EstadoVacio, Hoja, Icono, clases } from "@/componentes/ui";
import { ImprimirComprobante } from "@/componentes/quirofano/ImprimirComprobante";
import { CodigoYTexto } from "@/componentes/quirofano/CodigoYTexto";
import { PalabrasEnteras } from "@/componentes/quirofano/PalabrasEnteras";
import { PildoraIncapacidad } from "@/componentes/quirofano/Piezas";
import { TelefonosContacto } from "@/componentes/quirofano/TelefonosContacto";
import { RetirarSolicitud } from "@/componentes/quirofano/RetirarSolicitud";
import "@/componentes/quirofano/formulario/formulario.css";
import "@/componentes/quirofano/quirofano.css";
import {
  ETIQUETA_ESTADO,
  esActiva,
  textoInternado,
  type SolicitudServicio,
  type TramoConcentrado,
} from "@/lib/dominio/quirofano/concentrado";
import { fechaCorta, fechaDiaMes, fechaLarga, mayuscula } from "@/lib/dominio/quirofano/dia";
import {
  agruparSolicitudes,
  TITULO_GRUPO,
  type GrupoSolicitudes,
} from "@/lib/dominio/quirofano/mis-solicitudes";
import { nssCompleto } from "@/lib/dominio/nss";
import { NOMBRE_RUTA, textoEnCola } from "@/lib/dominio/quirofano/solicitud-externa";
import { ETIQUETA_TURNO } from "@/lib/dominio/quirofano/tipos";
import type { VigenciasMeses } from "@/lib/dominio/quirofano/vigencias";
import { retirarSolicitudExterna } from "@/lib/servidor/quirofano/solicitud-externa";
import { Archivos, Concentrado, type VistaMias } from "../_solicitudes/Concentrado";
import { BarraGuardar, PanelEstudios, useEstudios } from "./Estudios";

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

/** «Retirada el 3 de diciembre por la jefatura · Se resolvió sin cirugía»; null si no se retiró. */
function textoRetiro(s: SolicitudServicio): string | null {
  const porJefatura = s.cerradaPor === "jefatura";
  if (s.estado !== "retirada" && !porJefatura) return null;
  return [
    `Retirada${s.cerradaEl ? ` el ${fechaDiaMes(s.cerradaEl)}` : ""}${porJefatura ? " por la jefatura" : ""}`,
    s.motivo,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** «En cola desde…», «Programada para el jueves 17 de diciembre, turno matutino, 08:30». */
function textoEstado(s: SolicitudServicio, espera: number, zona: string): string {
  const retiro = textoRetiro(s);
  if (retiro) return retiro;
  if (s.estado === "en_cola") return textoEnCola(s.enviadaEl, s.espera, espera);
  if (s.estado === "programada") {
    if (!s.fechaCirugia) return "Programada. La fecha la verás aquí en cuanto quede en el tablero.";
    const turno =
      s.turno && s.turno in ETIQUETA_TURNO
        ? `, turno ${ETIQUETA_TURNO[s.turno as keyof typeof ETIQUETA_TURNO].toLowerCase()}`
        : "";
    const hora = s.inicio ? `, ${horaEnZona(s.inicio, zona)}` : "";
    return `Programada para el ${fechaLarga(s.fechaCirugia)}${turno}${hora}`;
  }
  if (s.estado === "suspendida")
    return `Suspendida${s.suspendidaEl ? ` el ${fechaDiaMes(s.suspendidaEl)}` : ""}${s.motivo ? `: ${s.motivo}` : ""}. La jefatura la reprograma sin volver a capturar.`;
  if (s.estado === "operada") return "Ya se operó.";
  return s.motivo ? `Cancelada: ${s.motivo}.` : "Cancelada.";
}

/**
 * «Mis solicitudes»: los pacientes que mandó quien mira. En la computadora, la misma tabla, los
 * mismos filtros y el mismo panel que «Solicitudes» de la jefatura (Ángel, 26-dic; es el componente
 * `Concentrado`); en el teléfono (menos de 640), en grupos. Al tocar uno se ven sus archivos del
 * protocolo, se actualizan los estudios que faltan o vencieron (1416) y, mientras no tenga fecha,
 * se retira con su motivo (QX).
 */
export function MisSolicitudes({
  inicial,
  hoy,
  espera,
  prolongada,
  vigencias,
  zona,
  nueva,
}: {
  /** Las abiertas y las cerradas de los últimos 3 meses. */
  inicial: TramoConcentrado;
  hoy: string;
  espera: number;
  prolongada: number;
  vigencias: VigenciasMeses;
  zona: string;
  /** El botón «Nueva solicitud». */
  nueva: ReactNode;
}) {
  const mias: VistaMias = {
    nueva,
    vacia: (
      <EstadoVacio
        icono="bandeja"
        titulo="Aún no mandas pacientes"
        descripcion="Usa «Solicitar cirugía» para mandar a un paciente de la consulta a la cola."
      />
    ),
    tarjetas: (lista, ordenElegido, alAbrir) => (
      <div className="flex flex-col gap-4 pb-6">
        <GruposTelefono
          grupos={agruparSolicitudes(lista, hoy, ordenElegido)}
          hoy={hoy}
          espera={espera}
          prolongada={prolongada}
          zona={zona}
          alAbrir={(s) => alAbrir(s.cirugiaId)}
        />
        <p className="px-4 text-pie text-texto-secundario">
          Las fechas las da la jefatura. Mientras no tenga fecha, puedes retirarlo.
        </p>
      </div>
    ),
    retirar: (s, alRetirar) => <AccionesPropias s={s} alRetirar={alRetirar} />,
    hoja: (s, alCerrar, alRetirar) =>
      s ? (
        <HojaDetalle
          key={s.solicitudId}
          s={s}
          hoy={hoy}
          vigencias={vigencias}
          espera={espera}
          zona={zona}
          alCerrar={alCerrar}
          alRetirar={alRetirar}
        />
      ) : null,
  };

  return (
    <Concentrado
      inicial={inicial}
      hoy={hoy}
      zona={zona}
      umbralEspera={espera}
      vigencias={vigencias}
      medicos={null}
      yo={{ id: null }}
      mias={mias}
    />
  );
}

/** «Mié 23 dic · 08:00», «12 de 20 días hábiles», «Suspendida · faltó material». */
function estadoCorto(s: SolicitudServicio, espera: number, zona: string): string {
  const retiro = textoRetiro(s);
  if (retiro) return retiro;
  if (s.estado === "en_cola") return `${s.espera} de ${espera} días hábiles`;
  if (s.estado === "programada") {
    if (!s.fechaCirugia) return "Programada";
    return [mayuscula(fechaCorta(s.fechaCirugia)), s.inicio ? horaEnZona(s.inicio, zona) : null]
      .filter(Boolean)
      .join(" · ");
  }
  return [ETIQUETA_ESTADO[s.estado], s.motivo].filter(Boolean).join(" · ");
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
  grupos: GrupoSolicitudes[];
  hoy: string;
  espera: number;
  prolongada: number;
  zona: string;
  alAbrir: (s: SolicitudServicio) => void;
}) {
  return (
    <div className="flex flex-col gap-5">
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
                  data-solicitud={s.cirugiaId}
                  data-estado={s.estado}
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
                    {s.estudios?.piso ? (
                      <span className="rounded-lg bg-relleno px-2.5 py-1 text-pie font-semibold text-texto-secundario">
                        {textoInternado(s.estudios.piso)}
                      </span>
                    ) : null}
                    <span
                      className={clases(
                        "rounded-lg px-2.5 py-1 text-pie font-semibold",
                        s.estado === "programada"
                          ? "bg-verde-suave text-verde-texto"
                          : s.estado === "suspendida"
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

/** «Imprimir comprobante» mientras siga pendiente (1491) y «Retirar solicitud» mientras esté en la cola. */
function AccionesPropias({ s, alRetirar }: { s: SolicitudServicio; alRetirar: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      {esActiva(s) ? (
        <ImprimirComprobante
          solicitudId={s.solicitudId}
          disparador={
            <Boton
              variante="gris"
              icono="imprimir"
              ancho="completo"
              forma="redondeada"
              data-imprimir-comprobante=""
            >
              Imprimir comprobante
            </Boton>
          }
        />
      ) : null}
      <RetirarPropia s={s} alRetirar={alRetirar} />
    </div>
  );
}

/** «Retirar solicitud», con su motivo; solo mientras está en la cola. */
function RetirarPropia({ s, alRetirar }: { s: SolicitudServicio; alRetirar: () => void }) {
  const [retirando, setRetirando] = useState(false);
  if (s.estado !== "en_cola") return null;
  return retirando ? (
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
  );
}

/** En el teléfono: el detalle en una hoja, con «Guardar» fijo abajo. */
function HojaDetalle({
  s,
  hoy,
  vigencias,
  espera,
  zona,
  alCerrar,
  alRetirar,
}: {
  s: SolicitudServicio;
  hoy: string;
  vigencias: VigenciasMeses;
  espera: number;
  zona: string;
  alCerrar: () => void;
  alRetirar: () => void;
}) {
  const estudios = useEstudios(s, { hoy, zona, vigencias });
  return (
    <Hoja
      abierto
      alCerrar={alCerrar}
      titulo={s.paciente}
      tituloLargo
      descripcion={`NSS ${nssCompleto(s.nss)} · ${s.agregado}`}
      tamano="mediano"
      acciones={estudios.hayAlgo ? <BarraGuardar e={estudios} /> : undefined}
    >
      <div className="flex flex-col gap-5 pb-4" data-detalle-solicitud="">
        {esActiva(s) ? <PanelEstudios e={estudios} /> : null}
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
          <TelefonosContacto
            telefonos={s.telefonos}
            claseTitulo="text-texto-secundario"
            claseDato="text-texto"
          />
          {s.observaciones ? (
            <>
              <dt className="text-texto-secundario">Observaciones</dt>
              <dd className="whitespace-pre-line text-texto" data-observaciones="">
                {s.observaciones}
              </dd>
            </>
          ) : null}
          <dt className="text-texto-secundario">La mandaste</dt>
          <dd className="text-texto">el {fechaDiaMes(s.enviadaEl)}</dd>
        </dl>
        {esActiva(s) && !s.estudios?.piso ? null : (
          <Archivos solicitudId={s.solicitudId} hay={s.archivos} />
        )}
        <AccionesPropias s={s} alRetirar={alRetirar} />
      </div>
    </Hoja>
  );
}
