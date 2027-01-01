"use client";

import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
  type ComponentProps,
} from "react";
import { Notificacion, type NombreIcono } from "@/componentes/ui";
import {
  abreMaterial,
  esperaQueLlegue,
  CICLO_DE_SOLICITUD,
  avisoDeDeshecho,
  cierreDe,
  donacionDe,
  deAlta,
  estudiosDePendiente,
  leFaltaResultado,
  formatoDiagnostico,
  esDeImagen,
  fotoAlRecabar,
  fotoEsEstudio,
  NOTA_CON_FOTO,
  nombreDeImagen,
  materialEscrito,
  cierraConSuFoto,
  cirugiaPorCerrar,
  destinoDePendiente,
  ofreceNoAplica,
  antecedenteDe,
  PREGUNTA_DE_PENDIENTE,
  preguntaCuantosLlegaron,
  residenteCorto,
  seRecabaConUnToque,
  textoPendiente,
  tiempoDe,
  type AsignacionPendiente,
  type DonadoresPaciente,
  type EstudiosDelPendiente,
  type NodoHilo,
  type PendienteAbierto,
  type HojaRegresada,
  type SolicitudPendiente,
  impresionQueRegresa,
  recienImpresa,
  UMBRAL_ANTIGUEDAD_FABRICA,
  UMBRAL_FUERA_FABRICA,
  UMBRAL_ESPERA_FABRICA,
  type TareaPreparacion,
  type TipoPendiente,
} from "@/lib/dominio/censo";
import {
  FotoDePendiente,
  fotoAlCompletar,
  pendienteConFoto,
  tituloFotoPendiente,
  type ControlFotoPendiente,
  type ObjetivoFoto,
  type OrigenFoto,
} from "./FotoDePendiente";
import { HojaPrimeroLaFoto } from "./FotoDelPendiente";
import { HojaEstudioDeImagen } from "./HojaEstudioDeImagen";
import { HojaFotoAlRecabar } from "./HojaFotoAlRecabar";
import { HojaDonadores, type DonadoresDelPendiente } from "./HojaDonadores";
import { HojaEvidencia, type ObjetivoEvidencia } from "./HojaEvidencia";
import { HojaNota } from "./HojaNota";
import { HojaPregunta, type PreguntaAbierta } from "./HojaPregunta";
import { useAntecedentesDelPiso, type AntecedentesDelPiso } from "./antecedentes";
import {
  deshacerAsignacionAccion,
  deshacerFotoAccion,
  deshacerHechoAccion,
  deshacerPendienteAccion,
  marcarPreparacionAccion,
  resolverPendienteAccion,
  type Resultado,
} from "./acciones";
import {
  claveTarea,
  confirmar,
  marcar,
  revertir,
  soltarConfirmadas,
  valorTarea,
  type TareasOptimistas,
} from "./tareas-optimistas";
import { mostrarSigue } from "./barra-sigue";
import { useAnunciaDeshacer } from "./deshacer-a-la-vista";
import { useCrearEsperados, type Esperados } from "./esperados";
import {
  alLeerDeNuevo,
  alReabrir,
  elDeAhora,
  elQueSeVe,
  type Reabiertos,
} from "@/lib/dominio/pendientera/reabiertos";
import { useRegreso } from "./regreso";
import { FICHA_FORMATO, folioImpreso, formatoAlCompletar, seEmite } from "@/lib/dominio/formatos";
import { HojaSolicitud, type SolicitudAbierta } from "./formatos/HojaSolicitud";
import type { PorRevisar } from "./formatos/pedir";
import { useImpresiones, type Impresiones } from "./formatos/useImpresiones";
import { HojaRecienImpresa, NoSalioLaHoja } from "./formatos/HojaRecienImpresa";
import { HojaFormatos, type FormatosAbiertos } from "./formatos/HojaFormatos";
import {
  HojaAsignar,
  HojaCierre,
  HojaOtro,
  type PendienteDeHoja,
  type QuitarDesdeHoja,
} from "./CicloPendiente";
import { ModalQuitar } from "./AnularPendiente";
import { HojaLabEspecial } from "./HojaLabEspecial";
import { pideFoto } from "@/lib/dominio/pendientes-recurrentes";
import {
  agregarResultadoAccion,
  cerrarConSuFotoAccion,
  cerrarPendienteAccion,
  deshacerDonadoresAccion,
  deshacerValoracionAccion,
  solicitarSinImprimirAccion,
} from "./acciones-ciclo";
import { enOrden } from "./cierres-en-orden";
import { HojaHilo, type HiloAbierto } from "./HojaHilo";
import { ValeDelPiso, type ValeQueNoSalio } from "./ValeDelPiso";
import { PanelMaterial, type MaterialDePaciente } from "./PanelMaterial";
import { CONFIG_LABS_FABRICA, type ConfigLabs } from "@/lib/dominio/historico-labs";
import { CapturarLabs } from "./LabsPorBateria";
import { HojaDiferirAlta, type PacienteParaDiferir, type PreguntaDiferir } from "./DarDeAlta";
import {
  decirDeQuien,
  enSegundoPlano,
  enviarAccion,
  guardarAccion,
  noSabemos,
  TEXTO_SIN_RESPUESTA,
} from "@/lib/navegacion/acciones";
import { tarjetaAbierta } from "./tarjeta-abierta";
import { conSuPaciente, partirAviso } from "./de-quien-es";
import { enCamino } from "./en-camino";
import { useEnVivoDelPiso } from "./EnVivo";

type AccionConIcono = {
  etiqueta: string;
  icono: NombreIcono;
  texto?: string;
  alElegir: () => void;
};

interface AvisoPiso {
  titulo: string;
  mensaje?: string;
  icono: NombreIcono;
  tono: "acento" | "verde" | "naranja" | "rojo";
  accion?: { etiqueta: string; alElegir: () => void };
  accionIcono?: AccionConIcono | readonly AccionConIcono[];
  /** Varias salidas con su texto («No se imprimió», «Dejar pendiente»), en lugar de las otras dos. */
  acciones?: { etiqueta: string; icono?: NombreIcono; alElegir: () => void }[];
  /** Se va contando desde que la persona vuelve a la página (tras el diálogo de impresión). */
  desdeQueVuelve?: boolean;
  /**
   * Siempre en la página, aunque haya un diálogo abierto: para avisos que se dan al cerrar una
   * hoja que puede desmontarse con los datos nuevos (p. ej. anular un pendiente). Con la tarjeta
   * del paciente abierta, «la página» es la tarjeta: detrás del modal no se podría tocar.
   */
  enPagina?: boolean;
}

/** Cómo se deshace lo que se acaba de guardar (`piso.conDeshacer`). */
export interface LoQueSeDeshace<A extends unknown[]> {
  nombre: string;
  accion: (
    ...args: A
  ) => Promise<Resultado<{ fotoSeQueda?: boolean; pendienteId?: string | null } | undefined>>;
  args: (clave: string) => [...NoInfer<A>];
  sobre?: string;
  /** El segundo renglón de «Se deshizo». */
  mensaje?: string;
  /** El pendiente que vuelve a la lista. */
  pendienteId?: string;
  alDeshacer?: () => void;
  /** Al tocar «Deshacer», antes de la respuesta. */
  alPedir?: () => void;
  /** No se deshizo, o no se supo. */
  alFallar?: () => void;
}

/** Del pendiente que se resuelve, lo necesario para ofrecer su foto (VPO, VPA, ECG). */
export interface ContextoPendiente {
  estanciaId: string;
  tipo: TipoPendiente;
  paciente?: string;
  /**
   * Se palomeó en la ficha: el aviso es la barra «Sigue» (abajo, con «Deshacer» y lo siguiente
   * de ese paciente) en vez del aviso de arriba.
   */
  enFicha?: boolean;
  /** Lo que se pidió con su texto (laboratorio especial, interconsulta…). */
  descripcion?: string | null;
  /** Primer tiempo cumplido (0401): con ella el pendiente está en «recabar». */
  solicitud?: SolicitudPendiente | null;
  /** Volvió a «Falta pedir» porque no se imprimió: su hoja con folio, la que se vuelve a mandar. */
  hojaRegresada?: HojaRegresada | null;
  nacioEn?: string;
  creadoEn?: string;
  /** Ingreso del paciente: la toma de laboratorio no puede ser anterior (cierre con resultados). */
  ingresoEn?: string;
  asignacion?: AsignacionPendiente | null;
  /** Prioritario del jefe activo. */
  prioritario?: boolean;
  /** Su lugar en el hilo de una VPO/VPA viva (0462): fase, dueño, pelota y lo que espera. */
  hilo?: NodoHilo | null;
  /** Formato elegido para un estudio especial del hilo (4-30-200 o 4-30-8). */
  formato?: "servicios" | "referencia";
  /** Vuelta de una serie que pide foto (0599): no se marca hecha sin ella. */
  exigeFoto?: boolean;
  /** De los donadores: cuántos se pidieron y lo que ya se contestó (1501). */
  donadores?: DonadoresDelPendiente;
  /** Sus laboratorios ya se capturaron y solo le falta la foto que se pidió (1315). */
  resultadoCapturado?: boolean;
  /**
   * «Laboratorio» con estudios marcados (0962): los que faltan se capturan como números (entran a
   * laboratorios); el estudio escrito aparte, con su resultado o foto.
   */
  estudios?: EstudiosDelPendiente;
  /**
   * «Cerrar la cirugía» de Quirófano (p1, 0970): la pantalla donde se cumple (el cierre). No se
   * palomea: tocarlo lleva ahí, a quien sea del servicio. El jefe o el médico de base lo asignan
   * aparte (`asignar`, p2).
   */
  destino?: string;
}

/** Rol de quien mira: el jefe dirige y el médico de base asigna; los tres completan (0401, 1000). */
export type RolPiso = "jefe" | "medico_base" | "residente" | null;

