"use client";

import Link from "next/link";
import { useReloj, useUltimo } from "@/componentes/RelojDelHospital";
import { BurbujaReprogramar, LetreroLabsAlterados } from "@/componentes/censo/MarcaReprogramar";
import { EstadoConMotivo } from "@/componentes/censo/EstadoConMotivo";
import { MarcaPorCompletar } from "@/componentes/censo/MarcaPorCompletar";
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
  IconoRecuadro,
  Lista,
  Modal,
  RelojFractura,
} from "@/componentes/ui";
import type { CambioRegistro, PacienteDelCenso } from "@/lib/datos/censo";
import { TarjetaEspera } from "./EsperaCama";
import { TarjetaFuera } from "./FueraDeUnidad";
import {
  abreMaterial,
  accionSinProtocolo,
  leyendaLabsAlterados,
  llevaMaterial,
  materialEscrito,
  caminoSinProtocolo,
  diaYHora,
  leyendaProgramarDirecto,
  puedeDarDia,
  leyendaSinProtocolo,
  ofrecerSinProtocolo,
  ETIQUETA_ESTADO,
  formatoDiagnostico,
  ETIQUETA_PENDIENTE,
  ETIQUETA_RESULTADO_VALORACION,
  porQueNoSePide,
  cirugiaPorCerrar,
  tieneCirugiaPorDelante,
  destinoDePendiente,
  ofreceNoAplica,
  ANTECEDENTES,
  ANTICOAGULANTE_SIN_ESPECIFICAR,
  antecedenteDe,
  PREGUNTA_DE_PENDIENTE,
  PREGUNTAS_ANTECEDENTE,
  resumenAntecedentes,
  type PreguntaAntecedente,
  ETIQUETA_VIA,
  camaAjena,
  esDeProtocolo,
  imagenesDelOperado,
  estadoProgramar,
  faltaSegunElJuez,
  sinPrefijoFalta,
  lineaProgramar,
  recomendacionesDeFila,
  noAptoVigente,
  queYDonde,
  textoHistorialSalida,
  horaCorta,
  inicioRelojMeta,
  esPendienteDeDiagnostico,
  nacimiento,
  siguientePaso,
  faltanDelIngreso,
  enlaceActualizarHoy,
  pasoDeLaTarjeta,
  TRATANTE_POR_ELEGIR,
  causaDeDemora,
  esDemoraGuardada,
  textoVigencia,
  pasoDe,
  lineaDelHilo,
  vigenciaEnAtencion,
  pelotaDelPaciente,
  totalDePelota,
  valoracionesAntiguas,
  accionProtocolo,
  iniciarProtocoloALaVista,
  TITULO_ACCION_PROTOCOLO,
  textoPendiente,
  type RenglonHistorial,
  type TipoPendiente,
  type AlertaLab,
  type EstudioLab,
  type PedidoPendiente,
  textoManejoConjunto,
  conPendientesAbiertos,
  enOtraSeccion,
  firmaDeAntecedentes,
  deAlta,
} from "@/lib/dominio/censo";
import { afiliacionParaCopiar } from "@/lib/dominio/censo/afiliacion";
import { huecoDeLesion } from "@/lib/dominio/censo/estudios-de-imagen";
import {
  crearPedidoAccion,
  leerCargaAccion,
  marcarGraveAccion,
  marcarVistosAccion,
  reasignarAccion,
} from "./acciones";
import { deshacerProgramarDirectoAccion } from "@/app/(personal)/censo/[estancia]/acciones-salidas";
import { AnularIngreso } from "@/componentes/censo/ingreso/AnularIngreso";
import { SeccionFotosDePendientes, useFotosDePendientes } from "./FotosDePendientes";
import { SeccionAdjuntos } from "./Adjuntos";
import {
  ESCRITO_INICIAL,
  hayPedidoEscrito,
  RenglonConFoto,
  pedidoEscrito,
  TipoDelPendiente,
  useServicios,
  type EstadoEscrito,
} from "./PedidoConPreguntas";
import { useEnCaminoDe } from "./en-camino";
import { useRetirarPorError } from "./RetirarPorError";
import { useRegistroQuitado } from "./registro-quitado";
import { envioDe, useRegreso, type EnvioDePendiente } from "./mandar-pendiente";
import { RenglonAntecedente } from "./RenglonAntecedente";
import { RenglonGuardando } from "./RenglonGuardando";
import { ResultadoCirugia } from "./ResultadoCirugia";
import { QuirofanoEnFicha } from "./QuirofanoEnFicha";
import { cuandoProgramado } from "@/lib/dominio/censo/quirofano-en-piso";
import {
  BotonEvidencia,
  DetallePendiente,
  ErrorDeLectura,
  FilaHecha,
  OtrosCompletados,
  SIN_RESPUESTA,
  sinRespuesta,
  useHistorialPendientes,
} from "./HistorialPendientes";
import { FilaDesdeElPase } from "./ResultadoDePendiente";
import { PastillaDonadores } from "./PastillaDonadores";
import { ProveedorImagenes } from "@/componentes/censo/fotos/imagenes";
import { useEgresoEnLaFicha } from "@/componentes/censo/salidas/EgresoEnLaFicha";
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
import { useSinSegundoToque } from "./espera-propia";
import { useVersionEnVivo } from "./EnVivo";
import { darPorVistos, sigueNuevo, useVistos, volverANuevos } from "./vistos";
import { lineaDelTiempo } from "./CicloPendiente";
import { EditarRecomendaciones } from "./EditarRecomendaciones";
import { Recomendaciones } from "@/componentes/censo/Recomendaciones";
import { textoDe } from "@/lib/dominio/prioritarios";
import { BloquePrioritarioFicha, MarcaPrioritario } from "./Prioritarios";
import { HojaPrioritario, QuitarPrioridad, type ObjetivoPrioritario } from "./MarcarPrioritario";
import type { Prioritario } from "@/lib/dominio/prioritarios";
import { leyendaDeQuienPide, RenglonPara, usePedidoMedicoBase } from "./PedirPendiente";
import { RenglonPrioritario, usePedidoDelJefe } from "./PedirDelJefe";
import {
  PieSeRepite,
  RenglonesSeRepite,
  SeccionSeries,
  useSerieNueva,
  type SerieEscrita,
} from "./Series";
import { GrupoAjustes, useRenglonAbierto } from "./AjustesDelPendiente";
import {
  marcaDeSerie,
  pideFoto,
  textoSeRepite,
  type MarcaDeSerie,
} from "@/lib/dominio/pendientes-recurrentes";
import { useDetallesPersonal } from "./detalles-personal";
import { pedirRevaloracionAccion, deshacerPedirRevaloracionAccion } from "./acciones-ciclo";
import { registrarPaso } from "./barra-sigue";
import { LabsPorBateria } from "./LabsPorBateria";
import { useParteDeFicha } from "./LecturaDeFicha";
import { PlacasDelPaciente } from "./PlacasDelPaciente";
import { MaterialDeFicha } from "../_material/MaterialDeFicha";
import { ReticulaPareja } from "./ReticulaPareja";
import { abrirSeccionQueContiene, SeccionPlegableFicha, useSeccionesFicha } from "./SeccionesFicha";
import {
  type SeccionFicha,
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
  MarcaComparteCama,
  fechaCorta,
  hora,
  iconoDePendiente,
  rutaSiguientePaso,
  textoCama,
  textoEnProceso,
  TextoAntiguedad,
  textoSexo,
} from "./piezas";
import { AfiliacionQueSeCopia, NombreQueSeCopia } from "./CopiarIdentidad";
import { fallaDeAccionCallada, guardarAccion } from "@/lib/navegacion/acciones";
import { rutaProgramar, rutaUrgenciaDe } from "@/lib/navegacion/programar";
import { leerAparte } from "@/lib/navegacion/fila";
import { sinCambiarLoVisto, soloLeer } from "@/lib/navegacion/fila";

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

