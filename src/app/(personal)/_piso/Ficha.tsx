"use client";

import { BurbujaReprogramar, LetreroLabsAlterados } from "@/componentes/censo/MarcaReprogramar";
import { MarcaRecienIngresado } from "@/componentes/censo/MarcaRecienIngresado";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import {
  Boton,
  Campo,
  clases,
  copiarTexto,
  EnlaceTransicion,
  Esqueleto,
  FilaLista,
  Icono,
  ControlSegmentado,
  IconoRecuadro,
  Lista,
  Modal,
  RelojFractura,
} from "@/componentes/ui";
import type { CambioRegistro, PacienteDelCenso } from "@/lib/datos/censo";
import { TarjetaEspera } from "./EsperaCama";
import { TarjetaFuera } from "./FueraDeUnidad";
import {
  accionSinProtocolo,
  leyendaLabsAlterados,
  leyendaSinProtocolo,
  ofrecerSinProtocolo,
  ETIQUETA_ESTADO,
  formatoDiagnostico,
  ETIQUETA_PENDIENTE,
  ETIQUETA_RESULTADO_VALORACION,
  porQueNoSePide,
  cirugiaPorCerrar,
  destinoDePendiente,
  ofreceNoAplica,
  PREGUNTA_DE_PENDIENTE,
  ETIQUETA_VIA,
  camaAjena,
  esDeProtocolo,
  estadoProgramar,
  leyendasDeListo,
  recomendacionesDeFila,
  noAptoVigente,
  queYDonde,
  textoHistorialSalida,
  horaCorta,
  inicioRelojMeta,
  esPendienteDeDiagnostico,
  nacimiento,
  siguientePaso,
  causaDeDemora,
  esDemoraGuardada,
  textoVigencia,
  textoEstadoConFecha,
  tiempoDe,
  enEsperaDelHilo,
  lineaDelHilo,
  vigenciaEnAtencion,
  pelotaDelPaciente,
  totalDePelota,
  valoracionesAntiguas,
  accionProtocolo,
  iniciarProtocoloALaVista,
  TITULO_ACCION_PROTOCOLO,
  type RenglonHistorial,
  type AlertaLab,
  type EstudioLab,
  type PedidoPendiente,
  textoManejoConjunto,
  deAlta,
} from "@/lib/dominio/censo";
import {
  crearPedidoAccion,
  leerCargaAccion,
  leerRegistroAccion,
  marcarGraveAccion,
  marcarVistosAccion,
  reasignarAccion,
  retirarPorErrorAccion,
} from "./acciones";
import { TiraEstudios } from "@/componentes/censo/TiraEstudios";
import { AnularIngreso } from "@/componentes/censo/ingreso/AnularIngreso";
import { SeccionFotosDePendientes, useFotosDePendientes } from "./FotosDePendientes";
import { SeccionAdjuntos } from "./Adjuntos";
import {
  ESCRITO_INICIAL,
  hayPedidoEscrito,
  pedidoEscrito,
  TipoDelPendiente,
  useServicios,
  type EstadoEscrito,
} from "./PedidoConPreguntas";
import { ResultadoCirugia } from "./ResultadoCirugia";
import { QuirofanoEnFicha } from "./QuirofanoEnFicha";
import { textoEstadoProgramado } from "@/lib/dominio/censo/quirofano-en-piso";
import {
  DetallePendiente,
  ErrorDeLectura,
  FilaHecha,
  OtrosCompletados,
  SIN_RESPUESTA,
  sinRespuesta,
  useHistorialPendientes,
} from "./HistorialPendientes";
import { FilaDesdeElPase } from "./ResultadoDePendiente";
import { ProveedorImagenes } from "@/componentes/censo/fotos/imagenes";
import { serieDePendiente } from "@/lib/dominio/evolucion-fotos";
import {
  agruparSeries,
  HojaEvolucion,
  LineaDeSerie,
  useEvolucionDeFotos,
} from "./EvolucionDeFotos";
import { CorregirDiagnostico } from "./CorregirDiagnostico";
import { OpcionesPendiente } from "./AnularPendiente";
import { contextoPendiente, usePiso } from "./contexto";
import { useVersionEnVivo } from "./EnVivo";
import { lineaDelTiempo } from "./CicloPendiente";
import { EditarRecomendaciones } from "./EditarRecomendaciones";
import { Recomendaciones } from "@/componentes/censo/Recomendaciones";
import { BloquePrioritarioFicha, MarcaPrioritario, textoDe } from "./Prioritarios";
import { HojaPrioritario, QuitarPrioridad, type ObjetivoPrioritario } from "./MarcarPrioritario";
import type { Prioritario } from "@/lib/dominio/prioritarios";
import { leyendaDeQuienPide, RenglonPara, usePedidoMedicoBase } from "./PedirPendiente";
import { RenglonPrioritario, usePedidoDelJefe } from "./PedirDelJefe";
import { PieSeRepite, RenglonesSeRepite, SeccionSeries, useSerieNueva } from "./Series";
import { GrupoAjustes, useRenglonAbierto } from "./AjustesDelPendiente";
import {
  marcaDeSerie,
  textoSeRepite,
  type MarcaDeSerie,
} from "@/lib/dominio/pendientes-recurrentes";
import { useDetallesPersonal } from "./detalles-personal";
import { pedirRevaloracionAccion, deshacerPedirRevaloracionAccion } from "./acciones-ciclo";
import { paredEnZona } from "@/lib/dominio/fechas";
import { registrarPaso } from "./barra-sigue";
import { LabsPorBateria } from "./LabsPorBateria";
import {
  abrirSeccionQueContiene,
  clasesCuerpoPlegable,
  FlechaPlegable,
  SeccionPlegableFicha,
  useSeccionesFicha,
} from "./SeccionesFicha";
import {
  lineaPendientes,
  resumenPendientes,
  resumenProtocolo,
  type FaltanteProtocolo,
} from "@/lib/dominio/secciones-ficha";
import { HistoricoLaboratorios } from "./HistoricoLaboratorios";
import {
  PARAMETROS,
  estadoValor,
  formatoValor,
  ultimoLab,
  unidadDe,
  type ClaveParametro,
} from "@/lib/dominio/historico-labs";

import { BotonDarDeAlta, HojaParaCuando, TarjetaDeAlta, useDarDeAltaALaVista } from "./DarDeAlta";
import { TarjetaManejoConjunto } from "./ManejoConjunto";
import {
  AlertasEnLinea,
  BotonSiguientePaso,
  CajaCama,
  fechaCorta,
  hora,
  iconoDePendiente,
  rutaSiguientePaso,
  textoCama,
  textoEnProceso,
  TextoAntiguedad,
  textoSexo,
} from "./piezas";

/** Estudios y documentos vivos del paciente (conteo del servidor en la fila del censo). */
function totalAdjuntos(p: PacienteDelCenso): number {
  return (p.adjuntos?.estudios ?? 0) + (p.adjuntos?.documentos ?? 0);
}

/** Texto que se copia de un paciente: los datos de identificación separados por tabulador. */
export const ENCABEZADO_COPIA = "Nombre\tNSS\tAgregado\tEdad\tGénero\tCama\tDiagnóstico";
export function textoCopia(p: PacienteDelCenso): string {
  return [
    p.paciente.nombre,
    p.paciente.nss_completo ?? p.paciente.nss ?? "",
    p.paciente.agregado ?? "",
    `${p.paciente.edad}`,
    textoSexo(p.paciente.sexo),
    p.cama ?? "En espera",
    textoDiagnostico(p),
  ].join("\t");
}

/** "S52.0 - Fractura de olécranon derecho": el formato único del dominio (formatoDiagnostico). */
export function textoDiagnostico(p: PacienteDelCenso): string {
  return formatoDiagnostico(p.diagnostico);
}