interface ValorPiso {
  /** Pendientes resueltos con un toque que aún no desaparecen del servidor (optimista). */
  oculto: (pendienteId: string) => boolean;
  /** Cuántas veces se pidió (imprimir su solicitud o entregarla sin imprimir) desde esta pantalla. */
  pedidos: (pendienteId: string) => number;
  /** Los cambios que producen los actos de esta pantalla (`pendientera/esperados.ts`): lo demás es ajeno. */
  esperados: Esperados;
  /** El pendiente de ahora: al deshacer, la base lo abre con otro id. `null`: aún no se sabe cuál es. */
  elDeAhora: (pendienteId: string) => string | null;
  /** Aquí se deshizo: `nuevo`, el que contestó la base. */
  seReabrio: (pendienteId: string, nuevo: string | null | undefined) => void;
  /** ¿Acaba de regresar a la lista porque aquí se tocó «Deshacer»? */
  regreso: (pendienteId: string | undefined, cayo: number) => boolean;
  /**
   * Resolver con un toque. Con `de` (tipo y estancia), si es VPO, VPA o ECG el aviso ofrece
   * además "Foto" (opcional; no bloquea nada).
   */
  resolver: (
    pendienteId: string,
    texto: string,
    de?: ContextoPendiente,
    opciones?: {
      /**
       * Completar dejando evidencia (p9): el pendiente simple abre «¿Quedó hecho?» con su nota y
       * sus fotos en vez de cerrarse con el toque.
       */
      conEvidencia?: boolean;
      /** El botón «Ya llegó» del material: se confirma en ese toque, con «Deshacer». */
      yaLlego?: boolean;
      /**
       * El círculo de Pendientes (Ángel, 26 dic): si el simple pide foto y aún no la tiene, abre la
       * cámara en ese toque y al guardarla queda hecho; si ya la tiene, queda hecho.
       */
      conCamara?: { yaTiene: boolean };
      /** El círculo, al recabar algo sin números ni foto (`seRecabaConUnToque`): en ese toque, sin hoja. */
      directo?: boolean;
      /** Una imagen, sin abrir su hoja de fotos: hecho en ese toque, o la hoja con su nota. */
      sinFoto?: "directo" | "con-nota";
      /** Ya se contestó «Ya lo recabé»: no se vuelve a preguntar si la hoja salió. */
      yaRecabado?: boolean;
    },
  ) => void;
  /**
   * Abrir la hoja de asignar (jefe o médico de base). Va siempre aparte: tocar un pendiente hace lo que
   * sigue, también para ellos (Ángel, 26 dic). `alElegir`: elegir a quién ya lo asigna (la tarjeta de Pendientes).
   */
  asignar: (
    pendienteId: string,
    texto: string,
    de?: ContextoPendiente,
    opciones?: { alElegir?: boolean },
  ) => void;
  /** Rol de quien mira (0401): el jefe y el médico de base además asignan. */
  rol: RolPiso;
  /** Quien mira completa pendientes (1000: el jefe, el médico de base y el residente). */
  completa: boolean;
  /**
   * Contestar una pregunta del ingreso (alergias, crónicas, anticoagulante) donde no está su renglón
   * (`RenglonAntecedente`, en la ficha y en Pendientes): abre la hoja con las mismas opciones.
   * `resolver` la abre sola para los pendientes «Preguntar …».
   */
  contestar: (p: PreguntaAbierta) => void;
  /** Alergias, crónicas y anticoagulante en su renglón: lo abierto, lo que se confirma y sus avisos (1345). */
  antecedentes: AntecedentesDelPiso;
  /** Tareas de "Preparar para mañana" marcadas aquí antes de que el servidor responda. */
  tarea: (cirugiaId: string, tarea: TareaPreparacion, servidor: boolean) => boolean;
  /** `pendienteId`: el suyo, si se conoce. */
  marcarTarea: (
    cirugiaId: string,
    tarea: TareaPreparacion,
    hecho: boolean,
    pendienteId?: string,
  ) => void;
  avisar: (a: AvisoPiso) => void;
  /** El botón «Deshacer» de un aviso: lo deshace, regresa el pendiente a la lista y lo dice. */
  conDeshacer: <A extends unknown[]>(p: LoQueSeDeshace<A>) => NonNullable<AvisoPiso["accion"]>;
  /** «Deshacer» de un hecho reciente de la lista (1386): al completar varios, cada uno trae el suyo. */
  deshacerHecho: (pendienteId: string, texto: string) => void;
  /** Manejo común del resultado de una acción: error o sesión vencida. */
  revisar: <T>(r: Resultado<T>) => r is { ok: true; valor: T };
  sesionVencida: boolean;
  /** Quien mira es el jefe con su cuenta (reasignar, retirar por error, tareas del jefe). */
  esJefe: boolean;
  /** Cuota de adjuntos por internamiento (banderas.censo): para avisar antes de subir. */
  cuotaAdjuntos: { archivos: number; mb: number };
  /**
   * Foto de un pendiente desde su lugar fijo (VPO, VPA, ECG, tele, Rx de control) o de cualquier
   * otro (0979): «Tomar foto» o «Elegir de la galería» (p9). Siempre disponible, también después de
   * resuelto.
   */
  tomarFoto: (o: ObjetivoFoto) => void;
  /**
   * «Agregar evidencia» de cualquier pendiente (p9): foto (cámara o galería) y, si ya está hecho y
   * quien mira completa (`conNota`), una nota que se añade al cierre.
   */
  evidencia: (o: ObjetivoEvidencia) => void;
  /** «Foto» de la tarjeta de Pendientes: la cámara en ese toque. Lesión y control, con su vista. */
  abrirCamaraDe: (o: ObjetivoFoto) => void;
  /**
   * Fotos de la lesión o del control, con su vista (1314): al guardarlas, su pendiente queda hecho.
   * `tomarFoto` y `evidencia` traen aquí las de esos dos tipos.
   */
  subirEstudio: (o: {
    estanciaId: string;
    pendienteId: string | null;
    tipo: "rx_lesion" | "rx_control";
    paciente?: string;
    /** El del pendiente, para el título y el aviso; sin él, «Fotos del control». */
    nombre?: string;
    /** Se abrió al recabarlo. */
    hoja?: PendienteDeHoja;
  }) => void;
  /** Cuándo se leyó lo que se ve de ese paciente: distingue lo que ya trae el último guardado. */
  versionCenso: (estanciaId: string) => string | undefined;
  /** Sube cada vez que se guarda una foto de pendiente: las listas de adjuntos se vuelven a leer. */
  versionFotos: number;
  /** Horas a partir de las cuales un pendiente abierto es alerta (banderas.censo, 0142). */
  umbralAntiguedad: number;
  /** Horas fuera de la unidad a partir de las cuales se resalta (banderas.censo, 0166). */
  umbralFuera: number;
  /** Horas esperando cama a partir de las cuales se resalta (banderas.censo, 0193). */
  umbralEspera: number;
  /** Abre la hoja de captura y vista previa de un formato imprimible (0391). */
  imprimirSolicitud: (s: SolicitudAbierta) => void;
  /**
   * Abre el panel de material del paciente (Ángel, 23 dic): elegirlo o cambiarlo. Uno por paciente:
   * todos sus pendientes de material abren el mismo pedido.
   */
  elegirMaterial: (m: { estanciaId: string; paciente?: string; escrito?: string | null }) => void;
  /** El vale de material que no salió: lo quita (y lo vuelve a abrir). El pendiente no cambia. */
  valeNoSalio: (v: ValeQueNoSalio) => void;
  /** Sube cada vez que se guarda material: quien lo enseña lo vuelve a leer. */
  versionMaterial: number;
  /** «No se imprimió»: regresar una impresión, varias, y las que salieron juntas la última vez. */
  impresion: Impresiones;
  /** «Formatos» de la ficha: emitir (avanza su pendiente, si lo hay) o reimprimir. */
  abrirFormatos: (f: FormatosAbiertos) => void;
  /**
   * Lugar del aviso en una pantalla completa del teléfono (modo pendientes, pase de visita): un
   * elemento de alto cero justo encima de su barra de acciones. Arriba, el aviso tapaba «Salir»
   * y lo de la barra superior; ahí sale sobre el contenido, cerca del dedo y sin tapar botones.
   * Solo cuenta si está a la vista; si no, el aviso va arriba, como en el resto de la app.
   */
  lugarAviso: (el: HTMLElement | null) => void;
  /**
   * Tras agregar un pendiente (por cualquier camino): si el paciente está de alta, «¿Se difiere el
   * alta?» (0550; Ángel, 4 dic). Si no lo está, no hace nada. El pendiente ya quedó agregado.
   */
  preguntarSiDifiere: (p: PacienteParaDiferir, pendienteId?: string) => void;
  /** «Diferir alta» de la tarjeta de la ficha: directo a «¿Está grave?». */
  diferirAlta: (p: PacienteParaDiferir) => void;
  /** Rangos de laboratorio del servicio, unidad de la PCR y los 5 del pase (0710). */
  configLabs: ConfigLabs;
}

const Contexto = createContext<ValorPiso | null>(null);

type ConAntecedentes = Parameters<typeof antecedenteDe>[0];
/** ¿La lista de pacientes de esta pantalla trae sus antecedentes? (las del censo, sí). */
const conAntecedentes = (p: object): p is ConAntecedentes => "comorbilidades" in p;

/** Sus fotos llevan vista (AP, lateral, corte) y cierran su pendiente al guardarse. */
const esEstudioConVista = (t: TipoPendiente): t is "rx_lesion" | "rx_control" =>
  t === "rx_lesion" || t === "rx_control";

const deQueHoja = (h: PendienteDeHoja) => [h.texto, h.paciente].filter(Boolean).join(" · ");

/** Lo que necesita una hoja del ciclo, del pendiente que se tocó. */
function hojaDe(pendienteId: string, texto: string, de: ContextoPendiente): PendienteDeHoja {
  return {
    pendienteId,
    estanciaId: de.estanciaId,
    tipo: de.tipo,
    texto,
    descripcion: de.descripcion ?? null,
    solicitud: de.solicitud ?? null,
    hojaRegresada: de.hojaRegresada ?? null,
    nacioEn: de.nacioEn,
    creadoEn: de.creadoEn,
    paciente: de.paciente,
    asignacion: de.asignacion ?? null,
    prioritario: de.prioritario,
    ...(de.exigeFoto ? { exigeFoto: true } : {}),
  };
}

export function usePiso(): ValorPiso {
  const v = useContext(Contexto);
  if (!v) throw new Error("usePiso fuera de <ProveedorPiso>");
  return v;
}

// 150 archivos (f1, 0660): ~6 fotos al día en un internamiento largo; los MB siguen en 60.
const CUOTA_FABRICA = { archivos: 150, mb: 60 };

/** Cada cuánto, como mínimo, se revisa si hay datos frescos al volver a la pestaña. */
const FRESCURA_MS = 20_000;
/**
 * Lo pintado hace más de esto se vuelve a leer aunque el en vivo diga que nada cambió: hay cosas
 * que cambian solas con el reloj (prealta vencida, corte de la guardia) y las fotos firmadas vencen
 * a los 10 min.
 */
const VIGENCIA_MS = 5 * 60_000;

/**
 * Estado compartido de una pantalla del piso: lo optimista de los toques (pendientes resueltos,
 * tareas marcadas), el aviso con "Deshacer" y los datos frescos al volver a la pestaña o a la
 * red (router.refresh: nada de pacientes se guarda en el navegador ni en el service worker). Al
 * volver solo se lee si algo cambió: lo dice la huella del en vivo; sin canal o sin poder comparar,
 * se lee siempre.
 */