/** Línea gris de identidad: "58 años · Hombre · 12 días". El estado va en su chip, abajo. */
export function lineaIdentidad(p: PacienteDelCenso): string {
  return [
    `${p.paciente.edad} años`,
    textoSexo(p.paciente.sexo, true),
    `${p.dias_estancia} ${p.dias_estancia === 1 ? "día" : "días"}`,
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
export function Ficha({
  p,
  egresado = false,
}: {
  p: PacienteDelCenso;
  /** Egresó con la ficha abierta (pedido 115): se lee, pero no ofrece qué hacer. */
  egresado?: boolean;
}) {
  const piso = usePiso();
  const router = useRouter();
  const detalles = useDetallesPersonal();
  // Cada bloque se pliega y queda como se dejó, en este aparato y para todos los pacientes
  // (Ángel, 11 dic; en la tarjeta, 18 dic: todos los bloques).
  const secciones = useSeccionesFicha(p.estancia_id);
  // «Comparar» desde «Resultado de la cirugía»: abre la comparativa de las placas con ese control.
  const [pedidoComparar, setPedidoComparar] = useState<{ control: string; n: number } | null>(null);
  const [ocupado, iniciar] = useTransition();
  const [modalAgregar, setModalAgregar] = useState(false);
  const [modalReasignar, setModalReasignar] = useState(false);
  const retiro = useRetirarPorError(p);
  const registroQuitado = useRegistroQuitado();
  const [modalDx, setModalDx] = useState(false);
  // «Dar de alta» (0530): solo al corriente; abre «¿Para cuándo?».
  const [paraCuando, setParaCuando] = useState(false);
  const darDeAltaALaVista = useDarDeAltaALaVista(p);
  // Con cirugía programada, su egreso se abre aquí mismo (1475).
  const alEgreso = useEgresoEnLaFicha(p.estancia_id, tieneCirugiaPorDelante(p), p);
  // Prioritarios del jefe (0380): «Agregar pendiente prioritario» y «Marcar como prioritario».
  const [hojaPrioritario, setHojaPrioritario] = useState<ObjetivoPrioritario | null>(null);
  // Lo que era nuevo al abrir la ficha se sigue marcando mientras esté abierta, aunque el
  // servidor ya lo haya dado por visto.
  const vistos = useVistos();
  const nuevos = p.pendientes.filter((x) => sigueNuevo(x, vistos)).map((x) => x.id);
  const [nuevosAlAbrir, setNuevosAlAbrir] = useState<ReadonlySet<string>>(() => new Set(nuevos));
  const idPendientes = useId();
  const { pendientes } = conPendientesAbiertos(p, piso.oculto);
  // Los recién agregados que la base aún no confirma: se pintan aparte y no cuentan.
  const guardandose = useEnCaminoDe(p);
  const reloj = useReloj();
  // Hora en que se abrió la ficha: «desde hace…» y el siguiente paso con lo palomeado aquí.
  const [abiertaEn] = useState(() => reloj.ahora());

  // Al pasar a otro paciente sin cerrar la tarjeta: lo nuevo es lo de ese paciente.
  const [visto, setVisto] = useState(p.estancia_id);
  if (visto !== p.estancia_id) {
    setVisto(p.estancia_id);
    setPedidoComparar(null);
    setNuevosAlAbrir(new Set(nuevos));
  }

  // Al abrir la ficha, los pendientes nuevos (puestos por otra persona) quedan vistos: las listas
  // quitan su marca ya, sin volver a leer el censo; si no se guardó, la marca vuelve.
  const vistosDe = useRef<string | null>(null);
  const idsNuevos = nuevos.join(",");
  useEffect(() => {
    if (!idsNuevos || vistosDe.current === p.estancia_id) return;
    vistosDe.current = p.estancia_id;
    const ids = idsNuevos.split(",");
    darPorVistos(ids);
    void sinCambiarLoVisto(marcarVistosAccion, p.estancia_id)
      .catch(fallaDeAccionCallada)
      .then((r) => {
        if (!r?.ok) volverANuevos(ids);
      });
  }, [p.estancia_id, idsNuevos]);

  // Historial (0136): protocolo siempre a la vista y "Otros pendientes completados".
  const [detalle, setDetalle] = useState<string | null>(null);
  const [verOtros, setVerOtros] = useState(false);
  const [verAnulados, setVerAnulados] = useState(false);
  const {
    historial,
    error: errorHistorial,
    recargar: recargarHistorial,
  } = useHistorialPendientes(
    p.estancia_id,
    `${p.pendientes.map((x) => x.id).join(",")}|${firmaDeAntecedentes(p)}`,
  );
  type RenglonProtocolo =
    | { tipo: "abierto"; p: (typeof pendientes)[number] }
    | { tipo: "hecho" | "optimista"; r: RenglonHistorial };
  // Las dos imágenes del operado (Ángel, 25 dic): «Lesión, antes» y «Control, después» van en su
  // propio bloque, siempre a la vista, y no se repiten en el protocolo ni en ninguna otra lista.
  const lecturaFotos = useFotosDePendientes(p.estancia_id);
  const { lista: fotosPendientes, error: errorFotos, recargar: recargarFotos } = lecturaFotos;
  const contestados = [...(historial?.protocolo ?? []), ...(historial?.otros ?? [])];
  const imagenes = imagenesDelOperado({
    operado: p.operado,
    pendientes: p.pendientes,
    historial: contestados,
    fotos: fotosPendientes ?? [],
  });
  const enImagenes = (id: string) => imagenes?.ids.has(id) ?? false;
  const esDelProtocolo = (t: TipoPendiente) => esDeProtocolo(t) && !(imagenes && t === "rx_lesion");
  const abiertosProtocolo = pendientes.filter((x) => esDelProtocolo(x.tipo));
  // Alergias, crónicas y anticoagulante se contestan en su renglón, en «Antecedentes» (26-dic).
  const abiertosOtros = pendientes.filter(
    (x) => !esDelProtocolo(x.tipo) && !enImagenes(x.id) && !PREGUNTA_DE_PENDIENTE[x.tipo],
  );
  const otrosCompletados = contestados.filter(
    (r) => r.estado !== "abierto" && !esDelProtocolo(r.tipo) && !enImagenes(r.id),
  );
  // Evolución de fotos (f1, 0660): cada serie con foto es UN renglón en completados y abre su
  // evolución; en la ficha, la vuelta abierta dice cuántas fotos lleva y si falta la de hoy.
  const {
    evolucion,
    error: errorEvolucion,
    recargar: recargarEvolucion,
  } = useEvolucionDeFotos(p.estancia_id, p.pendientes.map((x) => x.id).join(","));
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
          `[id="pendiente-${id}"] > button, [id="pendiente-${id}"] > a, [id="pendiente-${id}"] [data-antecedente-foco]`,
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
  const lecturaLabs = useParteDeFicha(p.estancia_id, "laboratorios", `${piso.versionFotos}`);
  const protocolo: RenglonProtocolo[] = (() => {
    const abiertos = new Map(abiertosProtocolo.map((x) => [x.id, x]));
    const filas: RenglonProtocolo[] = [];
    for (const r of historial?.protocolo ?? []) {
      if (!esDelProtocolo(r.tipo)) continue;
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
  // Y lo que dice el juez sin renglón aquí (la interconsulta, 1507): nunca «Completo» si algo falta.
  // Con algo recién palomeado, lo demás espera a que la base relea.
  const segunElJuez = faltaSegunElJuez(p, piso.oculto);
  const textoProtocolo = resumenProtocolo(faltanProtocolo, {
    ...segunElJuez,
    otras: protocolo.some((x) => x.tipo === "optimista") ? [] : segunElJuez.otras,
  });
  // El material: con su bloque una vez que se vio en este paciente (si se quitara mientras se releen
  // los datos, se cerraría lo que tenga abierto adentro).
  const vivo = useVersionEnVivo(p.estancia_id);
  const conMaterial = llevaMaterial({
    pendientes: p.pendientes,
    hechos: historial?.otros ?? [],
    enProtocolo: p.requiere_protocolo === true,
    operado: p.operado === true,
    paciente: p,
  });
  const [materialVisto, setMaterialVisto] = useState<string | null>(null);
  if (conMaterial && materialVisto !== p.estancia_id) setMaterialVisto(p.estancia_id);
  const porElegir = pendientes.filter(abreMaterial);
  const loEscrito = materialEscrito(porElegir);
  // La cuenta es la del censo: todos los abiertos. Los que se enseñan en su propia sección se dicen aparte.
  const resumenDePendientes = resumenPendientes(
    pendientes.length,
    pendientes.filter((x) => x.prioritario).length,
  );
  const deAntecedentes = pendientes.filter((x) => PREGUNTA_DE_PENDIENTE[x.tipo]).length;
  const enSuSeccion = enOtraSeccion({
    protocolo: abiertosProtocolo.length,
    antecedentes: deAntecedentes,
    imagenes: pendientes.length - abiertosProtocolo.length - deAntecedentes - abiertosOtros.length,
  });
  // Sin foto de la lesión (1129): «No aplica» (lesiones que no requieren estudio) o «Ingresó sin
  // estudio · motivo» (su radiografía sigue abierta con el motivo que se dio al ingresar).
  const huecoLesion = huecoDeLesion(p.pendientes, historial?.protocolo ?? []);
  const renglonDetalle =
    detalle === null
      ? null
      : ([...(historial?.protocolo ?? []), ...(historial?.otros ?? []), ...anulados].find(
          (r) => r.id === detalle,
        ) ?? null);

  /** Foto (o nota) sin completar; el simple, en «¿Quedó hecho?», como en Pendientes. */
  function agregarEvidencia(x: (typeof pendientes)[number], texto: string) {
    if (x.tipo === "otro") {
      piso.resolver(x.id, texto, contextoPendiente(p, x, true), {
        conEvidencia: true,
      });
      return;
    }
    piso.evidencia({
      pendienteId: x.id,
      estanciaId: p.estancia_id,
      tipo: x.tipo,
      texto,
      paciente: p.paciente.nombre,
    });
  }
  const evidenciaDeHecho = (r: RenglonHistorial) =>
    piso.evidencia({
      pendienteId: r.id,
      estanciaId: p.estancia_id,
      tipo: r.tipo,
      texto: textoPendiente(r),
      paciente: p.paciente.nombre,
      conNota: piso.completa,
    });

  /** La segunda línea de un pendiente abierto: en qué va, sus marcas y desde cuándo. */
  function detalleAbierto(x: (typeof pendientes)[number]) {
    const nacio = nacimiento(x);
    const lineaCiclo =
      x.tipo === "programar_cirugia" && p.programar
        ? lineaProgramar(p.programar, abiertaEn, p.avisosProtocolo)
        : (lineaDelHilo(x.hilo) ?? lineaDelTiempo(x));
    return detallePendiente({
      ciclo: lineaCiclo,
      nuevo: nuevosAlAbrir.has(x.id),
      prioritario: x.prioritario ?? null,
      delJefe: Boolean(x.del_jefe),
      // Un reabierto (deshacer, valoración anulada) es el mismo pendiente: no es eslabón.
      // El que vuelve al deshacer un egreso sigue siendo lo que era (1376).
      encadenado: x.origen === "cadena" && (!x.nacio_de || x.nacio_de === x.datos?.del_egreso),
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
      conFoto: pideFoto(x.datos),
    });
  }

  /** Los botones de un pendiente abierto: clip, asignar aparte, prioritario y «⋯». */
  function extremoAbierto(x: (typeof pendientes)[number], texto: string) {
    const embudo = destinoDePendiente(x, p.estancia_id);
    const elige = abreMaterial(x);
    // Tocar un pendiente hace lo que sigue, a quien sea; el jefe y el médico de base además lo asignan
    // con su botón aparte (Ángel, 26 dic). «Cerrar la cirugía» nunca lleva «No aplica»: sale de Quirófano
    // (0971). Lo que se cumple en otra pantalla y no es la cirugía, no se asigna.
    const asignaAparte =
      (piso.rol === "jefe" || piso.rol === "medico_base") &&
      (!embudo || Boolean(cirugiaPorCerrar(x)));
    const noAplica = ofreceNoAplica(x);
    // El clip, fijo (Ángel, 25 dic), como en Pendientes: lo que se cumple en otra pantalla no lo lleva.
    const conEvidencia = !embudo && !elige;
    return (
      // «⋯» (0640): anular lo escrito a mano por error; «No aplica» con motivo lo que nació
      // por regla (cualquiera que completa) o lo escrito (quien lo escribió o el jefe).
      // El jefe además lo marca como prioritario (0380) con la bandera.
      (x.puede_anular && !x.nace_solo) ||
        noAplica ||
        asignaAparte ||
        conEvidencia ||
        (piso.esJefe && !x.prioritario) ? (
        <span className="flex items-center gap-0.5">
          {conEvidencia ? (
            <BotonEvidencia texto={texto} alTocar={() => agregarEvidencia(x, texto)} />
          ) : null}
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
    );
  }

  /** Alergias, crónicas o anticoagulante en su renglón; con su pregunta abierta, también es ese pendiente. */
  function filaAntecedente(pregunta: PreguntaAntecedente) {
    const { anotado, pendienteId } = antecedenteDe(p, pregunta);
    const x = pendientes.find((y) => y.id === pendienteId);
    const titulo = ANTECEDENTES[pregunta].titulo;
    return (
      <li
        key={`${p.estancia_id}:${pregunta}`}
        id={x ? `pendiente-${x.id}` : undefined}
        className="relative flex min-w-0 scroll-mt-4 px-4 py-3 after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-separador after:content-[''] last:after:hidden"
      >
        <RenglonAntecedente
          estanciaId={p.estancia_id}
          pregunta={pregunta}
          paciente={p.paciente.nombre}
          pendienteId={pendienteId}
          anotado={anotado}
          otra={p.comorbilidad_otra}
          titulo={titulo}
          aLaVista={secciones.abierta("antecedentes")}
          detalle={x ? detalleAbierto(x) : undefined}
          extremo={
            x ? extremoAbierto(x, p.pendientesTexto[p.pendientes.indexOf(x)] ?? titulo) : undefined
          }
        />
      </li>
    );
  }

  /** Renglón de un pendiente abierto: casilla vacía; un toque lo resuelve (o corrige el dx). */
  function filaAbierta(x: (typeof pendientes)[number], className?: string) {
    const texto = p.pendientesTexto[p.pendientes.indexOf(x)] ?? ETIQUETA_PENDIENTE[x.tipo];
    const g = iconoDePendiente(x.tipo);
    // Programar, "¿Va a requerir cirugía?" y "Anotar la cama" se resuelven en su embudo; «Cerrar
    // la cirugía», en el cierre de Quirófano (p1: se cierra haciendo, no palomeando).
    const embudo = destinoDePendiente(x, p.estancia_id);
    // Pendientes de solicitud (0401): «pedir» se imprime; «recabar» se cierra con el resultado.
    // La VPO/VPA viva en espera o en la jefatura no se imprime ni se palomea (0462).
    const tiempo = pasoDe(x);
    const asigna = piso.rol === "jefe" || piso.rol === "medico_base";
    const elige = abreMaterial(x);
    return (
      <FilaLista
        key={x.id}
        id={`pendiente-${x.id}`}
        // Con «Asignar» a la mano son más botones: si no caben junto al texto, bajan a su propia línea.
        className={clases(
          asigna &&
            "flex-wrap [&>:is(a,button)]:basis-56! [&>span:last-child]:ml-auto [&>span:last-child]:py-0.5",
          className,
        )}
        chevron={Boolean(embudo || elige)}
        href={embudo?.href}
        transicion="presentar"
        etiqueta={
          elige
            ? `Elegir: ${texto}`
            : embudo
              ? `${embudo.etiqueta}: ${texto}`
              : tiempo === "pedir"
                ? `Imprimir solicitud: ${texto}`
                : tiempo === "recabar"
                  ? `Cerrar: ${texto}`
                  : esPendienteDeDiagnostico(x.tipo)
                    ? `Corregir: ${texto}`
                    : `Resolver: ${texto}`
        }
        extremo={extremoAbierto(x, texto)}
        onClick={
          embudo
            ? undefined
            : () =>
                esPendienteDeDiagnostico(x.tipo)
                  ? setModalDx(true)
                  : piso.resolver(x.id, texto, contextoPendiente(p, x, true))
        }
        inicio={
          <span className="flex items-center gap-3">
            {tiempo === "pedir" ? (
              // Primer tiempo: se imprime la solicitud, o se elige el material (no se palomea).
              <span
                aria-hidden="true"
                data-tiempo="pedir"
                className="flex size-6 shrink-0 items-center justify-center rounded-[7px] border-2 border-borde-control text-texto-secundario"
              >
                <Icono nombre={elige ? "clip" : "imprimir"} tamano={13} grosor={2.4} />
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
        detalle={detalleAbierto(x)}
      />
    );
  }

  // El siguiente paso con lo palomeado aquí (antes de que conteste el servidor): el botón azul y
  // la barra «Sigue» ya no ofrecen lo que se acaba de hacer. Sin nada palomeado, el del servidor.
  const pasoDelDia =
    pendientes.length === p.pendientes.length
      ? p.siguientePaso
      : siguientePaso({ ...p, pendientes }, abiertaEn);
  // Mientras le falten datos del ingreso que nació al cerrar su cirugía, eso va primero (salvo grave).
  const faltan = faltanDelIngreso(p);
  const paso = pasoDeLaTarjeta(p, pasoDelDia);
  // La barra «Sigue» ofrece lo siguiente de la ficha que está a la vista.
  const resolverRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    if (egresado) return;
    registrarPaso(p.estancia_id, {
      paso,
      ruta: rutaSiguientePaso(paso.accion, p.estancia_id),
      alTocar: paso.accion === "resolver_pendientes" ? () => resolverRef.current() : undefined,
    });
    return () => registrarPaso(p.estancia_id, null);
  }, [p.estancia_id, paso, egresado]);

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
        ?.querySelector<HTMLElement>(":scope > button, :scope > a, [data-antecedente-foco]")
        ?.focus({ preventScroll: true });
    };
    if (abrio) requestAnimationFrame(() => requestAnimationFrame(ir));
    else ir();
  }

  useEffect(() => {
    resolverRef.current = resolverDesdePaso;
  });

  /** Quita «Programar sin protocolo quirúrgico» (1509): quien lo puso o el jefe, sin programarse aún. */
  function deshacerDirecto(id: string) {
    guardarAccion(
      iniciar,
      {
        nombre: `Deshacer «Programar sin protocolo» · ${p.paciente.nombre}`,
        accion: deshacerProgramarDirectoAccion,
        args: () => [p.estancia_id, id],
        repetible: true,
      },
      (r) => {
        if (!piso.revisar(r)) return;
        piso.avisar({
          titulo: "Se quitó de «Por programar»",
          mensaje: p.paciente.nombre,
          icono: "cheque",
          tono: "verde",
        });
      },
    );
  }
  function quitarGrave() {
    const motivo = p.grave_motivo ?? "Grave";
    guardarAccion(
      iniciar,
      {
        nombre: `Quitar «grave» · ${p.paciente.nombre}`,
        sobre: `grave:${p.estancia_id}`,
        accion: marcarGraveAccion,
        args: () => [p.estancia_id, false, undefined, p.version],
        repetible: true,
      },
      (r) => {
        if (!piso.revisar(r)) return;
        piso.avisar({
          titulo: "Ya no está grave",
          mensaje: p.paciente.nombre,
          icono: "cheque",
          tono: "verde",
          accion: {
            etiqueta: "Deshacer",
            alElegir: () =>
              guardarAccion(
                iniciar,
                {
                  nombre: `Volver a «grave» · ${p.paciente.nombre}`,
                  sobre: `grave:${p.estancia_id}`,
                  accion: marcarGraveAccion,
                  args: () => [p.estancia_id, true, motivo, r.valor.version],
                  repetible: true,
                },
                (d) => {
                  if (piso.revisar(d))
                    piso.avisar({ titulo: "Sigue grave", icono: "deshacer", tono: "acento" });
                },
              ),
          },
        });
      },
    );
  }

  async function copiar(texto: string, mensaje: string) {
    if (await copiarTexto(texto)) piso.avisar({ titulo: mensaje, icono: "copiar", tono: "verde" });
  }
  const avisarCopiado = (titulo: string, mensaje: string) =>
    piso.avisar({ titulo, mensaje, icono: "copiar", tono: "verde" });

  // Lo mismo que dice su renglón: lo que contestó la base manda aunque el censo se haya leído antes.
  const anotadoYa = (q: PreguntaAntecedente) =>
    piso.antecedentes.vigente(p.estancia_id, q, antecedenteDe(p, q).anotado);
  const alergias = anotadoYa("alergias");
  const anticoagulante = anotadoYa("anticoagulante");
  const alergiasLinea =
    alergias?.length || anticoagulante?.length ? (
      <AlertasEnLinea
        alergias={alergias ?? []}
        anticoagulante={Boolean(anticoagulante?.length)}
        anticoagulanteDetalle={
          anticoagulante?.[0] === ANTICOAGULANTE_SIN_ESPECIFICAR
            ? null
            : (anticoagulante?.[0] ?? null)
        }
        tamano="normal"
        completas
      />
    ) : (
      <span className="text-pie text-texto-secundario">
        {alergias ? (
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
        · {anticoagulante ? "sin anticoagulante" : "anticoagulante sin preguntar"}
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
    : valoracionesAntiguas(p.valoraciones, reloj.hoy, {
        vpo: p.pendientes.some((x) => x.tipo === "vpo"),
        vpa: p.pendientes.some((x) => x.tipo === "vpa"),
      });
  function pedirRevaloracion(tipo: "vpo" | "vpa") {
    guardarAccion(
      iniciar,
      {
        nombre: "Pedir revaloración",
        accion: pedirRevaloracionAccion,
        args: () => [p.estancia_id, tipo],
        repetible: true,
      },
      (r) => {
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
              guardarAccion(
                iniciar,
                {
                  nombre: "Deshacer la revaloración pedida",
                  accion: deshacerPedirRevaloracionAccion,
                  args: () => [r.valor.pendienteId],
                  repetible: true,
                },
                (d) => {
                  if (piso.revisar(d)) {
                    router.refresh();
                    piso.avisar({ titulo: "Se deshizo", icono: "deshacer", tono: "acento" });
                  }
                },
              ),
          },
        });
        piso.preguntarSiDifiere(p, r.valor.pendienteId);
      },
    );
  }

  // Bloques de la tarjeta: el de estudios se abre «de momento» desde la placa o el detalle.
  function abrirBloque(s: "estudios") {
    secciones.abrirDeMomento(s);
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        document
          .querySelector(`[data-ficha-tarjeta="${p.estancia_id}"] [data-seccion-ficha="${s}"]`)
          ?.scrollIntoView({ behavior: "smooth", block: "start" }),
      ),
    );
  }

  const botonPaso = egresado ? null : (
    <BotonSiguientePaso
      // El motivo ya está completo arriba, junto al estado: aquí se repetía cortado (Ángel, 26 dic).
      paso={paso.accion === "actualizar_hoy" ? { ...paso, detalle: null } : paso}
      estanciaId={p.estancia_id}
      alTocar={paso.accion === "resolver_pendientes" ? resolverDesdePaso : undefined}
      ocupado={ocupado}
    />
  );

  const labsResumen = [
    p.labs.hb ? `Hb ${p.labs.hb.valor.toFixed(1)}` : null,
    p.labs.tp ? `TP ${p.labs.tp.valor.toFixed(1)}` : null,
    p.labs.hb ? fechaCorta(p.labs.hb.tomado_en) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  // «Sin laboratorios» solo si la lectura llegó y no trae ninguno: una falla no es ausencia.
  const tomas = lecturaLabs.valor?.baterias.length;
  const resumenLabs =
    labsResumen ||
    (lecturaLabs.error
      ? "No se pudieron leer"
      : tomas === undefined
        ? null
        : tomas === 0
          ? "Sin laboratorios"
          : `${tomas} ${tomas === 1 ? "toma" : "tomas"}`);
  const resumenValoracion = (["vpo", "vpa"] as const)
    .map((k) => {
      const v = p.valoraciones[k];
      return `${k.toUpperCase()} ${v ? ETIQUETA_RESULTADO_VALORACION[v.resultado].toLowerCase() : "sin valoración"}`;
    })
    .join(" · ");

  // Lo que se repite (0599): su tira, las omisiones y sus controles, al pie de «Pendientes».
  const series = (
    <SeccionSeries
      estanciaId={p.estancia_id}
      version={p.pendientes.map((x) => x.id).join(",")}
      alVerEvolucion={setSerieAbierta}
    />
  );

  const bloques: { clave: string; nodo: ReactNode }[] = [
    {
      clave: "pendientes",
      nodo: (
        <SeccionPlegableFicha
          seccion="pendientes"
          icono="lista"
          color="naranja"
          pie={series}
          secciones={secciones}
          // Abierta, la cuenta en el título y cómo se usa; plegada, cuántos y cuántos
          // prioritarios (en rojo, como su marca), sin repetir la cuenta.
          titulo={
            secciones.abierta("pendientes") ? `Pendientes · ${pendientes.length}` : "Pendientes"
          }
          etiqueta={`Pendientes · ${pendientes.length}`}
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
              "Toca para resolver"
            ) : null
          }
          textoResumen={lineaPendientes(resumenDePendientes)}
        >
          {abiertosOtros.length === 0 && guardandose.length === 0 ? (
            enSuSeccion ? null : (
              <FilaLista titulo={<span className="text-texto-secundario">Sin pendientes</span>} />
            )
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
          {guardandose.map((x) => (
            <RenglonGuardando key={x.id} x={x} className="min-h-fila gap-3 px-4" columna="size-6" />
          ))}
          {enSuSeccion ? (
            <FilaLista
              titulo={
                <span
                  data-en-su-seccion=""
                  className="text-subencabezado whitespace-normal text-texto-secundario"
                >
                  {enSuSeccion}
                </span>
              }
            />
          ) : null}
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
      ),
    },
    {
      clave: "antecedentes",
      nodo: (
        <SeccionPlegableFicha
          seccion="antecedentes"
          icono="atencion"
          color="rojo"
          secciones={secciones}
          titulo="Antecedentes"
          etiqueta="Antecedentes"
          resumen={secciones.abierta("antecedentes") ? null : resumenAntecedentes(p, anotadoYa)}
        >
          {PREGUNTAS_ANTECEDENTE.map(filaAntecedente)}
        </SeccionPlegableFicha>
      ),
    },
    ...(imagenes
      ? [
          {
            clave: "resultado",
            nodo: (
              <ResultadoCirugia
                key={p.estancia_id}
                secciones={secciones}
                alComparar={(id) => setPedidoComparar((x) => ({ control: id, n: (x?.n ?? 0) + 1 }))}
                imagenes={imagenes}
                cargando={!historial && !errorHistorial}
                lecturaHistorial={historial}
                detalleAbierto={detalleAbierto}
                alAsignar={
                  piso.rol === "jefe" || piso.rol === "medico_base"
                    ? (x) =>
                        piso.asignar(x.id, p.pendientesTexto[p.pendientes.indexOf(x)], {
                          ...contextoPendiente(p, x, true),
                        })
                    : null
                }
                alResolver={(x) =>
                  piso.resolver(
                    x.id,
                    p.pendientesTexto[p.pendientes.indexOf(x)],
                    contextoPendiente(p, x, true),
                  )
                }
                alYaEstaSinFoto={(x) =>
                  piso.resolver(
                    x.id,
                    p.pendientesTexto[p.pendientes.indexOf(x)],
                    contextoPendiente(p, x, true),
                    { sinFoto: "directo" },
                  )
                }
                alPrioritario={
                  piso.esJefe
                    ? (x) =>
                        setHojaPrioritario({
                          tipo: "marcar",
                          pendienteId: x.id,
                          texto: p.pendientesTexto[p.pendientes.indexOf(x)],
                        })
                    : null
                }
                alAbrir={setDetalle}
                alCambiar={() => {
                  recargarHistorial();
                  recargarFotos();
                }}
                estanciaId={p.estancia_id}
                paciente={p.paciente.nombre}
              />
            ),
          },
        ]
      : []),
    ...(protocolo.length > 0
      ? [
          {
            clave: "protocolo",
            nodo: (
              <SeccionPlegableFicha
                seccion="protocolo"
                icono="portapapeles"
                color="morado"
                secciones={secciones}
                titulo="Protocolo prequirúrgico"
                etiqueta="Protocolo prequirúrgico"
                // Abierta, la cuenta (los nombres están a la vista); plegada, qué le falta.
                resumen={
                  secciones.abierta("protocolo") &&
                  (abiertosProtocolo.length > 0 || vencidoProtocolo)
                    ? `${hechosProtocolo} de ${protocolo.length} hechos`
                    : textoProtocolo
                }
                textoResumen={textoProtocolo}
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
                      alAgregarEvidencia={() => evidenciaDeHecho(x.r)}
                    />
                  ),
                )}
              </SeccionPlegableFicha>
            ),
          },
        ]
      : []),
    ...(conMaterial || materialVisto === p.estancia_id
      ? [
          {
            clave: "material",
            nodo: (
              <SeccionPlegableFicha
                key={p.estancia_id}
                seccion="material"
                secciones={secciones}
                titulo="Material de osteosíntesis"
                etiqueta="Material de osteosíntesis"
                icono="clip"
                color="morado"
                cuerpo="libre"
                montarAlAbrir
                resumen={porElegir.length ? "Falta elegir" : null}
              >
                <div className="px-2">
                  {loEscrito ? (
                    <p
                      data-material-escrito=""
                      className="px-1 pb-2 text-pie [overflow-wrap:anywhere] text-texto-secundario"
                    >
                      Se había pedido escrito: «{loEscrito}»
                    </p>
                  ) : null}
                  <MaterialDeFicha
                    destino={{ estanciaId: p.estancia_id }}
                    estanciaId={p.estancia_id}
                    paciente={p.paciente.nombre}
                    diagnostico={textoDiagnostico(p)}
                    marca={`${p.pendientes.map((x) => x.id).join(",")}|${vivo}|${piso.versionMaterial}`}
                  />
                </div>
              </SeccionPlegableFicha>
            ),
          },
        ]
      : []),
    {
      clave: "laboratorios",
      nodo: (
        <SeccionPlegableFicha
          seccion="laboratorios"
          secciones={secciones}
          titulo="Laboratorios"
          etiqueta="Laboratorios"
          icono="matraz"
          color="rojo"
          cuerpo="libre"
          resumen={secciones.abierta("laboratorios") ? null : resumenLabs}
        >
          <Laboratorios p={p} />
        </SeccionPlegableFicha>
      ),
    },
    {
      clave: "estudios",
      nodo: (
        <SeccionPlegableFicha
          seccion="estudios"
          secciones={secciones}
          titulo="Estudios y documentos"
          etiqueta="Estudios y documentos"
          icono="camara"
          color="azul"
          cuerpo="libre"
          resumen={
            secciones.abierta("estudios")
              ? null
              : totalAdjuntos(p) > 0
                ? `${totalAdjuntos(p)} ${totalAdjuntos(p) === 1 ? "estudio o documento" : "estudios y documentos"}`
                : "Fotos de valoraciones y estudios"
          }
        >
          <SeccionFotosDePendientes
            estanciaId={p.estancia_id}
            paciente={p.paciente.nombre}
            fotos={lecturaFotos}
            aparte={imagenes?.ids}
          />
          <SeccionAdjuntos p={p} />
        </SeccionPlegableFicha>
      ),
    },
    {
      clave: "acciones",
      nodo: (
        <SeccionPlegableFicha
          seccion="acciones"
          secciones={secciones}
          titulo="Acciones"
          etiqueta="Acciones"
          icono="mas"
          color="gris"
          cuerpo="libre"
          resumen={
            secciones.abierta("acciones")
              ? null
              : "Protocolo, formatos, corregir diagnóstico, grave, cama y más"
          }
        >
          <Lista>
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
            {/* 1509 (Ángel, 30 dic): grave, directo a «Solicitar urgencia»; si no, una advertencia y
                «Mi servicio». También el operado, sin iniciar otra vez el protocolo. */}
            {caminoSinProtocolo(p, piso.rol) ? (
              <FilaAccion
                href={
                  caminoSinProtocolo(p, piso.rol) === "urgencia"
                    ? rutaUrgenciaDe(p.estancia_id)
                    : `/censo/${p.estancia_id}/sin-protocolo`
                }
                icono="bisturi"
                color="naranja"
                titulo={
                  caminoSinProtocolo(p, piso.rol) === "urgencia"
                    ? "Programar sin protocolo"
                    : "Programar sin protocolo quirúrgico"
                }
                detalle={
                  caminoSinProtocolo(p, piso.rol) === "urgencia"
                    ? "Cirugía de urgencia"
                    : piso.esJefe
                      ? "Directo a darle día y sala"
                      : "Queda en «Por programar»; la jefatura le da día y sala"
                }
              />
            ) : null}
            {/* Formatos imprimibles (0391): emitir sin pendiente o reimprimir. */}
            <FilaLista
              icono="imprimir"
              colorIcono="azul"
              titulo="Formatos"
              detalle="Solicitudes, consentimiento, material y hemoderivados"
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
                detalle={
                  retiro.abriendo
                    ? "Revisando su cirugía…"
                    : "Sale del censo sin egreso; se puede restituir"
                }
                onClick={retiro.abrir}
              />
            </Lista>
          ) : null}
          <div className="px-2">
            <Boton
              icono="copiar"
              variante="tintado"
              ancho="completo"
              data-solo-lee=""
              onClick={() => void copiar(textoCopia(p), "Datos del paciente copiados")}
            >
              Copiar datos
            </Boton>
          </div>
        </SeccionPlegableFicha>
      ),
    },
    {
      clave: "valoraciones",
      nodo: (
        <SeccionPlegableFicha
          seccion="valoraciones"
          secciones={secciones}
          titulo="Valoraciones"
          etiqueta="Valoraciones"
          icono="estetoscopio"
          color="indigo"
          cuerpo="libre"
          resumen={secciones.abierta("valoraciones") ? null : resumenValoracion}
        >
          <Valoraciones p={p} />
          {p.relojMeta && p.meta_tiempo ? (
            <div className="esquina-continua mx-2 flex items-center gap-4 rounded-grupo bg-relleno-suave p-4">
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
                      ? `Desde la llegada a urgencias (${horaCorta(inicioRelojMeta(p), reloj.ahora(), reloj.zona)})`
                      : p.llegada_aproximada
                        ? "Desde el ingreso (no se supo la llegada a urgencias)"
                        : "Desde el ingreso"}{" "}
                  · meta: cirugía antes de {Number(p.meta_tiempo.horas_rojo)} h
                </p>
              </div>
            </div>
          ) : null}
        </SeccionPlegableFicha>
      ),
    },
    {
      clave: "datos",
      nodo: (
        <SeccionPlegableFicha
          seccion="datos"
          secciones={secciones}
          titulo="Datos del paciente"
          etiqueta="Datos del paciente"
          icono="persona"
          color="gris"
          cuerpo="libre"
          resumen={
            secciones.abierta("datos")
              ? null
              : [
                  p.paciente.tipo_sangre,
                  `Ingreso ${fechaCorta(p.ingreso_en)}`,
                  ETIQUETA_VIA[p.via_ingreso],
                ]
                  .filter(Boolean)
                  .join(" · ")
          }
        >
          <Lista>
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
                    data-solo-lee=""
                    onClick={() =>
                      void copiar(
                        afiliacionParaCopiar(p.paciente.nss_completo ?? p.paciente.nss),
                        "NSS copiado",
                      )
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
              valor={
                p.medico_tratante?.nombre ??
                (faltan.includes("tratante") ? TRATANTE_POR_ELEGIR : "Sin asignar")
              }
              detalle={
                p.suplenciaTexto ??
                (p.tratanteTemporal && p.medico_tratante
                  ? [detalles[p.medico_tratante.id], "temporal"].filter(Boolean).join(" · ")
                  : undefined)
              }
            />
            <FilaLista
              titulo="Estado"
              valor={egresado ? "Egresó" : ETIQUETA_ESTADO[p.estadoEfectivo]}
              detalle={
                egresado
                  ? undefined
                  : [
                      p.estado === "alta_demorada"
                        ? causaDeDemora(p.estado_motivo)
                        : p.estado_motivo,
                      `desde ${fechaCorta(p.estado_desde)}`,
                    ]
                      .filter(Boolean)
                      .join(" · ") || undefined
              }
            />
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
          {p.salidas_unidad?.length ? (
            <Lista titulo={`Salidas de la unidad · ${p.salidas_unidad.length}`}>
              {p.salidas_unidad.map((x) => (
                <FilaLista
                  key={x.id}
                  icono="salir"
                  colorIcono="gris"
                  titulo={queYDonde(x)}
                  detalle={[
                    textoHistorialSalida(x, reloj.ahora(), reloj.zona),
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
        </SeccionPlegableFicha>
      ),
    },
    {
      clave: "registro",
      nodo: (
        <SeccionPlegableFicha
          seccion="registro"
          secciones={secciones}
          titulo="Registro de cambios"
          etiqueta="Registro de cambios"
          icono="reloj"
          color="gris"
          cuerpo="libre"
          montarAlAbrir
          resumen={secciones.abierta("registro") ? null : "Lo que ha cambiado en el internamiento"}
        >
          <Registro estanciaId={p.estancia_id} />
        </SeccionPlegableFicha>
      ),
    },
  ];
  const clavesBloques = bloques.map((b) => b.clave as SeccionFicha);

  return (
    <div
      className="flex flex-col"
      data-ficha-tarjeta={p.estancia_id}
      onClickCapture={alEgreso.alTocar}
      aria-busy={alEgreso.leyendo || undefined}
    >
      {/* Arriba: quién es, qué tiene y su placa (maqueta: «Antes/después arriba»). En lo angosto
          (Ángel, 18 dic, maqueta «A · Placa arriba»): identificación, placas y luego el botón azul
          con las acciones rápidas; todo cabe en la primera pantalla del teléfono, así que
          «Agregar pendiente» sigue a la vista y a un toque al abrir (ronda de ingreso, punto 15). */}
      <div className="@container border-b border-separador bg-superficie px-4 py-4 sm:px-5">
        <div className="grid gap-4 [grid-template-areas:'ident'_'placas'_'paso'] @min-[46rem]:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] @min-[46rem]:gap-x-5 @min-[46rem]:[grid-template-areas:'ident_placas'_'paso_placas']">
          <div className="flex min-w-0 flex-col gap-2.5 [grid-area:ident]">
            <div className="flex items-center gap-3">
              <CajaCama
                cama={p.cama}
                ajena={camaAjena(p)}
                fuera={!!p.fuera}
                espera={p.espera_cama}
              />
              <div className="flex min-w-0 flex-col">
                <h2 className="text-titulo-2 leading-tight font-bold text-texto">
                  <NombreQueSeCopia nombre={p.paciente.nombre} alCopiar={avisarCopiado} />
                </h2>
                <p className="text-subencabezado text-texto-secundario">{lineaIdentidad(p)}</p>
                <MarcaComparteCama p={p} />
              </div>
            </div>
            <AfiliacionQueSeCopia paciente={p.paciente} alCopiar={avisarCopiado} />
            <button
              type="button"
              aria-label={`Corregir diagnóstico: ${textoDiagnostico(p)}`}
              onClick={() => setModalDx(true)}
              className="text-left text-titulo-3 leading-snug font-semibold text-texto select-text hover:text-acento"
              data-diagnostico=""
            >
              {textoDiagnostico(p)}
            </button>
            <div className="flex flex-col gap-1">
              {/* El estado a la vista, con su color y su motivo completo (Ángel, 26 dic). Ya no se cambia a mano (Ángel, 3 dic, 0422): cambia solo. */}
              <EstadoConMotivo
                data-estado-ficha=""
                className="select-text"
                estado={p.estadoEfectivo}
                // «Recién ingresado» es una marca que convive con el estado (Ángel, 4 dic).
                marca={p.recienIngresado ? <MarcaRecienIngresado /> : null}
                frase={
                  [
                    cuandoProgramado(
                      p.estadoEfectivo,
                      p.quirofano,
                      p.cirugia?.fecha_programada,
                      abiertaEn,
                    ),
                    p.estadoEfectivo === p.estado || noAptoVigente(p.valoraciones)
                      ? p.estado === "alta_demorada"
                        ? causaDeDemora(p.estado_motivo)
                        : p.estado_motivo
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ") || null
                }
              />
              <PastillaDonadores donadores={p.donadores} />
              {/* En el paciente grave el botón azul conserva su paso: la marca lleva a completarlo. */}
              <MarcaPorCompletar
                faltan={faltan}
                estanciaId={p.grave ? p.estancia_id : undefined}
                className="self-start"
              />
              {/* Operado tal día, tal procedimiento; y la suspensión vigente (E1, Q3B). */}
              <QuirofanoEnFicha q={p.quirofano} pendientes={p.pendientes} />
              {/* Programado al que le salió algo serio: sigue programado; la burbuja se cierra (0640). */}
              <BurbujaReprogramar estanciaId={p.estancia_id} texto={p.sugerirReprogramar} />
              {/* Programado con Hb para transfundir o glucosa no operable (0960): letrero rojo, sin desprogramar. */}
              <LetreroLabsAlterados
                motivos={
                  p.labs_alterados?.alterado ? p.labs_alterados.motivos.map((m) => m.texto) : null
                }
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
                      {(p.protocolo?.sin_protocolo_completo?.faltan ?? [])
                        .map((m) => sinPrefijoFalta(m.texto))
                        .join(", ")}
                    </span>
                  </span>
                </EnlaceTransicion>
              ) : null}
              {/* «Programar sin protocolo quirúrgico» puesto (1509): quién, cuándo y «Deshacer». */}
              <MarcaProgramarDirecto
                p={p}
                daDia={piso.esJefe}
                ocupado={ocupado}
                alDeshacer={deshacerDirecto}
              />
              {/* El grave, directo a «Solicitar urgencia» (1509); los demás, lo que falta. */}
              {caminoSinProtocolo(p, piso.rol) === "urgencia" ? (
                <EnlaceTransicion
                  href={rutaUrgenciaDe(p.estancia_id)}
                  data-programar-sin-protocolo="urgencia"
                  className="self-start text-pie font-semibold text-acento"
                >
                  Programar sin protocolo…
                </EnlaceTransicion>
              ) : caminoSinProtocolo(p, piso.rol) === "directo" &&
                ofrecerSinProtocolo(p.protocolo, piso.rol) &&
                p.estado === "recien_ingresado" ? (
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
                  <span className="min-w-0">
                    Grave{p.grave_motivo ? ` · ${p.grave_motivo}` : ""}
                  </span>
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
                    <Icono
                      nombre="estetoscopio"
                      tamano={15}
                      grosor={2.2}
                      className="mt-0.5 shrink-0"
                    />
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
                <p
                  data-pelota-ficha={pelota.pelota}
                  className="text-subencabezado text-texto-secundario"
                >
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
              {/* Sin «·» entre los dos: quedaba colgando cuando las alergias bajan de renglón. */}
              <p className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-subencabezado text-texto-secundario">
                {p.medico_tratante?.nombre ? <span>{p.medico_tratante.nombre}</span> : null}
                {alergiasLinea}
              </p>
            </div>
          </div>
          <div className="min-w-0 [grid-area:placas]">
            <PlacasDelPaciente
              key={p.estancia_id}
              p={p}
              fotos={fotosPendientes}
              error={errorFotos}
              alReintentar={recargarFotos}
              huecoLesion={huecoLesion}
              controlNoAplica={imagenes?.control.noAplica ?? false}
              alIrAEstudios={() => abrirBloque("estudios")}
              pedidoComparar={pedidoComparar}
            />
          </div>
          <div className="flex min-w-0 flex-col gap-2 self-end [grid-area:paso]">
            {botonPaso}
            {pasoDelDia.accion === "egresar" ? (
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
            {/* Las acciones a la mano, bajo el botón azul (como en la ficha de antes). */}
            {egresado ? null : (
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
            )}
            {/* Debajo de todo, para no mover el botón azul ni las acciones: discreto, no otro botón. */}
            {enlaceActualizarHoy(p, pasoDelDia) ? (
              <EnlaceTransicion
                href={rutaSiguientePaso("actualizar_hoy", p.estancia_id) ?? ""}
                transicion="presentar"
                data-enlace-actualizar=""
                className="-my-1 -ml-0.5 inline-flex min-h-11 items-center self-start text-pie font-semibold text-acento"
              >
                Actualizar hoy
              </EnlaceTransicion>
            ) : null}
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-3 px-3 pt-3 pb-8 sm:px-5">
        {/* Lo que dejó la valoración, escrito a mano (entrega 1). */}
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
        {deAlta(p) ? <TarjetaDeAlta p={p} egresado={egresado} /> : null}
        {p.manejo_conjunto ? <TarjetaManejoConjunto p={p} conjunto={p.manejo_conjunto} /> : null}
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
            paciente={p.paciente.nombre}
            anulableHasta={p.anulableHasta}
            alAnular={(r, vistas) => {
              registroQuitado("anular", p, r, vistas);
              router.refresh();
            }}
          />
        ) : null}
        {errorHistorial ? (
          // Lo abierto sigue a la vista (viene con el censo); falta lo ya hecho.
          <ErrorDeLectura
            que="lo ya hecho de sus pendientes"
            error={errorHistorial}
            alReintentar={() => {
              recargarHistorial();
              recargarEvolucion();
            }}
          />
        ) : errorEvolucion ? (
          <ErrorDeLectura
            que="la evolución de las fotos"
            error={errorEvolucion}
            alReintentar={recargarEvolucion}
          />
        ) : null}

        <div className="flex items-center gap-2 px-1">
          <span className="min-w-0 flex-1 truncate text-pie text-texto-secundario max-sm:hidden">
            Toca un título para plegarlo o abrirlo
          </span>
          <span className="flex-1 sm:hidden" />
          <button
            type="button"
            data-plegar-todo=""
            data-solo-lee=""
            onClick={() => secciones.todas(false, clavesBloques)}
            className="boton-resorte h-8 rounded-full bg-acento-suave px-3 text-pie font-semibold text-acento"
          >
            Plegar todo
          </button>
          <button
            type="button"
            data-abrir-todo=""
            data-solo-lee=""
            onClick={() => secciones.todas(true, clavesBloques)}
            className="boton-resorte h-8 rounded-full bg-acento-suave px-3 text-pie font-semibold text-acento"
          >
            Abrir todo
          </button>
        </div>
        <div id={idPendientes}>
          <ReticulaPareja bloques={bloques} />
        </div>
      </div>

      <ProveedorImagenes
        activo={verOtros || verAnulados || detalle !== null || serieAbierta !== null}
      >
        <OtrosCompletados
          abierto={verOtros}
          alCerrar={() => setVerOtros(false)}
          otros={otrosCompletados}
          alElegir={(r) => setDetalle(r.id)}
          alAgregarEvidencia={evidenciaDeHecho}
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
            abrirBloque("estudios");
          }}
          reloj={evolucion}
          alAgregarEvidencia={evidenciaDeHecho}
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

      <HojaPrioritario
        objetivo={hojaPrioritario}
        estanciaId={p.estancia_id}
        paciente={p.paciente.nombre}
        pendientes={p.pendientes}
        alCerrar={() => setHojaPrioritario(null)}
      />
      <AgregarPendiente
        abierto={modalAgregar}
        alCerrar={() => setModalAgregar(false)}
        p={p}
        egresado={egresado}
      />
      <CorregirDiagnostico
        abierto={modalDx}
        alCerrar={() => setModalDx(false)}
        p={p}
        egresado={egresado}
      />
      <HojaParaCuando
        abierto={paraCuando}
        alCerrar={() => setParaCuando(false)}
        p={p}
        egresado={egresado}
      />
      {piso.esJefe ? (
        <>
          <Reasignar abierto={modalReasignar} alCerrar={() => setModalReasignar(false)} p={p} />
          {retiro.nodo}
        </>
      ) : null}
      {alEgreso.egreso}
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

/** «Programar sin protocolo · Dra. X · hoy 14:20», lo que faltaba y «Deshacer» (1509). */
function MarcaProgramarDirecto({
  p,
  daDia,
  ocupado,
  alDeshacer,
}: {
  p: PacienteDelCenso;
  /** Quien mira le da día y sala. */
  daDia: boolean;
  ocupado: boolean;
  alDeshacer: (id: string) => void;
}) {
  const reloj = useReloj();
  const d = p.programar_directo;
  if (!d) return null;
  return (
    <div
      data-marca-programar-directo=""
      className="flex items-start gap-1.5 text-subencabezado font-semibold text-naranja-texto"
    >
      <Icono nombre="atencion" tamano={15} grosor={2.4} className="mt-0.5 shrink-0" />
      <span className="min-w-0">
        {leyendaProgramarDirecto(p)} · {diaYHora(d.cuando, reloj.ahora(), reloj.zona)}
        {d.detenido ? (
          <span className="block text-rojo-texto">Algo lo detiene: {d.detenido}</span>
        ) : null}
        {d.falta.length ? (
          <span className="block font-normal text-texto-secundario">
            Le faltaba: {d.falta.map(sinPrefijoFalta).join(", ")}
          </span>
        ) : null}
        <span className="flex flex-wrap gap-x-5">
          {puedeDarDia(p, daDia) ? (
            <Link
              href={rutaProgramar(p.estancia_id)}
              className="flex min-h-11 items-center text-acento"
            >
              Darle día y sala
            </Link>
          ) : null}
          {d.puede_deshacer ? (
            <button
              type="button"
              disabled={ocupado}
              onClick={() => alDeshacer(d.id)}
              className="min-h-11 text-acento disabled:opacity-50"
            >
              Deshacer
            </button>
          ) : null}
        </span>
      </span>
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

/** Lo escrito en la hoja, para regresarlo si no se guardó. */
interface Borrador {
  texto: string;
  /** El texto con que abrió su hoja: el renglón ya puede ir en otro. */
  abiertaCon: string | undefined;
  escrito: EstadoEscrito;
  para: string | null;
  prioritario: boolean;
  serie: SerieEscrita;
}

/** El pendiente de siempre, sin asignar ni repetir. */
function envioSimple(
  piso: Pick<ReturnType<typeof usePiso>, "esJefe" | "avisar" | "revisar">,
  estanciaId: string,
  que: PedidoPendiente,
): EnvioDePendiente {
  return envioDe(
    que,
    {
      nombre: "Agregar pendiente",
      accion: crearPedidoAccion,
      args: (clave) => [estanciaId, que, clave],
      repetible: true,
    },
    (v) => {
      piso.avisar({
        titulo: piso.esJefe ? "Pendiente asignado al equipo" : "Pendiente agregado",
        mensaje: v.nombre,
        icono: "mas",
        tono: "acento",
      });
      return v.id;
    },
    piso.revisar,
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
  egresado = false,
  textoInicial,
  eligeTipo = false,
  alCancelar,
  alMandar,
}: {
  abierto: boolean;
  alCerrar: () => void;
  p: PacienteDelCenso;
  /** Egresó con la hoja abierta: se dice, no se guarda y lo escrito se queda. */
  egresado?: boolean;
  /** Lo ya escrito en otro lado (el renglón de agregar del pase): la hoja abre con ello. */
  textoInicial?: string;
  /** El tipo siempre se elige: abre sin ninguno y «Agregar» se enciende al elegirlo (el pase). */
  eligeTipo?: boolean;
  /** Se cerró sin agregar: con qué abrió esa hoja y lo que quedó escrito, para regresarlo ahí. */
  alCancelar?: (abiertaCon: string | undefined, texto: string) => void;
  /** Se mandó (o ya quedó): lo escrito allá ya no espera. */
  alMandar?: (abiertaCon: string | undefined) => void;
}) {
  const piso = usePiso();
  // Se cierra al momento de guardar; si no se guardó, regresa con lo escrito.
  const { regreso, regresarCon, soltar } = useRegreso<Borrador>(abierto, p.estancia_id);
  const abierta = abierto || regreso !== null;
  const antes = regreso?.borrador;
  // Lo que regresa trae con qué abrió: `textoInicial` ya puede ser el de otra hoja.
  const abiertaCon = antes ? antes.abiertaCon : textoInicial;
  const [texto, setTexto] = useState("");
  const [escrito, setEscrito] = useState<EstadoEscrito>(ESCRITO_INICIAL);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const servicios = useServicios(abierta);
  // Médico de base (0352): lo que agrega queda a su nombre y lo puede asignar a un residente.
  const pedido = usePedidoMedicoBase(abierta, antes?.para);
  // Jefe (a1, añadido B): a quién y si es prioritario, en el mismo paso.
  const delJefe = usePedidoDelJefe(abierta, piso.esJefe, antes);
  // «Se repite» (0599): curación diaria con foto, glucemia cada turno… La pide cualquiera.
  const serie = useSerieNueva(abierta, antes?.serie);
  // Lista de ajustes: solo un renglón abierto a la vez («Tipo», «Para», «Cada cuánto»…).
  // Con el texto ya puesto, los tipos salen desplegados.
  const conTexto = eligeTipo && !antes && Boolean(textoInicial?.trim());
  const renglones = useRenglonAbierto(abierta, conTexto ? "tipo" : null);

  // Ahí el foco va a la hoja: ni abre el teclado sobre los tipos ni un Enter sostenido la cierra.
  const hoja = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (abierta && conTexto) hoja.current?.focus({ preventScroll: true });
  }, [abierta, conTexto]);
  useSinSegundoToque(hoja, abierta && conTexto);

  // Cada apertura empieza en blanco: sin texto, «Pendiente simple», sin servicio ni paquetes.
  const [abiertoAntes, setAbiertoAntes] = useState(abierta);
  if (abierta !== abiertoAntes) {
    setAbiertoAntes(abierta);
    if (abierta) {
      setTexto(antes?.texto ?? textoInicial ?? "");
      setEscrito(antes?.escrito ?? ESCRITO_INICIAL);
      setError(regreso?.motivo ?? null);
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
  function cerrar() {
    soltar();
    if (abierto) alCerrar();
  }
  function cancelar() {
    alCancelar?.(abiertaCon, texto);
    cerrar();
  }
  /** El camino de cada quien: la serie, el del jefe, el del médico de base o el de siempre. */
  function envioPara(que: PedidoPendiente): EnvioDePendiente {
    if (serie.activa) {
      const para = piso.esJefe ? delJefe.para : pedido.medicoBase ? pedido.para : null;
      const lista = piso.esJefe ? delJefe.residentes : pedido.residentes;
      return serie.envio(p.estancia_id, que, {
        para,
        prioritario: piso.esJefe && delJefe.prioritario,
        nombrePara: lista.find((r) => r.id === para)?.nombre ?? null,
      });
    }
    if (delJefe.hayOpciones) return delJefe.envio(p.estancia_id, que);
    if (pedido.medicoBase) return pedido.envio(p.estancia_id, que);
    return envioSimple(piso, p.estancia_id, que);
  }
  function enviar(que: PedidoPendiente) {
    if (serie.activa && serie.falta) return setError(serie.falta);
    const envio = envioPara(que);
    // De alta: sigue «¿Se difiere el alta?», que necesita que el pendiente ya exista.
    if (deAlta(p))
      return envio.esperando(iniciar, (r) => {
        if (!r.ok) return setError(r.error);
        alMandar?.(abiertaCon);
        cerrar();
        const deOtroCamino = serie.activa || delJefe.hayOpciones || pedido.medicoBase;
        piso.preguntarSiDifiere(p, deOtroCamino ? undefined : (r.id ?? undefined));
      });
    const borrador: Borrador = {
      texto,
      abiertaCon,
      escrito,
      para: piso.esJefe ? delJefe.para : pedido.para,
      prioritario: delJefe.prioritario,
      serie: serie.escrita,
    };
    const noSalio = envio.alMomento({
      estanciaId: p.estancia_id,
      paciente: p.paciente.nombre,
      prioritario: piso.esJefe && delJefe.prioritario,
      antes: new Set(p.pendientes.map((x) => x.id)),
      ...regresarCon(p.estancia_id, borrador),
    });
    if (noSalio) return setError(noSalio);
    alMandar?.(abiertaCon);
    cerrar();
  }
  const tipoSangreExpediente = p.paciente.tipo_sangre;
  // Con «Se repite», la foto la pide cada vuelta (0599), no el pedido.
  const soloSinSerie = serie.activa ? { ...escrito, conFoto: false } : escrito;
  const serieTipos = {
    activa: serie.activa,
    admite: serie.admite,
    conFoto: escrito.conFoto,
  };
  // El tipo elegido no se puede pedir con «Se repite» (la serie no lo admite). Varios abiertos del
  // mismo tipo sí valen (q1).
  const noVa = porQueNoSePide(escrito.categoria, serieTipos, p);
  const sinTipo = eligeTipo && !escrito.elegida;
  const porBoton =
    noVa || egresado || sinTipo ? null : pedidoEscrito(texto, soloSinSerie, !tipoSangreExpediente);
  const enviarLoDeAhora = useUltimo(() => {
    if (porBoton) enviar(porBoton);
  });
  function guardar() {
    // La hoja que ya se va, o que ya está guardando, no manda otra vez.
    if (!abierta || ocupado || serie.confirmando) return;
    setError(null);
    serie.cuidar(enviarLoDeAhora, setError);
  }
  const descripcion = piso.esJefe
    ? `${p.paciente.nombre} · al equipo le aparece como nuevo, marcado como del jefe`
    : pedido.medicoBase
      ? `${p.paciente.nombre} · ${leyendaDeQuienPide(pedido.nombre)}`
      : p.paciente.nombre;
  return (
    <Modal
      abierto={abierta}
      alCerrar={() => {
        if (!serie.confirmando) cancelar();
      }}
      titulo="Agregar pendiente"
      descripcion={descripcion}
      tamano="chico"
      cerrarConVelo={!texto}
      acciones={
        <>
          <Boton
            onClick={guardar}
            cargando={ocupado || serie.confirmando}
            textoCargando="Guardando…"
            disabled={!porBoton || Boolean(serie.falta)}
            data-agregar-pendiente=""
          >
            Agregar
          </Boton>
          <Boton variante="gris" onClick={cancelar} disabled={serie.confirmando}>
            Cancelar
          </Boton>
        </>
      }
    >
      <form
        ref={hoja}
        tabIndex={-1}
        className="flex flex-col gap-3 pb-1 outline-none"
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
          error={
            egresado
              ? `${p.paciente.nombre} ya egresó. No se guardó lo escrito.`
              : (error ?? undefined)
          }
          maxLength={300}
          autoFocus={!conTexto}
          enterKeyHint="done"
          data-campo-pendiente=""
        />
        {hayPedidoEscrito(texto, escrito) ? (
          <TipoDelPendiente
            texto={texto}
            valor={escrito}
            alCambiar={setEscrito}
            sinElegir={sinTipo}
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
          {serie.activa ? null : (
            <RenglonConFoto valor={escrito} alCambiar={setEscrito} deshabilitado={ocupado} />
          )}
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
    void soloLeer(leerCargaAccion)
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
    guardarAccion(
      iniciar,
      {
        nombre: "Cambiar el médico tratante",
        sobre: `tratante:${p.estancia_id}`,
        accion: reasignarAccion,
        args: () => [p.estancia_id, id],
        repetible: true,
      },
      (r) => {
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
                  guardarAccion(
                    iniciar,
                    {
                      nombre: "Cambiar el médico tratante",
                      sobre: `tratante:${p.estancia_id}`,
                      accion: reasignarAccion,
                      args: () => [p.estancia_id, anterior],
                      repetible: true,
                    },
                    (d) => {
                      if (piso.revisar(d))
                        piso.avisar({ titulo: "Se deshizo", icono: "deshacer", tono: "acento" });
                    },
                  ),
              }
            : undefined,
        });
      },
    );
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
  conFoto = false,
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
  /** No queda hecho sin su foto (0599, 1315). */
  conFoto?: boolean;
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
    conFoto && !serie?.exige_foto ? <span key="f">Con foto</span> : null,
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
    // La región «Laboratorios» es el bloque que la contiene (SeccionPlegableFicha).
    <div className="flex flex-col gap-2 px-2">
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
                    : "bg-relleno-suave text-texto",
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
                fuera ? "bg-rojo-suave text-rojo-texto" : "bg-relleno-suave text-texto",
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
    </div>
  );
}

function Valoraciones({ p }: { p: PacienteDelCenso }) {
  const items = [
    { clave: "VPO", v: p.valoraciones.vpo },
    { clave: "VPA", v: p.valoraciones.vpa },
  ];
  return (
    // La región «Valoraciones» es el bloque que la contiene (SeccionPlegableFicha).
    <div className="flex flex-col gap-2 px-2">
      {/* Reingreso (entrega 7): la valoración del internamiento anterior, como referencia. */}
      {(p.valoraciones_anteriores ?? []).map((a) => (
        <p
          key={`${a.tipo}-${a.estanciaAnteriorId}`}
          data-valoracion-anterior={a.tipo}
          className="px-2 text-pie text-texto-secundario"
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
            className="esquina-continua flex flex-col gap-0.5 rounded-[0.875rem] bg-relleno-suave px-3 py-2.5"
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
    </div>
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
      const r = await leerAparte("registroDeCambios", { estanciaId }).catch((e: unknown) => {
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
    <Lista aria-label="Registro de cambios">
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