/** Línea gris de identidad: "58 años · Hombre · 12 días · En evolución". */
export function lineaIdentidad(p: PacienteDelCenso): string {
  return [
    `${p.paciente.edad} años`,
    textoSexo(p.paciente.sexo, true),
    `${p.dias_estancia} ${p.dias_estancia === 1 ? "día" : "días"}`,
    // Programado: con la fecha de su cirugía (Ángel, 3 dic).
    textoEstadoConFecha(
      ETIQUETA_ESTADO[p.estadoEfectivo],
      p.estadoEfectivo,
      p.cirugia?.fecha_programada,
      new Date(),
    ),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Los de 0710: en la ficha, un mosaico más cuando tienen dato. */
const CLAVES_AMPLIADAS: readonly ClaveParametro[] = [
  "inr",
  "ttpa",
  "creatinina",
  "pcr",
  "procalcitonina",
];

const LABS: { clave: EstudioLab; nombre: string; unidad: string; fmt: (v: number) => string }[] = [
  { clave: "hb", nombre: "Hb", unidad: "g/dL", fmt: (v) => v.toFixed(1) },
  { clave: "tp", nombre: "TP", unidad: "s", fmt: (v) => v.toFixed(1) },
  {
    clave: "plaquetas",
    nombre: "Plaquetas",
    unidad: "mil",
    fmt: (v) => String(Math.round(v / 1000)),
  },
  { clave: "glucosa", nombre: "Glucosa", unidad: "mg/dL", fmt: (v) => String(Math.round(v)) },
  { clave: "tsh", nombre: "TSH", unidad: "mUI/L", fmt: (v) => v.toFixed(2) },
];

/**
 * Ficha simplificada del paciente (maqueta de salidas, jerarquía del 29-nov): identidad con
 * alergia y anticoagulante en una línea → el siguiente paso como botón principal → pendientes
 * que se resuelven con un toque → lo demás plegado en "Más". La misma en la pantalla empujada
 * (teléfono) y en el inspector (escritorio).
 */
export function Ficha({ p, enInspector = false }: { p: PacienteDelCenso; enInspector?: boolean }) {
  const piso = usePiso();
  const router = useRouter();
  const detalles = useDetallesPersonal();
  // Protocolo, Pendientes y «Más» se pliegan y quedan como se dejaron, en este aparato y para
  // todos los pacientes (Ángel, 11 dic).
  const secciones = useSeccionesFicha(p.estancia_id);
  const mas = secciones.abierta("mas");
  // Pestañas de la ficha: lo aprobado ("Resumen") y "Estudios y labs" (decisión del dueño).
  const [pestana, setPestana] = useState<"resumen" | "estudios">("resumen");
  const [ocupado, iniciar] = useTransition();
  const [modalAgregar, setModalAgregar] = useState(false);
  const [modalReasignar, setModalReasignar] = useState(false);
  const [modalRetirar, setModalRetirar] = useState(false);
  const [modalDx, setModalDx] = useState(false);
  // «Dar de alta» (0530): solo al corriente; abre «¿Para cuándo?».
  const [paraCuando, setParaCuando] = useState(false);
  const darDeAltaALaVista = useDarDeAltaALaVista(p);
  // Prioritarios del jefe (0380): «Agregar pendiente prioritario» y «Marcar como prioritario».
  const [hojaPrioritario, setHojaPrioritario] = useState<ObjetivoPrioritario | null>(null);
  // Lo que era nuevo al abrir la ficha se sigue marcando mientras esté abierta, aunque el
  // servidor ya lo haya dado por visto.
  const [nuevosAlAbrir, setNuevosAlAbrir] = useState<ReadonlySet<string>>(
    () => new Set(p.pendientes.filter((x) => x.nuevo).map((x) => x.id)),
  );
  const idMas = useId();
  const idPendientes = useId();
  const pendientes = p.pendientes.filter((x) => !piso.oculto(x.id));
  // Hora en que se abrió la ficha: «desde hace…» y el siguiente paso con lo palomeado aquí.
  const [abiertaEn] = useState(() => new Date());

  // «Más» monta su contenido la primera vez que se abre (registro de cambios, etc.) y lo conserva
  // mientras se pliega con el resorte.
  const [masMontado, setMasMontado] = useState(false);
  // Al cambiar de paciente (flechas en el inspector), la ficha vuelve al «Resumen». «Más» queda
  // como se dejó (antes se volvía a plegar; ahora se recuerda como protocolo y pendientes).
  const [visto, setVisto] = useState(p.estancia_id);
  if (visto !== p.estancia_id) {
    setVisto(p.estancia_id);
    setMasMontado(false);
    setPestana("resumen");
    setNuevosAlAbrir(new Set(p.pendientes.filter((x) => x.nuevo).map((x) => x.id)));
  }
  if (mas && !masMontado && visto === p.estancia_id) setMasMontado(true);

  // Al abrir la ficha, los pendientes nuevos (puestos por otra persona) quedan vistos.
  const vistosDe = useRef<string | null>(null);
  const hayNuevos = p.pendientes.some((x) => x.nuevo);
  useEffect(() => {
    if (!hayNuevos || vistosDe.current === p.estancia_id) return;
    vistosDe.current = p.estancia_id;
    void marcarVistosAccion(p.estancia_id);
  }, [p.estancia_id, hayNuevos]);

  // Historial (0136): protocolo siempre a la vista y "Otros pendientes completados".
  const [detalle, setDetalle] = useState<string | null>(null);
  const [verOtros, setVerOtros] = useState(false);
  const [verAnulados, setVerAnulados] = useState(false);
  const {
    historial,
    error: errorHistorial,
    recargar: recargarHistorial,
  } = useHistorialPendientes(p.estancia_id, p.pendientes.map((x) => x.id).join(","));
  type RenglonProtocolo =
    | { tipo: "abierto"; p: (typeof pendientes)[number] }
    | { tipo: "hecho" | "optimista"; r: RenglonHistorial };
  const abiertosProtocolo = pendientes.filter((x) => esDeProtocolo(x.tipo));
  // La Rx de control es el resultado de la cirugía: va en su propio bloque, siempre a la vista
  // (abierta o hecha), y no se va a "Otros pendientes completados".
  const abiertosOtros = pendientes.filter((x) => !esDeProtocolo(x.tipo) && x.tipo !== "rx_control");
  const otrosCompletados = (historial?.otros ?? []).filter((r) => r.tipo !== "rx_control");
  // Evolución de fotos (f1, 0660): cada serie con foto es UN renglón en completados y abre su
  // evolución; en la ficha, la vuelta abierta dice cuántas fotos lleva y si falta la de hoy.
  const { evolucion, recargar: recargarEvolucion } = useEvolucionDeFotos(
    p.estancia_id,
    p.pendientes.map((x) => x.id).join(","),
  );
  const [serieAbierta, setSerieAbierta] = useState<string | null>(null);
  const agruparCompletados = (rs: RenglonHistorial[]) => agruparSeries(rs, evolucion);
  const completadosJuntos = agruparCompletados(otrosCompletados);
  // Solo el jefe los recibe (0142): lo anulado, apagado, con motivo y quién.
  const anulados = historial?.anulados ?? [];

  // Abierta desde "Pendientes más antiguos" (?pendiente=): lleva el foco a ese renglón.
  const enfocado = useRef<string | null>(null);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("pendiente");
    if (!id || enfocado.current === id || !p.pendientes.some((x) => x.id === id)) return;
    enfocado.current = id;
    // La ficha entra animada (inspector u hoja empujada, que al abrir enfoca su "Volver"): se
    // reintenta hasta que el renglón conserve el foco (al menos 1 s, como mucho 6 s). Si la
    // persona toca o teclea algo antes, se deja de insistir.
    let intentos = 0;
    let estable = 0;
    const soltar = () => {
      window.clearInterval(t);
      window.removeEventListener("pointerdown", soltar, true);
      window.removeEventListener("keydown", soltar, true);
    };
    window.addEventListener("pointerdown", soltar, true);
    window.addEventListener("keydown", soltar, true);
    const t = window.setInterval(() => {
      // Si su sección está plegada, se abre (de momento) y el siguiente intento lo enfoca.
      const filas = [...document.querySelectorAll(`[id="pendiente-${id}"]`)].filter(
        (x) => x.getClientRects().length > 0,
      );
      if (filas.some(abrirSeccionQueContiene)) {
        if (++intentos > 60) soltar();
        return;
      }
      // El visible (la ficha se monta una sola vez, pero una hoja de Hoy en el piso puede seguir
      // oculta por la navegación).
      const boton = [
        // Botón, o enlace si el pendiente se resuelve en su embudo ("Programar cirugía").
        ...document.querySelectorAll<HTMLElement>(
          `[id="pendiente-${id}"] > button, [id="pendiente-${id}"] > a`,
        ),
      ].find((x) => x.getClientRects().length > 0);
      if (boton && document.activeElement === boton) estable++;
      else if (boton) {
        estable = 0;
        boton.focus({ preventScroll: true });
        boton.scrollIntoView({ block: "center" });
      }
      if ((estable >= 3 && intentos >= 10) || ++intentos > 60) soltar();
    }, 100);
    return soltar;
  }, [p.pendientes]);
  const { lista: fotosPendientes } = useFotosDePendientes(p.estancia_id);
  const rxControl: RenglonProtocolo[] = [
    ...(historial?.otros ?? [])
      .filter((r) => r.tipo === "rx_control")
      .map((r) => ({ tipo: "hecho" as const, r })),
    ...p.pendientes
      .filter((x) => x.tipo === "rx_control")
      .map((x): RenglonProtocolo =>
        piso.oculto(x.id)
          ? {
              tipo: "optimista",
              r: {
                id: x.id,
                tipo: x.tipo,
                descripcion: x.descripcion ?? null,
                estado: "resuelto",
                origen: x.origen,
                cierre_decision: "hecho",
                cierre_nota: null,
                creado_en: x.creado_en,
                cerrado_en: new Date().toISOString(),
                cerrado_por: null,
                fotos: [],
              },
            }
          : { tipo: "abierto", p: x },
      ),
  ];
  const protocolo: RenglonProtocolo[] = (() => {
    const abiertos = new Map(abiertosProtocolo.map((x) => [x.id, x]));
    const filas: RenglonProtocolo[] = [];
    for (const r of historial?.protocolo ?? []) {
      if (r.estado === "abierto") {
        const a = abiertos.get(r.id);
        if (a) {
          filas.push({ tipo: "abierto", p: a });
          abiertos.delete(r.id);
        } else if (piso.oculto(r.id)) {
          // Recién palomeado aquí: se ve hecho de inmediato.
          filas.push({
            tipo: "optimista",
            r: { ...r, estado: "resuelto", cierre_decision: "hecho" },
          });
        }
      } else filas.push({ tipo: "hecho", r });
    }
    for (const a of abiertos.values()) filas.push({ tipo: "abierto", p: a });
    return filas;
  })();
  // Un renglón de laboratorios hecho con los laboratorios ya vencidos (0155) no cuenta.
  const vencidoProtocolo = protocolo.some((x) => x.tipo === "hecho" && x.r.vencido);
  const hechosProtocolo = protocolo.filter(
    (x) => x.tipo !== "abierto" && !(x.tipo === "hecho" && x.r.vencido),
  ).length;
  // Lo que el encabezado plegado dice que falta: lo mismo con que decide «Completo» (renglones
  // abiertos y laboratorios hechos pero vencidos), en el orden de la lista.
  const faltanProtocolo: FaltanteProtocolo[] = protocolo.flatMap((x) =>
    x.tipo === "abierto"
      ? [{ tipo: x.p.tipo }]
      : x.tipo === "hecho" && x.r.vencido
        ? [{ tipo: x.r.tipo, vencido: true }]
        : [],
  );
  const resumenDePendientes = resumenPendientes(
    abiertosOtros.length,
    abiertosOtros.filter((x) => x.prioritario).length,
  );
  const renglonDetalle =
    detalle === null
      ? null
      : ([...(historial?.protocolo ?? []), ...(historial?.otros ?? []), ...anulados].find(
          (r) => r.id === detalle,
        ) ?? null);

  /** Renglón de un pendiente abierto: casilla vacía; un toque lo resuelve (o corrige el dx). */
  function filaAbierta(x: (typeof pendientes)[number], className?: string) {
    const texto = p.pendientesTexto[p.pendientes.indexOf(x)] ?? ETIQUETA_PENDIENTE[x.tipo];
    const g = iconoDePendiente(x.tipo);
    const nacio = nacimiento(x);
    // Programar, "¿Va a requerir cirugía?" y "Anotar la cama" se resuelven en su embudo; «Cerrar
    // la cirugía», en el cierre de Quirófano (p1: se cierra haciendo, no palomeando).
    const embudo = destinoDePendiente(x, p.estancia_id);
    // Las preguntas del ingreso se contestan en su hoja de opciones (D1).
    const pregunta = PREGUNTA_DE_PENDIENTE[x.tipo];
    // Pendientes de solicitud (0401): «pedir» se imprime; «recabar» se cierra con el resultado.
    // La VPO/VPA viva en espera o en la jefatura no se imprime ni se palomea (0462).
    const tiempo = enEsperaDelHilo(x.hilo) ? null : tiempoDe(x);
    // El jefe y el médico de base asignan primero; completar es secundario (decisión 3 del 3 dic;
    // 1000: los tres completan).
    const asigna = piso.rol === "jefe" || piso.rol === "medico_base";
    // «Cerrar la cirugía»: tocarlo abre el cierre (cualquiera); el jefe o el médico de base además
    // lo asignan con su botón aparte (p2). Nunca «No aplica»: sale de Quirófano (0971).
    const asignaAparte = asigna && Boolean(cirugiaPorCerrar(x));
    const noAplica = ofreceNoAplica(x);
    const lineaCiclo =
      x.tipo === "programar_cirugia" && p.programar
        ? lineaProgramar(p.programar, abiertaEn, p.avisosProtocolo)
        : (lineaDelHilo(x.hilo) ?? lineaDelTiempo(x));
    return (
      <FilaLista
        key={x.id}
        id={`pendiente-${x.id}`}
        className={className}
        chevron={Boolean(embudo || pregunta)}
        href={embudo?.href}
        transicion="presentar"
        etiqueta={
          asigna && !embudo
            ? `Asignar: ${texto}`
            : embudo
              ? `${embudo.etiqueta}: ${texto}`
              : tiempo === "pedir"
                ? `Imprimir solicitud: ${texto}`
                : tiempo === "recabar"
                  ? `Cerrar: ${texto}`
                  : pregunta
                    ? `Contestar: ${texto}`
                    : esPendienteDeDiagnostico(x.tipo)
                      ? `Corregir: ${texto}`
                      : `Resolver: ${texto}`
        }
        extremo={
          // «⋯» (0640): anular lo escrito a mano por error; «No aplica» con motivo lo que nació
          // por regla (cualquiera que completa) o lo escrito (quien lo escribió o el jefe).
          // El jefe además lo marca como prioritario (0380) con la bandera.
          (x.puede_anular && !x.nace_solo) ||
          noAplica ||
          asignaAparte ||
          (piso.esJefe && !x.prioritario) ? (
            <span className="flex items-center gap-0.5">
              {asignaAparte ? (
                <button
                  type="button"
                  aria-label={`Asignar: ${texto}`}
                  title="Asignar"
                  data-asignar-pendiente={x.id}
                  onClick={() => piso.asignar(x.id, texto, contextoPendiente(p, x, true))}
                  className="boton-resorte relative inline-flex size-9 items-center justify-center rounded-full text-acento after:absolute after:-inset-1 after:content-[''] active:bg-relleno"
                >
                  <Icono nombre="persona" tamano={17} grosor={2.2} />
                </button>
              ) : null}
              {piso.esJefe && !x.prioritario ? (
                <button
                  type="button"
                  aria-label={`Marcar como prioritario: ${texto}`}
                  title="Marcar como prioritario"
                  data-marcar-prioritario={x.id}
                  onClick={() => setHojaPrioritario({ tipo: "marcar", pendienteId: x.id, texto })}
                  className="boton-resorte relative inline-flex size-9 items-center justify-center rounded-full text-texto-terciario after:absolute after:-inset-1 after:content-[''] active:bg-relleno"
                >
                  <Icono nombre="bandera" tamano={17} grosor={2.2} />
                </button>
              ) : null}
              {(x.puede_anular && !x.nace_solo) || noAplica ? (
                <OpcionesPendiente p={x} texto={texto} paciente={p.paciente.nombre} />
              ) : null}
            </span>
          ) : undefined
        }
        onClick={
          embudo
            ? undefined
            : () =>
                esPendienteDeDiagnostico(x.tipo) && !asigna
                  ? setModalDx(true)
                  : piso.resolver(x.id, texto, contextoPendiente(p, x, true))
        }
        inicio={
          <span className="flex items-center gap-3">
            {asigna ? null : tiempo === "pedir" ? (
              // Primer tiempo: se imprime la solicitud (no se palomea).
              <span
                aria-hidden="true"
                data-tiempo="pedir"
                className="flex size-6 shrink-0 items-center justify-center rounded-[7px] border-2 border-borde-control text-texto-secundario"
              >
                <Icono nombre="imprimir" tamano={13} grosor={2.4} />
              </span>
            ) : (
              <span
                aria-hidden="true"
                data-tiempo={tiempo ?? undefined}
                className={clases(
                  "size-6 shrink-0 rounded-[7px] border-2",
                  tiempo === "recabar" ? "border-acento" : "border-borde-control",
                )}
              />
            )}
            <IconoRecuadro icono={g.icono} color={g.color} className="size-7!" />
          </span>
        }
        titulo={texto}
        detalle={detallePendiente({
          ciclo: lineaCiclo,
          nuevo: nuevosAlAbrir.has(x.id),
          prioritario: x.prioritario ?? null,
          delJefe: Boolean(x.del_jefe),
          // Un reabierto (deshacer, valoración anulada) es el mismo pendiente: no es eslabón.
          encadenado: x.origen === "cadena" && !x.nacio_de,
          hace: (
            <TextoAntiguedad
              nacio={nacio}
              umbral={piso.umbralAntiguedad}
              // «Completar protocolo» no alerta por sí mismo: alerta lo que falta (dueño, 30 nov).
              sinAlerta={x.tipo === "programar_cirugia" && programarLeFalta(p)}
            />
          ),
          enProceso: textoEnProceso(nacio, x.proceso_desde),
          serie: marcaDeSerie(x.datos),
        })}
      />
    );
  }

  // El siguiente paso con lo palomeado aquí (antes de que conteste el servidor): el botón azul y
  // la barra «Sigue» ya no ofrecen lo que se acaba de hacer. Sin nada palomeado, el del servidor.
  const paso =
    pendientes.length === p.pendientes.length
      ? p.siguientePaso
      : siguientePaso({ ...p, pendientes }, abiertaEn);
  // La barra «Sigue» ofrece lo siguiente de la ficha que está a la vista.
  const resolverRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    registrarPaso(p.estancia_id, {
      paso,
      ruta: rutaSiguientePaso(paso.accion, p.estancia_id),
      alTocar: paso.accion === "resolver_pendientes" ? () => resolverRef.current() : undefined,
    });
    return () => registrarPaso(p.estancia_id, null);
  }, [p.estancia_id, paso]);

  /** Paso "resolver pendientes": uno solo se resuelve en un toque; varios, se va a la lista. */
  function resolverDesdePaso() {
    if (pendientes.length === 1) {
      const x = pendientes[0];
      // El código CIE-10 y el complemento se resuelven corrigiendo el diagnóstico.
      if (esPendienteDeDiagnostico(x.tipo)) {
        setModalDx(true);
        return;
      }
      const embudo = destinoDePendiente(x, p.estancia_id);
      if (embudo) {
        router.push(embudo.href);
        return;
      }
      piso.resolver(
        x.id,
        p.pendientesTexto[p.pendientes.indexOf(x)] ?? ETIQUETA_PENDIENTE[x.tipo],
        contextoPendiente(p, x, true),
      );
      return;
    }
    const lista = document.getElementById(idPendientes);
    // El primer renglón por resolver (no el encabezado de su sección); si su sección está
    // plegada, se abre de momento y se enfoca en cuanto se pinta.
    const fila = lista?.querySelector<HTMLElement>('[id^="pendiente-"]');
    const abrio = fila ? abrirSeccionQueContiene(fila) : false;
    const ir = () => {
      lista?.scrollIntoView({ behavior: "smooth", block: "center" });
      fila
        ?.querySelector<HTMLElement>(":scope > button, :scope > a")
        ?.focus({ preventScroll: true });
    };
    if (abrio) requestAnimationFrame(() => requestAnimationFrame(ir));
    else ir();
  }

  useEffect(() => {
    resolverRef.current = resolverDesdePaso;
  });

  function quitarGrave() {
    const motivo = p.grave_motivo ?? "Grave";
    iniciar(async () => {
      const r = await marcarGraveAccion(p.estancia_id, false);
      if (!piso.revisar(r)) return;
      piso.avisar({
        titulo: "Ya no está grave",
        mensaje: p.paciente.nombre,
        icono: "cheque",
        tono: "verde",
        accion: {
          etiqueta: "Deshacer",
          alElegir: () =>
            iniciar(async () => {
              if (piso.revisar(await marcarGraveAccion(p.estancia_id, true, motivo)))
                piso.avisar({ titulo: "Sigue grave", icono: "deshacer", tono: "acento" });
            }),
        },
      });
    });
  }

  async function copiar(texto: string, mensaje: string) {
    if (await copiarTexto(texto)) piso.avisar({ titulo: mensaje, icono: "copiar", tono: "verde" });
  }

  const alergiasLinea =
    p.paciente.alergias.length > 0 || p.anticoagulante ? (
      <AlertasEnLinea
        alergias={p.paciente.alergias}
        anticoagulante={p.anticoagulante}
        anticoagulanteDetalle={p.anticoagulante_detalle}
        tamano="normal"
        completas
      />
    ) : (
      <span className="text-pie text-texto-secundario">
        {p.paciente.sin_alergias_conocidas ? (
          "Sin alergias conocidas"
        ) : (
          // Sin contestar (o cerrada sin respuesta antes de D1): se contesta aquí mismo.
          <button
            type="button"
            data-contestar-alergias=""
            onClick={() =>
              piso.contestar({
                estanciaId: p.estancia_id,
                pregunta: "alergias",
                pendienteId: pendientes.find((x) => x.tipo === "preguntar_alergias")?.id ?? null,
                paciente: p.paciente.nombre,
              })
            }
            className="relative font-semibold text-acento after:absolute after:-inset-x-1 after:-inset-y-2.5 after:content-['']"
          >
            Alergias sin preguntar
          </button>
        )}{" "}
        ·{" "}
        {pendientes.some((x) => x.tipo === "preguntar_anticoagulante")
          ? "anticoagulante sin preguntar"
          : "sin anticoagulante"}
      </span>
    );

  const recomendaciones = recomendacionesDeFila(p);

  // Entrega 6: quién tiene la pelota, desde cuándo y cuánto lleva en total (sin notificaciones).
  const urgencia = p.semaforo?.urgencia ?? null;
  const pelota = urgencia ? null : pelotaDelPaciente(p, abiertaEn);
  const totalPelota = pelota ? totalDePelota(pelota, abiertaEn) : null;
  // Entrega 7: la valoración no caduca; a los 30 días avisa y deja «Pedir revaloración».
  const antiguas = urgencia
    ? []
    : valoracionesAntiguas(p.valoraciones, paredEnZona(abiertaEn).slice(0, 10), {
        vpo: p.pendientes.some((x) => x.tipo === "vpo"),
        vpa: p.pendientes.some((x) => x.tipo === "vpa"),
      });
  function pedirRevaloracion(tipo: "vpo" | "vpa") {
    iniciar(async () => {
      const r = await pedirRevaloracionAccion(p.estancia_id, tipo);
      if (!piso.revisar(r)) return;
      router.refresh();
      piso.avisar({
        titulo:
          tipo === "vpo"
            ? "Revaloración preoperatoria pedida"
            : "Revaloración preanestésica pedida",
        mensaje: "Queda en «Les falta algo» hasta que se mande",
        icono: "estetoscopio",
        tono: "acento",
        accion: {
          etiqueta: "Deshacer",
          alElegir: () =>
            iniciar(async () => {
              if (piso.revisar(await deshacerPedirRevaloracionAccion(r.valor.pendienteId))) {
                router.refresh();
                piso.avisar({ titulo: "Se deshizo", icono: "deshacer", tono: "acento" });
              }
            }),
        },
      });
      piso.preguntarSiDifiere(p, r.valor.pendienteId);
    });
  }

  return (
    <div className={clases("flex flex-col", enInspector ? "gap-3.5" : "gap-4 pb-4")}>
      {!enInspector ? (
        <div className="flex items-center gap-3 px-1 pt-1">
          <CajaCama cama={p.cama} ajena={camaAjena(p)} fuera={!!p.fuera} espera={p.espera_cama} />
          <div className="flex min-w-0 flex-col">
            <h2 className="truncate text-titulo-2 font-bold text-texto select-text">
              {p.paciente.nombre}
            </h2>
            <p className="truncate text-subencabezado text-texto-secundario">{lineaIdentidad(p)}</p>
          </div>
        </div>
      ) : null}

      <div className="flex flex-col gap-1 px-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">{alergiasLinea}</div>
        {/* El estado a la vista. Ya no se cambia a mano (Ángel, 3 dic, 0422): cambia solo. */}
        <p
          data-estado-ficha=""
          className="flex min-w-0 items-center gap-2 text-subencabezado text-texto-secundario"
        >
          {/* «Recién ingresado» es una marca que convive con el estado (Ángel, 4 dic). */}
          {p.recienIngresado ? <MarcaRecienIngresado /> : null}
          <span className="min-w-0 truncate">
            <span className="font-semibold text-texto" suppressHydrationWarning>
              {textoEstadoProgramado(
                ETIQUETA_ESTADO[p.estadoEfectivo],
                p.estadoEfectivo,
                p.quirofano,
                p.cirugia?.fecha_programada,
                abiertaEn,
                false,
              )}
            </span>
            {p.estado_motivo && (p.estadoEfectivo === p.estado || noAptoVigente(p.valoraciones))
              ? ` · ${p.estado === "alta_demorada" ? causaDeDemora(p.estado_motivo) : p.estado_motivo}`
              : ""}
          </span>
        </p>
        {/* Operado tal día, tal procedimiento; y la suspensión vigente (E1, Q3B). */}
        <QuirofanoEnFicha q={p.quirofano} pendientes={p.pendientes} />
        {/* Programado al que le salió algo serio: sigue programado; la burbuja se cierra (0640). */}
        <BurbujaReprogramar estanciaId={p.estancia_id} texto={p.sugerirReprogramar} />
        {/* Programado con Hb para transfundir o glucosa no operable (0960): letrero rojo, sin desprogramar. */}
        <LetreroLabsAlterados
          motivos={p.labs_alterados?.alterado ? p.labs_alterados.motivos.map((m) => m.texto) : null}
        />
        {/* «Programar de todos modos» vigente (0960): quién, por qué y con qué valor. */}
        {leyendaLabsAlterados(p.protocolo) ? (
          <EnlaceTransicion
            href={`/censo/${p.estancia_id}/sin-protocolo`}
            transicion="presentar"
            data-marca-labs-alterados=""
            className="flex items-start gap-1.5 text-subencabezado font-semibold text-rojo-texto"
          >
            <Icono nombre="atencion" tamano={15} grosor={2.4} className="mt-0.5 shrink-0" />
            <span className="min-w-0">{leyendaLabsAlterados(p.protocolo)}</span>
          </EnlaceTransicion>
        ) : null}
        {/* Camino 2 (0641): la marca visible, o la salida discreta para jefe y médicos de base. */}
        {leyendaSinProtocolo(p.protocolo) ? (
          <EnlaceTransicion
            href={`/censo/${p.estancia_id}/sin-protocolo`}
            transicion="presentar"
            data-marca-sin-protocolo=""
            className="flex items-start gap-1.5 text-subencabezado font-semibold text-naranja-texto"
          >
            <Icono nombre="atencion" tamano={15} grosor={2.4} className="mt-0.5 shrink-0" />
            <span className="min-w-0">
              {leyendaSinProtocolo(p.protocolo)}
              <span className="block font-normal text-texto-secundario">
                Le falta:{" "}
                {(p.protocolo?.sin_protocolo_completo?.faltan ?? []).map((m) => m.texto).join(", ")}
              </span>
            </span>
          </EnlaceTransicion>
        ) : null}
        {ofrecerSinProtocolo(p.protocolo, piso.rol) ? (
          <EnlaceTransicion
            href={`/censo/${p.estancia_id}/sin-protocolo`}
            transicion="presentar"
            data-programar-sin-protocolo=""
            className="self-start text-pie font-semibold text-acento"
          >
            {accionSinProtocolo(p.protocolo)}…
          </EnlaceTransicion>
        ) : null}
        {p.grave ? (
          <p className="flex items-center gap-1.5 text-subencabezado font-semibold text-rojo-texto">
            <Icono nombre="atencion" tamano={15} grosor={2.4} />
            <span className="min-w-0">Grave{p.grave_motivo ? ` · ${p.grave_motivo}` : ""}</span>
          </p>
        ) : null}
        {(["vpo", "vpa"] as const).map((k) => {
          const v = p.valoraciones[k];
          if (v?.resultado !== "no_apto") return null;
          return (
            <p
              key={k}
              className="flex items-start gap-1.5 text-subencabezado font-semibold text-rojo-texto"
            >
              <Icono nombre="estetoscopio" tamano={15} grosor={2.2} className="mt-0.5 shrink-0" />
              <span className="min-w-0">
                {k.toUpperCase()} no apto{v.nota ? `: ${v.nota}` : " (sin motivo escrito)"}
              </span>
            </p>
          );
        })}
        {/* «Se opera aceptando el riesgo»: entra como urgencia, con la nota del jefe. */}
        {urgencia ? (
          <p
            data-urgencia-ficha=""
            className="flex items-start gap-1.5 text-subencabezado font-semibold text-rojo-texto"
          >
            <Icono nombre="atencion" tamano={15} grosor={2.4} className="mt-0.5 shrink-0" />
            <span className="min-w-0">
              Urgencia · se opera aceptando el riesgo: {urgencia.nota}
            </span>
          </p>
        ) : null}
        {pelota ? (
          <p data-pelota-ficha={pelota.pelota} className="text-subencabezado text-texto-secundario">
            <span className="font-semibold text-texto" suppressHydrationWarning>
              {pelota.texto}
            </span>
            <span suppressHydrationWarning>
              {` · ${pelota.detalle}`}
              {totalPelota ? ` · ${totalPelota}` : ""}
            </span>
          </p>
        ) : null}
        {antiguas.map((a) => (
          <p
            key={a.tipo}
            data-valoracion-antigua-ficha={a.tipo}
            className="flex flex-wrap items-center gap-x-2 gap-y-1 text-subencabezado text-amarillo-texto"
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <Icono nombre="estetoscopio" tamano={15} grosor={2.2} className="shrink-0" />
              {a.texto}
            </span>
            {piso.rol ? (
              <button
                type="button"
                disabled={ocupado}
                onClick={() => pedirRevaloracion(a.tipo)}
                className="min-h-11 font-semibold text-acento active:opacity-60 disabled:opacity-40"
              >
                Pedir revaloración
              </button>
            ) : null}
          </p>
        ))}
      </div>

      {/* Arriba de todo lo demás: lo que dejó la valoración, escrito a mano (entrega 1). */}
      <Recomendaciones
        recomendaciones={recomendaciones}
        acciones={
          piso.rol
            ? recomendaciones.map((r) => (
                <EditarRecomendaciones
                  key={r.valoracionId}
                  recomendacion={r}
                  paciente={p.paciente.nombre}
                />
              ))
            : null
        }
      />

      {p.fuera ? (
        <TarjetaFuera
          f={p.fuera}
          estanciaId={p.estancia_id}
          nombre={p.paciente.nombre}
          cama={p.cama}
        />
      ) : null}
      {p.espera_cama ? (
        <TarjetaEspera
          e={p.espera_cama}
          estanciaId={p.estancia_id}
          nombre={p.paciente.nombre}
          reloj={
            p.relojMeta && p.meta_tiempo
              ? {
                  nombre: p.relojMeta.nombre,
                  horas: p.relojMeta.horas,
                  meta: Number(p.meta_tiempo.horas_rojo),
                  nivel: p.relojMeta.nivel,
                }
              : null
          }
        />
      ) : null}

      <ControlSegmentado
        etiqueta="Secciones de la ficha"
        valor={pestana}
        alCambiar={(v) => setPestana(v as "resumen" | "estudios")}
        anchoCompleto
        opciones={[
          { valor: "resumen", etiqueta: "Resumen" },
          {
            valor: "estudios",
            etiqueta: (
              <span className="inline-flex items-center gap-1.5">
                Estudios y labs
                {totalAdjuntos(p) > 0 ? (
                  <span className="inline-flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full bg-relleno-fuerte px-1 text-leyenda-2 font-semibold tabular-nums">
                    {totalAdjuntos(p)}
                  </span>
                ) : null}
              </span>
            ),
            etiquetaAccesible:
              totalAdjuntos(p) > 0
                ? `Estudios y laboratorios, ${totalAdjuntos(p)} ${totalAdjuntos(p) === 1 ? "adjunto" : "adjuntos"}`
                : "Estudios y laboratorios",
          },
        ]}
      />

      {pestana === "estudios" ? (
        <div className="flex flex-col gap-6">
          <Laboratorios p={p} />
          <SeccionFotosDePendientes estanciaId={p.estancia_id} paciente={p.paciente.nombre} />
          <SeccionAdjuntos p={p} />
        </div>
      ) : (
        <>
          <BotonSiguientePaso
            paso={
              // El jefe y el médico de base asignan primero (completar es secundario, 1000).
              (piso.rol === "medico_base" || piso.rol === "jefe") &&
              paso.accion === "resolver_pendientes"
                ? { ...paso, texto: paso.texto.replace(/^Resolver/, "Asignar") }
                : paso
            }
            estanciaId={p.estancia_id}
            alTocar={paso.accion === "resolver_pendientes" ? resolverDesdePaso : undefined}
            ocupado={ocupado}
          />
          {paso.accion === "egresar" ? (
            // Ya puede irse (0422): la causa de que siga se anota aparte (la alta demorada llega
            // sola a las 24 h) y, si empeoró, «Actualizar hoy» lo regresa a en evolución.
            <div className="-mt-2 flex flex-wrap items-center justify-center">
              {p.estado !== "alta_demorada" ? (
                <EnlaceTransicion
                  href={`/censo/${p.estancia_id}/alta-demorada`}
                  transicion="presentar"
                  data-por-que-no-se-ha-ido=""
                  className="px-3 py-2.5 text-subencabezado font-semibold text-acento"
                >
                  {p.estadoEfectivo === "alta_demorada"
                    ? "¿Por qué no se ha ido?"
                    : "¿No puede irse aún?"}
                </EnlaceTransicion>
              ) : null}
              <EnlaceTransicion
                href={`/censo/${p.estancia_id}/actualizar`}
                transicion="presentar"
                data-empeoro=""
                className="px-3 py-2.5 text-subencabezado font-semibold text-acento"
              >
                ¿Empeoró? Actualizar hoy
              </EnlaceTransicion>
            </div>
          ) : null}
          {deAlta(p) ? <TarjetaDeAlta p={p} /> : null}
          {p.manejo_conjunto ? <TarjetaManejoConjunto p={p} conjunto={p.manejo_conjunto} /> : null}
          <AccionesFicha
            p={p}
            // La alta demorada guardada egresa con «Ya se fue» de su tarjeta (un solo botón, p20).
            egresarEsPrincipal={paso.accion === "egresar" || esDemoraGuardada(p)}
            alAgregar={() => setModalAgregar(true)}
            alDarDeAlta={darDeAltaALaVista ? () => setParaCuando(true) : undefined}
            alAgregarPrioritario={
              piso.esJefe
                ? () =>
                    setHojaPrioritario({
                      tipo: "crear",
                      estanciaId: p.estancia_id,
                      p,
                      operado: p.operado,
                    })
                : undefined
            }
          />
          <BloquePrioritarioFicha
            prioritarios={pendientes.flatMap((x) => (x.prioritario ? [x.prioritario] : []))}
            soyResidente={pendientes.some((x) => x.prioritario?.soyResidente)}
            ahora={abiertaEn.toISOString()}
            extremo={
              piso.esJefe
                ? (x) => <QuitarPrioridad prioridadId={x.id} texto={textoDe(x)} />
                : undefined
            }
          />
          {p.anulableHasta ? (
            <AnularIngreso
              estanciaId={p.estancia_id}
              anulableHasta={p.anulableHasta}
              alAnular={() => {
                piso.avisar({
                  titulo: "Ingreso anulado",
                  mensaje: `${p.paciente.nombre} · no cuenta en el censo ni en ninguna estadística`,
                  icono: "deshacer",
                  tono: "acento",
                });
                router.refresh();
              }}
            />
          ) : null}

          <div id={idPendientes} className="flex flex-col gap-4">
            {errorHistorial && !historial ? (
              // Lo abierto sigue a la vista (viene con el censo); falta lo ya hecho.
              <ErrorDeLectura
                que="lo ya hecho de sus pendientes"
                error={errorHistorial}
                alReintentar={recargarHistorial}
              />
            ) : null}
            {protocolo.length > 0 ? (
              <SeccionPlegableFicha
                seccion="protocolo"
                secciones={secciones}
                titulo="Protocolo prequirúrgico"
                etiqueta="Protocolo prequirúrgico"
                // Abierta, la cuenta (los nombres están a la vista); plegada, qué le falta.
                resumen={
                  !secciones.abierta("protocolo")
                    ? resumenProtocolo(faltanProtocolo)
                    : abiertosProtocolo.length > 0 || vencidoProtocolo
                      ? `${hechosProtocolo} de ${protocolo.length} hechos`
                      : "Completo"
                }
                textoResumen={resumenProtocolo(faltanProtocolo)}
              >
                {protocolo.map((x) =>
                  x.tipo === "abierto" ? (
                    filaAbierta(x.p)
                  ) : (
                    <FilaHecha
                      key={x.r.id}
                      r={x.r}
                      optimista={x.tipo === "optimista"}
                      alAbrir={() => setDetalle(x.r.id)}
                    />
                  ),
                )}
              </SeccionPlegableFicha>
            ) : null}
            {rxControl.length > 0 ? (
              <ResultadoCirugia
                filas={rxControl}
                fotos={fotosPendientes ?? []}
                filaAbierta={filaAbierta}
                alAbrir={setDetalle}
                estanciaId={p.estancia_id}
                paciente={p.paciente.nombre}
              />
            ) : null}
            <SeccionPlegableFicha
              seccion="pendientes"
              secciones={secciones}
              // Abierta, la cuenta en el título y cómo se usa; plegada, cuántos y cuántos
              // prioritarios (en rojo, como su marca), sin repetir la cuenta.
              titulo={
                secciones.abierta("pendientes")
                  ? `Pendientes · ${abiertosOtros.length}`
                  : "Pendientes"
              }
              etiqueta={`Pendientes · ${abiertosOtros.length}`}
              resumen={
                !secciones.abierta("pendientes") ? (
                  <>
                    {resumenDePendientes.texto}
                    {resumenDePendientes.prioritarios ? (
                      <span data-resumen-prioritarios="" className="font-semibold text-rojo-texto">
                        {` · ${resumenDePendientes.prioritarios}`}
                      </span>
                    ) : null}
                  </>
                ) : abiertosOtros.length > 0 ? (
                  // El jefe y el médico de base asignan (a1-ver-y-asignar).
                  piso.rol === "jefe" || piso.rol === "medico_base" ? (
                    "Toca para asignar"
                  ) : (
                    "Toca para resolver"
                  )
                ) : null
              }
              textoResumen={lineaPendientes(resumenDePendientes)}
            >
              {abiertosOtros.length === 0 ? (
                <FilaLista titulo={<span className="text-texto-secundario">Sin pendientes</span>} />
              ) : (
                abiertosOtros.map((x) => {
                  const s = serieDePendiente(evolucion, x.id);
                  if (!s || !evolucion) return filaAbierta(x);
                  return [
                    filaAbierta(x, "after:hidden"),
                    <LineaDeSerie
                      key={`serie-${x.id}`}
                      serie={s}
                      reloj={evolucion}
                      alAbrir={() => setSerieAbierta(s.id)}
                    />,
                  ];
                })
              )}
              <FilaDesdeElPase
                historial={historial}
                alAbrir={() => setVerOtros(true)}
                agrupar={agruparCompletados}
              />
              {otrosCompletados.length > 0 ? (
                <FilaLista
                  icono="reloj"
                  colorIcono="gris"
                  titulo="Otros pendientes completados"
                  valor={String(completadosJuntos.length)}
                  onClick={() => setVerOtros(true)}
                />
              ) : null}
              {anulados.length > 0 ? (
                <FilaLista
                  icono="basura"
                  colorIcono="gris"
                  titulo={<span className="text-texto-secundario">Anulados</span>}
                  valor={String(anulados.length)}
                  onClick={() => setVerAnulados(true)}
                />
              ) : null}
            </SeccionPlegableFicha>
            {/* Lo que se repite (0599): su tira, las omisiones y sus controles. */}
            <SeccionSeries
              estanciaId={p.estancia_id}
              version={p.pendientes.map((x) => x.id).join(",")}
              alVerEvolucion={setSerieAbierta}
            />
          </div>
          {/* Las hojas de fotos comparten lo abierto (una apertura por foto); al cerrarse todas,
              se libera la memoria. */}
          <ProveedorImagenes
            activo={verOtros || verAnulados || detalle !== null || serieAbierta !== null}
          >
            <OtrosCompletados
              abierto={verOtros}
              alCerrar={() => setVerOtros(false)}
              otros={otrosCompletados}
              alElegir={(r) => setDetalle(r.id)}
              paciente={p.paciente.nombre}
              historial={historial}
              evolucion={evolucion}
              alVerSerie={setSerieAbierta}
            />
            <OtrosCompletados
              abierto={verAnulados}
              alCerrar={() => setVerAnulados(false)}
              otros={anulados}
              alElegir={(r) => setDetalle(r.id)}
              paciente={p.paciente.nombre}
              titulo="Anulados"
            />
            <DetallePendiente
              r={renglonDetalle}
              alCerrar={() => setDetalle(null)}
              estanciaId={p.estancia_id}
              paciente={p.paciente.nombre}
              alCambiar={() => {
                recargarHistorial();
                router.refresh();
              }}
              alVerEstudios={() => {
                setDetalle(null);
                setVerOtros(false);
                setPestana("estudios");
              }}
              reloj={evolucion}
            />
            <HojaEvolucion
              serie={evolucion?.series.find((s) => s.id === serieAbierta) ?? null}
              reloj={evolucion}
              alCerrar={() => setSerieAbierta(null)}
              alAnular={() => {
                recargarEvolucion();
                recargarHistorial();
              }}
            />
          </ProveedorImagenes>

          <p className="px-1 text-subencabezado text-texto-secundario">
            <button
              type="button"
              aria-label={`Corregir diagnóstico: ${textoDiagnostico(p)}`}
              onClick={() => setModalDx(true)}
              className="inline text-left select-text hover:text-texto"
              data-diagnostico=""
            >
              {textoDiagnostico(p)}
            </button>
            {p.medico_tratante?.nombre ? ` · ${p.medico_tratante.nombre}` : ""}
          </p>

          {totalAdjuntos(p) > 0 ? (
            // Acceso rápido sin cambiar de pestaña; no descarga nada hasta que se toca.
            <TiraEstudios
              key={p.estancia_id}
              estanciaId={p.estancia_id}
              conteo={p.adjuntos}
              esJefe={piso.esJefe}
              className="px-1"
            />
          ) : null}

          <button
            type="button"
            aria-expanded={mas}
            aria-controls={idMas}
            onClick={() => secciones.alternar("mas")}
            className="esquina-continua boton-resorte flex min-h-fila w-full items-center gap-3 rounded-grupo bg-superficie px-4 text-left"
          >
            <span className="flex-1 text-encabezado font-semibold text-texto">Más</span>
            <span className="truncate text-pie text-texto-secundario">
              protocolo, alta voluntaria, grave, cama, valoraciones, datos
            </span>
            <FlechaPlegable abierta={mas} animar={secciones.animar("mas")} />
          </button>

          {/* Crece en su lugar con el mismo resorte que protocolo y pendientes. Plegado no ocupa el
              hueco de la columna (margen negativo; el primer grupo lo devuelve al abrir). */}
          <div
            id={idMas}
            className={clases(
              clasesCuerpoPlegable(mas, secciones.animar("mas")),
              enInspector ? "-mt-3.5" : "-mt-4",
            )}
          >
            {masMontado ? (
              <div
                className={clases(
                  "flex min-h-0 flex-col gap-6 overflow-hidden",
                  enInspector ? "[&>:first-child]:mt-3.5" : "[&>:first-child]:mt-4",
                )}
              >
                <Lista titulo="Acciones">
                  {/* «Iniciar protocolo quirúrgico» o «Volver a pedir el protocolo» (0510): lo que
                      falta o venció; lo ya pedido no se duplica. */}
                  <FilaAccion
                    href={`/censo/${p.estancia_id}/iniciar-protocolo`}
                    icono="tijeras"
                    color="azul"
                    titulo={TITULO_ACCION_PROTOCOLO[accionProtocolo(p)]}
                    detalle={
                      accionProtocolo(p) === "iniciar"
                        ? "Laboratorios, ECG, tele de tórax, radiografía y valoraciones"
                        : "Lo que falta o venció · sin duplicar lo pedido"
                    }
                  />
                  {/* Formatos imprimibles (0391): emitir sin pendiente o reimprimir. */}
                  <FilaLista
                    icono="imprimir"
                    colorIcono="azul"
                    titulo="Formatos"
                    detalle="Solicitudes, consentimiento, vale de material y hemoderivados"
                    chevron
                    onClick={() =>
                      piso.abrirFormatos({ estanciaId: p.estancia_id, paciente: p.paciente.nombre })
                    }
                  />
                  <FilaLista
                    icono="lapiz"
                    colorIcono="gris"
                    titulo="Corregir diagnóstico"
                    detalle={textoDiagnostico(p)}
                    onClick={() => setModalDx(true)}
                  />
                  {/* Alta voluntaria a la vista (Ángel, 3 dic): el egreso con ese tipo ya elegido;
                      si debe protocolo, se cierra como «ya no aplica» al egresar (0421). */}
                  <FilaAccion
                    href={`/censo/${p.estancia_id}/egreso?tipo=alta_voluntaria`}
                    icono="lapiz"
                    color="gris"
                    titulo="Alta voluntaria"
                    detalle="A petición del paciente o familiar · egreso"
                  />
                  {p.grave ? (
                    <FilaLista
                      icono="atencion"
                      colorIcono="gris"
                      titulo="Quitar grave"
                      detalle="Queda registrado a tu nombre"
                      onClick={quitarGrave}
                      deshabilitada={ocupado}
                    />
                  ) : (
                    // Un solo camino para marcar grave: el embudo (motivos de un toque u otro escrito).
                    <FilaAccion
                      href={`/censo/${p.estancia_id}/grave`}
                      icono="atencion"
                      color="rojo"
                      titulo="Marcar grave"
                      detalle="Con motivo"
                    />
                  )}
                  <FilaAccion
                    href={`/censo/${p.estancia_id}/cama`}
                    icono="cama"
                    color="azul"
                    titulo="Cambiar de cama"
                    detalle={textoCama(p.cama, camaAjena(p), p.espera_cama, !!p.fuera)}
                  />
                  <FilaAccion
                    href={`/censo/${p.estancia_id}/tercer-nivel`}
                    icono="ambulancia"
                    color="naranja"
                    titulo="Traslado a otra unidad"
                    detalle={
                      p.envio_tercer_nivel
                        ? `En curso${p.envio_tercer_nivel.destino ? ` · ${p.envio_tercer_nivel.destino}` : ""}${p.envio_tercer_nivel.folio ? ` · folio ${p.envio_tercer_nivel.folio}` : ""}`
                        : "Fecha, hora y folio"
                    }
                  />
                  <FilaAccion
                    href={`/censo/${p.estancia_id}/otro-servicio`}
                    icono="edificio"
                    color="morado"
                    titulo="Otro servicio"
                    detalle={
                      p.manejo_conjunto
                        ? `Ahora: ${textoManejoConjunto(p.manejo_conjunto)}`
                        : "¿Manejo conjunto o pasa a su cargo?"
                    }
                  />
                  {p.manejo_conjunto || camaAjena(p) ? (
                    <FilaAccion
                      href={`/censo/${p.estancia_id}/regresa`}
                      icono="entrar"
                      color="azul"
                      titulo="Regresa a Ortopedia"
                      detalle={
                        camaAjena(p)
                          ? `Elige su cama de Ortopedia · ahora ${p.cama ?? "sin cama"}`
                          : `Se queda en la ${p.cama ?? "misma"} o elige otra`
                      }
                    />
                  ) : null}
                </Lista>

                {piso.esJefe ? (
                  <Lista titulo="Solo el jefe">
                    <FilaLista
                      icono="persona"
                      colorIcono="indigo"
                      titulo="Reasignar médico tratante"
                      detalle={`Ahora: ${p.medico_tratante?.nombre ?? "sin asignar"}${p.tratanteTemporal ? " (temporal)" : ""}`}
                      onClick={() => setModalReasignar(true)}
                    />
                    <FilaLista
                      icono="deshacer"
                      colorIcono="gris"
                      titulo="Retirar por error"
                      detalle="Sale del censo sin egreso; se puede restituir"
                      onClick={() => setModalRetirar(true)}
                    />
                  </Lista>
                ) : null}

                <Valoraciones p={p} />

                {p.relojMeta && p.meta_tiempo ? (
                  <div className="esquina-continua flex items-center gap-4 rounded-grupo bg-superficie p-4">
                    <RelojFractura
                      horas={Math.round(p.relojMeta.horas)}
                      amarillo={Number(p.meta_tiempo.horas_amarillo)}
                      rojo={Number(p.meta_tiempo.horas_rojo)}
                      tamano={56}
                    />
                    <div className="min-w-0">
                      <p className="text-encabezado text-texto">{p.relojMeta.nombre}</p>
                      <p className="text-pie text-texto-secundario">
                        {p.relojMeta.detenido
                          ? "Hasta la entrada a quirófano"
                          : inicioRelojMeta(p) !== p.ingreso_en
                            ? `Desde la llegada a urgencias (${horaCorta(inicioRelojMeta(p))})`
                            : p.llegada_aproximada
                              ? "Desde el ingreso (no se supo la llegada a urgencias)"
                              : "Desde el ingreso"}{" "}
                        · meta: cirugía antes de {Number(p.meta_tiempo.horas_rojo)} h
                      </p>
                    </div>
                  </div>
                ) : null}

                {p.salidas_unidad?.length ? (
                  <Lista titulo={`Salidas de la unidad · ${p.salidas_unidad.length}`}>
                    {p.salidas_unidad.map((x) => (
                      <FilaLista
                        key={x.id}
                        icono="salir"
                        colorIcono="gris"
                        titulo={queYDonde(x)}
                        detalle={[
                          textoHistorialSalida(x),
                          x.creado_por?.nombre ? `salida: ${x.creado_por.nombre}` : null,
                          x.cierre === "regreso" && x.cerrada_por?.nombre
                            ? `regreso: ${x.cerrada_por.nombre}`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      />
                    ))}
                  </Lista>
                ) : null}

                <Lista titulo="Datos">
                  <FilaLista
                    titulo="NSS"
                    valor={
                      <span className="select-text">
                        {p.paciente.nss_completo ?? p.paciente.nss ?? "Provisional"}
                      </span>
                    }
                    accesorio={
                      p.paciente.nss ? (
                        <button
                          type="button"
                          aria-label={`Copiar NSS ${p.paciente.nss}`}
                          onClick={() =>
                            void copiar(p.paciente.nss_completo ?? p.paciente.nss!, "NSS copiado")
                          }
                          className="boton-resorte relative -mr-1 inline-flex size-8 items-center justify-center rounded-full text-acento after:absolute after:-inset-1.5 after:content-[''] hover:bg-relleno"
                        >
                          <Icono nombre="copiar" tamano={16} />
                        </button>
                      ) : undefined
                    }
                  />
                  <FilaLista titulo="Agregado" valor={p.paciente.agregado ?? "—"} />
                  <FilaLista
                    titulo="Cama"
                    valor={textoCama(p.cama, camaAjena(p), p.espera_cama, !!p.fuera)}
                  />
                  <FilaLista
                    titulo="Ingreso"
                    valor={`${fechaCorta(p.ingreso_en)} ${hora(p.ingreso_en)} · ${ETIQUETA_VIA[p.via_ingreso]}`}
                  />
                  {p.ingreso?.por?.nombre ? (
                    // Quién lo ingresó; si es residente, con su grado y guardia ("R2 · Guardia A").
                    <FilaLista
                      titulo="Ingresó"
                      valor={p.ingreso.por.nombre}
                      detalle={detalles[p.ingreso.por.id]}
                    />
                  ) : null}
                  <FilaLista
                    titulo="Médico tratante"
                    valor={p.medico_tratante?.nombre ?? "Sin asignar"}
                    detalle={
                      p.suplenciaTexto ??
                      (p.tratanteTemporal && p.medico_tratante
                        ? [detalles[p.medico_tratante.id], "temporal"].filter(Boolean).join(" · ")
                        : undefined)
                    }
                  />
                  <FilaLista
                    titulo="Estado"
                    valor={ETIQUETA_ESTADO[p.estadoEfectivo]}
                    detalle={
                      [
                        p.estado === "alta_demorada"
                          ? causaDeDemora(p.estado_motivo)
                          : p.estado_motivo,
                        `desde ${fechaCorta(p.estado_desde)}`,
                      ]
                        .filter(Boolean)
                        .join(" · ") || undefined
                    }
                  />
                  {p.comorbilidades.length > 0 ? (
                    <FilaLista
                      titulo="Crónicas"
                      valor={[...p.comorbilidades, p.comorbilidad_otra].filter(Boolean).join(", ")}
                    />
                  ) : null}
                  {p.estudios_imagen.length > 0 ? (
                    <FilaLista titulo="Imagen" valor={p.estudios_imagen.join(", ")} />
                  ) : null}
                  {p.paciente.tipo_sangre ? (
                    <FilaLista titulo="Tipo de sangre" valor={p.paciente.tipo_sangre} />
                  ) : null}
                  {p.manejo_inicial ? (
                    <FilaLista titulo="Manejo inicial" detalle={p.manejo_inicial} />
                  ) : null}
                  {p.tratamiento_requerido ? (
                    <FilaLista titulo="Requiere" detalle={p.tratamiento_requerido} />
                  ) : null}
                </Lista>

                <Registro estanciaId={p.estancia_id} />

                <Boton
                  icono="copiar"
                  variante="tintado"
                  ancho="completo"
                  onClick={() => void copiar(textoCopia(p), "Datos del paciente copiados")}
                >
                  Copiar datos
                </Boton>
              </div>
            ) : null}
          </div>
        </>
      )}

      <HojaPrioritario
        objetivo={hojaPrioritario}
        paciente={p.paciente.nombre}
        alCerrar={() => setHojaPrioritario(null)}
      />
      <AgregarPendiente abierto={modalAgregar} alCerrar={() => setModalAgregar(false)} p={p} />
      <CorregirDiagnostico abierto={modalDx} alCerrar={() => setModalDx(false)} p={p} />
      <HojaParaCuando abierto={paraCuando} alCerrar={() => setParaCuando(false)} p={p} />
      {piso.esJefe ? (
        <>
          <Reasignar abierto={modalReasignar} alCerrar={() => setModalReasignar(false)} p={p} />
          <Retirar abierto={modalRetirar} alCerrar={() => setModalRetirar(false)} p={p} />
        </>
      ) : null}
    </div>
  );
}

/**
 * Acciones de la ficha a la mano (mesa de Piso, propuesta 7; entrevista del 2-dic): bajo el botón
 * azul de «qué sigue», que sigue siendo el único principal, una fila compacta de secundarias:
 * Agregar pendiente, Sale de la unidad y Egresar (antes al fondo, dentro de «Más»). Egresar no se
 * repite cuando ya es el botón azul; Sale de la unidad, solo con su cama propia y en la unidad.
 */
function AccionesFicha({
  p,
  egresarEsPrincipal,
  alAgregar,
  alAgregarPrioritario,
  alDarDeAlta,
}: {
  p: PacienteDelCenso;
  egresarEsPrincipal: boolean;
  alAgregar: () => void;
  /** Solo el jefe (o su suplente): «Agregar pendiente prioritario» (0380). */
  alAgregarPrioritario?: () => void;
  /** Solo con el paciente al corriente (0530): «Dar de alta» a la vista. */
  alDarDeAlta?: () => void;
}) {
  const salir = !p.fuera && !camaAjena(p);
  const n = 1 + (alAgregarPrioritario ? 1 : 0) + (salir ? 1 : 0) + (egresarEsPrincipal ? 0 : 1);
  const estilo =
    "boton-resorte esquina-continua flex min-h-[3.25rem] flex-col items-center justify-center gap-0.5 rounded-[1.125rem] bg-relleno px-1.5 py-1.5 text-center text-pie leading-tight font-semibold text-acento active:bg-relleno-fuerte";
  return (
    <div
      role="group"
      aria-label="Acciones del paciente"
      data-acciones-ficha=""
      className={clases(
        "-mt-1 grid gap-2",
        n === 4
          ? "grid-cols-2 sm:grid-cols-4"
          : n === 3
            ? "grid-cols-3"
            : n === 2
              ? "grid-cols-2"
              : "grid-cols-1",
      )}
    >
      {alDarDeAlta ? (
        // Ángel, 4-dic: al corriente (sin nada vivo), el alta a la vista; no dentro de «＋ Pendiente».
        <BotonDarDeAlta alTocar={alDarDeAlta} className="col-span-full" />
      ) : null}
      {iniciarProtocoloALaVista(p) ? (
        // El infectado que no mejora (Ángel, t3): en evolución y sin protocolo, a un toque.
        <EnlaceTransicion
          href={`/censo/${p.estancia_id}/iniciar-protocolo`}
          transicion="presentar"
          data-accion-ficha="iniciar-protocolo"
          className={clases(estilo, "col-span-full flex-row gap-2")}
        >
          <Icono nombre="tijeras" tamano={18} grosor={2.2} />
          {TITULO_ACCION_PROTOCOLO.iniciar}
        </EnlaceTransicion>
      ) : null}
      {/* Ronda del 2-dic (punto 15): a la vista y a un toque, no al final de la lista. */}
      <button type="button" data-agregar-pendiente="" onClick={alAgregar} className={estilo}>
        <Icono nombre="mas" tamano={18} grosor={2.4} />
        Agregar pendiente
      </button>
      {alAgregarPrioritario ? (
        <button
          type="button"
          data-agregar-prioritario=""
          onClick={alAgregarPrioritario}
          className={clases(estilo, "text-rojo-texto")}
        >
          <Icono nombre="bandera" tamano={18} grosor={2.2} />
          Agregar pendiente prioritario
        </button>
      ) : null}
      {salir ? (
        // Estado temporal: su cama queda apartada (no es "Pasa a otro servicio").
        <EnlaceTransicion
          href={`/censo/${p.estancia_id}/fuera`}
          transicion="presentar"
          data-accion-ficha="fuera"
          className={estilo}
        >
          <Icono nombre="salir" tamano={18} grosor={2.2} />
          Sale de la unidad
        </EnlaceTransicion>
      ) : null}
      {egresarEsPrincipal ? null : (
        <EnlaceTransicion
          href={`/censo/${p.estancia_id}/egreso`}
          transicion="presentar"
          data-accion-ficha="egresar"
          className={estilo}
        >
          <Icono nombre="puerta" tamano={18} grosor={2.2} />
          Egresar
        </EnlaceTransicion>
      )}
    </div>
  );
}

function FilaAccion({
  href,
  icono,
  color,
  titulo,
  detalle,
}: {
  href: string;
  icono: Parameters<typeof IconoRecuadro>[0]["icono"];
  color: Parameters<typeof IconoRecuadro>[0]["color"];
  titulo: string;
  detalle?: string;
}) {
  return (
    <FilaLista
      href={href}
      transicion="presentar"
      icono={icono}
      colorIcono={color}
      titulo={titulo}
      detalle={detalle}
    />
  );
}

/**
 * «Agregar pendiente» (z1, lista de ajustes; n1, un solo camino: Ángel 6-dic;
 * docs/especificacion/agregar-pendiente.md): el campo «Pendiente»; al escribir la primera letra,
 * «Tipo» con su lista ya desplegada (el icono de cada tipo, «Pendiente simple» elegido); lo que pide
 * el tipo elegido en el mismo grupo; UN grupo de renglones (Para · Prioritario · Se repite, con lo
 * suyo) y «Agregar». Sin rápidos: «no nos sirve de nada un pendiente aplicado rápido si los demás no
 * saben qué es». Igual para jefe, médico de base y residente, cada uno con lo que le toca. Solo se
 * abre un renglón a la vez.
 */
export function AgregarPendiente({
  abierto,
  alCerrar,
  p,
  textoInicial,
}: {
  abierto: boolean;
  alCerrar: () => void;
  p: PacienteDelCenso;
  /** Lo ya escrito en otro lado (el renglón de agregar del pase): la hoja abre con ello. */
  textoInicial?: string;
}) {
  const piso = usePiso();
  const [texto, setTexto] = useState("");
  const [escrito, setEscrito] = useState<EstadoEscrito>(ESCRITO_INICIAL);
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();
  const servicios = useServicios(abierto);
  // Médico de base (0352): lo que agrega queda a su nombre y lo puede asignar a un residente.
  const pedido = usePedidoMedicoBase(abierto);
  // Jefe (a1, añadido B): a quién y si es prioritario, en el mismo paso.
  const delJefe = usePedidoDelJefe(abierto, piso.esJefe);
  // «Se repite» (0599): curación diaria con foto, glucemia cada turno… La pide cualquiera.
  const serie = useSerieNueva(abierto);
  const ocupado = guardando || pedido.pidiendo || delJefe.guardando || serie.guardando;
  // Lista de ajustes: solo un renglón abierto a la vez («Tipo», «Para», «Cada cuánto»…).
  const renglones = useRenglonAbierto(abierto);
  // Una clave por envío (q1, 0605): varios del mismo tipo valen, así que lo que evita duplicar un
  // doble toque o un reintento es esta clave; nace al abrir y se renueva tras guardar.
  const clave = useRef("");
  useEffect(() => {
    if (abierto) clave.current = crypto.randomUUID();
  }, [abierto]);

  // Cada apertura empieza en blanco: sin texto, «Pendiente simple», sin servicio ni paquetes.
  const [abiertoAntes, setAbiertoAntes] = useState(abierto);
  if (abierto !== abiertoAntes) {
    setAbiertoAntes(abierto);
    if (abierto) {
      setTexto(textoInicial ?? "");
      setEscrito(ESCRITO_INICIAL);
      setError(null);
    }
  }

  function escribir(nuevo: string) {
    // La primera letra hace aparecer «Tipo» con su lista ya abierta (Ángel: «sin tener que picarle
    // al tipo… para que así no se pase ese flujo»). Si se borra y se vuelve a escribir sin haber
    // elegido, se abre otra vez.
    if (!texto.trim() && nuevo.trim() && !escrito.elegida) renglones.abrir("tipo");
    setTexto(nuevo);
    setError(null);
  }
  function listo() {
    setTexto("");
    setError(null);
    alCerrar();
  }
  function enviar(que: PedidoPendiente) {
    if (serie.activa) {
      if (serie.falta) return setError(serie.falta);
      const para = piso.esJefe ? delJefe.para : pedido.medicoBase ? pedido.para : null;
      const lista = piso.esJefe ? delJefe.residentes : pedido.residentes;
      return serie.crear(
        p.estancia_id,
        que,
        {
          para,
          prioritario: piso.esJefe && delJefe.prioritario,
          nombrePara: lista.find((r) => r.id === para)?.nombre ?? null,
        },
        (r) => {
          if (!r.ok) return setError(r.error);
          listo();
          piso.preguntarSiDifiere(p);
        },
      );
    }
    if (delJefe.hayOpciones)
      return delJefe.agregar(p.estancia_id, que, (r) => {
        if (!r.ok) return setError(r.error);
        listo();
        piso.preguntarSiDifiere(p);
      });
    if (pedido.medicoBase)
      return pedido.pedir(p.estancia_id, que, (r) => {
        if (!r.ok) return setError(r.error);
        listo();
        piso.preguntarSiDifiere(p);
      });
    iniciar(async () => {
      const r = await crearPedidoAccion(p.estancia_id, que, clave.current || crypto.randomUUID());
      if (!r.ok) {
        if (r.sesionVencida) piso.revisar(r);
        setError(r.error);
        return;
      }
      clave.current = crypto.randomUUID();
      piso.avisar({
        titulo: piso.esJefe ? "Pendiente asignado al equipo" : "Pendiente agregado",
        mensaje: r.valor.nombre,
        icono: "mas",
        tono: "acento",
      });
      listo();
      piso.preguntarSiDifiere(p, r.valor.id);
    });
  }
  const tipoSangreExpediente = p.paciente.tipo_sangre;
  const serieTipos = {
    activa: serie.activa,
    exigeFoto: serie.opciones.exigeFoto,
    admite: serie.admite,
  };
  // El tipo elegido no se puede pedir con «Se repite» (la serie no lo admite). Varios abiertos del
  // mismo tipo sí valen (q1).
  const noVa = porQueNoSePide(escrito.categoria, serieTipos, p);
  const porBoton = noVa ? null : pedidoEscrito(texto, escrito, !tipoSangreExpediente);
  function guardar() {
    if (porBoton) enviar(porBoton);
  }
  const descripcion = piso.esJefe
    ? `${p.paciente.nombre} · al equipo le aparece como nuevo, marcado como del jefe`
    : pedido.medicoBase
      ? `${p.paciente.nombre} · ${leyendaDeQuienPide(pedido.nombre)}`
      : p.paciente.nombre;
  return (
    <Modal
      abierto={abierto}
      alCerrar={alCerrar}
      titulo="Agregar pendiente"
      descripcion={descripcion}
      tamano="chico"
      cerrarConVelo={!texto}
      acciones={
        <>
          <Boton
            onClick={guardar}
            cargando={ocupado}
            disabled={!porBoton || Boolean(serie.falta)}
            data-agregar-pendiente=""
          >
            Agregar
          </Boton>
          <Boton variante="gris" onClick={alCerrar}>
            Cancelar
          </Boton>
        </>
      }
    >
      <form
        className="flex flex-col gap-3 pb-1"
        onSubmit={(e) => {
          e.preventDefault();
          guardar();
        }}
      >
        <Campo
          etiqueta="Pendiente"
          placeholder="Ej. Curación de herida quirúrgica cada 24 h"
          value={texto}
          onChange={(e) => escribir(e.target.value)}
          error={error ?? undefined}
          maxLength={300}
          autoFocus
          enterKeyHint="done"
          data-campo-pendiente=""
        />
        {hayPedidoEscrito(texto, escrito) ? (
          <TipoDelPendiente
            texto={texto}
            valor={escrito}
            alCambiar={setEscrito}
            servicios={servicios}
            renglones={renglones}
            serie={serieTipos}
            paciente={p}
            tipoSangreExpediente={tipoSangreExpediente}
            deshabilitado={ocupado}
            alUsarSugerencia={() => setTexto("")}
          />
        ) : null}
        {/* UN grupo: «Para» (jefe y médico de base), «Prioritario» (jefe) y «Se repite». */}
        <GrupoAjustes data-opciones-jefe={piso.esJefe ? "" : undefined} data-opciones-pendiente="">
          {piso.esJefe ? (
            <RenglonPara
              residentes={delJefe.residentes}
              para={delJefe.para}
              alElegir={delJefe.setPara}
              renglones={renglones}
              deshabilitado={ocupado}
              textoNadie="Sin asignar"
            />
          ) : pedido.medicoBase ? (
            <RenglonPara
              residentes={pedido.residentes}
              para={pedido.para}
              alElegir={pedido.setPara}
              renglones={renglones}
              deshabilitado={ocupado}
            />
          ) : null}
          {piso.esJefe ? <RenglonPrioritario pedido={delJefe} deshabilitado={ocupado} /> : null}
          <RenglonesSeRepite serie={serie} renglones={renglones} deshabilitado={ocupado} />
        </GrupoAjustes>
        <PieSeRepite serie={serie} />
      </form>
    </Modal>
  );
}

/** Solo el jefe: lista de médicos de base con su carga actual; un toque reasigna. */
function Reasignar({
  abierto,
  alCerrar,
  p,
}: {
  abierto: boolean;
  alCerrar: () => void;
  p: PacienteDelCenso;
}) {
  const piso = usePiso();
  const [carga, setCarga] = useState<Awaited<ReturnType<typeof leerCargaAccion>> | null>(null);
  const [guardando, iniciar] = useTransition();
  useEffect(() => {
    if (!abierto) return;
    let vigente = true;
    // Sin red la acción rechaza: se muestra como un error del Resultado (no "cargando" sin fin).
    void leerCargaAccion()
      .catch((e: unknown): Awaited<ReturnType<typeof leerCargaAccion>> => ({
        ok: false,
        error: sinRespuesta(e),
      }))
      .then((r) => {
        if (vigente) setCarga(r);
      });
    return () => {
      vigente = false;
    };
  }, [abierto]);
  function elegir(id: string, nombre: string) {
    const anterior = p.medico_tratante?.id ?? null;
    iniciar(async () => {
      const r = await reasignarAccion(p.estancia_id, id);
      if (!piso.revisar(r)) return;
      alCerrar();
      piso.avisar({
        titulo: "Médico tratante reasignado",
        mensaje: `${p.paciente.nombre} → ${nombre}`,
        icono: "persona",
        tono: "acento",
        accion: anterior
          ? {
              etiqueta: "Deshacer",
              alElegir: () =>
                iniciar(async () => {
                  if (piso.revisar(await reasignarAccion(p.estancia_id, anterior)))
                    piso.avisar({ titulo: "Se deshizo", icono: "deshacer", tono: "acento" });
                }),
            }
          : undefined,
      });
    });
  }
  return (
    <Modal
      abierto={abierto}
      alCerrar={alCerrar}
      titulo="Reasignar médico tratante"
      descripcion={`${p.paciente.nombre} · no mueve el rol; queda registrado`}
    >
      {!carga ? (
        <Esqueleto forma="linea" lineas={4} etiqueta="Cargando médicos" />
      ) : !carga.ok ? (
        <p className="px-1 pb-2 text-subencabezado text-rojo-texto">{carga.error}</p>
      ) : (
        <Lista aria-label="Médicos de base">
          {carga.valor.medicos.map((m) => {
            const actual = m.id === p.medico_tratante?.id;
            return (
              <FilaLista
                key={m.id}
                titulo={m.nombre}
                detalle={[
                  `${m.pacientes} ${m.pacientes === 1 ? "paciente" : "pacientes"}`,
                  m.graves ? `${m.graves} ${m.graves === 1 ? "grave" : "graves"}` : null,
                  m.ausente ? "ausente hoy" : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                seleccionada={actual}
                deshabilitada={guardando || actual}
                onClick={() => elegir(m.id, m.nombre)}
                chevron={false}
              />
            );
          })}
        </Lista>
      )}
    </Modal>
  );
}

/** Solo el jefe: retirar del censo por error, con motivo (sin egreso; se restituye en Jefatura). */
function Retirar({
  abierto,
  alCerrar,
  p,
}: {
  abierto: boolean;
  alCerrar: () => void;
  p: PacienteDelCenso;
}) {
  const piso = usePiso();
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();
  function retirar() {
    iniciar(async () => {
      const r = await retirarPorErrorAccion(p.estancia_id, motivo);
      if (!r.ok) {
        if (r.sesionVencida) piso.revisar(r);
        setError(r.error);
        return;
      }
      setMotivo("");
      alCerrar();
      piso.avisar({
        titulo: "Retirado del censo por error",
        mensaje: `${p.paciente.nombre} · se restituye en Jefatura › Servicio`,
        icono: "deshacer",
        tono: "acento",
      });
    });
  }
  return (
    <Modal
      abierto={abierto}
      alCerrar={alCerrar}
      titulo="Retirar por error"
      descripcion="Sale del censo sin egreso y no cuenta en ninguna estadística. Se puede restituir desde Jefatura."
      tamano="chico"
      cerrarConVelo={!motivo}
      acciones={
        <>
          <Boton
            variante="peligro"
            onClick={retirar}
            cargando={guardando}
            disabled={!motivo.trim()}
          >
            Retirar del censo
          </Boton>
          <Boton variante="gris" onClick={alCerrar}>
            Cancelar
          </Boton>
        </>
      }
    >
      <Campo
        variante="area"
        etiqueta={`Motivo · ${p.paciente.nombre}`}
        placeholder="Ej. Se capturó dos veces"
        rows={2}
        value={motivo}
        onChange={(e) => setMotivo(e.target.value)}
        error={error ?? undefined}
        maxLength={300}
      />
    </Modal>
  );
}

/** "Nuevo · Del jefe · Encadenado", discreto, bajo el texto del pendiente. */
function detallePendiente({
  ciclo = null,
  nuevo,
  prioritario = null,
  delJefe,
  encadenado,
  hace,
  enProceso,
  serie = null,
}: {
  /**
   * El tiempo de una solicitud (0401): «Falta pedir» o «Solicitud impresa · folio 000012 · R2 Tun
   * · hace 3 h» (desde cuándo está en «recabar»).
   */
  ciclo?: string | null;
  nuevo: boolean;
  /** Prioritario del jefe (0380): chip rojo, primero. «Del jefe» sigue siendo la etiqueta gris. */
  prioritario?: Prioritario | null;
  delJefe: boolean;
  encadenado: boolean;
  /**
   * Cuánto lleva sin completarse ("hace 3 h"), desde su nacimiento: discreto, sin color; en
   * negritas con el tono de atención si pasa del umbral del jefe (TextoAntiguedad).
   */
  hace: ReactNode;
  /** Eslabón de una cadena: "en proceso desde hace 3 días". */
  enProceso?: string | null;
  /** Vuelta de una serie (0599): «se repite · diario», y si pide foto. */
  serie?: MarcaDeSerie | null;
}) {
  const partes = [
    prioritario ? <MarcaPrioritario key="pr" p={prioritario} breve /> : null,
    nuevo ? (
      <span key="n" className="inline-flex items-center gap-1 font-semibold text-acento">
        <span aria-hidden="true" className="size-1.5 rounded-full bg-acento-solido" />
        Nuevo
      </span>
    ) : null,
    delJefe ? <span key="j">Del jefe</span> : null,
    ciclo ? (
      <span key="c" data-ciclo="" suppressHydrationWarning>
        {ciclo}
      </span>
    ) : null,
    encadenado ? <span key="e">Encadenado</span> : null,
    serie ? (
      <span
        key="r"
        className="inline-flex items-center gap-1"
        data-se-repite-marca={serie.frecuencia}
      >
        <Icono nombre="repetir" tamano={12} grosor={2.2} />
        {textoSeRepite(serie.frecuencia)}
        {serie.exige_foto ? " · con foto" : ""}
      </span>
    ) : null,
    <span key="h">{hace}</span>,
    enProceso ? (
      <span key="p" suppressHydrationWarning>
        {enProceso}
      </span>
    ) : null,
  ].filter(Boolean);
  return (
    <span className="flex flex-wrap items-center gap-x-1.5 text-pie">
      {partes.flatMap((x, i) =>
        i === 0
          ? [x]
          : [
              <span key={`s${i}`} aria-hidden="true">
                ·
              </span>,
              x,
            ],
      )}
    </span>
  );
}

/** ¿A «Programar cirugía» le falta algo (guardado o al leer)? */
function programarLeFalta(p: PacienteDelCenso): boolean {
  return p.programar ? estadoProgramar(p.programar).condicion === "le_falta" : false;
}

/**
 * Bajo «Programar cirugía»: «Listo para programar · Espera material · 3 d» o «Completar protocolo
 * · Falta: VPA» (entrega 2: nadie confirma; se ve por qué está o no está listo).
 */
function lineaProgramar(
  programar: NonNullable<PacienteDelCenso["programar"]>,
  ahora: Date,
  avisos: readonly string[] = [],
): string {
  const { condicion, falta } = estadoProgramar(programar);
  // Lo anormal avisa, no bloquea (Ángel, 6 dic): se dice con su número, también si le falta algo.
  const conAvisos = avisos.length ? `Con avisos: ${avisos.join(", ")}` : null;
  if (condicion === "le_falta")
    return ["Completar protocolo", falta.length ? `Falta: ${falta.join(", ")}` : null, conAvisos]
      .filter(Boolean)
      .join(" · ");
  return [
    "Listo para programar",
    ...leyendasDeListo(programar, ahora.toISOString()),
    ...(conAvisos ? [conAvisos] : []),
  ].join(" · ");
}

/**
 * Vigencia del valor vigente de un laboratorio requerido (0155): "Vence en 12 días", "Vence hoy",
 * "Vencidos". Texto sobrio; el tono de atención solo vencidos o por vencer (≤ 3 días).
 */
function VigenciaDeLab({
  p,
  clave,
  resaltado,
}: {
  p: PacienteDelCenso;
  clave: EstudioLab;
  /** La celda ya va en rojo o amarillo por su valor: hereda ese color. */
  resaltado: boolean;
}) {
  const v = p.vigencia_labs;
  const m = v?.aplica ? v.labs[clave] : undefined;
  if (!m) return null;
  const atencion = vigenciaEnAtencion(m.restantes);
  return (
    <span
      data-vigencia-lab={clave}
      data-atencion={atencion ? "" : undefined}
      suppressHydrationWarning
      className={clases(
        "text-leyenda",
        resaltado
          ? clases("opacity-80", atencion && "font-semibold")
          : atencion
            ? "font-semibold text-naranja-texto"
            : "text-texto-secundario",
      )}
    >
      {textoVigencia(m.restantes)}
    </span>
  );
}

function nivelLab(alertas: AlertaLab[], estudio: EstudioLab): "rojo" | "amarillo" | null {
  const a = alertas.filter((x) => x.estudio === estudio);
  if (a.some((x) => x.nivel === "rojo" || x.nivel === "urgente")) return "rojo";
  return a.length > 0 ? "amarillo" : null;
}

/**
 * Los cinco fijos siempre presentes (con o sin dato), con el nivel del dominio; después, los de
 * 0710 que tengan dato (INR, TTPa, creatinina, PCR, procalcitonina), en rojo si salen del rango
 * del servicio. Cada mosaico se toca y abre su gráfica (histórico de laboratorios).
 */
function Laboratorios({ p }: { p: PacienteDelCenso }) {
  const piso = usePiso();
  const cfg = piso.configLabs;
  const [historico, setHistorico] = useState<{ clave: ClaveParametro | null } | null>(null);
  const abrir = (clave: ClaveParametro | null) => setHistorico({ clave });
  const ampliados = CLAVES_AMPLIADAS.flatMap((k) => {
    const u = ultimoLab(p.labs_ultimos, k, cfg);
    return u ? [u] : [];
  });
  const mosaico =
    "boton-resorte esquina-continua flex flex-col rounded-[0.875rem] px-3 py-2.5 text-left";
  return (
    <section className="flex flex-col gap-2" aria-label="Laboratorios">
      <h3 className="px-4 text-pie text-texto-secundario uppercase">Laboratorios</h3>
      <div className="grid grid-cols-3 gap-2">
        {LABS.map((l) => {
          const m = p.labs[l.clave];
          const nivel = m ? nivelLab(p.alertasLab, l.clave) : null;
          return (
            <button
              type="button"
              key={l.clave}
              data-mosaico-lab={l.clave}
              data-nivel={nivel ?? undefined}
              onClick={() => abrir(l.clave)}
              aria-label={`${l.nombre}${m ? ` ${l.fmt(m.valor)} ${l.unidad}` : ", sin dato"}. Ver su gráfica`}
              className={clases(
                mosaico,
                nivel === "rojo"
                  ? "bg-rojo-suave text-rojo-texto"
                  : nivel === "amarillo"
                    ? "bg-amarillo-suave text-amarillo-texto"
                    : "bg-superficie text-texto",
              )}
            >
              <span className="flex items-center justify-between text-pie font-semibold">
                {l.nombre}
                {nivel ? <Icono nombre="atencion" tamano={13} grosor={2.4} /> : null}
              </span>
              {m ? (
                <>
                  <span className="text-titulo-3 font-bold tabular-nums">
                    {l.fmt(m.valor)}
                    <span className="ml-0.5 text-leyenda font-semibold">{l.unidad}</span>
                  </span>
                  <span
                    className={clases(
                      "text-leyenda",
                      nivel ? "opacity-80" : "text-texto-secundario",
                    )}
                  >
                    {fechaCorta(m.tomado_en)}
                  </span>
                  <VigenciaDeLab p={p} clave={l.clave} resaltado={Boolean(nivel)} />
                </>
              ) : (
                <>
                  <span className="text-titulo-3 font-bold text-texto-terciario">—</span>
                  <span className="text-leyenda text-texto-secundario">Sin dato</span>
                </>
              )}
            </button>
          );
        })}
        {ampliados.map((u) => {
          const fuera = estadoValor(u.clave, u.valor, cfg) !== 0;
          const unidad = unidadDe(u.clave, cfg);
          return (
            <button
              type="button"
              key={u.clave}
              data-mosaico-lab={u.clave}
              data-fuera={fuera ? "" : undefined}
              onClick={() => abrir(u.clave)}
              aria-label={`${PARAMETROS[u.clave].corto} ${formatoValor(u.clave, u.valor, cfg)} ${unidad}${fuera ? ", fuera del normal" : ""}. Ver su gráfica`}
              className={clases(
                mosaico,
                fuera ? "bg-rojo-suave text-rojo-texto" : "bg-superficie text-texto",
              )}
            >
              <span className="flex items-center justify-between text-pie font-semibold">
                {PARAMETROS[u.clave].corto}
                {fuera ? <Icono nombre="atencion" tamano={13} grosor={2.4} /> : null}
              </span>
              <span className="text-titulo-3 font-bold tabular-nums">
                {formatoValor(u.clave, u.valor, cfg)}
                {unidad ? (
                  <span className="ml-0.5 text-leyenda font-semibold">{unidad}</span>
                ) : null}
              </span>
              <span
                className={clases("text-leyenda", fuera ? "opacity-80" : "text-texto-secundario")}
              >
                {fechaCorta(u.tomadoEn)}
              </span>
            </button>
          );
        })}
      </div>
      {p.alertasLab.length > 0 ? (
        <p className="px-4 text-pie text-texto-secundario">
          {p.alertasLab.map((a) => a.texto).join(" · ")}
        </p>
      ) : null}
      <LabsPorBateria p={p} alAbrirHistorico={() => abrir(null)} />
      <HistoricoLaboratorios
        abierto={historico !== null}
        alCerrar={() => setHistorico(null)}
        estanciaId={p.estancia_id}
        inicial={historico?.clave ?? null}
        paciente={{ nombre: p.paciente.nombre, cama: p.cama }}
      />
    </section>
  );
}

function Valoraciones({ p }: { p: PacienteDelCenso }) {
  const items = [
    { clave: "VPO", v: p.valoraciones.vpo },
    { clave: "VPA", v: p.valoraciones.vpa },
  ];
  return (
    <section className="flex flex-col gap-2" aria-label="Valoraciones">
      <h3 className="px-4 text-pie text-texto-secundario uppercase">Valoraciones</h3>
      {/* Reingreso (entrega 7): la valoración del internamiento anterior, como referencia. */}
      {(p.valoraciones_anteriores ?? []).map((a) => (
        <p
          key={`${a.tipo}-${a.estanciaAnteriorId}`}
          data-valoracion-anterior={a.tipo}
          className="px-4 text-pie text-texto-secundario"
        >
          Internamiento anterior: {a.tipo.toUpperCase()}{" "}
          {(ETIQUETA_RESULTADO_VALORACION as Record<string, string>)[a.resultado] ?? a.resultado}{" "}
          del {fechaCorta(a.fecha)}
          {a.valoro ? ` (${a.valoro})` : ""}
          {a.nota ? ` · ${a.nota}` : ""}
        </p>
      ))}
      <div className="grid grid-cols-2 items-start gap-2">
        {items.map(({ clave, v }) => (
          <div
            key={clave}
            className="esquina-continua flex flex-col gap-0.5 rounded-[0.875rem] bg-superficie px-3 py-2.5"
          >
            <span className="flex items-center gap-2 text-encabezado text-texto">
              <IconoRecuadro
                icono="estetoscopio"
                color={clave === "VPO" ? "morado" : "indigo"}
                className="size-6! [&_svg]:size-[15px]"
              />
              {clave}
            </span>
            {v ? (
              <>
                <span
                  className={clases(
                    "text-subencabezado font-semibold",
                    v.resultado === "apto"
                      ? "text-verde-texto"
                      : v.resultado === "no_apto"
                        ? "text-rojo-texto"
                        : "text-amarillo-texto",
                  )}
                >
                  {ETIQUETA_RESULTADO_VALORACION[v.resultado]}
                </span>
                <span className="text-leyenda text-texto-secundario">
                  {fechaCorta(v.fecha)}
                  {v.riesgo ? ` · ${v.riesgo}` : ""}
                </span>
                {v.nota ? (
                  <span className="mt-0.5 text-pie text-texto select-text">{v.nota}</span>
                ) : v.resultado !== "apto" ? (
                  <span className="mt-0.5 text-pie text-texto-secundario">Sin comentario</span>
                ) : null}
              </>
            ) : (
              <span className="text-subencabezado text-texto-secundario">Sin valoración</span>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function Registro({ estanciaId }: { estanciaId: string }) {
  const [cambios, setCambios] = useState<CambioRegistro[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, iniciar] = useTransition();
  // En vivo (l1): se vuelve a leer cuando alguien del servicio cambia algo de ESTE paciente.
  const vivo = useVersionEnVivo(estanciaId);

  useEffect(() => {
    let vigente = true;
    iniciar(async () => {
      // Sin red la acción rechaza; dentro de una transición eso subía al límite de la ficha.
      const r = await leerRegistroAccion(estanciaId).catch((e: unknown) => {
        sinRespuesta(e);
        return null;
      });
      if (!vigente) return;
      if (r?.ok) setCambios(r.valor);
      else setError(r ? r.error : `No se pudo leer el registro. ${SIN_RESPUESTA}`);
    });
    return () => {
      vigente = false;
    };
  }, [estanciaId, vivo]);

  return (
    <Lista titulo="Registro de cambios">
      {cargando && !cambios ? (
        <li className="px-4 py-3">
          <Esqueleto forma="linea" lineas={3} etiqueta="Cargando el registro" />
        </li>
      ) : error ? (
        <FilaLista titulo={<span className="text-texto-secundario">{error}</span>} />
      ) : cambios && cambios.length > 0 ? (
        cambios.slice(0, 12).map((c, i) => (
          <FilaLista
            key={`${c.en}-${i}`}
            titulo={c.texto}
            detalle={c.detalle ?? undefined}
            valor={
              <span className="text-pie">
                {fechaCorta(c.en)} {hora(c.en)}
              </span>
            }
          />
        ))
      ) : (
        <FilaLista
          titulo={<span className="text-texto-secundario">Sin cambios registrados</span>}
        />
      )}
    </Lista>
  );
}

/** Enlace "Abrir en el censo" para quien llega a la ficha desde Hoy en el piso. */
export function EnlaceCenso({ estanciaId }: { estanciaId: string }) {
  return (
    <EnlaceTransicion
      href={`/censo?paciente=${estanciaId}`}
      className="text-subencabezado text-acento"
    >
      Ver en el censo
    </EnlaceTransicion>
  );
}