export function ProveedorPiso({
  children,
  esJefe = false,
  cuotaAdjuntos = CUOTA_FABRICA,
  umbralAntiguedad = UMBRAL_ANTIGUEDAD_FABRICA,
  umbralFuera = UMBRAL_FUERA_FABRICA,
  umbralEspera = UMBRAL_ESPERA_FABRICA,
  versionDatos,
  versionCenso,
  rol = null,
  pacientes,
  configLabs = CONFIG_LABS_FABRICA,
}: {
  children: ReactNode;
  /** Del censo (app.config_labs); sin él, los de fábrica. */
  configLabs?: ConfigLabs;
  /**
   * Los pacientes del censo a la vista: con ellos, cualquier `resolver` (listas, franja de
   * prioritarios) conoce el tiempo, la asignación y el ingreso de cada pendiente (0401).
   */
  pacientes?: readonly {
    estancia_id: string;
    ingreso_en: string;
    paciente: { nombre: string };
    pendientes: readonly PendienteAbierto[];
    diagnostico?: Parameters<typeof formatoDiagnostico>[0];
    donadores?: DonadoresPaciente;
    /** Cuándo se leyó, si fue después que la página. */
    leidoEn?: string;
  }[];
  /** Rol de quien mira (0401). Sin él, como hasta ahora (el jefe por `esJefe`). */
  rol?: RolPiso;
  /**
   * Cambia con cada lectura nueva del servidor (p. ej. `generado_en`): suelta las casillas de
   * «Preparar para mañana» ya confirmadas, que a partir de ahí vienen en los datos.
   */
  versionDatos?: string;
  /** Cuándo se leyó la página (`censo.generadoEn`): dice si `pacientes` trae ya lo que contestó la base (antecedentes). */
  versionCenso: string | undefined;
  esJefe?: boolean;
  cuotaAdjuntos?: { archivos: number; mb: number };
  umbralAntiguedad?: number;
  umbralFuera?: number;
  umbralEspera?: number;
}) {
  const router = useRouter();
  const [, iniciar] = useTransition();
  const registro = useMemo(
    () =>
      new Map(
        (pacientes ?? []).flatMap((p) =>
          p.pendientes.map((x) => [x.id, contextoPendiente(p, x)] as const),
        ),
      ),
    [pacientes],
  );
  /** Cambia con cada lectura de la página, no con la de un renglón suelto. */
  const pagina = versionCenso ?? pacientes;
  const versionDe = useCallback(
    (estanciaId: string) =>
      pacientes?.find((p) => p.estancia_id === estanciaId)?.leidoEn ?? versionCenso,
    [pacientes, versionCenso],
  );
  const { alDeshacer: seDeshizo, regreso } = useRegreso(registro);
  const esperados = useCrearEsperados();
  const [ocultos, setOcultos] = useState<ReadonlySet<string>>(() => new Set());
  const [reabiertos, setReabiertos] = useState<Reabiertos>(() => new Map());
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- llegó una lectura nueva del servidor
    setReabiertos(alLeerDeNuevo);
  }, [pagina, versionDatos]);
  const [pedidosAqui, setPedidosAqui] = useState<readonly string[]>([]);
  const [tareas, setTareas] = useState<TareasOptimistas>(() => new Map());
  const toques = useRef(0);
  const [aviso, setAviso] = useState<AvisoPiso | null>(null);
  // Con su botón («Deshacer») a la vista, el aviso de prioritarios no se abre encima.
  useAnunciaDeshacer(Boolean(aviso?.accion || aviso?.acciones?.length));
  const [sesionVencida, setSesionVencida] = useState(false);
  const ultimaCarga = useRef(0);
  /** Cuándo llegaron los datos que se ven (cada lectura del servidor trae su lista). */
  useEffect(
    () =>
      decirDeQuien(() =>
        (pacientes ?? []).map((p) => ({
          ids: [p.estancia_id, ...p.pendientes.map((x) => x.id)],
          nombre: p.paciente.nombre,
        })),
      ),
    [pacientes],
  );
  const pintado = useRef<{ de: typeof pagina | null; en: number }>({ de: null, en: 0 });
  useEffect(() => {
    if (pintado.current.de !== pagina) pintado.current = { de: pagina, en: Date.now() };
  }, [pagina]);
  // Lo recién agregado que ya viene en los datos deja de pintarse como «Guardando».
  useEffect(() => {
    if (pacientes) enCamino.llegaron(pacientes);
  }, [pacientes]);
  const { comparar } = useEnVivoDelPiso();

  useEffect(() => {
    let montado = true;
    let reloj: ReturnType<typeof setTimeout> | undefined;
    ultimaCarga.current = Date.now();
    const releer = () => iniciar(() => router.refresh());
    const revisar = async () => {
      const r = await comparar();
      // Si cambió, lo lee el en vivo.
      if (montado && r === "no-se-pudo") releer();
    };
    const alVolver = () => {
      if (document.visibilityState !== "visible") return;
      const ahora = Date.now();
      if (ahora - ultimaCarga.current < FRESCURA_MS) return;
      ultimaCarga.current = ahora;
      if (ahora - pintado.current.en > VIGENCIA_MS) return releer();
      // Después de que el en vivo atienda este mismo evento: se usa su comparación, no otra.
      clearTimeout(reloj);
      reloj = setTimeout(() => void revisar(), 0);
    };
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("online", alVolver);
    window.addEventListener("focus", alVolver);
    return () => {
      montado = false;
      clearTimeout(reloj);
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("online", alVolver);
      window.removeEventListener("focus", alVolver);
    };
  }, [router, comparar]);

  // Con una tarjeta modal abierta (lista de Hoy en el piso), el resto de la página queda inerte:
  // el aviso con "Deshacer" se pinta dentro del <dialog> para poder tocarlo. Sin diálogo, en el
  // lugar que ofrece la pantalla (`lugarAviso`), si lo hay a la vista.
  const [destino, setDestino] = useState<Element | null>(null);
  const lugar = useRef<HTMLElement | null>(null);
  const lugarAviso = useCallback((el: HTMLElement | null) => {
    lugar.current = el;
  }, []);
  const foto = useRef<ControlFotoPendiente>(null);
  const [versionFotos, setVersionFotos] = useState(0);
  // «Agregar evidencia» (p9): cámara, galería y, en lo hecho, la nota. Se conserva el último
  // pedido al cerrarse para que la hoja se vaya con su contenido.
  const [evidenciaDe, setEvidenciaDe] = useState<{
    o: ObjetivoEvidencia;
    abierto: boolean;
  } | null>(null);
  const [estudio, setEstudio] = useState<Parameters<ValorPiso["subirEstudio"]>[0] | null>(null);
  const subirEstudio = useCallback<ValorPiso["subirEstudio"]>((o) => setEstudio(o), []);
  const mostrar = useCallback((a: AvisoPiso | null) => {
    // Al cerrarse se queda donde está, para irse con su animación.
    if (a) {
      // Uno que ya se está cerrando (data-cerrando, useDialogo) no cuenta: el aviso se iría con él.
      // El de más arriba: una hoja abierta dentro de la tarjeta del paciente va después de ella.
      const dialogo = a.enPagina ? tarjetaAbierta() : dialogoDeArriba();
      const l = lugar.current;
      setDestino(dialogo ?? (l?.isConnected && l.getClientRects().length > 0 ? l : null));
    }
    setAviso(a);
  }, []);
  const avisar = useCallback((a: AvisoPiso) => mostrar(a), [mostrar]);
  // Una hoja con algo que hay que leer arriba ofrece su lugar para el aviso, abajo (`data-lugar-aviso`).
  useLayoutEffect(() => {
    if (!aviso || !(destino instanceof HTMLDialogElement)) return;
    const suLugar = destino.querySelector("[data-lugar-aviso]");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- antes de que se pinte arriba
    if (suLugar) setDestino(suLugar);
  }, [aviso, destino]);
  // El de una impresión se quita al abrir otra hoja: taparía lo que hay que leer en ella. «No se imprimió» sigue en
  // el renglón y, si salieron juntas, en «impresas juntas».
  const deImpresion = Boolean(aviso?.acciones);
  useEffect(() => {
    if (!deImpresion) return;
    const observador = new MutationObserver((cambios) => {
      const otra = cambios.some(
        ({ target: d }) => d instanceof HTMLDialogElement && d.open && !d.contains(destino),
      );
      if (otra) mostrar(null);
    });
    observador.observe(document.body, { subtree: true, attributeFilter: ["open"] });
    return () => observador.disconnect();
  }, [deImpresion, destino, mostrar]);
  // Si el diálogo donde se pintó el aviso se cierra (p. ej. la hoja desde la que se actuó), el
  // aviso pasa a la página: no se va con él. Desde que EMPIEZA a salir (la hoja se vuelve inerte,
  // useDialogo pone data-cerrando), no solo al final: el aviso se da justo antes de que la hoja
  // se cierre y, si se quedaba en ella, dependía de que el «close» llegara después de este efecto.
  useEffect(() => {
    const dialogo = destino?.closest("dialog");
    if (!dialogo) return;
    // Si queda otro abierto debajo (la tarjeta del paciente bajo su hoja), el aviso pasa a él:
    // en la página quedaría detrás del modal.
    const revisarDestino = () => {
      if (!dialogo.open || dialogo.inert || dialogo.hasAttribute("data-cerrando"))
        setDestino(dialogoDeArriba());
    };
    revisarDestino();
    const observador = new MutationObserver(revisarDestino);
    observador.observe(dialogo, {
      attributes: true,
      attributeFilter: ["open", "inert", "data-cerrando"],
    });
    dialogo.addEventListener("close", revisarDestino);
    return () => {
      observador.disconnect();
      dialogo.removeEventListener("close", revisarDestino);
    };
  }, [destino]);

  const revisar = useCallback(
    <T,>(r: Resultado<T>): r is { ok: true; valor: T } => {
      if (r.ok) return true;
      if (r.sesionVencida) setSesionVencida(true);
      if (r.yaHecho) {
        // Doble trabajo (0591; Ángel, 4 dic): otra persona ya lo hizo. No es un error: se dice
        // quién y cuándo, y el renglón se pone al día (la acción ya pidió datos frescos).
        mostrar({
          titulo: r.error,
          mensaje: "Ya está al día",
          icono: "personas",
          tono: "acento",
          enPagina: true,
        });
        router.refresh();
        return false;
      }
      mostrar({ titulo: r.error, icono: "atencion", tono: "rojo" });
      return false;
    },
    [mostrar, router],
  );

  /** Se completó aquí: se quita de la vista ya, y se espera que la lectura lo confirme. */
  const ocultar = useCallback(
    (id: string) => {
      setOcultos((s) => new Set(s).add(id));
      esperados.esperar({ acto: "hecho", id });
    },
    [esperados],
  );
  const quitar = useCallback(
    (id: string) => {
      esperados.olvidarHecho(id);
      setOcultos((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      });
    },
    [esperados],
  );
  /** Se tocó «Deshacer»: regresa a la vista cuando la base lo confirma. */
  const deshaciendo = useCallback(
    (id: string) => {
      // Regresa el renglón que se ve: hasta la siguiente lectura, con el id de antes.
      const visto = elQueSeVe(reabiertos, id, registro);
      const espera = esperados.esperar({ acto: "vuelve", id: visto });
      const regresa = seDeshizo(visto);
      return {
        guardado: () => {
          espera.guardado();
          regresa.guardado();
          quitar(id);
        },
        fallo: () => {
          espera.fallo();
          regresa.fallo();
        },
      };
    },
    [esperados, seDeshizo, quitar, reabiertos, registro],
  );
  const sePidio = useCallback(
    (id: string) => {
      setPedidosAqui((s) => [...s, id]);
      esperados.esperar({ acto: "pedido", id });
    },
    [esperados],
  );
  /** «No se imprimió»: su solicitud se va, y puede llegar otra en la misma lectura. */
  const noSalieron = useCallback(
    (ids: readonly string[]) => {
      const esperas = ids.map((id) => esperados.esperar({ acto: "no_salio", id }));
      return {
        guardado: () => esperas.forEach((e) => e.guardado()),
        fallo: () => esperas.forEach((e) => e.fallo()),
      };
    },
    [esperados],
  );
  const releer = useCallback(() => iniciar(() => router.refresh()), [router]);

  const anotarReabierto = useCallback(
    (id: string, nuevo: string | null | undefined) => setReabiertos((r) => alReabrir(r, id, nuevo)),
    [],
  );
  const seReabrio = useCallback<ValorPiso["seReabrio"]>(
    (id, nuevo) => {
      deshaciendo(id).guardado();
      anotarReabierto(id, nuevo);
    },
    [deshaciendo, anotarReabierto],
  );
  /** Sobre cuál se actúa. Si aún no se sabe, sobre ninguno: se dice y se pide la lectura que lo trae. */
  const alDeAhora = useCallback(
    (id: string) => {
      const ahora = elDeAhora(reabiertos, id);
      if (!ahora) {
        mostrar({
          titulo: "Se está poniendo al día",
          mensaje: "Acabas de deshacerlo. Toca otra vez en un momento.",
          icono: "reloj",
          tono: "acento",
        });
        router.refresh();
      }
      return ahora;
    },
    [reabiertos, mostrar, router],
  );

  // Formatos imprimibles: «Imprimir solicitud» tras «Hecho» y «Formatos» de la ficha.
  const [solicitud, setSolicitud] = useState<SolicitudAbierta | null>(null);
  const [formatosDe, setFormatosDe] = useState<FormatosAbiertos | null>(null);
  /** La hoja que ya no dice lo de hoy se abre como la de siempre: ahí se ve y se elige con qué sale. */
  const revisarHoja = useCallback(
    (h: PorRevisar) => {
      // Recién deshecho, la pantalla todavía lo trae con el id de antes.
      const visto = elQueSeVe(reabiertos, h.pendienteId, registro);
      const de = registro.get(visto);
      const ciclo = de && CICLO_DE_SOLICITUD[de.tipo];
      const x = pacientes?.flatMap((p) => p.pendientes).find((y) => y.id === visto);
      if (!de || !ciclo || !x)
        return mostrar({
          titulo: "Distinta a lo de hoy",
          mensaje: "Está en «Falta pedir»: ábrela ahí para revisarla.",
          icono: "atencion",
          tono: "naranja",
        });
      const formato = de.formato ?? ciclo.formato;
      setFormatosDe(null);
      setSolicitud({
        estanciaId: de.estanciaId,
        formato,
        pendienteId: h.pendienteId,
        paciente: de.paciente,
        ciclo: true,
        previa: { id: h.hojaId, folio: h.folio, formato, por: null, en: "" },
        texto: textoPendiente(x),
      });
    },
    [mostrar, pacientes, reabiertos, registro],
  );
  const impresion = useImpresiones({
    mostrar,
    revisar,
    sePidio,
    noSalieron,
    releer,
    revisarHoja,
  });

  // El material de un paciente: `n` lo vuelve a montar en cada apertura.
  const [material, setMaterial] = useState<{ de: MaterialDePaciente; n: number } | null>(null);
  const [versionMaterial, setVersionMaterial] = useState(0);
  const elegirMaterial = useCallback<ValorPiso["elegirMaterial"]>(
    ({ estanciaId, paciente, escrito }) => {
      const p = pacientes?.find((x) => x.estancia_id === estanciaId);
      setMaterial((m) => ({
        de: {
          estanciaId,
          paciente: paciente ?? p?.paciente.nombre ?? "",
          diagnostico: p?.diagnostico ? formatoDiagnostico(p.diagnostico) : undefined,
          escrito: (p && materialEscrito(p.pendientes)) ?? escrito,
        },
        n: (m?.n ?? 0) + 1,
      }));
    },
    [pacientes],
  );
  // Un vale que no salió: `n` lo vuelve a montar en cada toque.
  const [vale, setVale] = useState<{ de: ValeQueNoSalio; n: number } | null>(null);
  const valeNoSalio = useCallback(
    (de: ValeQueNoSalio) => setVale((v) => ({ de, n: (v?.n ?? 0) + 1 })),
    [],
  );
  const alCambiarVale = () => {
    setVersionMaterial((v) => v + 1);
    iniciar(() => router.refresh());
  };
  const imprimirSolicitud = useCallback(
    (x: SolicitudAbierta) => {
      setFormatosDe(null);
      // El vale de material ya no se emite aquí: se elige en su panel. Los viejos se reimprimen.
      if (!x.hojaId && !seEmite(x.formato)) elegirMaterial(x);
      else setSolicitud(x);
    },
    [elegirMaterial],
  );
  const abrirFormatos = useCallback((f: FormatosAbiertos) => setFormatosDe(f), []);

  // Pregunta del ingreso que se está contestando (D1: sin respuesta no se cierra).
  const [pregunta, setPregunta] = useState<PreguntaAbierta | null>(null);
  const contestar = useCallback((p: PreguntaAbierta) => setPregunta(p), []);
  // Solo la que se cerró: un guardado que termina tarde no cierra la hoja del siguiente paciente.
  const cerrarPregunta = useCallback(
    (de: PreguntaAbierta) => setPregunta((p) => (p === de ? null : p)),
    [],
  );
  const { valor: antecedentes, tarjeta: choqueDeAntecedente } = useAntecedentesDelPiso({
    versionCenso: versionDe,
    avisar: mostrar,
    revisar,
    ocultar,
    mostrarDeNuevo: quitar,
  });
  const anotadoDe = (x: PreguntaAbierta) => {
    const p = pacientes?.find((y) => y.estancia_id === x.estanciaId);
    return p && conAntecedentes(p) ? antecedenteDe(p, x.pregunta).anotado : null;
  };

  // Ciclo de los pendientes (0401): cierre del segundo tiempo, «Otro» con evidencia, asignar,
  // laboratorios y prioritario desde la hoja del jefe.
  const rolEfectivo: RolPiso = rol ?? (esJefe ? "jefe" : null);
  // «No aplica» o «Anular» desde la hoja del pendiente (0640): la hoja se cierra y se abre esta.
  const abiertosPorId = useMemo(
    () =>
      new Map(
        (pacientes ?? []).flatMap((p) =>
          p.pendientes.map(
            (x) => [x.id, { x, paciente: p.paciente.nombre, estancia: p.estancia_id }] as const,
          ),
        ),
      ),
    [pacientes],
  );
  const [quitarAbierto, setQuitarAbierto] = useState<{
    x: PendienteAbierto;
    texto: string;
    paciente: string;
  } | null>(null);
  const quitarDe = useCallback(
    (
      h: PendienteDeHoja | null | undefined,
      cerrarHoja: () => void,
    ): QuitarDesdeHoja | undefined => {
      const r = h ? abiertosPorId.get(h.pendienteId) : undefined;
      if (!r) return undefined;
      // «Cerrar la cirugía» nunca dice «No aplica»: sale de Quirófano (p2, 0971).
      const noAplica = ofreceNoAplica(r.x);
      const anular = !r.x.nace_solo && !!r.x.puede_anular;
      if (!noAplica && !anular) return undefined;
      return {
        etiqueta: noAplica && anular ? "No aplica o anular…" : noAplica ? "No aplica…" : "Anular…",
        alElegir: (p) => {
          cerrarHoja();
          setQuitarAbierto({ x: r.x, texto: p.texto, paciente: r.paciente });
        },
      };
    },
    [abiertosPorId],
  );
  /** Con el nombre de su pendiente y, si es una imagen que sigue abierta, su foto lo deja hecho. */
  const imagenDe = useCallback(
    <O extends ObjetivoFoto>(o: O): O => {
      if (!esDeImagen(o.tipo)) return o;
      const de = ocultos.has(o.pendienteId) ? undefined : registro.get(o.pendienteId);
      return {
        ...o,
        nombre: nombreDeImagen({ tipo: o.tipo, descripcion: de?.descripcion }),
        ...(de && cierraConSuFoto(de) ? { completar: true } : {}),
      };
    },
    [registro, ocultos],
  );
  const evidencia = useCallback(
    (objetivo: ObjetivoEvidencia) => {
      const pendienteId = alDeAhora(objetivo.pendienteId);
      if (!pendienteId) return;
      const o = { ...imagenDe(objetivo), pendienteId };
      // La foto de la lesión o del control va con su vista y cierra su pendiente. En lo hecho se ofrece
      // además la nota: primero la hoja de siempre.
      if (esEstudioConVista(o.tipo) && !o.conNota) setEstudio({ ...o, tipo: o.tipo });
      else setEvidenciaDe({ o, abierto: true });
    },
    [imagenDe, alDeAhora],
  );
  const tomarFoto = useCallback((o: ObjetivoFoto) => evidencia(o), [evidencia]);
  const abrirCamaraDe = useCallback(
    (objetivo: ObjetivoFoto) => {
      const pendienteId = alDeAhora(objetivo.pendienteId);
      if (!pendienteId) return;
      const o = { ...imagenDe(objetivo), pendienteId };
      if (esEstudioConVista(o.tipo)) setEstudio({ ...o, tipo: o.tipo });
      else foto.current?.tomar(o, "camara");
    },
    [imagenDe, alDeAhora],
  );
  const [recien, setRecien] = useState<PendienteDeHoja | null>(null);
  const [cierre, setCierre] = useState<PendienteDeHoja | null>(null);
  const [llegada, setLlegada] = useState<{
    hoja: PendienteDeHoja;
    de: DonadoresDelPendiente;
  } | null>(null);
  /** Las cuentas de donadores que se deshacen aquí: no se enseñan mientras llega la lectura sin ellas. */
  const [cuentasDeshechas, setCuentasDeshechas] = useState<ReadonlySet<string>>(() => new Set());
  const ocultarCuenta = (id: string, deshecha: boolean) =>
    setCuentasDeshechas((s) => {
      const n = new Set(s);
      if (deshecha) n.add(id);
      else n.delete(id);
      return n;
    });
  // «Agregar comentario» del aviso, tras completar de un toque.
  const [comentarioDe, setComentarioDe] = useState<{ o: ObjetivoFoto; clave: string } | null>(null);
  const comentar = useCallback(
    (o: ObjetivoFoto): AccionConIcono => ({
      etiqueta: `Agregar comentario: ${o.texto ?? ""}`.trim(),
      texto: "Agregar comentario",
      icono: "lapiz",
      alElegir: () => setComentarioDe({ o, clave: crypto.randomUUID() }),
    }),
    [],
  );
  const [unaFoto, setUnaFoto] = useState<PendienteDeHoja | null>(null);
  const [hiloAbierto, setHiloAbierto] = useState<HiloAbierto | null>(null);
  const [otro, setOtro] = useState<PendienteDeHoja | null>(null);
  const [primeroFoto, setPrimeroFoto] = useState<{
    hoja: PendienteDeHoja;
    de: ContextoPendiente;
  } | null>(null);
  const [especial, setEspecial] = useState<PendienteDeHoja | null>(null);
  const [asignar, setAsignar] = useState<{
    p: PendienteDeHoja;
    de: ContextoPendiente;
    alElegir: boolean;
  } | null>(null);
  const [labs, setLabs] = useState<{
    estancia_id: string;
    ingreso_en: string;
    paciente: { nombre: string };
    /** El pendiente que se recaba (0593): la base cierra ESE con lo suyo. */
    pendiente: { id: string; tipo: TipoPendiente; texto: string };
    /** Lo que pide un «Laboratorio» (0962, pedido 98). */
    pedido?: ComponentProps<typeof CapturarLabs>["pedido"];
    /** Su hoja: para la pura foto y «¿No salió la hoja?». */
    hoja: PendienteDeHoja;
  } | null>(null);
  const [diferir, setDiferir] = useState<PreguntaDiferir | null>(null);
  const preguntarSiDifiere = useCallback((p: PacienteParaDiferir, pendienteId?: string) => {
    if (deAlta(p)) setDiferir({ p, desdePendiente: true, pendienteId });
  }, []);
  const diferirAlta = useCallback((p: PacienteParaDiferir) => {
    if (deAlta(p)) setDiferir({ p, desdePendiente: false });
  }, []);
  const conDeshacer = useCallback<ValorPiso["conDeshacer"]>(
    ({ nombre, accion, args, sobre, mensaje, pendienteId, alDeshacer, alPedir, alFallar }) => ({
      etiqueta: "Deshacer",
      alElegir: () => {
        alPedir?.();
        const vuelve = pendienteId ? deshaciendo(pendienteId) : null;
        guardarAccion(
          iniciar,
          { nombre, sobre, accion, args, repetible: true },
          (d) => {
            if (!revisar(d)) {
              vuelve?.fallo();
              alFallar?.();
              return;
            }
            vuelve?.guardado();
            if (pendienteId) anotarReabierto(pendienteId, d.valor?.pendienteId);
            alDeshacer?.();
            mostrar({
              ...avisoDeDeshecho(Boolean(d.valor?.fotoSeQueda), mensaje),
              icono: "deshacer",
              tono: "acento",
            });
          },
          alFallar,
        );
      },
    }),
    [mostrar, revisar, deshaciendo, anotarReabierto],
  );
  /**
   * Aviso con «Deshacer» del pendiente (regresa al tiempo anterior o reabre lo cerrado). Sin `cambio` (ya
   * estaba así), sin él: no hay nada propio que deshacer.
   */
  const deshacerPendiente = useCallback(
    (pendienteId: string, mensaje?: string) =>
      conDeshacer({
        nombre: "Deshacer el pendiente",
        sobre: `pendiente:${pendienteId}`,
        accion: deshacerPendienteAccion,
        args: (clave) => [pendienteId, clave],
        mensaje,
        pendienteId,
      }),
    [conDeshacer],
  );
  /** De un hecho, con las fotos de ese mismo toque (1406). */
  const deshacerConFotos = useCallback(
    (pendienteId: string, mensaje: string) =>
      conDeshacer({
        // Otro nombre que el de arriba: el nombre y los datos eligen la clave, y son dos operaciones.
        nombre: "Deshacer lo hecho",
        sobre: `pendiente:${pendienteId}`,
        accion: deshacerHechoAccion,
        args: (clave) => [pendienteId, clave],
        mensaje,
        pendienteId,
        alDeshacer: () => setVersionFotos((v) => v + 1),
      }),
    [conDeshacer],
  );
  const deshacerHecho = useCallback<ValorPiso["deshacerHecho"]>(
    (pendienteId, texto) => deshacerConFotos(pendienteId, texto).alElegir(),
    [deshacerConFotos],
  );
  const avisarConDeshacer = useCallback(
    (
      titulo: string,
      mensaje: string,
      pendienteId: string,
      icono: NombreIcono,
      cambio: boolean,
      accionIcono?: AvisoPiso["accionIcono"],
    ) =>
      mostrar({
        titulo,
        mensaje,
        icono,
        tono: "verde",
        // Dentro de la lista abierta si la hay (Resumen de piso): fuera de ella sería inerte.
        accionIcono,
        accion: cambio ? deshacerPendiente(pendienteId, mensaje) : undefined,
      }),
    [mostrar, deshacerPendiente],
  );

  const resolver = useCallback(
    (
      pendienteId: string,
      texto: string,
      deLlamada?: ContextoPendiente,
      opciones?: {
        asignar?: boolean;
        alElegir?: boolean;
        conEvidencia?: boolean;
        yaLlego?: boolean;
        conCamara?: { yaTiene: boolean };
        directo?: boolean;
        sinFoto?: "directo" | "con-nota";
        yaRecabado?: boolean;
        /** Ya tiene la foto que pedía: sigue la captura. */
        conSuFoto?: boolean;
      },
    ) => {
      // Lo que no diga quien llama (tiempo, asignación, ingreso) sale del censo a la vista.
      const delCenso = registro.get(pendienteId);
      const ahora = alDeAhora(pendienteId);
      if (!ahora) return;
      pendienteId = ahora;
      if (deLlamada && delCenso) deLlamada = { ...delCenso, ...deLlamada };
      const de = deLlamada;
      // Asignar va aparte (jefe o médico de base); tocar el pendiente hace lo que sigue, a los tres (26 dic).
      if (opciones?.asignar) {
        if (de && (rolEfectivo === "jefe" || rolEfectivo === "medico_base"))
          setAsignar({
            p: hojaDe(pendienteId, texto, de),
            de,
            alElegir: Boolean(opciones.alElegir),
          });
        return;
      }
      // «Cerrar la cirugía» (p1): se cumple en el cierre de Quirófano, no con una palomita.
      if (de?.destino) {
        router.push(de.destino);
        return;
      }
      // El material (Ángel, 23 dic): «ahí se tiene que abrir directamente la petición… para elegirlo»,
      // a quien lo toque.
      if (de && abreMaterial(de)) {
        elegirMaterial({
          estanciaId: de.estanciaId,
          paciente: de.paciente,
          escrito: de.descripcion,
        });
        return;
      }
      // La VPO/VPA viva (entregas 3 y 4): en espera o en la jefatura no se palomea; se ve qué
      // falta y quién tiene la pelota (y «Agregar algo que pidieron»).
      const h = de?.hilo ?? null;
      // «¿Qué se decide con este paciente?» (solo la jefatura) y «No se pudo: … ¿Qué hacemos?»
      // (el residente, o la jefatura si se le pasó): una pregunta por pantalla (0467).
      if (de && h?.madre && h.decision) {
        // «No se pudo» lo decide quien completa (1000: también el médico de base).
        const decide =
          !(h.decision.sobre === "no_candidato" || h.decision.aJefatura) || rolEfectivo === "jefe";
        if (decide) {
          router.push(
            `/censo/${de.estanciaId}/valoracion?pendiente=${pendienteId}&modo=${h.decision.sobre === "no_candidato" ? "decidir" : "no_se_pudo"}`,
          );
          return;
        }
      }
      if (de && h && (h.fase === "espera" || h.fase === "jefatura" || h.fase === "no_se_pudo")) {
        setHiloAbierto({ pendienteId, estanciaId: de.estanciaId, paciente: de.paciente, hilo: h });
        return;
      }
      // «¿Qué contestó Neumología?»: la interconsulta del hilo se contesta en su embudo.
      if (de && h && !h.madre && h.fase === "revisar" && de.tipo === "interconsulta") {
        router.push(`/censo/${de.estanciaId}/valoracion?pendiente=${pendienteId}`);
        return;
      }
      // Los que no se palomean (Programar, "¿Va a requerir cirugía?", anotar cama): a su embudo.
      const embudo = de ? destinoDePendiente(de, de.estanciaId) : null;
      if (embudo) {
        router.push(embudo.href);
        return;
      }
      // Las preguntas del ingreso se contestan: la hoja de opciones, no una palomita (D1).
      const queSePregunta = de ? PREGUNTA_DE_PENDIENTE[de.tipo] : undefined;
      if (de && queSePregunta) {
        setPregunta({
          estanciaId: de.estanciaId,
          pregunta: queSePregunta,
          pendienteId,
          paciente: de.paciente,
        });
        return;
      }
      // Pendientes de solicitud (0401): primer tiempo = imprimir su hoja (o «Ya la entregué sin
      // imprimir»); segundo tiempo = se cierra cuando el resultado está.
      const tiempo = de ? tiempoDe(de) : null;
      const ciclo = de ? CICLO_DE_SOLICITUD[de.tipo] : undefined;
      if (de && tiempo === "pedir" && ciclo) {
        setFormatosDe(null);
        // La revaloración (vuelve sola, con todo lo pedido): la 4-30-200 ya redactada y, discreto,
        // «Todavía no está en condiciones».
        const revalora = h?.fase === "revalorar";
        setSolicitud({
          estanciaId: de.estanciaId,
          formato: de.formato ?? ciclo.formato,
          pendienteId,
          paciente: de.paciente,
          ciclo: true,
          previa:
            de.hojaRegresada?.formato === (de.formato ?? ciclo.formato) ? de.hojaRegresada : null,
          texto,
          aparte: revalora
            ? {
                texto: "Todavía no está en condiciones",
                // Decisión del 3 dic (c): no solo pospone; pregunta qué falta (queda registrado)
                // y la valoración regresa a «en espera».
                hacer: async () => {
                  setSolicitud(null);
                  router.push(
                    `/censo/${de.estanciaId}/valoracion?pendiente=${pendienteId}&modo=todavia_no`,
                  );
                  return null;
                },
              }
            : undefined,
        });
        return;
      }
      // Se acaba de imprimir (10 min) y quien toca la puede regresar: puede que la hoja no haya salido. Con una
      // cuenta de donadores ya anotada, sí salió. «Ya está, sin foto» y la foto que se pedía ya lo contestan.
      if (
        de &&
        tiempo === "recabar" &&
        !opciones?.yaRecabado &&
        !opciones?.sinFoto &&
        !opciones?.conSuFoto &&
        !de.donadores?.cuentas.length &&
        recienImpresa(de.solicitud, new Date())
      ) {
        setRecien(hojaDe(pendienteId, texto, de));
        return;
      }
      // Los donadores siempre preguntan cuántos llegaron, desde donde sea (pedido 127 e).
      if (de && preguntaCuantosLlegaron(de)) {
        setLlegada({
          hoja: hojaDe(pendienteId, texto, de),
          de: de.donadores ?? { pedidos: null, cuentas: [] },
        });
        return;
      }
      if (de && tiempo === "recabar") {
        // Una imagen: su hoja de fotos, desde donde sea (Ángel, 26 dic).
        const conFoto = opciones?.sinFoto ? null : fotoAlRecabar(de);
        if (conFoto) {
          const hoja = hojaDe(pendienteId, texto, de);
          if (conFoto === "vistas" && esEstudioConVista(de.tipo))
            setEstudio({
              estanciaId: de.estanciaId,
              pendienteId,
              tipo: de.tipo,
              paciente: de.paciente,
              nombre: nombreDeImagen(de),
              hoja,
            });
          else setUnaFoto(hoja);
          return;
        }
        if (
          (opciones?.yaLlego && esperaQueLlegue(de)) ||
          (opciones?.directo && seRecabaConUnToque(de)) ||
          opciones?.sinFoto === "directo"
        ) {
          // Lo que confirma («Ya llegó el material») queda como nota, igual que en su hoja.
          const confirma = CICLO_DE_SOLICITUD[de.tipo]?.confirmar;
          ocultar(pendienteId);
          guardarAccion(
            enSegundoPlano,
            {
              nombre: confirma ?? "Marcar hecho",
              sobre: `pendiente:${pendienteId}`,
              accion: enOrden(cerrarPendienteAccion),
              args: () => [pendienteId, confirma],
              repetible: true,
            },
            (r) => {
              if (!revisar(r)) return quitar(pendienteId);
              avisarConDeshacer(
                confirma ?? "Hecho",
                confirma && de.paciente
                  ? de.paciente
                  : [texto, de.paciente].filter(Boolean).join(" · "),
                pendienteId,
                "cheque",
                r.valor.cambio,
                comentar({
                  pendienteId,
                  estanciaId: de.estanciaId,
                  tipo: de.tipo,
                  texto,
                  paciente: de.paciente,
                }),
              );
            },
            () => quitar(pendienteId),
          );
          return;
        }
        // «Con foto» (1315): en un laboratorio va primero la foto y luego sus números, que lo cierran.
        // Con los números ya capturados, solo falta la foto: «¿Quedó hecho?».
        const conNumeros =
          cierreDe(de.tipo) === "laboratorios" ||
          (de.tipo === "lab_especial" && !!de.estudios && leFaltaResultado(de.estudios));
        if (de.exigeFoto && de.resultadoCapturado) {
          setOtro(hojaDe(pendienteId, texto, de));
          return;
        }
        if (de.exigeFoto && conNumeros && !opciones?.conSuFoto) {
          setPrimeroFoto({ hoja: hojaDe(pendienteId, texto, de), de });
          return;
        }
        if (cierreDe(de.tipo) === "laboratorios") {
          setLabs({
            estancia_id: de.estanciaId,
            ingreso_en: de.ingresoEn ?? new Date(0).toISOString(),
            paciente: { nombre: de.paciente ?? "" },
            pendiente: { id: pendienteId, tipo: de.tipo, texto },
            hoja: hojaDe(pendienteId, texto, de),
          });
          return;
        }
        // «Laboratorio» (0962; pedido 98): todo lo que pide entra a laboratorios por la captura de siempre,
        // también lo que no tiene renglón y lo que pidió quien valora (Ángel, 26 dic).
        if (de.tipo === "lab_especial" && de.estudios && leFaltaResultado(de.estudios)) {
          setLabs({
            estancia_id: de.estanciaId,
            ingreso_en: de.ingresoEn ?? new Date(0).toISOString(),
            paciente: { nombre: de.paciente ?? "" },
            pendiente: { id: pendienteId, tipo: de.tipo, texto },
            pedido: { ...de.estudios, descripcion: de.descripcion },
            hoja: hojaDe(pendienteId, texto, de),
          });
          return;
        }
        // Ya con sus números y sin cerrar (la foto que se pidió): la hoja de la foto.
        if (de.tipo === "lab_especial") setEspecial(hojaDe(pendienteId, texto, de));
        else setCierre(hojaDe(pendienteId, texto, de));
        return;
      }
      // «Pendiente simple»: un toque y ya (p9; Ángel, 16 dic: «los pendientes simples deben de ser
      // con un toque»). «¿Quedó hecho?», con nota o fotos opcionales (u2, 0565), cuando se pide
      // dejar evidencia al completarlo (`conEvidencia`). La vuelta de una serie que pide foto (0599)
      // va por esa hoja, con la foto obligatoria; desde el círculo de Pendientes, directo a la cámara.
      if (de?.exigeFoto && opciones?.conCamara && !opciones.conCamara.yaTiene) {
        foto.current?.tomar(
          {
            pendienteId,
            estanciaId: de.estanciaId,
            tipo: de.tipo,
            texto,
            paciente: de.paciente,
            completar: true,
          },
          "camara",
        );
        return;
      }
      const conSuFotoYa = Boolean(opciones?.conCamara?.yaTiene);
      if (
        de &&
        ((de.exigeFoto && !conSuFotoYa) || (opciones?.conEvidencia && de.tipo === "otro"))
      ) {
        setOtro(hojaDe(pendienteId, texto, de));
        return;
      }
      ocultar(pendienteId);
      guardarAccion(
        enSegundoPlano,
        {
          nombre: "Marcar hecho",
          sobre: `pendiente:${pendienteId}`,
          accion: enOrden(resolverPendienteAccion),
          args: () => [pendienteId],
          repetible: true,
        },
        async (r) => {
          if (!revisar(r)) {
            quitar(pendienteId);
            return;
          }
          // La curación también ofrece «Foto», opcional (u1, 0650).
          const tipoFoto = de && fotoAlCompletar(de.tipo) ? de.tipo : null;
          // «Imprimir solicitud»: último paso opcional de los pendientes de pedir estudios.
          const formato = de ? formatoAlCompletar(de.tipo) : null;
          const imprimirDe =
            de && formato
              ? () =>
                  imprimirSolicitud({
                    estanciaId: de.estanciaId,
                    formato,
                    pendienteId,
                    paciente: de.paciente,
                  })
              : null;
          const tomarFotoDe =
            de && tipoFoto
              ? () =>
                  tomarFoto({
                    pendienteId,
                    estanciaId: de.estanciaId,
                    tipo: tipoFoto,
                    paciente: de.paciente,
                  })
              : null;
          // Lo que ofrece el aviso: su foto o su solicitud, y siempre «Agregar comentario» (pedido 127 e), con
          // la foto (cámara o galería) ahí mismo.
          const iconos: AccionConIcono[] = [];
          if (de && tipoFoto && tomarFotoDe)
            iconos.push({
              etiqueta: `Tomar foto: ${tituloFotoPendiente(tipoFoto)}`,
              texto: "Foto",
              icono: "camara",
              alElegir: tomarFotoDe,
            });
          if (de)
            iconos.push(
              comentar({
                pendienteId,
                estanciaId: de.estanciaId,
                tipo: de.tipo,
                texto,
                paciente: de.paciente,
              }),
            );
          if (de?.enFicha) {
            // Barra «Sigue» (mesa de Piso, paquete 1): lo hecho, «Deshacer» y lo siguiente.
            mostrar(null);
            mostrarSigue({
              titulo: "Resuelto",
              detalle: r.valor.siguiente ? `${texto} · sigue "¿ya se tomaron?"` : texto,
              estanciaId: de.estanciaId,
              conIcono: iconos,
              imprimir:
                formato && imprimirDe
                  ? {
                      etiqueta: `Imprimir solicitud: ${FICHA_FORMATO[formato].nombre}`,
                      alElegir: imprimirDe,
                    }
                  : null,
              deshacer: r.valor.cambio
                ? {
                    hacer: async () => {
                      const vuelve = deshaciendo(pendienteId);
                      const d = await deshacerPendienteAccion(pendienteId).catch(noSabemos);
                      if (!d.ok) {
                        vuelve.fallo();
                        if (d.sesionVencida) setSesionVencida(true);
                        return d.error;
                      }
                      vuelve.guardado();
                      anotarReabierto(pendienteId, d.valor.pendienteId);
                      return null;
                    },
                  }
                : null,
              textoDeshecho: `Se deshizo · ${texto}`,
            });
            return;
          }
          const mensaje = conSuPaciente(
            r.valor.siguiente ? `${texto} · sigue "¿ya se tomaron?"` : texto,
            de?.paciente,
          );
          mostrar({
            titulo: "Resuelto",
            mensaje,
            icono: "cheque",
            tono: "verde",
            accionIcono:
              !tipoFoto && formato && imprimirDe
                ? [
                    {
                      etiqueta: `Imprimir solicitud: ${FICHA_FORMATO[formato].nombre}`,
                      texto: "Imprimir",
                      icono: "imprimir",
                      alElegir: imprimirDe,
                    },
                    ...iconos,
                  ]
                : iconos,
            accion: r.valor.cambio
              ? deshacerPendiente(pendienteId, conSuPaciente(texto, de?.paciente))
              : undefined,
          });
        },
        () => quitar(pendienteId),
      );
    },
    [
      revisar,
      ocultar,
      quitar,
      deshaciendo,
      mostrar,
      router,
      imprimirSolicitud,
      elegirMaterial,
      avisarConDeshacer,
      deshacerPendiente,
      anotarReabierto,
      alDeAhora,
      rolEfectivo,
      registro,
      tomarFoto,
      comentar,
    ],
  );

  // Lo optimista se queda hasta la siguiente lectura del servidor (ver tareas-optimistas.ts:
  // borrarlo al responder la acción hacía que la casilla se desmarcara y volviera a aparecer).
  const marcarTarea = useCallback(
    (cirugiaId: string, tarea: TareaPreparacion, hecho: boolean, pendienteId?: string) => {
      const clave = claveTarea(cirugiaId, tarea);
      const toque = ++toques.current;
      setTareas((m) => marcar(m, clave, hecho, toque));
      guardarAccion(
        enSegundoPlano,
        {
          nombre: "Preparar para mañana",
          sobre: `preparar:${clave}`,
          accion: enOrden(marcarPreparacionAccion, { de: () => pendienteId, cierra: hecho }),
          args: () => [cirugiaId, tarea, hecho],
          repetible: true,
        },
        (r) => {
          setTareas((m) => (r.ok ? confirmar(m, clave, toque) : revertir(m, clave, toque)));
          revisar(r);
        },
        () => setTareas((m) => revertir(m, clave, toque)),
      );
    },
    [revisar],
  );
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- llegó una lectura nueva del servidor
    setTareas(soltarConfirmadas);
  }, [versionDatos]);

  const valor = useMemo<ValorPiso>(
    () => ({
      regreso,
      esperados,
      oculto: (id) => ocultos.has(id) || ocultos.has(elDeAhora(reabiertos, id) ?? id),
      elDeAhora: (id) => elDeAhora(reabiertos, id),
      seReabrio,
      pedidos: (id) => pedidosAqui.filter((x) => x === id).length,
      resolver,
      asignar: (id, texto, de, o) => resolver(id, texto, de, { ...o, asignar: true }),
      rol: rolEfectivo,
      // 1000: el jefe, el médico de base y el residente completan (la base decide).
      completa: true,
      contestar,
      antecedentes,
      tarea: (cirugiaId, t, servidor) => valorTarea(tareas, claveTarea(cirugiaId, t), servidor),
      marcarTarea,
      avisar,
      conDeshacer,
      deshacerHecho,
      revisar,
      sesionVencida,
      esJefe,
      cuotaAdjuntos,
      tomarFoto,
      abrirCamaraDe,
      evidencia,
      subirEstudio,
      versionFotos,
      versionCenso: versionDe,
      umbralAntiguedad,
      umbralFuera,
      umbralEspera,
      imprimirSolicitud,
      elegirMaterial,
      valeNoSalio,
      versionMaterial,
      impresion,
      abrirFormatos,
      lugarAviso,
      preguntarSiDifiere,
      diferirAlta,
      configLabs,
    }),
    [
      regreso,
      esperados,
      reabiertos,
      seReabrio,
      ocultos,
      pedidosAqui,
      resolver,
      rolEfectivo,
      contestar,
      antecedentes,
      tareas,
      marcarTarea,
      avisar,
      conDeshacer,
      deshacerHecho,
      revisar,
      sesionVencida,
      esJefe,
      cuotaAdjuntos,
      tomarFoto,
      abrirCamaraDe,
      evidencia,
      subirEstudio,
      versionFotos,
      versionDe,
      umbralAntiguedad,
      umbralFuera,
      umbralEspera,
      imprimirSolicitud,
      elegirMaterial,
      valeNoSalio,
      versionMaterial,
      impresion,
      abrirFormatos,
      lugarAviso,
      preguntarSiDifiere,
      diferirAlta,
      configLabs,
    ],
  );

  /** El pendiente pedía foto y ya quedó guardada: queda hecho, sin otro toque. */
  const cerrarConSuFoto = (o: ObjetivoFoto, archivoId: string | null) => {
    const mensaje = [o.nombre ?? o.texto, o.paciente].filter(Boolean).join(" · ");
    ocultar(o.pendienteId);
    if (esDeImagen(o.tipo) && archivoId) {
      guardarAccion(
        enSegundoPlano,
        {
          nombre: "Marcar hecho",
          sobre: `pendiente:${o.pendienteId}`,
          accion: enOrden(cerrarConSuFotoAccion),
          args: (clave) => [o.pendienteId, archivoId, clave],
          repetible: true,
        },
        (r) => {
          if (!revisar(r)) return quitar(o.pendienteId);
          mostrar({
            titulo: "Hecho con foto",
            mensaje,
            icono: "cheque",
            tono: "verde",
            accion: r.valor.cambio ? deshacerConFotos(o.pendienteId, mensaje) : undefined,
          });
        },
        () => quitar(o.pendienteId),
      );
      return;
    }
    guardarAccion(
      enSegundoPlano,
      {
        nombre: "Marcar hecho",
        sobre: `pendiente:${o.pendienteId}`,
        accion: enOrden(resolverPendienteAccion),
        args: () => [o.pendienteId],
        repetible: true,
      },
      (r) => {
        if (!revisar(r)) return quitar(o.pendienteId);
        // La foto de una evidencia no se borra al deshacer (Ángel, 26 dic): el círculo ya no pide otra.
        mostrar({
          titulo: "Hecho con foto",
          mensaje,
          icono: "cheque",
          tono: "verde",
          accion: r.valor.cambio
            ? deshacerPendiente(o.pendienteId, avisoDeDeshecho(true, mensaje).mensaje)
            : undefined,
        });
      },
      () => quitar(o.pendienteId),
    );
  };

  /** «Ya está, con su foto»: la que ya tenía guardada. Al deshacer se queda: no la puso este toque. */
  const cerrarConLaQueTiene = (p: PendienteDeHoja) => {
    const mensaje = [nombreDeImagen(p), p.paciente].filter(Boolean).join(" · ");
    ocultar(p.pendienteId);
    guardarAccion(
      enSegundoPlano,
      {
        nombre: "Marcar hecho",
        sobre: `pendiente:${p.pendienteId}`,
        accion: enOrden(cerrarPendienteAccion),
        args: () => [p.pendienteId, NOTA_CON_FOTO],
        repetible: true,
      },
      (r) => {
        if (!revisar(r)) return quitar(p.pendienteId);
        mostrar({
          titulo: "Hecho con foto",
          mensaje,
          icono: "cheque",
          tono: "verde",
          accion: r.valor.cambio ? deshacerConFotos(p.pendienteId, mensaje) : undefined,
        });
      },
      () => quitar(p.pendienteId),
    );
  };

  /** Una nota para lo ya hecho: desde la evidencia o desde «Agregar comentario». */
  const guardarNota = async (o: ObjetivoFoto, texto: string, clave: string) => {
    const r = await agregarResultadoAccion(o.pendienteId, texto, clave).catch(noSabemos);
    if (!r.ok) {
      if (r.sesionVencida) setSesionVencida(true);
      return r.error;
    }
    mostrar({
      titulo: "Nota agregada",
      mensaje: [texto, o.paciente].filter(Boolean).join(" · "),
      icono: "cheque",
      tono: "verde",
    });
    iniciar(() => router.refresh());
    return null;
  };
  const tomarDe = (o: ObjetivoFoto, origen: OrigenFoto) =>
    esEstudioConVista(o.tipo) ? setEstudio({ ...o, tipo: o.tipo }) : foto.current?.tomar(o, origen);

  /** «Reimprimir solicitud» desde una hoja de cierre: la misma hoja, con su folio. */
  const reimprimir = (p: PendienteDeHoja) => {
    if (p.solicitud?.formatoEmitidoId && p.solicitud.formato)
      setSolicitud({
        estanciaId: p.estanciaId,
        formato: p.solicitud.formato,
        hojaId: p.solicitud.formatoEmitidoId,
        folio: p.solicitud.folio,
        paciente: p.paciente,
      });
  };

  /** «No se imprimió» y «Dejar pendiente» de una hoja de cierre: la hoja se va y sigue la impresión. */
  const noSalio = (cerrar: () => void) => (h: PendienteDeHoja, reabrir: boolean) => {
    const i = impresionQueRegresa(h.solicitud);
    if (!i) return;
    cerrar();
    void impresion.regresar([{ ...i, pendienteId: h.pendienteId, nombre: deQueHoja(h) }], {
      reabrir,
    });
  };

  /** «Ya está, sin foto», «No aplica…» y «Reimprimir» de la hoja de fotos. */
  const salidasDe = (p: PendienteDeHoja | null | undefined, cerrar: () => void) => ({
    quitar: quitarDe(p, cerrar),
    alCerrarSinFoto: (h: PendienteDeHoja) => {
      cerrar();
      resolver(h.pendienteId, h.texto, h, { sinFoto: "directo" });
    },
    alCerrarConSuFoto: (h: PendienteDeHoja) => {
      cerrar();
      cerrarConLaQueTiene(h);
    },
    alReimprimir: (h: PendienteDeHoja) => {
      cerrar();
      reimprimir(h);
    },
    alNoSalio: noSalio(cerrar),
  });

  return (
    <Contexto.Provider value={valor}>
      {children}
      {(() => {
        const n = (
          <Notificacion
            visible={aviso !== null}
            alCerrar={() => mostrar(null)}
            titulo={aviso?.titulo ?? ""}
            {...partirAviso(
              aviso?.mensaje,
              (pacientes ?? []).map((p) => p.paciente.nombre),
            )}
            icono={aviso?.icono}
            tono={aviso?.tono}
            accion={aviso?.accion}
            accionIcono={aviso?.accionIcono}
            acciones={aviso?.acciones}
            desdeQueVuelve={aviso?.desdeQueVuelve}
            cual={aviso}
            duracion={
              [aviso?.accionIcono].flat().some(Boolean) || aviso?.acciones
                ? 9000
                : aviso?.accion
                  ? 6000
                  : 3200
            }
            posicion={
              destino?.isConnected && !(destino instanceof HTMLDialogElement) ? "abajo" : "pantalla"
            }
          />
        );
        // Sin diálogo abierto ni lugar de la pantalla, al <body>: en el teléfono la ficha es una
        // hoja fija por encima de la escena, y el aviso (con Deshacer y Foto) quedaba debajo de
        // ella, sin poder tocarse.
        return destino?.isConnected
          ? createPortal(n, destino)
          : typeof document !== "undefined"
            ? createPortal(n, document.body)
            : n;
      })()}
      <HojaPregunta abierta={pregunta} anotadoDe={anotadoDe} alCerrar={cerrarPregunta} />
      {choqueDeAntecedente}
      <HojaFormatos
        abierta={formatosDe}
        alCerrar={() => setFormatosDe(null)}
        alElegir={imprimirSolicitud}
      />
      <HojaSolicitud
        abierta={solicitud}
        alCerrar={() => setSolicitud(null)}
        alNoMarcar={({ paciente, error }) =>
          mostrar({
            titulo: error ? "No se anotó como impresa" : "No sabemos si se guardó",
            mensaje: [paciente, error ?? "Revísalo antes de repetir."].filter(Boolean).join(" · "),
            icono: "atencion",
            tono: "rojo",
          })
        }
        alSinImprimir={async (x, cerrada) => {
          if (!x.pendienteId) return null;
          const { pendienteId } = x;
          const nombre = [x.texto, x.paciente].filter(Boolean).join(" · ");
          // Solo la suya: si mientras tanto se abrió la de otro, esa se queda.
          const cerrarla = () => setSolicitud((s) => (s === x ? null : s));
          const r = await enviarAccion({
            nombre: "Ya la entregué sin imprimir",
            sobre: `pendiente:${pendienteId}`,
            accion: enOrden(solicitarSinImprimirAccion, { cierra: false }),
            args: (clave) => [pendienteId, clave],
            repetible: true,
          });
          if (!r) return TEXTO_SIN_RESPUESTA;
          if (!r.ok) {
            if (r.yaHecho) {
              cerrarla();
              revisar(r);
              return null;
            }
            if (r.sesionVencida) setSesionVencida(true);
            if (!cerrada()) return r.error;
            mostrar({ titulo: r.error, mensaje: nombre, icono: "atencion", tono: "rojo" });
            return null;
          }
          cerrarla();
          sePidio(pendienteId);
          releer();
          if (r.valor.cambio)
            impresion.entregadas([{ solicitudId: r.valor.solicitudId, pendienteId, nombre }]);
          else
            mostrar({
              titulo: "Ya estaba pedida",
              mensaje: nombre,
              icono: "cheque",
              tono: "verde",
            });
          return null;
        }}
        alImpreso={({
          de,
          folio,
          formato,
          paciente,
          pendienteId,
          texto,
          solicitudId,
          hojaId,
          yaEntregada,
          papel,
        }) => {
          setSolicitud((s) => (s === de ? null : s));
          const mensaje = [
            FICHA_FORMATO[formato].nombre,
            folio ? `folio ${folioImpreso(folio)}` : null,
            pendienteId ? "ahora a recabar" : null,
            paciente,
          ]
            .filter(Boolean)
            .join(" · ");
          // Imprimir cumplió el primer tiempo (0401): el pendiente pasa a «recabar», y se puede regresar.
          if (pendienteId) {
            sePidio(pendienteId);
            releer();
          }
          if (pendienteId && solicitudId && hojaId) {
            impresion.salieron(
              [
                {
                  solicitudId,
                  hojaId,
                  pendienteId,
                  nombre: [texto, paciente].filter(Boolean).join(" · "),
                },
              ],
              { papel, mensaje },
            );
            return;
          }
          mostrar({
            titulo: yaEntregada ? "Ya estaba pedida" : "Solicitud impresa",
            mensaje: yaEntregada ? [texto, paciente].filter(Boolean).join(" · ") : mensaje,
            icono: "imprimir",
            tono: "verde",
            enPagina: true,
          });
        }}
      />
      {material ? (
        <PanelMaterial
          key={material.n}
          de={material.de}
          alGuardar={() => setVersionMaterial((v) => v + 1)}
          alImprimir={alCambiarVale}
        />
      ) : null}
      {vale ? <ValeDelPiso key={vale.n} de={vale.de} alCambiar={alCambiarVale} /> : null}
      <HojaHilo
        abierto={hiloAbierto}
        alCerrar={() => setHiloAbierto(null)}
        alAgregado={(h, mensaje) => {
          setHiloAbierto(null);
          mostrar({
            titulo: "En espera",
            mensaje: [mensaje, h.paciente].filter(Boolean).join(" · "),
            icono: "pausa",
            tono: "acento",
          });
          iniciar(() => router.refresh());
        }}
      />
      <HojaFotoAlRecabar
        abierta={unaFoto}
        nombre={unaFoto ? nombreDeImagen(unaFoto) : ""}
        alCerrar={() => setUnaFoto(null)}
        alTomar={(p, origen) =>
          foto.current?.tomar(
            {
              pendienteId: p.pendienteId,
              estanciaId: p.estanciaId,
              tipo: p.tipo,
              nombre: nombreDeImagen(p),
              paciente: p.paciente,
              completar: true,
            },
            origen,
            () => setUnaFoto(null),
          )
        }
        {...salidasDe(unaFoto, () => setUnaFoto(null))}
      />
      <HojaRecienImpresa
        abierta={recien}
        alCerrar={() => setRecien(null)}
        alRecabar={(p) => {
          setRecien(null);
          resolver(p.pendienteId, p.texto, registro.get(p.pendienteId) ?? p, {
            yaRecabado: true,
            directo: true,
          });
        }}
        alNoSalio={noSalio(() => setRecien(null))}
      />
      <HojaCierre
        abierta={cierre}
        alCerrar={() => setCierre(null)}
        quitar={quitarDe(cierre, () => setCierre(null))}
        alYaHecho={(r) => {
          setCierre(null);
          revisar(r);
        }}
        alNoApto={
          cierre && registro.get(cierre.pendienteId)?.hilo?.madre
            ? (p) => {
                setCierre(null);
                router.push(`/censo/${p.estanciaId}/valoracion?pendiente=${p.pendienteId}`);
              }
            : undefined
        }
        alReimprimir={(p) => {
          setCierre(null);
          reimprimir(p);
        }}
        alNoSalio={noSalio(() => setCierre(null))}
        alCerrado={(p, mensaje, deshacer, sigue) => {
          setCierre(null);
          if (!sigue) ocultar(p.pendienteId);
          const texto = [mensaje, p.paciente].filter(Boolean).join(" · ");
          // VPO, VPA, ECG y rayos X: «Foto» del resultado a la mano (opcional, como antes).
          const tipoFoto = pendienteConFoto(p.tipo) ? p.tipo : null;
          const conFoto = tipoFoto
            ? {
                etiqueta: `Tomar foto: ${tituloFotoPendiente(tipoFoto)}`,
                texto: "Foto",
                icono: "camara" as NombreIcono,
                // Como los demás botones de foto (p9): primero «Tomar foto» o «Elegir de la galería».
                alElegir: () =>
                  tomarFoto({
                    pendienteId: p.pendienteId,
                    estanciaId: p.estanciaId,
                    tipo: tipoFoto,
                    paciente: p.paciente,
                  }),
              }
            : undefined;
          if (deshacer === true)
            avisarConDeshacer("Listo", texto, p.pendienteId, "cheque", true, conFoto);
          else if (deshacer)
            mostrar({
              titulo: sigue ? "Guardada; sigue pendiente" : "Listo",
              mensaje: sigue ? `${texto}. ${sigue}.` : texto,
              icono: sigue ? "reloj" : "cheque",
              tono: sigue ? "naranja" : "verde",
              accionIcono: conFoto,
              accion: conDeshacer({
                nombre: "Deshacer la valoración",
                accion: deshacerValoracionAccion,
                args: () => [deshacer.valoracionId],
                mensaje: texto,
                pendienteId: p.pendienteId,
              }),
            });
          else
            mostrar({
              titulo: "Listo",
              mensaje: texto,
              icono: "cheque",
              tono: "verde",
              accionIcono: conFoto,
            });
        }}
      />
      <HojaDonadores
        abierta={llegada?.hoja ?? null}
        de={llegada?.de ?? null}
        deshechas={cuentasDeshechas}
        alCerrar={() => setLlegada(null)}
        quitar={quitarDe(llegada?.hoja, () => setLlegada(null))}
        alYaHecho={(r) => {
          setLlegada(null);
          revisar(r);
        }}
        alReimprimir={(p) => {
          setLlegada(null);
          reimprimir(p);
        }}
        alNoSalio={noSalio(() => setLlegada(null))}
        alGuardado={(p, r) => {
          setLlegada(null);
          const mensaje = [r.comentario, p.paciente].filter(Boolean).join(" · ");
          if (r.cerrado) {
            ocultar(p.pendienteId);
            avisarConDeshacer(
              `Donadores · ${r.cuantos}`,
              mensaje,
              p.pendienteId,
              "cheque",
              r.cambio,
            );
            return;
          }
          // Con 0 nada se completó: sigue en la lista.
          mostrar({
            titulo: `Donadores · ${r.cuantos}`,
            mensaje: ["Sigue pendiente", mensaje].filter(Boolean).join(" · "),
            icono: "reloj",
            tono: "naranja",
            accion: r.cambio
              ? conDeshacer({
                  nombre: "Deshacer los donadores",
                  sobre: `pendiente:${p.pendienteId}`,
                  accion: deshacerDonadoresAccion,
                  args: () => [r.registroId],
                  mensaje: p.paciente,
                  alPedir: () => ocultarCuenta(r.registroId, true),
                  alDeshacer: () => ocultarCuenta(r.registroId, true),
                  alFallar: () => ocultarCuenta(r.registroId, false),
                })
              : undefined,
          });
        }}
      />
      <HojaLabEspecial
        abierta={especial}
        alCerrar={() => setEspecial(null)}
        quitar={quitarDe(especial, () => setEspecial(null))}
        alYaHecho={(r) => {
          setEspecial(null);
          revisar(r);
        }}
        alReimprimir={(p) => {
          setEspecial(null);
          reimprimir(p);
        }}
        alNoSalio={noSalio(() => setEspecial(null))}
        alCerrado={(p, mensaje, cambio) => {
          setEspecial(null);
          ocultar(p.pendienteId);
          avisarConDeshacer(
            "Listo",
            [mensaje, p.paciente].filter(Boolean).join(" · "),
            p.pendienteId,
            "cheque",
            cambio,
          );
        }}
      />
      <HojaOtro
        abierta={otro}
        alCerrar={() => setOtro(null)}
        quitar={quitarDe(otro, () => setOtro(null))}
        alYaHecho={(r) => {
          setOtro(null);
          revisar(r);
        }}
        alCerrado={(p, mensaje, cambio) => {
          setOtro(null);
          ocultar(p.pendienteId);
          avisarConDeshacer(
            "Hecho",
            [mensaje, p.paciente].filter(Boolean).join(" · "),
            p.pendienteId,
            "cheque",
            cambio,
          );
        }}
      />
      <HojaAsignar
        abierta={asignar?.p ?? null}
        guardaAlElegir={asignar?.alElegir}
        esJefe={rolEfectivo === "jefe"}
        alCerrar={() => setAsignar(null)}
        quitar={quitarDe(asignar?.p, () => setAsignar(null))}
        alYaHecho={(r) => {
          setAsignar(null);
          revisar(r);
        }}
        alAsignado={(p, para, cambio) => {
          setAsignar(null);
          const mensaje = conSuPaciente(p.texto, p.paciente);
          mostrar({
            titulo: para
              ? `${cambio ? "Asignado a" : "Ya lo tenía"} ${residenteCorto(para)}`
              : "A quien lo tome",
            mensaje,
            accion: cambio
              ? conDeshacer({
                  nombre: "Deshacer la asignación",
                  sobre: `pendiente:${p.pendienteId}`,
                  accion: deshacerAsignacionAccion,
                  args: (clave) => [p.pendienteId, para?.id ?? null, clave],
                  mensaje,
                })
              : undefined,
            icono: "persona",
            tono: "acento",
            enPagina: true,
          });
        }}
        alPrioritario={(_p, para, n) => {
          setAsignar(null);
          // El mismo aviso que «Marcar como prioritario» (MarcarPrioritario.tsx).
          mostrar({
            titulo: para ? `Prioritario para ${para.nombre}` : "Marcado como prioritario",
            mensaje: `Tienes ${n} ${n === 1 ? "prioritario abierto" : "prioritarios abiertos"} · se avisa a todos los residentes`,
            icono: "bandera",
            tono: "rojo",
          });
        }}
        alCompletar={(p) => {
          const de = asignar?.de;
          setAsignar(null);
          if (de) resolver(p.pendienteId, p.texto, de);
        }}
      />
      {quitarAbierto ? (
        <ModalQuitar
          alCerrar={() => setQuitarAbierto(null)}
          p={quitarAbierto.x}
          texto={quitarAbierto.texto}
          paciente={quitarAbierto.paciente}
        />
      ) : null}
      {labs ? (
        <CapturarLabs
          abierto
          p={labs}
          pendiente={labs.pendiente}
          pedido={labs.pedido}
          alSoloFoto={() => {
            setEspecial(labs.hoja);
            setLabs(null);
          }}
          noSalio={
            impresionQueRegresa(labs.hoja.solicitud) ? (
              <NoSalioLaHoja
                solicitud={labs.hoja.solicitud}
                texto={labs.hoja.texto}
                alElegir={(reabrir) => noSalio(() => setLabs(null))(labs.hoja, reabrir)}
              />
            ) : null
          }
          sugerencias={[]}
          alCerrar={() => setLabs(null)}
          alGuardar={(cerrado) => {
            // Solo se va de la lista si la base lo cerró; si sigue abierto, sigue a la vista.
            if (cerrado) ocultar(labs.pendiente.id);
            iniciar(() => router.refresh());
          }}
        />
      ) : null}
      <HojaPrimeroLaFoto
        abierta={primeroFoto?.hoja ?? null}
        alCerrar={() => setPrimeroFoto(null)}
        alSeguir={(h) => {
          const de = primeroFoto?.de;
          setPrimeroFoto(null);
          if (de) resolver(h.pendienteId, h.texto, de, { conSuFoto: true });
        }}
      />
      <HojaDiferirAlta pregunta={diferir} alCerrar={() => setDiferir(null)} />
      <HojaEvidencia
        objetivo={evidenciaDe?.o ?? null}
        abierto={evidenciaDe?.abierto ?? false}
        alCerrar={() => setEvidenciaDe((e) => (e ? { ...e, abierto: false } : e))}
        alTomar={tomarDe}
        alGuardarNota={guardarNota}
      />
      <HojaNota
        objetivo={comentarioDe}
        titulo="Agregar comentario"
        etiqueta="Comentario"
        alCerrar={() => setComentarioDe(null)}
        alGuardar={guardarNota}
        alTomar={tomarDe}
      />
      <HojaEstudioDeImagen
        destino={estudio}
        paciente={estudio?.paciente ?? ""}
        salidas={
          estudio?.hoja
            ? { p: estudio.hoja, ...salidasDe(estudio.hoja, () => setEstudio(null)) }
            : null
        }
        alCerrar={(conFotos) => {
          setEstudio(null);
          if (conFotos) setVersionFotos((v) => v + 1);
        }}
        alGuardar={(resumen, pendienteId, cerro) => {
          setEstudio(null);
          const nombre = estudio?.nombre;
          const mensaje = [nombre, resumen, estudio?.paciente].filter(Boolean).join(" · ");
          // Hecho desde ya: el censo y las fotos se releen por separado y, entre una y otra, se ofrecía contestarlo.
          ocultar(pendienteId);
          mostrar({
            titulo: nombre
              ? cerro
                ? "Hecho con foto"
                : "Foto guardada"
              : estudio?.tipo === "rx_control"
                ? "Foto de control guardada"
                : "Estudio guardado",
            mensaje,
            accion: cerro ? deshacerConFotos(cerro, mensaje) : undefined,
            icono: "cheque",
            tono: "verde",
          });
          setVersionFotos((v) => v + 1);
          iniciar(() => router.refresh());
        }}
      />
      <FotoDePendiente
        ref={foto}
        alGuardando={() => {
          mostrar({ titulo: "Guardando la foto…", icono: "reloj-arena", tono: "acento" });
        }}
        alGuardar={(o, archivoId) => {
          if (o.completar) cerrarConSuFoto(o, archivoId);
          else {
            const mensaje = [o.nombre ?? o.texto ?? tituloFotoPendiente(o.tipo), o.paciente]
              .filter(Boolean)
              .join(" · ");
            mostrar({
              titulo:
                pendienteConFoto(o.tipo) && fotoEsEstudio(o.tipo)
                  ? "Estudio guardado"
                  : "Foto guardada",
              mensaje,
              icono: "documento",
              tono: "verde",
              accion: archivoId
                ? conDeshacer({
                    nombre: "Deshacer la foto",
                    accion: deshacerFotoAccion,
                    args: () => [archivoId],
                    mensaje,
                    alDeshacer: () => setVersionFotos((v) => v + 1),
                  })
                : undefined,
            });
          }
          setVersionFotos((v) => v + 1);
          iniciar(() => router.refresh());
        }}
      />
    </Contexto.Provider>
  );
}

/**
 * El contexto de un pendiente abierto del censo para `piso.resolver`: su tipo, su tiempo (0401),
 * su asignación y lo que necesitan las hojas del ciclo. Lo usan la ficha y las listas.
 */
export function contextoPendiente(
  p: {
    estancia_id: string;
    ingreso_en: string;
    paciente: { nombre: string };
    donadores?: DonadoresPaciente;
  },
  x: PendienteAbierto,
  enFicha = false,
): ContextoPendiente {
  return {
    estanciaId: p.estancia_id,
    tipo: x.tipo,
    paciente: p.paciente.nombre,
    descripcion: x.descripcion,
    solicitud: x.solicitud ?? null,
    hojaRegresada: x.hojaRegresada ?? null,
    nacioEn: x.nacio_en,
    creadoEn: x.creado_en,
    ingresoEn: p.ingreso_en,
    asignacion: x.asignacion ?? null,
    prioritario: Boolean(x.prioritario),
    hilo: x.hilo ?? null,
    ...(x.datos?.formato === "referencia" || x.datos?.formato === "servicios"
      ? { formato: x.datos.formato }
      : {}),
    ...(enFicha ? { enFicha: true } : {}),
    ...(pideFoto(x.datos) ? { exigeFoto: true } : {}),
    ...(x.tipo === "donadores"
      ? {
          donadores: {
            pedidos: donacionDe(x.datos)?.paquetes ?? null,
            cuentas: p.donadores?.abiertos[x.id] ?? [],
          },
        }
      : {}),
    ...(x.datos?.resultado_en ? { resultadoCapturado: true } : {}),
    ...((e) => (e ? { estudios: e } : {}))(estudiosDePendiente(x)),
    ...((c) => (c ? { destino: destinoDePendiente(x, p.estancia_id)!.href } : {}))(
      cirugiaPorCerrar(x),
    ),
  };
}

/** El último <dialog> abierto que no se está cerrando (el de más arriba), o nada. */
function dialogoDeArriba(): Element | null {
  // Ni uno que ya se está cerrando: con data-cerrando (useDialogo, la tarjeta) o inerte (Hoja).
  const abiertos = document.querySelectorAll("dialog[open]:not([data-cerrando]):not([inert])");
  return abiertos.length ? abiertos[abiertos.length - 1] : null;
}
