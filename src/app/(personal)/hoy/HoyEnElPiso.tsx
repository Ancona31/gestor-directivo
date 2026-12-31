"use client";

import { useId, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  AlertaClinica,
  clases,
  EnlaceTransicion,
  EstadoVacio,
  FilaLista,
  Icono,
  IconoRecuadro,
  Lista,
  Modal,
  Pantalla,
  sinPrefijoFalta,
  useZona,
  type ColorSistema,
  type NombreIcono,
} from "@/componentes/ui";
import type { CensoDelDia, PacienteDelCenso } from "@/lib/datos/censo";
import {
  abreMaterial,
  cirugiaPorCerrar,
  destinoDePendiente,
  esPiezaDelProtocolo,
  esValoracionQueFalta,
  PREGUNTA_DE_PENDIENTE,
  ETIQUETA_EGRESO,
  ETIQUETA_ESTADO,
  ETIQUETA_GRUPO,
  camaAjena,
  faltanDelIngreso,
  fueraSinCama,
  umbralEsperaCama,
  abreviaturaEspera,
  cuentaEspera,
  desgloseEspera,
  enLugarEspera,
  esperaPasaDelUmbral,
  lugarEspera,
  porTiempoDeEspera,
  textoEsperaCama,
  tiempoEsperaDe,
  type EsperaCama,
  fueraPasaDelUmbral,
  horaCorta,
  queYDonde,
  type SalidaDeUnidad,
  estadoProgramar,
  duracionCorta,
  recomendacionesDeFila,
  textoRecomendaciones,
  haceCuanto,
  ETIQUETA_TAREA_PREPARACION,
  ETIQUETA_VIA,
  esPendienteDeDiagnostico,
  rutaProgramar,
  textoPendiente,
  textoSinQuien,
  tituloPorCompletar,
  valoracionesAtoradas,
  tiempoDe,
  pasoDe,
  desdeDelTiempo,
  solicitudAtorada,
  HORAS_SOLICITUD_ATORADA,
  type GrupoPendiente,
  type HoyEnElPisoCrudo,
  type PendientesAntiguos,
  type RenglonProgramacion,
  type TareaPreparacion,
  type TipoPendiente,
  type TipoPendienteConFoto,
  lineaDeDemora,
  rutaYaSeFue,
  formatoProcedimiento,
  motivoDelRenglon,
  motivoPorActualizar,
  type EstadoVisible,
} from "@/lib/dominio/censo";
import {
  tarjetaAhora,
  type Atorados,
  type PacienteParaAhora,
  type Rol,
} from "@/lib/dominio/hoy/ahora";
import { sugerenciaDelModo } from "@/lib/dominio/pendientera/modo";
import type { EstadoModo } from "@/lib/dominio/pendientera/tipos";
import { useDispositivo, usePantallaModo } from "../pendientes/usar-modo";
import {
  prioritariosPorPendiente,
  SIN_PRIORITARIOS,
  type LecturaPrioritarios,
  type Prioritario,
} from "@/lib/dominio/prioritarios";
import { MarcaPrioritario } from "../_piso/Prioritarios";
import { entradaDePendientes } from "@/lib/dominio/hoy/entrada";
import { EntradaPendientes } from "./EntradaPendientes";
import { FranjaAsignados, useAbrirAsignado } from "../_piso/Asignados";
import { useLlevarAlPendiente } from "../_piso/llevar-al-pendiente";
import {
  caderasEsperando,
  gruposConPendientes,
  miPapelEnLaEntrega,
  veNoSeEntrego,
} from "@/lib/dominio/hoy/piso";
import {
  fechaDelDia,
  type DiaProgramado,
  type ListoParaProgramar,
} from "@/lib/dominio/hoy/programacion";
import {
  altaDetenidaEnRojo,
  cuantosMios,
  esUrgenteSinPedir,
  ingresoSinCama,
  mananaEnRojo,
  pasoElCorte,
  programadoEnRojo,
  renglonesDeAtencion,
  renglonesLesFalta,
  resumenAtencion,
  resumenGuardia,
  resumenLesFalta,
  resumenListos,
  resumenManana,
  resumenPendientes,
  resumenPiso,
  resumenProgramados,
  resumenSalidas,
  totalDeCirugias,
  type CirugiaDeManana,
  type ResumenSeccion,
} from "@/lib/dominio/hoy/secciones";
import { EstadoConMotivo } from "@/componentes/censo/EstadoConMotivo";
import { NombrePaciente } from "@/componentes/censo/NombrePaciente";
import { Recomendaciones } from "@/componentes/censo/Recomendaciones";
import { estadoDeLaEntrega } from "@/lib/dominio/tablero";
import { RUTA_ENTREGAS_ANTERIORES, RUTA_PENDIENTES_ANTIGUOS } from "@/lib/navegacion/bloques";
import { FallaLectura } from "../jefatura/_componentes/FallaLectura";
import { textoEnAlerta } from "../_piso/PendientesAntiguos";
import { textoAusencia } from "@/lib/dominio/plantilla";
import { pendienteConFoto } from "../_piso/FotoDePendiente";
import { ProveedorPiso, usePiso } from "../_piso/contexto";
import { TiempoEspera } from "../_piso/EsperaCama";
import { IngresosPorCompletar } from "../_piso/IngresosPorCompletar";
import { HaceFuera, useLiberarCama, useRegresar } from "../_piso/FueraDeUnidad";
import { EnlaceMiAcceso } from "../_piso/EnlaceMiAcceso";
import { AvisoSesionVencida } from "../_piso/Estados";
import type { EstadoEntrega, GuardiaEn } from "@/lib/datos/guardias";
import { cuadroDeLaGuardia, diaSiguiente, textoDiaDeGuardia } from "@/lib/dominio/corte-guardia";
import { GuardiaSinEntregar } from "../_piso/GuardiaSinEntregar";
import { textosPorRecibir, type VentanaEntrega } from "@/lib/dominio/entrega";
import { paredEn } from "@/lib/dominio/fechas";
import { useEntregaAbierta } from "@/componentes/navegacion/ventana-entrega";
import { textoDiagnostico } from "../_piso/Ficha";
import { AvisoDatosPrueba } from "../_piso/AvisoDatosPrueba";
import { BotonSigueIgual } from "../_piso/SigueIgual";
import { SinToquesDePaso } from "../_piso/recien-movido";
import { TarjetaPaciente, type ListaTarjeta } from "../_piso/TarjetaPaciente";
import { cuentaLista, tituloListaPendientes } from "../_piso/formato";
import {
  AlertasEnLinea,
  CajaCama,
  fechaCorta,
  fechaLarga,
  hora,
  ICONO_GRUPO,
  plural,
  TextoAntiguedad,
} from "../_piso/piezas";
import {
  Anillo,
  Bloque,
  CeldaGuardia,
  ChipGuardia,
  CifraChica,
  CifraGrande,
  LineaResumen,
  Mosaico,
  PestanasQuirofano,
  ReglaGuardia,
  TOCABLE,
  type Pestana,
} from "./tablero";
import {
  avisosDeSuspension,
  camasEnLinea,
  cuentaDelDia,
  fraccionDeGuardia,
  motivoDeSuspension,
  ocupacionCompacta,
  PESTANAS_QUIROFANO,
  pestanaInicial,
  type PestanaQuirofano,
  type SuspensionDelPiso,
} from "@/lib/dominio/hoy/tablero";
import { RUTA_PASE_VISITA } from "@/lib/navegacion/bloques";
import {
  AccionesPorRecibir,
  BuscadorPaciente,
  RenglonAtencion,
  RenglonSuspendida,
  TARJETA,
  TarjetaAhoraVista,
  useBorradorAMedias,
} from "./piezas-hoy";

type Grupo = GrupoPendiente | "sin_actualizar_hoy";

/** Una fila de las listas que se abren al tocar una cifra o un tipo de pendiente. */
interface FilaPaciente {
  clave: string;
  estanciaId: string | null;
  nombre: string;
  cama: string | null;
  detalle: string;
  /** «Sin actualizar hoy»: su estado y su motivo completo, a todo el ancho. */
  estado?: { estado: EstadoVisible | null; frase: string | null };
  /** Pendiente que se resuelve con ✓. */
  pendiente?: { id: string; texto: string; tipo: TipoPendiente };
  /** Lo que se cumple en otra pantalla y además se asigna: «Cerrar la cirugía» (p2). */
  asignable?: { id: string; texto: string; tipo: TipoPendiente };
  /** Desde cuándo está pendiente (nacimiento, nacio_en). */
  desde?: string | null;
  /** No se resalta aunque pase del umbral («Completar protocolo»: alerta lo que falta). */
  sinAlerta?: boolean;
  /** Enlace de acción a la derecha (Egresar, Actualizar). */
  enlace?: { etiqueta: string; href: string };
  /** «Sin actualizar hoy»: «Sigue igual» de un toque (e3-embudos-cortos). */
  sigueIgual?: boolean;
  /** Marcas discretas del pendiente. */
  nuevo?: boolean;
  delJefe?: boolean;
  /** Prioritario del jefe (0380): chip rojo, distinto del gris «Del jefe». */
  prioritario?: Prioritario;
  /** Fuera de la unidad: su antigüedad (umbral propio) y "Regresó" de un toque. */
  fuera?: SalidaDeUnidad;
  /** Esperando cama (0193): cuánto lleva (umbral propio). */
  espera?: EsperaCama;
}

/** La lista de donde se abrió la tarjeta (sus ids en orden; repetidos o sin paciente se omiten). */
interface OrigenTarjeta {
  titulo: string;
  ids: readonly (string | null)[];
}

interface DefLista {
  titulo: string;
  icono: NombreIcono;
  color: ColorSistema;
  filas: FilaPaciente[];
  vacio: string;
}

/** Pendientes que tienen su propia operación: no se resuelven con ✓ desde la lista. */
const SIN_TOQUE: Grupo[] = ["otro_servicio", "tercer_nivel", "sin_actualizar_hoy", "programar"];

/** Cuántos «Listos para programar» (y «Les falta algo») se ven antes de «y N más». */
const LISTOS_A_LA_VISTA = 4;

/**
 * Orden de las tareas de cada cirugía de mañana. Son pendientes reales (p3, 0974): la lectura solo
 * trae las que aplican (suspender el anticoagulante, si toma) y marcar aquí palomea el pendiente.
 * Indicaciones y antibiótico van dentro de «Preparar para quirófano» (0978).
 */
const TAREAS: TareaPreparacion[] = [
  "ayuno",
  "suspender_anticoagulante",
  "preparar_quirofano",
  "cruzar_paquetes",
];

/** Lo que llega de la lectura del servidor para Hoy en el piso (opción B). */
export interface PropsHoy {
  hoy: HoyEnElPisoCrudo;
  censo: CensoDelDia;
  esJefe: boolean;
  miAcceso?: boolean;
  pacienteInicial: string | null;
  /** Guardia de hoy (rol de guardias, 0174); null si no hay rotación. */
  guardia?: GuardiaEn | null;
  /** De cuándo a cuándo se ve el acceso a la entrega (05:00 a la hora de corte); null: nunca. */
  ventanaEntrega?: VentanaEntrega | null;
  /**
   * La entrega del relevo de ahora también sin rol de guardias (0581): el cuadro «Cómo va la
   * guardia» muestra la pasada hasta que se entregue (o el jefe la cierre).
   */
  estadoEntrega?: EstadoEntrega | null;
  /** Tipo de personal de quien mira y su id (la tarjeta «Ahora» y «No se entregó»). */
  rol?: Rol;
  miId?: string | null;
  /** Listos sin fecha, con los días que llevan listos (armado en el servidor). */
  listos?: ListoParaProgramar[];
  /**
   * «Les falta algo» (mudada del tablero del jefe; punto 31 del 2 dic): sin fecha y aún no listos,
   * con qué falta y desde cuándo (armado en el servidor).
   */
  lesFalta?: RenglonProgramacion[];
  /** Pendientes más antiguos del servicio (0370); null si no se pudieron leer. */
  antiguos?: PendientesAntiguos | null;
  /**
   * Cirugías con fecha, por día (armado en el servidor), con las de cada día que se suspendieron o
   * cancelaron (`suspendidas` del día).
   */
  programados?: { total: number; dias: DiaProgramado[] };
  /**
   * Las cirugías de Piso suspendidas o canceladas de hoy en adelante (Quirófano, 0940), con su
   * motivo: los avisos de «Requiere atención» y el motivo en las listas de cirugías.
   */
  suspendidas?: SuspensionDelPiso[];
  /** Prioritarios del jefe activos, como los ve quien mira (0380). */
  prioritarios?: LecturaPrioritarios;
  /** Estado del modo pendientes (0491): la tarjeta «Ahora» usa su mismo cálculo. */
  modo?: EstadoModo | null;
  /**
   * Pase de visita (p2), armado en el servidor: el botón de la barra, «Continuar en la 305» arriba
   * y, para el jefe, la línea «Pase de hoy» en «Cómo va la guardia». Aquí solo se colocan.
   */
  pase?: {
    acceso?: ReactNode;
    continuar?: ReactNode;
    /**
     * Las cifras del pase de hoy para «Cómo va la guardia» (el jefe): vistos de cuántos, cuántos
     * pendientes nuevos salieron y las camas que no se vieron ayer (si hubo pase ayer).
     */
    guardiaCifras?: {
      vistos: number;
      total: number;
      agregados?: number;
      ayerSinVer?: string[];
    } | null;
  };
}

export function HoyEnElPiso(props: PropsHoy) {
  return (
    <ProveedorPiso
      configLabs={props.censo.configLabs}
      esJefe={props.esJefe}
      rol={props.rol ?? (props.esJefe ? "jefe" : null)}
      pacientes={props.censo.pacientes}
      versionCenso={props.censo.generadoEn}
      versionDatos={props.hoy.generado_en}
      cuotaAdjuntos={{
        archivos: props.censo.config.adjuntos_max_por_estancia,
        mb: props.censo.config.adjuntos_mb_por_estancia,
      }}
      umbralAntiguedad={props.censo.config.alerta_pendiente_horas}
      umbralFuera={props.censo.config.fuera_alerta_horas}
      umbralEspera={umbralEsperaCama(props.censo.config)}
    >
      <Contenido {...props} />
    </ProveedorPiso>
  );
}

/** Los laboratorios que «trae» un ingreso nuevo (Ángel, 4 dic: «lo que ya trae y lo que le falta»). */
const LABS_TRAE = [
  ["hb", "Hb"],
  ["tp", "TP"],
  ["plaquetas", "plaquetas"],
  ["glucosa", "glucosa"],
  ["tsh", "TSH"],
] as const;

/** «3 dic 17:10»: el ingreso nuevo puede ser de ayer o de esta madrugada. */
const diaYHora = (iso: string) => `${fechaCorta(iso)} ${hora(iso)}`;

/** «electrocardiograma», «VPO»: minúscula salvo siglas. */
const enFrase = (t: string) =>
  /^[A-ZÁÉÍÓÚÑ][a-záéíóúñ]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t;

function Contenido({
  hoy,
  censo,
  esJefe,
  miAcceso = false,
  pacienteInicial,
  guardia: guardiaHoy = null,
  ventanaEntrega = null,
  estadoEntrega = null,
  rol = esJefe ? "jefe" : null,
  miId = null,
  listos = [],
  lesFalta = [],
  antiguos,
  programados = { total: 0, dias: [] },
  suspendidas = [],
  prioritarios = SIN_PRIORITARIOS,
  modo = null,
  pase,
}: PropsHoy) {
  const piso = usePiso();
  // Escalón 4 de «Ahora»: lo que propone el modo pendientes (mismo cálculo, mismo aparato).
  const [aparato] = useDispositivo();
  const pantallaModo = usePantallaModo(censo, modo, piso.oculto, aparato);
  // Quirófano en pestañas: null = la que se abre al entrar (la primera con algo urgente).
  const [pestana, setPestana] = useState<PestanaQuirofano | null>(null);
  // «Guardia A»: al tocar la letra, quién cubre la guardia de hoy.
  const [verGuardia, setVerGuardia] = useState(false);
  /** Lleva a una pestaña de Quirófano y la pone a la vista. */
  const irAQuirofano = (p: PestanaQuirofano) => {
    setPestana(p);
    document.getElementById("quirofano")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const router = useRouter();
  // El acceso a la entrega solo se ve de las 05:00 a la hora de corte (ronda del 2 dic, punto 3).
  const entregaVisible = useEntregaAbierta(ventanaEntrega, hoy.generado_en);
  const [lista, setLista] = useState<string | null>(null);
  // «Listos para programar»: los 4 que más llevan esperando y «y N más» que despliega el resto.
  const [todosLosListos, setTodosLosListos] = useState(false);
  // «Les falta algo»: 4 y «y N más».
  const [todosLesFalta, setTodosLesFalta] = useState(false);
  const [activa, setActiva] = useState<string | null>(pacienteInicial);
  // De qué lista se abrió la tarjeta (para pasar de paciente en ese orden); sin lista, el censo.
  const [origen, setOrigen] = useState<OrigenTarjeta | null>(null);
  const porId = useMemo(
    () => new Map(censo.pacientes.map((p) => [p.estancia_id, p])),
    [censo.pacientes],
  );
  const elegido = activa ? (porId.get(activa) ?? null) : null;
  // La leyenda de los pendientes que pide el médico de base (0352: «Solicitado por…», «Para ti · lo
  // pidió…») viaja con el censo (datos y asignación); la lectura de Hoy solo trae id y tipo. Se
  // juntan aquí para que las listas digan lo mismo que la ficha (`textoPendiente`).
  const leyendas = useMemo(
    () =>
      new Map(
        censo.pacientes.flatMap((p) =>
          p.pendientes.map(
            (x) =>
              [
                x.id,
                {
                  datos: x.datos,
                  asignacion: x.asignacion,
                  solicitud: x.solicitud,
                  hilo: x.hilo,
                },
              ] as const,
          ),
        ),
      ),
    [censo.pacientes],
  );
  const textoConLeyenda = (x: {
    pendiente_id: string;
    tipo: TipoPendiente;
    descripcion: string | null;
  }) => textoPendiente({ ...x, ...leyendas.get(x.pendiente_id) });
  const borrador = useBorradorAMedias(miId);
  const marcaPrioritaria = useMemo(() => prioritariosPorPendiente(prioritarios), [prioritarios]);

  // Pendientes por tipo: los tipos en cero no se muestran (respuesta del 2 dic, mañana).
  const pendientes = useMemo(
    () =>
      gruposConPendientes(
        hoy.pendientes_por_tipo
          .map((g) => ({
            ...g,
            grupo: g.grupo as Grupo,
            pacientes: g.pacientes.filter((x) => !piso.oculto(x.pendiente_id)),
          }))
          .map((g) => ({
            ...g,
            conteo: g.pacientes.length,
            nuevos: g.pacientes.filter((x) => x.nuevo).length,
            delJefe: g.pacientes.filter((x) => x.del_jefe).length,
          })),
      ),
    [hoy.pendientes_por_tipo, piso],
  );

  const ocupacion = hoy.ocupacion;
  // Espera cama (0193, 0410): sin cama propia ni ajena y en la unidad (fuera sin cama no espera),
  // en urgencias, recuperación u otro lugar; quien lleva más tiempo esperando, primero.
  const enEspera = porTiempoDeEspera(
    censo.pacientes.filter((p) => p.cama === null && !camaAjena(p) && !fueraSinCama(p)),
  );
  // Sin cama: dónde espera, corto («URG», «REC»), para las listas que solo traen la cama.
  const esperaDe = new Map(
    censo.pacientes.filter((p) => p.espera_cama).map((p) => [p.estancia_id, p.espera_cama!]),
  );
  const camaCorta = (cama: string | null, estanciaId: string) => {
    const e = esperaDe.get(estanciaId);
    return cama ?? (e ? abreviaturaEspera(e) : "—");
  };
  // Cirugías suspendidas o canceladas (Quirófano, 0940): el día de la lectura, su motivo por
  // cirugía (la más reciente) y los avisos de «Requiere atención» (las de hoy o mañana, de hoy).
  const hoyFecha = fechaDelDia(new Date(hoy.generado_en));
  const motivoPorCirugia = new Map(
    [...suspendidas]
      .sort((a, b) => a.registradaEn.localeCompare(b.registradaEn))
      .map((x) => [x.cirugiaId, motivoDeSuspension(x)] as const),
  );
  const avisosSus = avisosDeSuspension(suspendidas, hoy.generado_en, hoy.guardia?.desde ?? null);
  const esperanMucho = enEspera.filter((p) =>
    esperaPasaDelUmbral(p.espera_cama, piso.umbralEspera),
  );
  // Ingresos que nacieron al cerrar una cirugía y les faltan datos («Por completar»).
  const porCompletar = censo.pacientes.filter((p) => faltanDelIngreso(p).length > 0);
  const enOtro = censo.pacientes.filter((p) => camaAjena(p));
  // Fuera de la unidad: siguen en su cama (apartada); solo se cuentan aparte.
  const fuera = censo.pacientes.filter((p) => p.fuera);
  const fueraMucho = fuera.filter((p) => fueraPasaDelUmbral(p.fuera, piso.umbralFuera));
  const sinAyuno = hoy.preparar_manana.filter(
    (m) => m.tareas.ayuno !== undefined && !piso.tarea(m.cirugia_id, "ayuno", m.tareas.ayuno),
  );
  const caderas = useMemo(() => caderasEsperando(censo.pacientes), [censo.pacientes]);

  // ── Tarjeta «Ahora» ──────────────────────────────────────────────────────────
  const paraAhora = useMemo(
    () =>
      censo.pacientes.map((p): PacienteParaAhora => ({
        estanciaId: p.estancia_id,
        cama: p.cama,
        nombre: p.paciente.nombre,
        enEspera: p.cama === null && Boolean(p.espera_cama),
        lugarEspera: p.espera_cama ? enLugarEspera(p.espera_cama).replace(/^en /, "") : undefined,
        diasEstancia: p.dias_estancia,
        grave: p.grave,
        esperaFecha: p.siguientePaso.texto === "Listo para programar",
        tratanteId: p.medico_tratante?.id ?? null,
        siguientePaso: p.siguientePaso,
        faltaProtocolo: p.pendientes
          .filter((x) => esPiezaDelProtocolo(x.tipo, p.operado) || esValoracionQueFalta(p, x.id))
          .map((x) => enFrase(textoPendiente(x).split(" · ")[0])),
        faltaParaProgramar: (() => {
          const e = p.programar ? estadoProgramar(p.programar) : null;
          return e?.condicion === "le_falta" ? e.falta : undefined;
        })(),
        // Pendientes de solicitud por tiempo (0401): «falta pedir» se hace ya; «recabar» espera.
        tiempos: {
          pedir: p.pendientes.filter((x) => pasoDe(x) === "pedir").length,
          recabar: p.pendientes.filter((x) => tiempoDe(x) === "recabar").length,
        },
      })),
    [censo.pacientes],
  );
  // Lo atorado, para el jefe (0401): solicitudes sin recabar hace más de N h y prioritarios sin
  // tomar. Sin reloj propio: la hora de la lectura.
  const atorados = useMemo((): Atorados | null => {
    if (rol !== "jefe") return null;
    const ahoraLectura = new Date(hoy.generado_en);
    return {
      horas: HORAS_SOLICITUD_ATORADA,
      solicitudes: censo.pacientes
        .flatMap((p) =>
          p.pendientes
            .filter((x) => solicitudAtorada(x, ahoraLectura))
            .map((x) => ({
              estanciaId: p.estancia_id,
              pendienteId: x.id,
              tipo: x.tipo,
              cama: p.cama,
              nombre: p.paciente.nombre,
              texto: textoSinQuien(x),
              desde: desdeDelTiempo(x),
            })),
        )
        .sort((a, b) => Date.parse(a.desde) - Date.parse(b.desde)),
      prioritariosSinTomar: prioritarios.activos
        .filter((x) => !x.loTiene && !x.noSePudo)
        .map((x) => ({
          estanciaId: x.estanciaId,
          pendienteId: x.pendienteId,
          tipo: x.tipo,
          cama: x.cama,
          nombre: x.paciente,
          texto: textoSinQuien(x),
        })),
      // Valoraciones (entregas 5 y 6): decisiones de cirugía, segunda no apta, pelota nuestra > 12 h.
      valoraciones: valoracionesAtoradas(censo.pacientes, ahoraLectura),
    };
  }, [rol, hoy.generado_en, censo.pacientes, prioritarios]);
  const e = guardiaHoy?.entrega ?? null;
  const papel = miPapelEnLaEntrega(guardiaHoy, miId);
  // «Cómo va la guardia» se reinicia con la ENTREGA (Ángel, 4 y 5 dic; 0581, 0592): mientras se
  // deba una guardia (de sus 07:00 a las 07:00 siguientes), muestra la pasada (congelada) con la
  // nota, para todos; si no, la que va.
  const entregaAhora = e ?? estadoEntrega;
  const anterior = hoy.guardia_anterior ?? null;
  const cuadro = cuadroDeLaGuardia(entregaAhora, hoy.generado_en);
  const pasada = cuadro.muestra === "pasada" && anterior ? cuadro : null;
  const ingG = pasada && anterior ? anterior.ingresos : hoy.ingresos;
  // Quién entrega los «Ingresos nuevos»: la guardia que entrega en el relevo de ahora, solo si ese
  // relevo es el de esa guardia (de 07:00 a 19:00; de noche el relevo ya es el siguiente).
  const letraNuevos =
    anterior && entregaAhora?.corte === diaSiguiente(anterior.fecha)
      ? (entregaAhora.entrega?.nombre ?? null)
      : null;
  const cxG = pasada && anterior ? anterior.cirugias : hoy.cirugias_hoy;
  // Egresos (0969): cuentan en la guardia en turno cuando ocurrieron.
  const egG = (pasada && anterior ? anterior.egresos : hoy.egresos) ?? { total: 0, lista: [] };
  // Escalón 1: el prioritario del jefe que le toca a quien mira (el jefe la ve en lectura).
  const entrada = entradaDePendientes({
    rol,
    pacientes: censo.pacientes,
    prioritarios,
    oculto: piso.oculto,
  });
  const prioritarioMio = entrada.muestra;
  // La otra entrega que le hicieron a su guardia: la tardía, junto a la propia (Ángel, 26 dic; 1403).
  const zona = useZona();
  const otra = entregaAhora?.por_recibir;
  const otraPorRecibir = otra?.cerrada
    ? {
        entregaId: otra.cerrada.id,
        ...textosPorRecibir(
          { ...otra, tarde: !!otra.cerrada.tarde },
          paredEn(new Date(otra.cerrada.entregada_en), zona).slice(11, 16),
        ),
      }
    : null;
  const ahora = tarjetaAhora({
    rol,
    miId,
    prioritario: prioritarioMio?.escalon
      ? {
          pendienteId: prioritarioMio.p.pendienteId,
          estanciaId: prioritarioMio.p.estanciaId,
          texto: textoSinQuien(prioritarioMio.p),
          cama: prioritarioMio.p.cama,
          boton: prioritarioMio.boton === "hecho" ? "Hecho" : "Voy yo",
        }
      : null,
    borrador,
    entrega:
      e?.entrega && e.recibe
        ? {
            enVentana: entregaVisible,
            cerrada: Boolean(e.cerrada),
            meToca: papel,
            entrega: e.entrega.nombre,
            recibe: e.recibe.nombre,
            limite: e.limite ? hora(e.limite) : null,
            // «Recibido» de la guardia que entra (0330): ya cerrada y la base dice que puedo.
            porRecibir:
              e.cerrada && e.puedo_recibir && !e.cerrada.recibida
                ? { entregaId: e.cerrada.id, hora: hora(e.cerrada.entregada_en) }
                : null,
          }
        : null,
    otraPorRecibir,
    pacientes: paraAhora,
    modo: pantallaModo ? sugerenciaDelModo(pantallaModo) : null,
    ...(rol === "jefe" ? { atorados, ahora: Date.parse(hoy.generado_en) } : {}),
  });

  function filaCenso(p: PacienteDelCenso, detalle: string): FilaPaciente {
    return {
      clave: p.estancia_id,
      estanciaId: p.estancia_id,
      nombre: p.paciente.nombre,
      cama: p.cama,
      detalle,
    };
  }
  const diag = (id: string | null) => {
    const p = id ? porId.get(id) : undefined;
    return p ? textoDiagnostico(p) : "";
  };
  // «Ingresos nuevos»: lo que trae y lo que le falta, del renglón del censo (Ángel, 4 dic).
  const traeYFalta = (id: string) => {
    const p = porId.get(id);
    if (!p) return null;
    const trae = LABS_TRAE.filter(([k]) => p.labs[k]).map(([, n]) => n);
    const falta = (p.semaforo?.motivos ?? []).map((m) => sinPrefijoFalta(m.texto));
    return [
      trae.length ? `trae ${trae.join(", ")}` : null,
      falta.length
        ? `le falta ${falta.slice(0, 3).join(", ")}${falta.length > 3 ? "…" : ""}`
        : null,
    ]
      .filter(Boolean)
      .join(" · ");
  };
  function definir(clave: string): DefLista | null {
    const nuevos = anterior?.ingresos.lista ?? [];
    const nuevo = (i: (typeof nuevos)[number]): FilaPaciente => ({
      clave: i.estancia_id,
      estanciaId: i.egresado ? null : i.estancia_id,
      nombre: i.nombre,
      cama: i.cama,
      detalle: [
        diaYHora(i.ingreso_en),
        ETIQUETA_VIA[i.via_ingreso],
        i.egresado ? "ya egresó" : diag(i.estancia_id),
        i.egresado ? null : traeYFalta(i.estancia_id),
      ]
        .filter(Boolean)
        .join(" · "),
    });
    const ing = ingG.lista;
    const ingreso = (i: (typeof ing)[number]): FilaPaciente => ({
      clave: i.estancia_id,
      estanciaId: i.egresado ? null : i.estancia_id,
      nombre: i.nombre,
      cama: i.cama,
      detalle: [
        hora(i.ingreso_en),
        ETIQUETA_VIA[i.via_ingreso],
        i.egresado ? "ya egresó" : diag(i.estancia_id),
      ]
        .filter(Boolean)
        .join(" · "),
    });
    const cx = cxG.lista;
    const cirugia = (c: (typeof cx)[number]): FilaPaciente => ({
      clave: c.cirugia_id,
      estanciaId: c.estancia_id,
      nombre: c.nombre,
      cama: c.cama,
      detalle: [
        c.procedimiento
          ? formatoProcedimiento({ cie9: c.procedimiento_cie9, texto: c.procedimiento })
          : "Procedimiento sin capturar",
        ESTADO_CX[c.estado] ?? c.estado,
        // Suspendida o cancelada: con su motivo (Quirófano, 0940).
        c.estado === "suspendida" || c.estado === "cancelada"
          ? (motivoPorCirugia.get(c.cirugia_id) ?? null)
          : null,
      ]
        .filter(Boolean)
        .join(" · "),
    });
    switch (clave) {
      case "ingn":
        return {
          titulo: "Ingresos nuevos",
          icono: "persona-mas",
          color: "azul",
          vacio: "La guardia anterior no tuvo ingresos.",
          filas: nuevos.map(nuevo),
        };
      case "ingnp":
        return {
          titulo: "Ingresos nuevos con pendientes",
          icono: "persona-mas",
          color: "azul",
          vacio: "Ningún ingreso nuevo tiene pendientes.",
          filas: nuevos
            .filter((i) => i.pendientes > 0)
            .map((i) => ({
              ...nuevo(i),
              detalle: `${plural(i.pendientes, "pendiente", "pendientes")} · ${nuevo(i).detalle}`,
            })),
        };
      case "ingnsc":
        return {
          titulo: "Ingresos nuevos que esperan cama",
          icono: "cama",
          color: "naranja",
          vacio: "Todos los ingresos nuevos tienen cama.",
          filas: nuevos.filter(ingresoSinCama).map(nuevo),
        };
      case "alt":
        return {
          titulo: "De alta",
          icono: "salir",
          color: "verde",
          vacio: "Nadie está de alta.",
          filas: [
            ...hoy.salidas.por_egresar.map((x) => ({
              clave: x.estancia_id,
              estanciaId: x.estancia_id,
              nombre: x.nombre,
              cama: x.cama,
              detalle: `${ETIQUETA_ESTADO.listo_para_alta} desde ${fechaCorta(x.desde)}`,
              enlace: { etiqueta: "Egresar", href: `/censo/${x.estancia_id}/egreso` },
            })),
            ...hoy.salidas.altas_detenidas.map((x) => ({
              clave: x.estancia_id,
              estanciaId: x.estancia_id,
              nombre: x.nombre,
              cama: x.cama,
              // Guardada (p20): causa, quién y cuándo, y «Ya se fue» sin volver a preguntar.
              detalle: x.causa
                ? `No se ha ido · ${lineaDeDemora(x.causa, x.demora, new Date(hoy.generado_en))}`
                : "No se ha ido · sin causa",
              enlace: x.causa
                ? { etiqueta: "Ya se fue", href: rutaYaSeFue(x.estancia_id) }
                : { etiqueta: "Egresar", href: `/censo/${x.estancia_id}/egreso` },
            })),
          ],
        };
      case "graves":
        return {
          titulo: "Pacientes graves",
          icono: "atencion",
          color: "rojo",
          vacio: "No hay pacientes graves.",
          filas: hoy.graves.map((g) => ({
            clave: g.estancia_id,
            estanciaId: g.estancia_id,
            nombre: g.nombre,
            cama: g.cama,
            detalle: g.motivo ?? "Sin motivo",
          })),
        };
      case "ing":
        return {
          titulo: "Ingresos de la guardia",
          icono: "entrar",
          color: "azul",
          vacio: pasada ? "La guardia pasada no tuvo ingresos." : "Sin ingresos desde las 07:00.",
          filas: ing.map(ingreso),
        };
      case "ingp":
        return {
          titulo: "Ingresos con pendientes",
          icono: "entrar",
          color: "azul",
          vacio: "Ningún ingreso tiene pendientes.",
          filas: ing
            .filter((i) => i.pendientes > 0)
            .map((i) => ({
              ...ingreso(i),
              detalle: `${plural(i.pendientes, "pendiente", "pendientes")} · ${hora(i.ingreso_en)}`,
            })),
        };
      case "ingsc":
        return {
          titulo: "Ingresos que esperan cama",
          icono: "cama",
          color: "naranja",
          vacio: "Todos los ingresos tienen cama.",
          filas: ing.filter(ingresoSinCama).map(ingreso),
        };
      // Los ingresos de la guardia en curso, aunque el cuadro siga congelado en la pasada.
      case "ingh":
      case "inghp":
      case "inghsc": {
        const deHoy = (i: (typeof hoy.ingresos.lista)[number]): FilaPaciente => ({
          clave: i.estancia_id,
          estanciaId: i.egresado ? null : i.estancia_id,
          nombre: i.nombre,
          cama: i.cama,
          detalle: [
            hora(i.ingreso_en),
            ETIQUETA_VIA[i.via_ingreso],
            i.egresado ? "ya egresó" : diag(i.estancia_id),
            clave === "inghp" ? plural(i.pendientes, "pendiente", "pendientes") : null,
          ]
            .filter(Boolean)
            .join(" · "),
        });
        const l = hoy.ingresos.lista;
        return clave === "ingh"
          ? {
              titulo: "Ingresos de hoy",
              icono: "entrar",
              color: "azul",
              vacio: `Sin ingresos desde las ${hora(hoy.guardia.desde)}.`,
              filas: l.map(deHoy),
            }
          : clave === "inghp"
            ? {
                titulo: "Ingresos de hoy con pendientes",
                icono: "entrar",
                color: "azul",
                vacio: "Ningún ingreso de hoy tiene pendientes.",
                filas: l.filter((i) => i.pendientes > 0).map(deHoy),
              }
            : {
                titulo: "Ingresos de hoy que esperan cama",
                icono: "cama",
                color: "naranja",
                vacio: "Todos los ingresos de hoy tienen cama.",
                filas: l.filter(ingresoSinCama).map(deHoy),
              };
      }
      case "egd":
        return {
          titulo: pasada ? "Egresos de la guardia pasada" : "Egresos de la guardia",
          icono: "salir",
          color: "verde",
          vacio: pasada ? "La guardia pasada no tuvo egresos." : "Sin egresos desde las 07:00.",
          filas: egG.lista.map((x) => ({
            clave: x.estancia_id,
            estanciaId: null,
            nombre: x.nombre,
            cama: x.cama,
            detalle: `${hora(x.egreso_en)} · ${ETIQUETA_EGRESO[x.egreso_tipo] ?? "Egreso"}`,
          })),
        };
      case "qx":
        return {
          titulo: pasada ? "Cirugías de la guardia pasada" : "Cirugías de hoy",
          icono: "bisturi",
          color: "indigo",
          vacio: pasada ? "Sin cirugías en la guardia pasada." : "Sin cirugías hoy.",
          filas: cx.map(cirugia),
        };
      // La cifra «hoy» de Quirófano: la guardia que va, aunque el cuadro siga en la pasada.
      case "qxh":
        return {
          titulo: "Cirugías de hoy",
          icono: "bisturi",
          color: "indigo",
          vacio: "Sin cirugías hoy.",
          filas: hoy.cirugias_hoy.lista.map(cirugia),
        };
      case "qxr":
        return {
          titulo: "Cirugías realizadas",
          icono: "bisturi",
          color: "indigo",
          vacio: "Aún no hay cirugías realizadas.",
          filas: cx.filter((c) => c.estado === "realizada").map(cirugia),
        };
      case "qxs":
        return {
          titulo: "Cirugías suspendidas",
          icono: "bisturi",
          color: "gris",
          vacio: "Ninguna suspendida.",
          filas: cx.filter((c) => c.estado === "suspendida").map(cirugia),
        };
      case "qxp":
        return {
          titulo: "Por operar",
          icono: "bisturi",
          color: "indigo",
          vacio: "No queda nadie por operar.",
          filas: cx.filter((c) => c.estado === "programada").map(cirugia),
        };
      case "egr":
        return {
          titulo: "Por egresar hoy",
          icono: "salir",
          color: "verde",
          vacio: "Nadie está listo para alta.",
          filas: hoy.salidas.por_egresar.map((s) => ({
            clave: s.estancia_id,
            estanciaId: s.estancia_id,
            nombre: s.nombre,
            cama: s.cama,
            detalle: [
              `${ETIQUETA_ESTADO[s.estado === "prealta" ? "listo_para_alta" : s.estado]} desde ${fechaCorta(s.desde)}`,
              s.ambulancia_sugerida ? "sugerir ambulancia" : null,
            ]
              .filter(Boolean)
              .join(" · "),
            enlace: { etiqueta: "Egresar", href: `/censo/${s.estancia_id}/egreso` },
          })),
        };
      case "det":
        return {
          titulo: "Altas detenidas",
          icono: "pausa",
          color: "gris",
          vacio: "No hay altas detenidas.",
          filas: hoy.salidas.altas_detenidas.map((s) => ({
            clave: s.estancia_id,
            estanciaId: s.estancia_id,
            nombre: s.nombre,
            cama: s.cama,
            detalle: [
              s.causa ? lineaDeDemora(s.causa, s.demora, new Date(hoy.generado_en)) : "Sin causa",
              s.dias_cama_perdidos ? `${s.dias_cama_perdidos} días-cama perdidos` : null,
            ]
              .filter(Boolean)
              .join(" · "),
            enlace: s.causa
              ? { etiqueta: "Ya se fue", href: rutaYaSeFue(s.estancia_id) }
              : { etiqueta: "Egresar", href: `/censo/${s.estancia_id}/egreso` },
          })),
        };
      case "pre":
        return {
          titulo: "Prealtas",
          icono: "reloj",
          color: "turquesa",
          vacio: "No hay prealtas corriendo.",
          filas: hoy.salidas.prealtas.map((s) => ({
            clave: s.estancia_id,
            estanciaId: s.estancia_id,
            nombre: s.nombre,
            cama: s.cama,
            detalle: `Listo para alta: ${fechaCorta(s.prealta_hasta)} ${hora(s.prealta_hasta)}`,
          })),
        };
      case "esp":
        return {
          titulo: "Esperando cama",
          icono: "cama",
          color: "naranja",
          vacio: "Nadie espera cama.",
          filas: enEspera.map((p) => ({
            ...filaCenso(
              p,
              p.espera_cama
                ? `${lugarEspera(p.espera_cama)} · ${textoDiagnostico(p)}`
                : textoDiagnostico(p),
            ),
            espera: p.espera_cama ?? undefined,
          })),
        };
      case "otr":
        return {
          titulo: "En cama de otro servicio",
          icono: "edificio",
          color: "morado",
          vacio: "Nadie está en cama de otro servicio.",
          filas: enOtro.map((p) =>
            filaCenso(
              p,
              [
                p.cama ?? "Sin cama",
                p.comparteCama ? `la comparte con ${p.comparteCama}` : null,
                textoDiagnostico(p),
              ]
                .filter(Boolean)
                .join(" · "),
            ),
          ),
        };
      case "fue":
        return {
          titulo: "Fuera de la unidad",
          icono: "salir",
          color: "gris",
          vacio: "Nadie está fuera de la unidad.",
          filas: fuera.map((p) => ({
            ...filaCenso(
              p,
              `${queYDonde(p.fuera!)} · desde ${horaCorta(p.fuera!.salio_en, hoy.generado_en, censo.zonaHoraria)}${
                fueraSinCama(p) ? " · sin cama" : ""
              }`,
            ),
            fuera: p.fuera!,
          })),
        };
    }
    if (clave === "cad") {
      return {
        titulo: "Caderas esperando cirugía",
        icono: "reloj",
        color: caderas.some((c) => c.nivel === "rojo") ? "rojo" : "indigo",
        vacio: "Nadie espera cirugía de cadera.",
        filas: caderas.map((c) => ({
          clave: c.estanciaId,
          estanciaId: c.estanciaId,
          nombre: c.nombre,
          cama: c.cama,
          detalle: `${c.horas} h desde la llegada${c.nivel === "rojo" ? " · pasó la meta" : ""}`,
        })),
      };
    }
    if (clave === "atorado" && atorados) {
      // Lo atorado del jefe (a1-ver-y-asignar): primero los prioritarios sin tomar, luego las
      // solicitudes sin recabar (la más vieja arriba). Cada renglón: su ficha en el pendiente y
      // «Asignar» a la mano. Un pendiente que es las dos cosas va una vez.
      const vistos = new Set<string>();
      const descripcionDe = (e: string, id: string) =>
        porId.get(e)?.pendientes.find((x) => x.id === id)?.descripcion ?? null;
      const ahoraLectura = Date.parse(hoy.generado_en);
      const filas: FilaPaciente[] = [];
      // Primero lo que solo el jefe decide (no es candidato, no se pudo) y las valoraciones
      // detenidas: tocar el renglón abre su pregunta (el resolver de la madre).
      for (const x of atorados.valoraciones ?? []) {
        if (vistos.has(x.pendienteId)) continue;
        vistos.add(x.pendienteId);
        filas.push({
          clave: x.pendienteId,
          estanciaId: x.estanciaId,
          nombre: x.nombre,
          cama: x.cama,
          detalle: [
            x.razon === "decision" ? "Decide jefatura" : null,
            x.texto,
            x.desde ? `hace ${duracionCorta(x.desde, new Date(ahoraLectura))}` : null,
          ]
            .filter(Boolean)
            .join(" · "),
          pendiente: { id: x.pendienteId, texto: x.texto, tipo: x.tipo },
          prioritario: marcaPrioritaria.get(x.pendienteId),
        });
      }
      for (const x of atorados.prioritariosSinTomar) {
        if (vistos.has(x.pendienteId)) continue;
        vistos.add(x.pendienteId);
        const texto = textoConLeyenda({
          pendiente_id: x.pendienteId,
          tipo: x.tipo,
          descripcion: descripcionDe(x.estanciaId, x.pendienteId),
        });
        filas.push({
          clave: x.pendienteId,
          estanciaId: x.estanciaId,
          nombre: x.nombre,
          cama: x.cama,
          // Por qué está atorado, primero: el texto del pendiente puede ser largo (2 renglones).
          detalle: `Sin tomar · ${texto}`,
          pendiente: { id: x.pendienteId, texto: x.texto, tipo: x.tipo },
          prioritario: marcaPrioritaria.get(x.pendienteId),
        });
      }
      for (const x of atorados.solicitudes) {
        if (vistos.has(x.pendienteId)) continue;
        vistos.add(x.pendienteId);
        const texto = textoConLeyenda({
          pendiente_id: x.pendienteId,
          tipo: x.tipo,
          descripcion: descripcionDe(x.estanciaId, x.pendienteId),
        });
        const horas = Math.max(0, Math.floor((ahoraLectura - Date.parse(x.desde)) / 3_600_000));
        filas.push({
          clave: x.pendienteId,
          estanciaId: x.estanciaId,
          nombre: x.nombre,
          cama: x.cama,
          detalle: `Sin recabar hace ${horas} h · ${texto}`,
          pendiente: { id: x.pendienteId, texto: x.texto, tipo: x.tipo },
          prioritario: marcaPrioritaria.get(x.pendienteId),
        });
      }
      return {
        titulo: "Lo atorado",
        icono: "reloj",
        color: "azul",
        vacio: "Nada atorado.",
        filas,
      };
    }
    if (clave === "nuevos") {
      return {
        titulo: "Pendientes nuevos",
        icono: "bandeja",
        color: "azul",
        vacio: "No hay pendientes nuevos.",
        filas: pendientes.flatMap((g) =>
          g.pacientes
            .filter((x) => x.nuevo || x.del_jefe)
            .map((x) => ({
              clave: x.pendiente_id,
              estanciaId: x.estancia_id,
              nombre: x.nombre,
              cama: x.cama,
              detalle: textoConLeyenda(x),
              nuevo: Boolean(x.nuevo),
              delJefe: Boolean(x.del_jefe),
              prioritario: marcaPrioritaria.get(x.pendiente_id),
              desde: x.nacio_en ?? x.creado_en ?? null,
            })),
        ),
      };
    }
    if (clave.startsWith("p:")) {
      const grupo = clave.slice(2) as Grupo;
      const g = pendientes.find((x) => x.grupo === grupo);
      const ig = ICONO_GRUPO[grupo];
      return {
        titulo:
          grupo === "sin_actualizar_hoy"
            ? "Sin actualizar hoy"
            : grupo === "programar"
              ? "Por programar"
              : tituloListaPendientes(ETIQUETA_GRUPO[grupo]),
        icono: ig.icono,
        color: ig.color,
        vacio: "Nada pendiente de este tipo.",
        filas: (g?.pacientes ?? []).map((x) => {
          const texto = textoConLeyenda(x);
          // Su embudo o, «Cerrar la cirugía», el cierre de Quirófano (p1): abre, no se palomea.
          const abierto = porId.get(x.estancia_id)?.pendientes.find((y) => y.id === x.pendiente_id);
          const destino =
            grupo === "sin_actualizar_hoy"
              ? null
              : destinoDePendiente(abierto ?? { tipo: x.tipo }, x.estancia_id);
          const datos = { id: x.pendiente_id, texto, tipo: x.tipo };
          return {
            clave: x.pendiente_id,
            estanciaId: x.estancia_id,
            nombre: x.nombre,
            cama: x.cama,
            // «Falta la actualización de hoy» ya lo dice el título de la lista.
            detalle: grupo === "sin_actualizar_hoy" ? "" : texto,
            estado:
              grupo === "sin_actualizar_hoy"
                ? estadoSinActualizar(x.descripcion, porId.get(x.estancia_id))
                : undefined,
            // Código CIE-10 y complemento no se palomean: se corrigen en la ficha (toca la fila).
            pendiente:
              SIN_TOQUE.includes(grupo) || esPendienteDeDiagnostico(x.tipo) || destino
                ? undefined
                : datos,
            // «Cerrar la cirugía» se abre en Quirófano y además se asigna, como los demás (p2).
            asignable: destino && abierto && cirugiaPorCerrar(abierto) ? datos : undefined,
            sigueIgual: grupo === "sin_actualizar_hoy",
            enlace: destino ?? undefined,
            nuevo: Boolean(x.nuevo),
            delJefe: Boolean(x.del_jefe),
            prioritario: marcaPrioritaria.get(x.pendiente_id),
            // Nacimiento (0141): deshacer o volver a pedirlo enseguida no lo reinicia.
            desde: grupo === "sin_actualizar_hoy" ? null : (x.nacio_en ?? x.creado_en ?? null),
            sinAlerta:
              x.tipo === "programar_cirugia" &&
              (() => {
                const pr = porId.get(x.estancia_id)?.programar;
                return pr ? estadoProgramar(pr).condicion === "le_falta" : false;
              })(),
          };
        }),
      };
    }
    return null;
  }

  const def = lista ? definir(lista) : null;
  // La ficha se abre en el pendiente que se tocó (a1-ver-y-asignar).
  const llevarAlPendiente = useLlevarAlPendiente();
  const abrirFicha = (id: string | null, pendienteId?: string, desde?: OrigenTarjeta) => {
    if (!id) return;
    if (!porId.has(id)) {
      // Nunca un toque sin respuesta: si el paciente ya no está en lo leído, se dice y se piden
      // datos frescos.
      piso.avisar({
        titulo: "Ese paciente ya no está en el censo de hoy",
        mensaje: "Se actualizó la pantalla.",
        icono: "atencion",
        tono: "acento",
      });
      router.refresh();
      return;
    }
    setLista(null);
    setOrigen(desde ?? null);
    setActiva(id);
    llevarAlPendiente(pendienteId ?? null);
  };
  const listaTarjeta: ListaTarjeta = (() => {
    if (origen) {
      const pacientes = origen.ids.flatMap((x) => {
        const p = x ? porId.get(x) : undefined;
        return p ? [p] : [];
      });
      return { titulo: origen.titulo, pacientes };
    }
    return {
      titulo: "Censo",
      subtitulo: `Todo el piso · ${censo.pacientes.length}`,
      pacientes: censo.pacientes,
    };
  })();
  // «Ver» del aviso de lo asignado (0595): la ficha en el pendiente, aquí mismo.
  useAbrirAsignado(abrirFicha);

  const servicio = censo.servicio?.nombre ?? "Servicio";
  const n = censo.pacientes.length;
  const nuevosTotal = pendientes.reduce((s, g) => s + g.nuevos, 0);
  const delJefeTotal = pendientes.reduce((s, g) => s + g.delJefe, 0);
  const sinActualizar = pendientes.find((g) => g.grupo === "sin_actualizar_hoy")?.conteo ?? 0;
  const entregaEstado = estadoDeLaEntrega(e, new Date(hoy.generado_en));
  const verNoSeEntrego = veNoSeEntrego(guardiaHoy, { esJefe, miId });
  const g = guardiaHoy?.actual ?? null;

  // ── Requiere atención: una sola lista, lo más urgente arriba ───────────────────
  // Qué renglones van lo decide `renglonesDeAtencion` (dominio), de donde salen también la cuenta
  // y el punto rojo del título: así nunca dicen otra cosa que la lista.
  const caderasPasadas = caderas.filter((c) => c.nivel === "rojo").length;
  const horasMetaCadera = censo.pacientes.find((p) => p.meta_tiempo)?.meta_tiempo?.horas_rojo ?? 48;
  const renglonesAt = renglonesDeAtencion({
    entrega:
      entregaVisible &&
      papel === "entregar" &&
      ahora.escalon !== "entrega" &&
      e?.entrega &&
      e.recibe
        ? { vencida: Boolean(e.vencida) }
        : null,
    porRecibir: !!otraPorRecibir && ahora.boton?.destino.tipo !== "recibir",
    graves: hoy.graves.length,
    caderas: caderas.length,
    caderasPasadas,
    horasMetaCadera,
    esperanMucho: esperanMucho.length,
    umbralEspera: piso.umbralEspera,
    porCompletar: porCompletar.length,
    fueraMucho: fueraMucho.length,
    umbralFuera: piso.umbralFuera,
    suspendidas: avisosSus.length,
    faltan: g?.faltan?.length ?? 0,
    sinAyuno: sinAyuno.length,
    nuevos: nuevosTotal,
    delJefe: delJefeTotal,
    sinActualizar,
  });
  const hay = (c: (typeof renglonesAt)[number]["clave"]) => renglonesAt.some((r) => r.clave === c);
  const urgenteAt = (c: (typeof renglonesAt)[number]["clave"]) =>
    renglonesAt.some((r) => r.clave === c && r.rojo);
  // Médico de base: cuántos pacientes de una sección son suyos (§5.2).
  const mios =
    rol === "medico_base" && miId
      ? new Set(
          censo.pacientes.filter((p) => p.medico_tratante?.id === miId).map((p) => p.estancia_id),
        )
      : null;
  const lineas = (filas: string[], max = 3) =>
    filas.length > max ? [...filas.slice(0, max), `y ${filas.length - max} más`] : filas;
  const atencion: ReactNode[] = [];
  if (hay("entrega") && e?.entrega && e.recibe) {
    atencion.push(
      <RenglonAtencion
        key="entrega"
        clave="entrega"
        urgente={urgenteAt("entrega")}
        icono="portapapeles"
        color="azul"
        tono={e.vencida ? "rojo" : null}
        titulo="Toca entregar la guardia"
        detalle={`Guardia ${e.entrega.nombre} → Guardia ${e.recibe.nombre} · la cierra tu guardia${e.limite ? ` · hasta las ${hora(e.limite)}` : ""}`}
        acciones={
          <EnlaceTransicion
            href="/hoy/entrega"
            transicion="presentar"
            className="boton-resorte inline-flex h-9 items-center gap-1.5 rounded-full bg-acento-suave px-3.5 text-subencabezado font-semibold text-acento lg:h-7 lg:text-pie"
          >
            <Icono nombre="portapapeles" tamano={15} grosor={2.2} />
            Entregar guardia
          </EnlaceTransicion>
        }
      />,
    );
  }
  if (hay("por-recibir") && otraPorRecibir) {
    atencion.push(
      <RenglonAtencion
        key="por-recibir"
        clave="por-recibir"
        icono="portapapeles"
        color="azul"
        titulo={otraPorRecibir.titulo}
        detalle={otraPorRecibir.detalle}
        acciones={<AccionesPorRecibir entregaId={otraPorRecibir.entregaId} />}
      />,
    );
  }
  if (hay("graves")) {
    atencion.push(
      <RenglonAtencion
        key="graves"
        clave="graves"
        urgente={urgenteAt("graves")}
        icono="atencion"
        color="rojo"
        tono="rojo"
        titulo={plural(hoy.graves.length, "paciente grave", "pacientes graves")}
        detalle={lineas(
          hoy.graves.map((x) =>
            [camaCorta(x.cama, x.estancia_id), x.nombre, x.motivo].filter(Boolean).join(" · "),
          ),
        ).map((t) => (
          <span key={t} className="block">
            {t}
          </span>
        ))}
        alTocar={() => setLista("graves")}
        etiqueta={`Pacientes graves: ${hoy.graves.length}`}
      />,
    );
  }
  if (hay("caderas")) {
    const pasadas = caderasPasadas;
    atencion.push(
      <RenglonAtencion
        key="caderas"
        clave="caderas"
        urgente={urgenteAt("caderas")}
        icono="reloj"
        color={pasadas > 0 ? "rojo" : "indigo"}
        tono={pasadas > 0 ? "rojo" : null}
        titulo={
          <>
            {plural(caderas.length, "cadera esperando cirugía", "caderas esperando cirugía")}
            {pasadas > 0
              ? ` · ${pasadas} ${pasadas === 1 ? "pasó" : "pasaron"} de ${horasMetaCadera} h`
              : null}
          </>
        }
        detalle={lineas(
          caderas.map((c) => `${camaCorta(c.cama, c.estanciaId)} · ${c.nombre} · ${c.horas} h`),
        ).map((t) => (
          <span key={t} className="block tabular-nums">
            {t}
          </span>
        ))}
        alTocar={() => setLista("cad")}
      />,
    );
  }
  if (hay("espera")) {
    // 0410: urgencias y recuperación, con el mismo umbral; cada uno con «Asignar cama» a la vista.
    const desglose = desgloseEspera(cuentaEspera(esperanMucho));
    const MAX = 3;
    atencion.push(
      <RenglonAtencion
        key="espera"
        clave="espera"
        urgente={urgenteAt("espera")}
        icono="cama"
        color="naranja"
        tono="naranja"
        titulo={`${esperanMucho.length} esperando cama más de ${piso.umbralEspera} h`}
        detalle={desglose ?? undefined}
        acciones={
          <ul data-espera-asignar="" className="flex w-full flex-col gap-1.5 lg:gap-1">
            {esperanMucho.slice(0, MAX).map((p) => (
              <li key={p.estancia_id} className="flex min-w-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    abrirFicha(p.estancia_id, undefined, {
                      titulo: "Esperando cama",
                      ids: esperanMucho.map((x) => x.estancia_id),
                    })
                  }
                  className="min-w-0 flex-1 truncate text-left text-subencabezado text-texto-secundario lg:text-pie"
                >
                  <b className="font-semibold text-texto">{lugarEspera(p.espera_cama!)}</b> ·{" "}
                  <span suppressHydrationWarning className="tabular-nums">
                    {tiempoEsperaDe(p.espera_cama!)}
                  </span>{" "}
                  · {p.paciente.nombre}
                </button>
                <EnlaceTransicion
                  href={`/censo/${p.estancia_id}/cama`}
                  transicion="presentar"
                  aria-label={`Asignar cama: ${p.paciente.nombre}`}
                  className="boton-resorte inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-acento-suave px-3.5 text-subencabezado font-semibold text-acento lg:h-7 lg:text-pie"
                >
                  <Icono nombre="cama" tamano={15} grosor={2.2} />
                  Asignar cama
                </EnlaceTransicion>
              </li>
            ))}
            {esperanMucho.length > MAX ? (
              <li>
                <button
                  type="button"
                  onClick={() => setLista("esp")}
                  className="text-subencabezado font-semibold text-acento lg:text-pie"
                >
                  Ver los {esperanMucho.length}
                </button>
              </li>
            ) : null}
          </ul>
        }
      />,
    );
  }
  if (hay("por-completar")) {
    atencion.push(
      <RenglonAtencion
        key="por-completar"
        clave="por-completar"
        urgente={urgenteAt("por-completar")}
        icono="lista"
        color="naranja"
        titulo={tituloPorCompletar(porCompletar.length)}
        detalle="Entraron al cerrar su cirugía"
        acciones={
          <IngresosPorCompletar
            pacientes={porCompletar}
            alAbrirFicha={(id) =>
              abrirFicha(id, undefined, {
                titulo: "Por completar",
                ids: porCompletar.map((x) => x.estancia_id),
              })
            }
          />
        }
      />,
    );
  }
  if (hay("fuera")) {
    const uno = fueraMucho.length === 1 ? fueraMucho[0] : null;
    atencion.push(
      <RenglonAtencion
        key="fuera"
        clave="fuera"
        urgente={urgenteAt("fuera")}
        icono="salir"
        color="gris"
        tono="naranja"
        titulo={`${fueraMucho.length} fuera de la unidad más de ${piso.umbralFuera} h`}
        detalle={lineas(
          fueraMucho.map(
            (p) =>
              `${p.cama ?? "Sin cama"} · ${p.paciente.nombre} · ${queYDonde(p.fuera!)} · desde las ${horaCorta(p.fuera!.salio_en, hoy.generado_en, censo.zonaHoraria)}`,
          ),
        ).map((t) => (
          <span key={t} className="block">
            {t}
          </span>
        ))}
        acciones={uno ? <AccionesFuera p={uno} /> : undefined}
        alTocar={uno ? undefined : () => setLista("fue")}
      />,
    );
  }
  // Una por cirugía de hoy o mañana suspendida o cancelada hoy, con su motivo (no pide acción
  // aquí: se reprograma en Quirófano). Lleva a su día en «Programados».
  for (const a of hay("suspendidas") ? avisosSus : []) {
    atencion.push(
      <RenglonAtencion
        key={`suspendida-${a.suspensionId}`}
        clave="suspendidas"
        urgente={urgenteAt("suspendidas")}
        icono="tijeras"
        color={a.tipo === "suspendida" ? "naranja" : "gris"}
        titulo={a.titulo}
        detalle={a.motivo}
        alTocar={() => irAQuirofano("programados")}
        etiqueta={a.texto}
      />,
    );
  }
  for (const f of hay("falta") ? (g?.faltan ?? []) : []) {
    atencion.push(
      <RenglonAtencion
        key={`falta-${f.id}`}
        clave="falta"
        urgente={urgenteAt("falta")}
        icono="reloj-arena"
        color="indigo"
        titulo={`Falta en la Guardia ${g!.guardia?.nombre ?? ""}`.trim()}
        detalle={`${f.nombre}${f.grado ? ` (${f.grado})` : ""} · ${textoAusencia(f.motivo).toLowerCase()}`}
      />,
    );
  }
  if (hay("ayuno")) {
    atencion.push(
      <RenglonAtencion
        key="ayuno"
        clave="ayuno"
        urgente={urgenteAt("ayuno")}
        icono="calendario"
        color="morado"
        titulo={`${sinAyuno.length} sin ayuno indicado para mañana`}
        detalle={lineas(
          sinAyuno.map((m) =>
            [
              camaCorta(m.cama, m.estancia_id),
              m.nombre,
              m.procedimiento
                ? formatoProcedimiento({ cie9: m.procedimiento_cie9, texto: m.procedimiento })
                : null,
              m.anticoagulante ? `toma ${m.anticoagulante_detalle ?? "anticoagulante"}` : null,
            ]
              .filter(Boolean)
              .join(" · "),
          ),
          2,
        ).map((t) => (
          <span key={t} className="block">
            {t}
          </span>
        ))}
        alTocar={() => {
          irAQuirofano("manana");
        }}
      />,
    );
  }
  if (hay("nuevos")) {
    atencion.push(
      <RenglonAtencion
        key="nuevos"
        clave="nuevos"
        urgente={urgenteAt("nuevos")}
        icono="bandeja"
        color="azul"
        titulo={[
          nuevosTotal ? plural(nuevosTotal, "pendiente nuevo", "pendientes nuevos") : null,
          delJefeTotal ? `${delJefeTotal} del jefe` : null,
        ]
          .filter(Boolean)
          .join(" · ")}
        detalle={pendientes
          .filter((x) => x.nuevos + x.delJefe > 0)
          .map((x) => `${ETIQUETA_GRUPO[x.grupo]} ${x.nuevos + x.delJefe}`)
          .join(" · ")}
        alTocar={() => setLista("nuevos")}
      />,
    );
  }
  if (hay("sin-actualizar")) {
    atencion.push(
      <RenglonAtencion
        key="sin-actualizar"
        clave="sin-actualizar"
        urgente={urgenteAt("sin-actualizar")}
        icono="reloj"
        color="amarillo"
        titulo={`${sinActualizar} sin actualizar hoy`}
        detalle="Falta la actualización de hoy"
        alTocar={() => setLista("p:sin_actualizar_hoy")}
      />,
    );
  }

  // ── Bloques del tablero (propuesta A, 16 dic) ──────────────────────────────
  // Nada se pliega: lo que antes eran secciones plegadas está a la vista en su bloque. Las
  // cuentas y el rojo de cada bloque salen de las mismas reglas de antes (`secciones.ts`), con lo
  // mismo que pinta el contenido: el título nunca dice otra cosa que lo de adentro.
  // Médico de base: cuántos pacientes de cada bloque son suyos (§5.2), a la vista en su título.
  const tusPacientes = (k: number) =>
    k > 0 ? (
      <span data-tus-pacientes="" className="font-semibold text-acento">
        {k === 1 ? "1 es tu paciente" : `${k} son tus pacientes`}
      </span>
    ) : null;
  const miosAtencion = cuantosMios(
    [
      ...hoy.graves.map((x) => x.estancia_id),
      ...caderas.map((x) => x.estanciaId),
      ...esperanMucho.map((x) => x.estancia_id),
      ...porCompletar.map((x) => x.estancia_id),
      ...fueraMucho.map((x) => x.estancia_id),
      ...avisosSus.map((x) => x.estanciaId),
      ...sinAyuno.map((x) => x.estancia_id),
      ...pendientes.flatMap((x) =>
        x.pacientes
          .filter((y) => y.nuevo || y.del_jefe || x.grupo === "sin_actualizar_hoy")
          .map((y) => y.estancia_id),
      ),
    ],
    mios,
  );
  const resumenAt = resumenAtencion(renglonesAt, miosAtencion);
  const bloqueAtencion = (
    <Bloque
      clave="atencion"
      derecha={tusPacientes(miosAtencion)}
      titulo="Requiere atención"
      cuenta={atencion.length || null}
      rojo={resumenAt.rojo}
      vacia={resumenAt.vacia}
    >
      {atencion.length ? (
        <ul role="list" className={clases(TARJETA, "flex list-none flex-col overflow-hidden pl-0")}>
          {atencion}
        </ul>
      ) : (
        <p
          className={clases(
            TARJETA,
            "flex items-center gap-2.5 px-3.5 py-2.5 text-subencabezado text-texto-secundario lg:text-pie",
          )}
        >
          <Icono nombre="cheque" tamano={16} grosor={2.4} className="text-verde-texto" />
          Nada requiere atención ahora.
        </p>
      )}
    </Bloque>
  );

  const miosListos = cuantosMios(
    listos.map((l) => l.estanciaId),
    mios,
  );
  const resumenListosQx = resumenListos(listos, miosListos);
  const contenidoListos = listos.length ? (
    <ul role="list" className={clases(TARJETA, "flex list-none flex-col overflow-hidden pl-0")}>
      {(todosLosListos ? listos : listos.slice(0, LISTOS_A_LA_VISTA)).map((l) => (
        <li
          key={l.pendienteId}
          data-listo={l.estanciaId}
          className="relative after:absolute after:right-0 after:bottom-0 after:left-[4.4rem] after:h-px after:bg-separador after:content-[''] last:after:hidden lg:after:left-14"
        >
          <EnlaceTransicion
            href={rutaProgramar({ estancia_id: l.estanciaId, pendiente_id: l.pendienteId })}
            className="flex items-center gap-3 px-3.5 py-2.5 lg:px-3 lg:py-1.5"
          >
            <CajaCama
              cama={l.cama}
              ajena={l.camaAjena}
              espera={esperaDe.get(l.estanciaId) ?? l.enEspera}
              tamano="chico"
            />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-encabezado font-semibold text-texto lg:text-subencabezado">
                {l.nombre}
              </span>
              {/* En escritorio, en un renglón (completo al pasar el puntero y en la ficha). */}
              <span
                title={l.diagnostico}
                className="text-subencabezado text-texto-secundario lg:truncate lg:text-pie"
              >
                {l.diagnostico}
              </span>
              {/* La evidencia, sin pregunta (entrega 2): por qué está listo. */}
              <span
                data-evidencia=""
                className="text-pie text-texto-secundario lg:truncate"
                title={l.evidencia}
              >
                {l.evidencia}
              </span>
              {l.recomendaciones.length ? (
                <span
                  data-recomendaciones-listo=""
                  className="mt-0.5 text-subencabezado text-verde-texto lg:line-clamp-2 lg:text-pie"
                >
                  <b className="font-semibold">Con recomendaciones</b> ·{" "}
                  {textoRecomendaciones(l.recomendaciones)}
                </span>
              ) : null}
              {/* «Se opera aceptando el riesgo» (0467): entra como urgencia, con la nota del jefe. */}
              {l.urgencia ? (
                <span
                  data-urgencia-listo=""
                  className="mt-0.5 text-subencabezado font-semibold text-rojo-texto lg:line-clamp-2 lg:text-pie"
                >
                  {l.urgencia}
                </span>
              ) : null}
              {l.leyendas.length || l.avisoLabs || l.valoracionAntigua.length ? (
                <span className="mt-0.5 flex flex-wrap gap-1">
                  {/* La valoración no caduca: a los 30 días avisa (en la ficha, «Pedir revaloración»). */}
                  {l.valoracionAntigua.map((v) => (
                    <span
                      key={v.tipo}
                      data-valoracion-antigua={v.tipo}
                      className="rounded-full bg-amarillo-suave px-2 py-0.5 text-[12px] font-semibold text-amarillo-texto"
                    >
                      {v.texto}
                    </span>
                  ))}
                  {l.leyendas.map((t) => (
                    <span
                      key={t}
                      data-leyenda-detencion=""
                      className="rounded-full bg-acento-suave px-2 py-0.5 text-[12px] font-semibold text-acento"
                    >
                      {t}
                    </span>
                  ))}
                  {l.avisoLabs ? (
                    <span
                      data-aviso-labs=""
                      className="rounded-full bg-amarillo-suave px-2 py-0.5 text-[12px] font-semibold text-amarillo-texto"
                    >
                      {l.avisoLabs}
                    </span>
                  ) : null}
                </span>
              ) : null}
            </span>
            <span
              className="flex shrink-0 flex-col items-end leading-none"
              aria-label={
                l.dias === 0 ? "Quedó listo hoy" : `${plural(l.dias, "día", "días")} listo`
              }
            >
              <b className="text-titulo-2 font-bold tracking-tight text-texto tabular-nums lg:text-titulo-3">
                {l.dias === 0 ? "Hoy" : l.dias}
              </b>
              <span className="mt-0.5 text-[11.5px] font-semibold text-texto-secundario">
                {l.dias === 0 ? (
                  <span className="lg:hidden">quedó listo</span>
                ) : (
                  <>
                    {l.dias === 1 ? "día" : "días"}
                    <span className="lg:hidden"> listo</span>
                  </>
                )}
              </span>
            </span>
            <Icono
              nombre="chevron-derecha"
              tamano={14}
              grosor={2.4}
              className="shrink-0 text-texto-terciario lg:hidden"
            />
          </EnlaceTransicion>
        </li>
      ))}
      {listos.length > LISTOS_A_LA_VISTA ? (
        <li>
          <button
            type="button"
            data-mas-listos=""
            aria-expanded={todosLosListos}
            onClick={() => setTodosLosListos((v) => !v)}
            className="flex w-full items-center gap-1.5 border-t border-separador px-3.5 py-2.5 text-left text-subencabezado font-semibold text-acento lg:px-3 lg:py-1.5 lg:text-pie"
          >
            {todosLosListos ? "Ver menos" : `y ${listos.length - LISTOS_A_LA_VISTA} más`}
            <Icono
              nombre={todosLosListos ? "chevron-arriba" : "chevron-abajo"}
              tamano={14}
              grosor={2.4}
            />
          </button>
        </li>
      ) : null}
    </ul>
  ) : (
    <p className="flex items-center gap-2.5 px-3.5 py-2.5 text-subencabezado text-texto-secundario lg:text-pie">
      <Icono nombre="cheque" tamano={16} grosor={2.4} className="text-texto-terciario" />
      Nadie espera fecha.
    </p>
  );

  const ahoraLectura = hoy.generado_en;
  // Por renglón, lo que dice su pestaña: cuántas cosas le faltan (de la misma regla viva de
  // «Listos», `estadoProgramar`) y si tiene una solicitud sin recabar hace más de 12 h (rojo).
  const resumenFalta = renglonesLesFalta(lesFalta, (id) => porId.get(id), ahoraLectura);
  const atoradaLesFalta = new Set(
    lesFalta.filter((_, i) => resumenFalta[i].atorada).map((r) => r.pendienteId),
  );
  const miosLesFalta = cuantosMios(
    lesFalta.map((r) => r.estanciaId),
    mios,
  );
  const resumenLesFaltaQx = resumenLesFalta(resumenFalta, HORAS_SOLICITUD_ATORADA, miosLesFalta);
  const contenidoLesFalta =
    lesFalta.length === 0 ? (
      <p className="flex items-center gap-2.5 px-3.5 py-2.5 text-subencabezado text-texto-secundario lg:text-pie">
        <Icono nombre="cheque" tamano={16} grosor={2.4} className="text-texto-terciario" />A nadie
        le falta nada para programarse.
      </p>
    ) : (
      <ul
        id="les-falta-lista"
        role="list"
        aria-label="Les falta algo"
        className={clases(TARJETA, "flex list-none flex-col overflow-hidden pl-0")}
      >
        {(todosLesFalta ? lesFalta : lesFalta.slice(0, LISTOS_A_LA_VISTA)).map((r) => (
          <li
            key={r.pendienteId}
            data-le-falta={r.estanciaId}
            className="relative after:absolute after:right-0 after:bottom-0 after:left-[4.4rem] after:h-px after:bg-separador after:content-[''] last:after:hidden lg:after:left-14"
          >
            <EnlaceTransicion
              href={r.ruta}
              aria-label={`${r.cama ? `Cama ${r.cama}` : esperaDe.get(r.estanciaId) ? textoEsperaCama(esperaDe.get(r.estanciaId)!) : "Sin cama"}, ${r.nombre}. ${r.grupo ?? "Falta"}: ${r.detalle ?? r.falta}. Desde hace ${duracionCorta(r.pelotaDesde ?? r.desde, ahoraLectura)}${r.faltanteEnAlerta ? ", pasa del límite" : ""}.`}
              className="flex items-center gap-3 px-3.5 py-2.5 lg:px-3 lg:py-1.5"
            >
              <CajaCama
                cama={r.cama}
                ajena={r.camaAjena}
                espera={esperaDe.get(r.estanciaId)}
                tamano="chico"
              />
              <span className="flex min-w-0 flex-1 flex-col">
                {/* Entrega 6: por quién tiene la pelota («Falta que pidamos»…), y quién es. */}
                <span
                  data-pelota={r.pelota ?? "residente"}
                  className="text-encabezado font-semibold text-texto lg:text-subencabezado"
                >
                  {r.grupo ?? "Falta que pidamos"}
                </span>
                <span className="text-subencabezado text-texto lg:line-clamp-2 lg:text-pie">
                  {r.nombre} · {r.detalle ?? r.falta}
                </span>
                {atoradaLesFalta.has(r.pendienteId) ? (
                  <span data-atorada="" className="text-pie font-semibold text-rojo-texto">
                    Solicitud sin recabar hace más de {HORAS_SOLICITUD_ATORADA} h
                  </span>
                ) : null}
              </span>
              <span
                data-alerta={r.faltanteEnAlerta ? "" : undefined}
                className={clases(
                  "shrink-0 text-right text-pie whitespace-nowrap tabular-nums",
                  r.faltanteEnAlerta ? "font-bold text-naranja-texto" : "text-texto-secundario",
                )}
              >
                {haceCuanto(r.pelotaDesde ?? r.desde, ahoraLectura)}
              </span>
              <Icono
                nombre="chevron-derecha"
                tamano={14}
                grosor={2.4}
                className="shrink-0 text-texto-terciario lg:hidden"
              />
            </EnlaceTransicion>
          </li>
        ))}
        {lesFalta.length > LISTOS_A_LA_VISTA ? (
          <li>
            <button
              type="button"
              data-mas-les-falta=""
              aria-expanded={todosLesFalta}
              onClick={() => setTodosLesFalta((v) => !v)}
              className="flex w-full items-center gap-1.5 border-t border-separador px-3.5 py-2.5 text-left text-subencabezado font-semibold text-acento lg:px-3 lg:py-1.5 lg:text-pie"
            >
              {todosLesFalta ? "Ver menos" : `y ${lesFalta.length - LISTOS_A_LA_VISTA} más`}
              <Icono
                nombre={todosLesFalta ? "chevron-arriba" : "chevron-abajo"}
                tamano={14}
                grosor={2.4}
              />
            </button>
          </li>
        ) : null}
      </ul>
    );

  // La ocupación, compacta (ya no es una franja): de la ocupación de la base (0243), aquí no se
  // cuenta.
  const camas = ocupacion?.camas_censables ?? null;
  const pct = ocupacion?.carga_real_pct ?? ocupacion?.porcentaje ?? null;
  // La carga real y lo que la forma, de la ocupación de la base (0243): aquí no se cuenta.
  const grande = ocupacion?.carga_real ?? ocupacion?.pacientes ?? n;
  const enPiso = ocupacion?.camas_propias_ocupadas ?? ocupacion?.estancias_activas ?? 0;
  // Espera cama por lugar (0410): de la base; si no viniera, de las filas.
  const contadas = cuentaEspera(enEspera);
  const porLugar = {
    urgencias: ocupacion?.en_espera_cama ?? contadas.urgencias,
    recuperacion: ocupacion?.en_espera_recuperacion ?? contadas.recuperacion,
    otro: ocupacion?.en_espera_otro_lugar ?? contadas.otro,
  };
  const esperandoCama = porLugar.urgencias + porLugar.recuperacion + porLugar.otro;
  // «5 esperando cama» → «4 en urgencias · 1 en recuperación» cuando hay de más de un lugar.
  const leyendaEspera = desgloseEspera(porLugar)
    ? [
        { n: porLugar.urgencias, texto: "en urgencias" },
        { n: porLugar.recuperacion, texto: "en recuperación" },
        { n: porLugar.otro, texto: "en otro lugar" },
      ].filter((x) => x.n > 0)
    : [{ n: esperandoCama, texto: "esperando cama" }];
  // El resto de la carga está en cama ajena (prestada, de otro servicio o fuera del catálogo).
  const enAjena = Math.max(0, grande - enPiso - esperandoCama);
  const barra = [
    { n: enPiso, color: "var(--color-sistema-azul)", texto: "en piso" as const },
    { n: enAjena, color: "var(--color-sistema-morado)", texto: "en otro servicio" as const },
    { n: esperandoCama, color: "var(--color-sistema-naranja)", texto: "esperando cama" as const },
  ];
  const resumenOcupacion = resumenPiso({
    pacientes: grande,
    enPiso,
    camas,
    esperanCama: esperandoCama,
    enOtroServicio: enAjena,
    fuera: fuera.length,
    esperanMucho: esperanMucho.map((p) => p.espera_cama!),
    umbralEspera: piso.umbralEspera,
    ahora: hoy.generado_en,
  });
  const ocup = ocupacionCompacta({ carga: grande, camas, porcentaje: pct });
  const mostrarEntrega = entregaEstado && (!entregaEstado.noSeEntrego || verNoSeEntrego);
  const enlaceEntregasAnteriores = (
    <EnlaceTransicion
      href={RUTA_ENTREGAS_ANTERIORES}
      transicion="avanzar"
      data-entregas-anteriores=""
      className="inline-flex items-center gap-0.5 font-semibold text-acento"
    >
      Entregas anteriores
      <Icono nombre="chevron-derecha" tamano={12} grosor={2.4} />
    </EnlaceTransicion>
  );

  // «Pendientes más antiguos» (punto 31 del 2 dic): cuántos pasan del umbral del servicio y la
  // lista completa (/hoy/pendientes), junto a los pendientes por tipo. Sin pendientes, no se pinta.
  const masViejo = antiguos?.lista[0];
  const renglonAntiguos =
    antiguos === null ? (
      <div className={clases(BORDE, "px-3.5 py-2.5")} data-antiguos-falla="">
        <FallaLectura que="los pendientes más antiguos" />
      </div>
    ) : antiguos && masViejo ? (
      <EnlaceTransicion
        href={RUTA_PENDIENTES_ANTIGUOS}
        transicion="avanzar"
        data-renglon-antiguos=""
        className={clases(BORDE, "flex items-center gap-2.5 px-3 py-2.5 active:bg-relleno lg:py-2")}
      >
        <IconoRecuadro
          icono="reloj"
          color={antiguos.enAlerta ? "naranja" : "gris"}
          className="size-[22px]! rounded-[6px]! [&_svg]:size-3.5"
        />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-pie font-semibold text-texto">Pendientes más antiguos</span>
          <span
            data-conteo-alerta={antiguos.enAlerta}
            className={clases(
              "text-pie",
              antiguos.enAlerta ? "font-semibold text-naranja-texto" : "text-texto-secundario",
            )}
          >
            {textoEnAlerta(antiguos)}
          </span>
          <span className="text-pie text-texto-secundario">
            El más viejo, {haceCuanto(masViejo.nacio_en, antiguos.generadoEn)}
          </span>
        </span>
        <span className="shrink-0 text-pie font-semibold text-acento">Ver todos</span>
        <Icono nombre="chevron-derecha" tamano={14} grosor={2.4} className="shrink-0 text-acento" />
      </EnlaceTransicion>
    ) : null;

  // Cada pendiente con su tiempo (0401: por pedir o por recabar), para la línea y el rojo: solo un
  // tipo urgente que nadie ha pedido (la transfusión). Nunca por antigüedad (§5.3). Lo que espera
  // en el hilo de una valoración (la pelota la tiene otro) no cuenta como «por pedir» (0463).
  const pendientesConTiempo = pendientes.map((x) => ({
    ...x,
    pacientes: x.pacientes.map((y) => {
      const l = leyendas.get(y.pendiente_id);
      return {
        ...y,
        tiempo: pasoDe({ tipo: y.tipo, solicitud: l?.solicitud, hilo: l?.hilo }),
      };
    }),
  }));
  const urgentesSinPedir = new Map(
    pendientesConTiempo.map((x) => [x.grupo, x.pacientes.filter(esUrgenteSinPedir).length]),
  );
  const totalPendientes = pendientes
    .filter((x) => x.grupo !== "sin_actualizar_hoy")
    .reduce((s, x) => s + x.conteo, 0);
  const resumenPend = resumenPendientes(pendientesConTiempo, antiguos);
  // Sin el total (lo dicen la entrada y «Pendientes ahora»); sin pendientes, no sale.
  const bloquePendientes = totalPendientes ? (
    <Bloque
      clave="pendientes"
      id="pendientes-del-piso"
      titulo="Pendientes del piso"
      derecha="por tipo"
      rojo={resumenPend.rojo}
    >
      <div className={clases(TARJETA, "flex flex-col")}>
        <ul
          role="list"
          aria-label="Pendientes del piso por tipo"
          className="flex list-none flex-wrap gap-1.5 p-2"
        >
          {pendientes.map((x) => {
            const urgentes = urgentesSinPedir.get(x.grupo) ?? 0;
            return (
              <li key={x.grupo} data-grupo={x.grupo} className="min-w-0">
                <button
                  type="button"
                  onClick={() => setLista(`p:${x.grupo}`)}
                  aria-label={`${ETIQUETA_GRUPO[x.grupo]}: ${x.conteo}`}
                  className={clases(
                    "boton-resorte inline-flex min-h-8 max-w-full flex-wrap items-center gap-x-1 rounded-[8px] px-2 py-1 text-left text-pie font-semibold",
                    urgentes ? "bg-rojo-suave text-rojo-texto" : "bg-relleno text-texto-secundario",
                  )}
                >
                  <span>{ETIQUETA_GRUPO[x.grupo]}</span>
                  <b className="font-bold text-texto tabular-nums">{x.conteo}</b>
                  {marcasGrupo(x.nuevos, x.delJefe)}
                  {urgentes ? (
                    <span data-urgente="" className="font-semibold text-rojo-texto">
                      · {urgentes} sin pedir
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
        {renglonAntiguos}
      </div>
    </Bloque>
  ) : null;

  // «No se entregó» (solo el jefe y la guardia a la que le tocaba): pinta de rojo «Cómo va la
  // guardia» y se dice también adentro.
  const noSeEntrego = mostrarEntrega && entregaEstado.noSeEntrego ? entregaEstado : null;
  // La guardia pasada que no se ha entregado (0581, 0592): su letra y lo que ya lleva la de hoy.
  const letraPasada = pasada?.guardia ?? null;
  const resumenG = resumenGuardia({
    letra: pasada ? letraPasada : (g?.guardia?.nombre ?? null),
    ingresos: ingG.total,
    egresos: egG.total,
    cirugias: {
      total: totalDeCirugias(cxG),
      realizadas: cxG.realizadas,
      porOperar: cxG.por_operar,
    },
    noSeEntrego: noSeEntrego ? { guardia: noSeEntrego.laCierra } : null,
    sinEntregar: pasada?.nota === "sin_entregar" ? { guardia: letraPasada } : null,
    pase: pase?.guardiaCifras ?? null,
  });
  // La guardia que muestra el cuadro: la pasada (congelada) mientras se deba, o la que va.
  const cuadroDesde = pasada && anterior ? anterior.desde : hoy.guardia.desde;
  const cuadroHasta = pasada && anterior ? anterior.hasta : hoy.guardia.hasta;
  const letraCuadro = pasada ? letraPasada : (g?.guardia?.nombre ?? null);
  const avance = fraccionDeGuardia(cuadroDesde, cuadroHasta, hoy.generado_en);
  const ultimoEgreso = egG.lista.reduce<string | null>(
    (u, x) => (!u || Date.parse(x.egreso_en) > Date.parse(u) ? x.egreso_en : u),
    null,
  );
  const cifrasPase = pase?.guardiaCifras ?? null;
  const bloqueGuardia = (
    <section
      data-seccion="guardia"
      data-rojo={resumenG.rojo ? "si" : undefined}
      aria-labelledby="titulo-guardia"
      className={clases(TARJETA, "flex min-w-0 scroll-mt-4 flex-col overflow-hidden")}
    >
      <div id="cuerpo-guardia" className="flex flex-col">
        {pasada ? (
          <GuardiaSinEntregar
            nota={pasada.nota}
            guardia={letraPasada}
            enCurso={hoy.ingresos.total ? plural(hoy.ingresos.total, "ingreso", "ingresos") : null}
            // «Entregar guardia» solo si lo que ve es la que se debe (la que recibió ya entrega la suya).
            puedoCerrar={!!entregaAhora?.puedo_cerrar && !!entregaAhora?.debe?.es_la_mia}
            tarde={pasada.tarde}
            esJefe={rol === "jefe"}
            puedoDarPorEntregada={!!entregaAhora?.puedo_dar_por_entregada}
            pedida={prioritarios.entregaPedida?.nota ?? null}
            className="border-b border-separador"
          />
        ) : null}
        {noSeEntrego ? (
          <div
            data-guardia-no-entregada=""
            className="flex items-start gap-2.5 border-b border-separador bg-rojo-suave px-3.5 py-2.5"
          >
            <Icono
              nombre="atencion"
              tamano={16}
              grosor={2.2}
              className="mt-0.5 shrink-0 text-rojo-texto"
            />
            <span className="flex min-w-0 flex-col text-subencabezado lg:text-pie">
              <b className="font-semibold text-rojo-texto">{noSeEntrego.titulo}: no se entregó</b>
              <span className="text-texto-secundario">
                Le tocaba a la Guardia {noSeEntrego.laCierra}
              </span>
            </span>
          </div>
        ) : null}
        <div className="flex flex-col px-3.5 pt-3 pb-3">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <h2 id="titulo-guardia" className="text-encabezado font-bold text-texto">
              Cómo va la guardia{letraCuadro ? ` ${letraCuadro}` : ""}
            </h2>
            <span className="text-pie text-texto-secundario tabular-nums">
              {pasada && anterior
                ? `Guardia del ${textoDiaDeGuardia(anterior.fecha)} · congelada hasta que se entregue`
                : `${hora(cuadroDesde)} → ${hora(cuadroHasta)} · ahora ${hora(hoy.generado_en)}`}
            </span>
            <span className="ml-auto text-pie text-texto-secundario tabular-nums">
              {pasada ? "terminó" : `va al ${Math.round(avance * 100)} %`}
            </span>
          </div>
          <ReglaGuardia
            desde={cuadroDesde}
            hasta={cuadroHasta}
            instante={hoy.generado_en}
            congelada={Boolean(pasada)}
            sucesos={[
              ...ingG.lista.map((i) => ({
                en: i.ingreso_en,
                tipo: "ingreso" as const,
                nombre: i.nombre,
              })),
              ...egG.lista.map((x) => ({
                en: x.egreso_en,
                tipo: "egreso" as const,
                nombre: x.nombre,
              })),
            ]}
          />
          <div
            className={clases(
              "mt-2 grid grid-cols-2 gap-2",
              cifrasPase ? "@min-[560px]:grid-cols-4" : "@min-[560px]:grid-cols-3",
            )}
          >
            <CeldaGuardia
              icono="entrar"
              rotulo="Ingresos"
              data-ingresos-guardia={ingG.total}
              linea={
                <>
                  <CifraChica
                    n={ingG.con_pendientes}
                    texto="con pend."
                    alTocar={() => setLista("ingp")}
                  />
                  <CifraChica
                    n={ingG.sin_cama}
                    texto="sin cama"
                    alTocar={() => setLista("ingsc")}
                  />
                  {/* Los ingresos son de la guardia; cómo están, de este momento. */}
                  <span>ahora</span>
                </>
              }
            >
              <button
                type="button"
                onClick={() => setLista("ing")}
                aria-label={`Ingresos de la guardia: ${ingG.total}`}
                className={clases(TOCABLE, "self-start")}
              >
                <CifraGrande n={ingG.total} />
              </button>
            </CeldaGuardia>
            <CeldaGuardia
              icono="salir"
              rotulo="Egresos"
              data-egresos-de-guardia={egG.total}
              linea={
                <span>
                  {ultimoEgreso
                    ? `último ${hora(ultimoEgreso)}`
                    : pasada
                      ? "sin egresos"
                      : "sin egresos aún"}
                </span>
              }
            >
              <button
                type="button"
                onClick={() => setLista("egd")}
                aria-label={`Egresos de la guardia: ${egG.total}`}
                className={clases(TOCABLE, "self-start")}
              >
                <CifraGrande n={egG.total} />
              </button>
            </CeldaGuardia>
            <CeldaGuardia
              icono="tijeras"
              rotulo="Cirugías"
              data-cirugias-guardia={totalDeCirugias(cxG)}
              // Sin la cifra del pase (no es el jefe), a lo ancho en el teléfono: sin hueco.
              className={cifrasPase ? undefined : "col-span-2 @min-[560px]:col-span-1"}
              linea={
                <>
                  <CifraChica
                    n={cxG.por_operar}
                    texto="por operar"
                    alTocar={() => setLista("qxp")}
                  />
                  {cxG.suspendidas ? (
                    <CifraChica
                      n={cxG.suspendidas}
                      texto={cxG.suspendidas === 1 ? "suspendida" : "suspendidas"}
                      alTocar={() => setLista("qxs")}
                    />
                  ) : null}
                </>
              }
            >
              <button
                type="button"
                onClick={() => setLista(cxG.realizadas ? "qxr" : "qx")}
                aria-label={`Cirugías: ${cxG.realizadas} de ${totalDeCirugias(cxG)} realizadas`}
                className={clases(TOCABLE, "flex items-center gap-2 self-start")}
              >
                <Anillo
                  valor={cxG.realizadas}
                  total={totalDeCirugias(cxG)}
                  color="var(--color-sistema-indigo)"
                />
                <CifraGrande
                  n={
                    <>
                      {cxG.realizadas}
                      <span className="text-subencabezado font-semibold text-texto-secundario">
                        /{totalDeCirugias(cxG)}
                      </span>
                    </>
                  }
                />
              </button>
            </CeldaGuardia>
            {cifrasPase ? (
              <CeldaGuardia
                icono="estetoscopio"
                rotulo="Pase de hoy"
                data-pase-guardia=""
                linea={
                  <>
                    <span>
                      {cifrasPase.vistos >= cifrasPase.total
                        ? "pase completo"
                        : `faltan ${cifrasPase.total - cifrasPase.vistos}`}
                    </span>
                    {cifrasPase.agregados !== undefined ? (
                      <span>
                        {plural(cifrasPase.agregados, "pendiente nuevo", "pendientes nuevos")}
                      </span>
                    ) : null}
                  </>
                }
              >
                <EnlaceTransicion
                  href={RUTA_PASE_VISITA}
                  transicion="presentar"
                  aria-label={`Pase de hoy: ${cifrasPase.vistos} de ${cifrasPase.total} vistos`}
                  className={clases(TOCABLE, "flex items-center gap-2 self-start")}
                >
                  <Anillo
                    valor={cifrasPase.vistos}
                    total={cifrasPase.total}
                    color={
                      cifrasPase.total > 0 && cifrasPase.vistos >= cifrasPase.total
                        ? "var(--color-sistema-verde)"
                        : "var(--color-sistema-azul)"
                    }
                  />
                  <CifraGrande
                    n={
                      <>
                        {cifrasPase.vistos}
                        <span className="text-subencabezado font-semibold text-texto-secundario">
                          /{cifrasPase.total}
                        </span>
                      </>
                    }
                  />
                </EnlaceTransicion>
              </CeldaGuardia>
            ) : null}
          </div>
          {cifrasPase?.ayerSinVer?.length ? (
            <p data-pase-ayer="" className="mt-2 text-pie text-texto-secundario">
              No se vieron ayer en pase: {cifrasPase.ayerSinVer.slice(0, 12).join(", ")}
              {cifrasPase.ayerSinVer.length > 12
                ? ` y ${cifrasPase.ayerSinVer.length - 12} más`
                : ""}
            </p>
          ) : null}
          {/* Cómo quedó la entrega del relevo (antes, la celda de «El piso ahora») y las anteriores. */}
          <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-separador pt-2 text-pie">
            {mostrarEntrega ? (
              <span
                data-entrega-estado={
                  entregaEstado.cerrada
                    ? "cerrada"
                    : entregaEstado.noSeEntrego
                      ? "no-entregada"
                      : "pendiente"
                }
                className="inline-flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5"
              >
                <Icono
                  nombre={
                    entregaEstado.cerrada
                      ? "cheque"
                      : entregaEstado.noSeEntrego
                        ? "atencion"
                        : "portapapeles"
                  }
                  tamano={14}
                  grosor={2.4}
                  className={clases(
                    "shrink-0",
                    entregaEstado.cerrada
                      ? "text-verde-texto"
                      : entregaEstado.noSeEntrego
                        ? "text-naranja-texto"
                        : "text-acento",
                  )}
                />
                <b
                  className={clases(
                    "font-semibold",
                    entregaEstado.noSeEntrego ? "text-naranja-texto" : "text-texto",
                  )}
                >
                  {entregaEstado.cerrada
                    ? entregaEstado.titulo
                    : entregaEstado.noSeEntrego
                      ? `${entregaEstado.titulo}: no se entregó`
                      : `${entregaEstado.titulo}: pendiente`}
                </b>
                <span className="text-texto-secundario">
                  {entregaEstado.cerrada
                    ? entregaEstado.texto
                    : entregaEstado.noSeEntrego
                      ? `Le tocaba a la Guardia ${entregaEstado.laCierra}`
                      : `La cierra la Guardia ${entregaEstado.laCierra}${e?.limite ? ` · hasta las ${hora(e.limite)}` : ""}`}
                </span>
                {/* La anterior y su detalle, con el estado (como en la celda de antes). */}
                {enlaceEntregasAnteriores}
                {!entregaEstado.cerrada && !entregaEstado.noSeEntrego && entregaVisible ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-acento-suave px-2 py-0.5 font-semibold text-acento">
                    <Icono nombre="reloj" tamano={12} grosor={2.4} />
                    En ventana de entrega
                  </span>
                ) : null}
              </span>
            ) : (
              enlaceEntregasAnteriores
            )}
          </div>
        </div>
      </div>
    </section>
  );

  const diasCama =
    Math.round(
      hoy.salidas.altas_detenidas.reduce((s, a) => s + Number(a.dias_cama_perdidos ?? 0), 0) * 10,
    ) / 10;
  const detenidasViejas = hoy.salidas.altas_detenidas.filter(altaDetenidaEnRojo).length;
  const resumenSal = resumenSalidas({
    porEgresar: hoy.salidas.por_egresar.length,
    altasDetenidas: hoy.salidas.altas_detenidas,
    prealtas: hoy.salidas.prealtas.length,
  });
  const totalSalidas =
    hoy.salidas.por_egresar.length +
    hoy.salidas.altas_detenidas.length +
    hoy.salidas.prealtas.length;
  const bloqueSalidas = (
    <Bloque
      clave="salidas"
      titulo="Salidas"
      derecha="ahora"
      cuenta={totalSalidas || null}
      rojo={resumenSal.rojo}
      vacia={resumenSal.vacia}
    >
      <Lista aria-label="Salidas">
        <FilaSalida
          icono="salir"
          color="verde"
          titulo="Por egresar hoy"
          detalle={
            hoy.salidas.por_egresar.length
              ? camasEnLinea(hoy.salidas.por_egresar.map((x) => x.cama))
              : "Nadie"
          }
          n={hoy.salidas.por_egresar.length}
          alTocar={() => setLista("egr")}
        />
        <FilaSalida
          icono="reloj"
          color="turquesa"
          titulo="Prealtas"
          detalle={
            hoy.salidas.prealtas.length
              ? camasEnLinea(hoy.salidas.prealtas.map((x) => x.cama))
              : "Nadie"
          }
          n={hoy.salidas.prealtas.length}
          alTocar={() => setLista("pre")}
        />
        <FilaSalida
          icono="pausa"
          color="gris"
          titulo="Altas detenidas"
          detalle={
            [
              hoy.salidas.altas_detenidas.length
                ? camasEnLinea(hoy.salidas.altas_detenidas.map((x) => x.cama))
                : "Nadie",
              detenidasViejas
                ? `${detenidasViejas} ${detenidasViejas === 1 ? "lleva" : "llevan"} más de un día`
                : null,
              diasCama > 0 ? `${diasCama.toLocaleString("es-MX")} días-cama perdidos` : null,
            ]
              .filter(Boolean)
              .join(" · ") || undefined
          }
          rojo={detenidasViejas > 0}
          n={hoy.salidas.altas_detenidas.length}
          alTocar={() => setLista("det")}
        />
      </Lista>
    </Bloque>
  );

  // Tareas de cada cirugía de mañana (con lo marcado en la pantalla): las mismas para el
  // contador de cada tarjeta y para el rojo de su pestaña.
  const tareasDe = (m: (typeof hoy.preparar_manana)[number]) => {
    const aplican = TAREAS.filter((t) => typeof m.tareas[t] === "boolean");
    const hechas = aplican.filter((t) => piso.tarea(m.cirugia_id, t, Boolean(m.tareas[t]))).length;
    return { aplican, hechas };
  };
  const cirugiasManana = hoy.preparar_manana.map((m): CirugiaDeManana => {
    const { aplican, hechas } = tareasDe(m);
    return {
      aplican: aplican.length,
      hechas,
      ayunoIndicado: piso.tarea(m.cirugia_id, "ayuno", m.tareas.ayuno ?? true),
    };
  });
  // Hora de corte (18:00 de fábrica) de la lectura, no del reloj del aparato.
  const corteVencido = pasoElCorte(hoy.generado_en);
  // Las de mañana que se suspendieron o cancelaron: debajo de «Preparar para mañana», con su motivo.
  const suspendidasManana = programados.dias.find((d) => d.enDias === 1)?.suspendidas ?? [];
  const avisoManana = suspendidasManana.length ? (
    <div data-suspendidas-manana="" className="flex flex-col gap-1.5 px-3.5 py-2.5 lg:px-3 lg:py-2">
      {suspendidasManana.map((x) => (
        <RenglonSuspendida
          key={x.suspensionId}
          s={x}
          cama={camaCorta(x.cama, x.estanciaId)}
          hoy={hoyFecha}
          alAbrir={() => abrirFicha(x.estanciaId)}
        />
      ))}
    </div>
  ) : null;
  const preparacionManana =
    hoy.preparar_manana.length === 0 ? (
      <p className="flex items-center gap-2.5 px-3.5 py-2.5 text-subencabezado text-texto-secundario lg:text-pie">
        <Icono nombre="calendario" tamano={16} grosor={2.2} className="text-texto-terciario" />
        Nadie se opera mañana.
      </p>
    ) : (
      hoy.preparar_manana.map((m, i) => {
        const p = porId.get(m.estancia_id);
        const { aplican, hechas } = tareasDe(m);
        const enRojo = mananaEnRojo(cirugiasManana[i], corteVencido);
        return (
          <article
            key={m.cirugia_id}
            data-manana={m.estancia_id}
            className={clases(
              TARJETA,
              "flex flex-col gap-1.5 px-3.5 pt-3 pb-2 lg:gap-1.5 lg:px-3 lg:py-2",
            )}
          >
            <header className="flex items-start gap-3 lg:items-center lg:gap-2.5">
              <CajaCama
                cama={m.cama}
                ajena={p ? camaAjena(p) : false}
                fuera={!!p?.fuera}
                tamano="chico"
              />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="flex min-w-0 flex-wrap items-center gap-x-2">
                  <button
                    type="button"
                    onClick={() =>
                      abrirFicha(m.estancia_id, undefined, {
                        titulo: "Preparar para mañana",
                        ids: hoy.preparar_manana.map((x) => x.estancia_id),
                      })
                    }
                    className="text-left text-encabezado font-semibold text-texto hover:underline lg:text-subencabezado"
                  >
                    {m.nombre}
                  </button>
                  {p ? (
                    <AlertasEnLinea
                      alergias={p.paciente.alergias}
                      anticoagulante={false}
                      anticoagulanteDetalle={null}
                    />
                  ) : null}
                </span>
                <span className="text-pie text-texto-secundario">
                  {m.procedimiento
                    ? formatoProcedimiento({ cie9: m.procedimiento_cie9, texto: m.procedimiento })
                    : "Procedimiento por definir"}{" "}
                  · {fechaCorta(m.fecha_cirugia)}
                </span>
              </div>
              <span
                data-incompleta={enRojo ? "" : undefined}
                className={clases(
                  "mt-0.5 rounded-full px-2 py-0.5 text-pie font-semibold tabular-nums",
                  enRojo ? "bg-rojo text-sobre-rojo" : "bg-relleno text-texto-secundario",
                )}
              >
                {hechas}/{aplican.length}
              </span>
            </header>
            {m.anticoagulante ? (
              <AlertaClinica
                tipo="anticoagulante"
                forma="franja"
                detalle={`Toma ${m.anticoagulante_detalle ?? "anticoagulante"}`}
                nota="suspender antes de la cirugía"
              />
            ) : null}
            {/* El texto completo de las valoraciones con recomendaciones (entrega 1). */}
            <Recomendaciones recomendaciones={p ? recomendacionesDeFila(p) : []} compacta />
            <div className="flex flex-col lg:flex-row lg:flex-wrap lg:gap-1.5">
              {aplican.map((t) => (
                <TareaCasilla
                  key={t}
                  marcada={piso.tarea(m.cirugia_id, t, Boolean(m.tareas[t]))}
                  alCambiar={(v) =>
                    piso.marcarTarea(
                      m.cirugia_id,
                      t,
                      v,
                      p?.pendientes.find((x) => {
                        const de = x.datos.preparacion as { cirugia_id?: string; tarea?: string };
                        return de?.cirugia_id === m.cirugia_id && de.tarea === t;
                      })?.id,
                    )
                  }
                  etiqueta={
                    t === "suspender_anticoagulante"
                      ? `Suspender ${m.anticoagulante_detalle ?? "anticoagulante"}`
                      : ETIQUETA_TAREA_PREPARACION[t]
                  }
                  nota={
                    t === "preparar_quirofano" && p && p.paciente.alergias.length > 0
                      ? `Alergia: ${p.paciente.alergias.join(", ")}`
                      : undefined
                  }
                />
              ))}
            </div>
          </article>
        );
      })
    );

  const contenidoManana = avisoManana ? (
    <>
      {preparacionManana}
      {avisoManana}
    </>
  ) : (
    preparacionManana
  );

  const contenidoProgramados = programados.dias.length ? (
    <div className={clases(TARJETA, "flex flex-col py-0.5")}>
      {programados.dias.map((d) => (
        <div
          key={d.fecha}
          data-dia={d.fecha}
          className="grid grid-cols-[74px_minmax(0,1fr)] gap-x-2 border-separador px-3.5 py-2.5 not-first:border-t lg:grid-cols-[58px_minmax(0,1fr)] lg:px-3 lg:py-1.5"
        >
          <div className="text-subencabezado leading-tight font-bold text-texto lg:text-pie">
            {d.etiqueta}
            <span className="block text-pie font-medium text-texto-secundario lg:text-[11.5px]">
              {d.sub}
            </span>
          </div>
          <div className="flex min-w-0 flex-col gap-1 lg:gap-0.5">
            {cuentaDelDia(d) ? (
              <p
                data-dia-cuenta=""
                className="text-pie font-semibold text-texto-secundario lg:text-[11.5px]"
              >
                {cuentaDelDia(d)}
              </p>
            ) : null}
            {d.pacientes.length === 0 ? null : d.remiteAManana ? (
              <button
                type="button"
                onClick={() => {
                  irAQuirofano("manana");
                }}
                className="text-left text-subencabezado text-texto-secundario lg:text-pie"
              >
                {d.pacientes.length} · en «Preparar para mañana»
                {(() => {
                  const vencidos = d.pacientes.filter((p) => programadoEnRojo(d.enDias, p)).length;
                  return vencidos ? (
                    <span data-labs-vencidos="" className="font-semibold text-rojo-texto">
                      {" "}
                      · {vencidos} con laboratorios vencidos
                    </span>
                  ) : null;
                })()}
              </button>
            ) : (
              d.pacientes.map((p) => (
                <button
                  key={p.estanciaId}
                  type="button"
                  onClick={() =>
                    abrirFicha(p.estanciaId, undefined, {
                      titulo: `Programados · ${d.etiqueta}`,
                      ids: d.pacientes.map((x) => x.estanciaId),
                    })
                  }
                  className="text-left text-subencabezado text-texto lg:text-pie"
                >
                  <b className="mr-1.5 font-bold tabular-nums">{camaCorta(p.cama, p.estanciaId)}</b>
                  {p.nombre}
                  {p.procedimiento ? (
                    <span className="text-texto-secundario"> · {p.procedimiento}</span>
                  ) : null}
                  {programadoEnRojo(d.enDias, p) ? (
                    <span data-labs-vencidos="" className="font-semibold text-rojo-texto">
                      {" "}
                      · laboratorios vencidos
                    </span>
                  ) : null}
                  {p.conRecomendaciones ? (
                    <span className="text-verde-texto"> · con recomendaciones</span>
                  ) : null}
                </button>
              ))
            )}
            {/* Las de ese día que se suspendieron o cancelaron: no se van sin rastro (0940). */}
            {(d.suspendidas ?? []).map((x) => (
              <RenglonSuspendida
                key={x.suspensionId}
                s={x}
                cama={camaCorta(x.cama, x.estanciaId)}
                hoy={hoyFecha}
                alAbrir={() => abrirFicha(x.estanciaId)}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  ) : (
    <p className="flex items-center gap-2.5 px-3.5 py-2.5 text-subencabezado text-texto-secundario lg:text-pie">
      <Icono nombre="calendario" tamano={16} grosor={2.2} className="text-texto-terciario" />
      Nadie tiene fecha quirúrgica.
    </p>
  );

  // Quirófano en pestañas (Mañana · Programados · Listos · Les falta): cada pestaña con su cuenta
  // y su punto rojo si adentro hay algo urgente; al entrar se abre la primera que lo tiene.
  const resumenesQx = {
    manana: resumenManana(cirugiasManana, corteVencido),
    programados: resumenProgramados(programados.dias),
    listos: resumenListosQx,
    "les-falta": resumenLesFaltaQx,
  } satisfies Record<PestanaQuirofano, ResumenSeccion>;
  const pestanas: Pestana[] = [
    { clave: "manana", etiqueta: "Mañana", n: hoy.preparar_manana.length },
    { clave: "programados", etiqueta: "Programados", n: programados.total },
    { clave: "listos", etiqueta: "Listos", n: listos.length },
    { clave: "les-falta", etiqueta: "Les falta", n: lesFalta.length },
  ].map((x) => ({
    clave: x.clave as PestanaQuirofano,
    etiqueta: x.etiqueta,
    cuenta: String(x.n),
    rojo: resumenesQx[x.clave as PestanaQuirofano].rojo,
  }));
  const pestanaElegida =
    pestana ??
    pestanaInicial(
      PESTANAS_QUIROFANO.map((c) => ({
        clave: c,
        rojo: resumenesQx[c].rojo,
        vacia: resumenesQx[c].vacia,
      })),
    );
  const contenidoPestana: Record<PestanaQuirofano, ReactNode> = {
    manana: contenidoManana,
    programados: contenidoProgramados,
    listos: contenidoListos,
    "les-falta": contenidoLesFalta,
  };
  const bloqueQuirofano = (
    <Bloque
      clave="quirofano"
      sinSeccion
      id="quirofano"
      titulo="Quirófano"
      rojo={pestanas.some((p) => p.rojo)}
      derecha={
        <button
          type="button"
          onClick={() => setLista("qxh")}
          aria-label={`Cirugías de hoy: ${hoy.cirugias_hoy.realizadas} de ${totalDeCirugias(hoy.cirugias_hoy)} realizadas`}
          className={clases(TOCABLE, "text-pie font-semibold text-texto tabular-nums")}
        >
          {hoy.cirugias_hoy.realizadas}/{totalDeCirugias(hoy.cirugias_hoy)}{" "}
          <span className="font-normal text-texto-secundario">hoy</span>
        </button>
      }
    >
      <div className={clases(TARJETA, "flex flex-col overflow-hidden")}>
        <div className="p-2 pb-1">
          <PestanasQuirofano pestanas={pestanas} elegida={pestanaElegida} alElegir={setPestana} />
        </div>
        {PESTANAS_QUIROFANO.map((c) => (
          <div
            key={c}
            role="tabpanel"
            id={`cuerpo-${c}`}
            data-seccion={c}
            data-rojo={resumenesQx[c].rojo ? "si" : undefined}
            data-vacia={resumenesQx[c].vacia ? "si" : undefined}
            aria-labelledby={`pestana-${c}`}
            hidden={c !== pestanaElegida}
            className="flex flex-col [&>*]:rounded-none [&>*+*]:border-t [&>*+*]:border-separador"
          >
            {/* La línea de resumen de la pestaña (la de las secciones plegadas, sin perderla):
                lo rojo primero y, del médico de base, cuántos son suyos. */}
            {resumenesQx[c].vacia ? null : (
              <LineaResumen
                resumen={resumenesQx[c]}
                tusPacientes={c === "listos" ? miosListos : c === "les-falta" ? miosLesFalta : 0}
              />
            )}
            {contenidoPestana[c]}
          </div>
        ))}
      </div>
    </Bloque>
  );

  // ── Cifras clave (mosaicos) ──────────────────────────────────────────────────
  const deAlta = hoy.salidas.por_egresar.length + hoy.salidas.altas_detenidas.length;
  const mosaicos = (
    <div className="grid grid-cols-2 gap-2 @min-[560px]:grid-cols-3 @min-[960px]:grid-cols-2 @min-[1180px]:grid-cols-3">
      <Mosaico
        data-seccion="piso"
        id="cuerpo-piso"
        data-rojo={resumenOcupacion.rojo ? "si" : undefined}
        icono="cama"
        rotulo="Ocupación ahora"
        alerta={Boolean(ocupacion?.sobreocupacion)}
        valor={
          <EnlaceTransicion
            href="/censo"
            transicion="pestana"
            aria-label={`Ocupación: ${ocup.porcentaje !== null ? `${ocup.porcentaje} %, ` : ""}${grande} ${camas ? `de ${camas} camas` : "pacientes"}. Abrir el censo`}
            className={clases(TOCABLE, "self-start")}
          >
            <CifraGrande
              n={ocup.porcentaje !== null ? `${ocup.porcentaje} %` : grande}
              unidad={ocup.porcentaje !== null ? `· ${ocup.detalle}` : ocup.detalle}
              alerta={Boolean(ocupacion?.sobreocupacion)}
            />
          </EnlaceTransicion>
        }
        extra={
          <>
            <div
              role="img"
              aria-label={barra.map((b) => `${b.n} ${b.texto}`).join(", ")}
              className="mt-1 flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-relleno"
            >
              {barra
                .filter((b) => b.n > 0)
                .map((b) => (
                  <i
                    key={b.texto}
                    className="block rounded-[2px]"
                    style={{ flex: b.n, background: b.color }}
                  />
                ))}
              {camas && camas > grande ? (
                <i className="block" style={{ flex: camas - grande }} />
              ) : null}
            </div>
            {ocupacion?.sobreocupacion ? (
              <span
                data-aviso="sobreocupacion"
                className="self-start rounded-full bg-naranja-suave px-2 py-0.5 text-[12px] font-semibold text-naranja-texto tabular-nums"
              >
                Sobreocupación +{Math.round(ocupacion.sobreocupacion)} %
              </span>
            ) : null}
          </>
        }
        linea={
          <span className="flex flex-wrap gap-x-2">
            <span className="whitespace-nowrap">
              <b className="font-bold text-texto tabular-nums">{enPiso}</b> en piso
            </span>
            {enAjena ? (
              <CifraChica n={enAjena} texto="otro serv." alTocar={() => setLista("otr")} />
            ) : null}
            {leyendaEspera
              .filter((x) => x.n > 0)
              .map((x) => (
                <CifraChica
                  key={x.texto}
                  n={x.n}
                  texto={x.texto === "esperando cama" ? "esperan cama" : x.texto}
                  rojo={esperanMucho.length > 0}
                  alTocar={() => setLista("esp")}
                />
              ))}
            {fuera.length ? (
              <CifraChica n={fuera.length} texto="fuera" alTocar={() => setLista("fue")} />
            ) : null}
          </span>
        }
      />
      {anterior ? (
        <Mosaico
          data-ingresos-nuevos={anterior.ingresos.total}
          icono="persona-mas"
          rotulo={letraNuevos ? `Entregó la Guardia ${letraNuevos}` : "Ingresos nuevos"}
          valor={
            <button
              type="button"
              onClick={() => setLista("ingn")}
              aria-label={`Ingresos nuevos de la guardia del ${textoDiaDeGuardia(anterior.fecha)}: ${anterior.ingresos.total}`}
              className={clases(TOCABLE, "self-start")}
            >
              <CifraGrande
                n={anterior.ingresos.total}
                unidad={anterior.ingresos.total === 1 ? "ingreso" : "ingresos"}
              />
            </button>
          }
          linea={
            <span className="flex flex-wrap gap-x-2">
              <CifraChica
                n={anterior.ingresos.con_pendientes}
                texto="con pendientes"
                alTocar={() => setLista("ingnp")}
              />
              <CifraChica
                n={anterior.ingresos.sin_cama}
                texto="esperan cama"
                alTocar={() => setLista("ingnsc")}
              />
              <span>ahora</span>
              <span>guardia del {textoDiaDeGuardia(anterior.fecha)}</span>
            </span>
          }
        />
      ) : null}
      <Mosaico
        data-ingresos-hoy={hoy.ingresos.total}
        icono="entrar"
        rotulo="Ingresos de hoy"
        valor={
          <button
            type="button"
            onClick={() => setLista("ingh")}
            aria-label={`Ingresos de hoy: ${hoy.ingresos.total}`}
            className={clases(TOCABLE, "self-start")}
          >
            <CifraGrande n={hoy.ingresos.total} unidad={`desde las ${hora(hoy.guardia.desde)}`} />
          </button>
        }
        linea={
          <span className="flex flex-wrap gap-x-2">
            <CifraChica
              n={hoy.ingresos.con_pendientes}
              texto="con pendientes"
              alTocar={() => setLista("inghp")}
            />
            <CifraChica
              n={hoy.ingresos.sin_cama}
              texto="esperan cama"
              alTocar={() => setLista("inghsc")}
            />
            <span>ahora</span>
          </span>
        }
      />
      <Mosaico
        data-programados={programados.total}
        icono="tijeras"
        rotulo="Programados"
        valor={
          <button
            type="button"
            onClick={() => irAQuirofano("programados")}
            aria-label={`Programados con fecha: ${programados.total}`}
            className={clases(TOCABLE, "self-start")}
          >
            <CifraGrande n={programados.total} unidad="con fecha" />
          </button>
        }
        linea={
          <span className="flex flex-wrap gap-x-2">
            <CifraChica
              n={hoy.preparar_manana.length}
              texto="mañana"
              alTocar={() => irAQuirofano("manana")}
            />
            {sinAyuno.length ? (
              <CifraChica
                n={sinAyuno.length}
                texto="sin ayuno"
                rojo
                alTocar={() => irAQuirofano("manana")}
              />
            ) : null}
            <CifraChica n={listos.length} texto="listos" alTocar={() => irAQuirofano("listos")} />
          </span>
        }
      />
      <Mosaico
        data-salidas={deAlta}
        icono="salir"
        rotulo="Salidas ahora"
        valor={
          <button
            type="button"
            onClick={() => setLista("alt")}
            aria-label={`De alta: ${deAlta}`}
            className={clases(TOCABLE, "self-start")}
          >
            <CifraGrande n={deAlta} unidad="de alta" />
          </button>
        }
        linea={
          <span className="flex flex-wrap gap-x-2">
            <CifraChica
              n={hoy.salidas.altas_detenidas.length}
              texto="no se han ido"
              rojo={detenidasViejas > 0}
              alTocar={() => setLista("det")}
            />
            <CifraChica
              n={hoy.salidas.prealtas.length}
              texto={hoy.salidas.prealtas.length === 1 ? "prealta" : "prealtas"}
              alTocar={() => setLista("pre")}
            />
          </span>
        }
      />
      <Mosaico
        data-pendientes={totalPendientes}
        icono="bandeja"
        rotulo="Pendientes ahora"
        valor={
          <button
            type="button"
            // Sin pendientes no hay lista a la que llevar.
            disabled={!totalPendientes}
            onClick={() =>
              document
                .getElementById("pendientes-del-piso")
                ?.scrollIntoView({ behavior: "smooth", block: "start" })
            }
            aria-label={`Pendientes abiertos: ${totalPendientes}`}
            className={clases(TOCABLE, "self-start")}
          >
            <CifraGrande n={totalPendientes} unidad="abiertos" />
          </button>
        }
        linea={
          nuevosTotal || delJefeTotal ? (
            <span className="flex flex-wrap gap-x-2">
              {nuevosTotal ? (
                <CifraChica
                  n={nuevosTotal}
                  texto={nuevosTotal === 1 ? "nuevo" : "nuevos"}
                  alTocar={() => setLista("nuevos")}
                />
              ) : null}
              {delJefeTotal ? (
                <CifraChica n={delJefeTotal} texto="del jefe" alTocar={() => setLista("nuevos")} />
              ) : null}
            </span>
          ) : (
            "ninguno nuevo"
          )
        }
      />
    </div>
  );

  // La guardia de hoy, una letra: al tocarla, quién la cubre (y quién falta).
  const panelGuardia = verGuardia ? (
    <div
      id="panel-guardia-hoy"
      data-guardia-hoy={g?.guardia?.nombre ?? ""}
      className={clases(
        TARJETA,
        "flex flex-col gap-1.5 px-3.5 py-2.5 text-subencabezado lg:text-pie",
      )}
    >
      <span className="flex flex-wrap items-baseline gap-x-2">
        <b className="font-semibold text-texto">
          {g?.guardia ? `Guardia ${g.guardia.nombre} · hoy` : "Guardia de hoy"}
        </b>
        <span className="text-pie text-texto-secundario tabular-nums">
          de {hora(hoy.guardia.desde)} a {hora(hoy.guardia.hasta)}
        </span>
      </span>
      {g?.guardia ? (
        g.cubren.length || g.faltan?.length ? (
          <span className="flex flex-wrap items-baseline gap-1.5">
            {/* Si todos los de la guardia faltan, se dice que nadie la cubre (no solo quién falta). */}
            {g.cubren.length ? null : <span className="text-texto-secundario">Nadie la cubre</span>}
            {g.cubren.map((c) => (
              <span
                key={`${c.nombre}-${c.grado ?? ""}`}
                data-cubre=""
                className="rounded-[8px] bg-relleno px-2 py-0.5 text-pie text-texto"
              >
                {c.grado ? `${c.nombre} (${c.grado})` : c.nombre}
              </span>
            ))}
            {(g.faltan ?? []).map((f) => (
              <span
                key={f.id}
                className="rounded-[8px] bg-naranja-suave px-2 py-0.5 text-pie text-naranja-texto"
              >
                {f.nombre}
                {f.grado ? ` (${f.grado})` : ""} · falta
              </span>
            ))}
          </span>
        ) : (
          <span className="text-texto-secundario">Nadie la cubre</span>
        )
      ) : (
        <span className="text-texto-secundario">Sin rol de guardias</span>
      )}
    </div>
  ) : null;

  // Propuesta A · Tablero: arriba «Cómo va la guardia» y las cifras clave; abajo, tres columnas
  // (atención · quirófano · salidas y pendientes). El acomodo lo decide el ancho del CONTENIDO
  // (container queries), no el de la ventana: en el iPad cambia con la barra lateral abierta o
  // plegada y con la ficha abierta a la derecha.
  return (
    <>
      <div className="flex flex-1 flex-col max-lg:pr-0!">
        <Pantalla
          titulo="Resumen de piso"
          ancho="amplio"
          compactoEscritorio
          aLaDerecha={<BuscadorPaciente pacientes={censo.pacientes} alElegir={abrirFicha} />}
          izquierda={<AvisoDatosPrueba className="lg:hidden" />}
          acciones={
            <>
              {miAcceso ? <EnlaceMiAcceso /> : null}
              {pase?.acceso}
              {entregaVisible ? (
                <EnlaceTransicion
                  data-acceso-entrega=""
                  href="/hoy/entrega"
                  transicion="presentar"
                  className="vidrio vidrio-barra boton-resorte texto-sobre-vidrio relative inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 max-[359px]:px-2.5 text-subencabezado font-semibold text-acento after:absolute after:-inset-1 after:content-['']"
                >
                  <Icono
                    nombre="documento"
                    tamano={16}
                    grosor={2.2}
                    className="max-[359px]:hidden"
                  />
                  {/* Solo la guardia que entrega la cierra (0187); los demás la abren en lectura. */}
                  {guardiaHoy?.entrega?.puedo_cerrar ? (
                    <span className="whitespace-nowrap">
                      Entregar<span className="max-sm:hidden"> guardia</span>
                    </span>
                  ) : (
                    <span className="whitespace-nowrap">
                      Entrega<span className="max-sm:hidden"> de guardia</span>
                    </span>
                  )}
                </EnlaceTransicion>
              ) : null}
            </>
          }
          subtitulo={
            <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
              <span>
                {/* En escritorio el servicio ya está arriba de la barra lateral. */}
                <span className="block text-pie font-semibold lg:hidden">{servicio}</span>
                {fechaLarga(hoy.generado_en)} · {plural(n, "paciente", "pacientes")}
              </span>
              <ChipGuardia
                letra={g?.guardia?.nombre ?? null}
                abierto={verGuardia}
                alTocar={() => setVerGuardia((v) => !v)}
                idPanel="panel-guardia-hoy"
              />
            </span>
          }
        >
          <div data-tablero="" className="@container flex flex-col gap-3 pb-8">
            <AvisoSesionVencida esJefe={esJefe} />
            {panelGuardia}
            {/* La entrada a «Pendientes», antes que todo lo demás; trae al prioritario del jefe con su
                «Hecho» o «Voy yo» (docs/especificacion/entrada-de-piso.md). */}
            <EntradaPendientes
              entrada={entrada}
              lectura={prioritarios}
              ahora={hoy.generado_en}
              alAbrirFicha={(id) => abrirFicha(id)}
              soloLectura={rol === "jefe"}
            />
            {pase?.continuar}
            <SinToquesDePaso datos={hoy} renglon={RENGLONES_DEL_TABLERO}>
              {/* Lo que el jefe o un médico de base le asignó a quien mira (0595): sin abrir nada. */}
              <FranjaAsignados alAbrir={abrirFicha} />
              {/* Al residente que nada tiene por hacer ya se lo dijo la entrada. */}
              {ahora.escalon === "prioritario" ||
              (rol === "residente" && ahora.escalon === "al_corriente") ? null : (
                <TarjetaAhoraVista
                  t={ahora}
                  // Un solo botón relleno por pantalla: el del residente es «Ir a Pendientes».
                  suave={rol === "jefe" || (entrada.enGrande && entrada.pacientes > 0)}
                  alAbrirFicha={abrirFicha}
                  alAbrirLista={setLista}
                />
              )}
              {/* Arriba: cómo va la guardia (al principio, para ver avanzar el día) y las cifras. */}
              <div className="flex flex-col gap-3 @min-[960px]:grid @min-[960px]:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] @min-[960px]:items-stretch">
                {bloqueGuardia}
                {mosaicos}
              </div>
              <div className="grid grid-cols-1 items-start gap-3 @min-[640px]:grid-cols-2 @min-[960px]:grid-cols-3">
                <div className="flex min-w-0 flex-col gap-3">{bloqueAtencion}</div>
                <div className="flex min-w-0 flex-col gap-3">{bloqueQuirofano}</div>
                <div className="flex min-w-0 flex-col gap-3">
                  {bloqueSalidas}
                  {bloquePendientes}
                </div>
              </div>
            </SinToquesDePaso>
          </div>
        </Pantalla>
      </div>

      <Modal
        abierto={def !== null}
        alCerrar={() => setLista(null)}
        titulo={
          def ? (
            <span className="flex items-center gap-3">
              <IconoRecuadro
                icono={def.icono}
                color={def.color}
                className="size-10! rounded-[11px]! [&_svg]:size-[22px]"
              />
              {def.titulo}
            </span>
          ) : (
            ""
          )
        }
        descripcion={
          def
            ? `${cuentaLista(def.filas, Boolean(lista?.startsWith("p:")) || lista === "nuevos" || lista === "atorado")} · toca un nombre para abrir su ficha`
            : undefined
        }
      >
        {def ? (
          <SinToquesDePaso datos={censo}>
            <ListaModal def={def} porId={porId} alAbrir={abrirFicha} />
          </SinToquesDePaso>
        ) : null}
      </Modal>

      <TarjetaPaciente
        p={elegido}
        lista={listaTarjeta}
        alElegir={setActiva}
        alCerrar={() => setActiva(null)}
        volverEtiqueta="Resumen"
      />
    </>
  );
}

/** Lo que se toca en el tablero: cada renglón es de un paciente; en Quirófano, cada tarjeta o cada nombre. */
const RENGLONES_DEL_TABLERO = "li, article, [data-dia] button, [data-suspendida]";
const BORDE = "shadow-[inset_0_0.5px_0_var(--color-separador)]";

/** «Regresó» y «Liberar cama» de un toque (con aviso y «Deshacer»), como en la lista de fuera. */
function AccionesFuera({ p }: { p: PacienteDelCenso }) {
  const { regresar, ocupado } = useRegresar();
  const liberarCama = useLiberarCama();
  return (
    <>
      <button
        type="button"
        disabled={ocupado}
        aria-label={`Regresó: ${p.paciente.nombre}`}
        onClick={() =>
          regresar({
            estanciaId: p.estancia_id,
            nombre: p.paciente.nombre,
            cama: p.cama,
            camaLiberada: fueraSinCama(p) ? (p.fuera?.cama_liberada ?? null) : null,
          })
        }
        className="boton-resorte inline-flex h-9 items-center gap-1.5 rounded-full bg-acento-suave px-3.5 text-subencabezado font-semibold text-acento disabled:opacity-50 lg:h-7 lg:text-pie"
      >
        <Icono nombre="entrar" tamano={15} grosor={2.2} />
        Regresó
      </button>
      {p.cama && !p.fuera?.cama_liberada_en ? (
        <button
          type="button"
          disabled={liberarCama.ocupado}
          aria-label={`Liberar su cama: ${p.paciente.nombre}`}
          onClick={() =>
            liberarCama.liberar(
              { estanciaId: p.estancia_id, nombre: p.paciente.nombre, cama: p.cama! },
              () => {},
            )
          }
          className="boton-resorte inline-flex h-9 items-center rounded-full px-2.5 text-subencabezado font-semibold text-acento disabled:opacity-50 lg:h-7 lg:text-pie"
        >
          Liberar cama
        </button>
      ) : null}
      {liberarCama.tarjeta}
    </>
  );
}

/**
 * Casilla de «Preparar para mañana»: renglón de un toque en el teléfono, píldora en escritorio
 * (maqueta v2). Una sola casilla en el documento.
 */
function TareaCasilla({
  marcada,
  alCambiar,
  etiqueta,
  nota,
}: {
  marcada: boolean;
  alCambiar: (v: boolean) => void;
  etiqueta: string;
  nota?: string;
}) {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className={clases(
        "flex min-h-11 cursor-pointer items-center gap-2.5 text-cuerpo select-none lg:min-h-7 lg:gap-1.5 lg:rounded-full lg:bg-relleno lg:py-0.5 lg:pr-2.5 lg:pl-1 lg:text-pie lg:font-medium",
        marcada ? "text-texto-secundario" : "text-texto",
      )}
    >
      <span className="relative flex size-[22px] shrink-0 items-center justify-center lg:size-[18px]">
        <input
          id={id}
          type="checkbox"
          checked={marcada}
          onChange={(ev) => alCambiar(ev.currentTarget.checked)}
          className="peer size-full cursor-[inherit] appearance-none rounded-full border-[1.6px] border-texto-terciario bg-transparent checked:border-transparent focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-foco"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 scale-80 rounded-full bg-[var(--color-sistema-verde)] opacity-0 transition-[opacity,scale] duration-(--duracion-casilla) ease-(--ease-casilla) peer-checked:scale-100 peer-checked:opacity-100"
        />
        <Icono
          nombre="cheque"
          tamano={13}
          grosor={3}
          className="pointer-events-none absolute text-white opacity-0 peer-checked:opacity-100"
        />
      </span>
      <span>
        {etiqueta}
        {nota ? (
          <span className="block text-pie text-naranja-texto lg:ml-1 lg:inline">{nota}</span>
        ) : null}
      </span>
    </label>
  );
}

const ESTADO_CX: Record<string, string> = {
  programada: "por operar",
  realizada: "realizada",
  suspendida: "suspendida",
  en_quirofano: "en quirófano",
};

/** "2 nuevos · 1 del jefe" bajo el tipo de pendiente (discreto; nada si no hay). */
function marcasGrupo(nuevos: number, delJefe: number) {
  if (!nuevos && !delJefe) return undefined;
  return (
    <span className="block text-[11.5px] font-semibold">
      {nuevos ? (
        <span className="font-semibold text-acento">
          {nuevos} {nuevos === 1 ? "nuevo" : "nuevos"}
        </span>
      ) : null}
      {nuevos && delJefe ? " · " : null}
      {delJefe ? <span>{delJefe} del jefe</span> : null}
    </span>
  );
}

function FilaSalida({
  icono,
  color,
  titulo,
  detalle,
  n,
  alTocar,
  rojo = false,
}: {
  icono: NombreIcono;
  color: ColorSistema;
  titulo: string;
  detalle?: string;
  n: number;
  alTocar: () => void;
  /** Algo de esta fila pinta de rojo «Salidas» (alta detenida de más de un día). */
  rojo?: boolean;
}) {
  return (
    <FilaLista
      icono={icono}
      colorIcono={color}
      titulo={titulo}
      detalle={detalle}
      className={n === 0 ? "opacity-45" : undefined}
      valor={
        <span
          data-rojo={rojo ? "" : undefined}
          className={clases("text-titulo-3 font-bold", rojo ? "text-rojo-texto" : "text-texto")}
        >
          {n}
        </span>
      }
      onClick={n > 0 ? alTocar : undefined}
      etiqueta={`${titulo}: ${n}`}
    />
  );
}

/** El pendiente del censo, con su solicitud vigente (0401) y su hilo (0462), si los tiene. */
function delCenso(p: PacienteDelCenso | undefined, pendienteId: string) {
  return p?.pendientes.find((x) => x.id === pendienteId);
}

/** «Sin actualizar hoy»: el chip y la frase completa (en manejo conjunto, el porqué lo trae el censo). */
function estadoSinActualizar(texto: string | null, p: PacienteDelCenso | undefined) {
  const { enEvolucion, frase } = motivoDelRenglon(texto);
  if (enEvolucion) return { estado: "en_evolucion" as const, frase };
  return {
    estado: p?.estadoEfectivo ?? null,
    frase: p?.manejo_conjunto ? motivoPorActualizar(p) : frase,
  };
}

/** Qué hace el toque de un renglón de pendiente, según su tiempo: lo mismo para los tres roles. */
function accionDeRenglon(
  tipo: TipoPendiente,
  x: PacienteDelCenso["pendientes"][number] | undefined,
): "Elegir" | "Imprimir solicitud" | "Cerrar" | "Contestar" | "Resolver" {
  // El material se elige en su panel, para todos.
  if (abreMaterial({ tipo, solicitud: x?.solicitud })) return "Elegir";
  const t = pasoDe({ tipo, solicitud: x?.solicitud, hilo: x?.hilo });
  if (t === "pedir") return "Imprimir solicitud";
  if (t === "recabar") return "Cerrar";
  return PREGUNTA_DE_PENDIENTE[tipo] ? "Contestar" : "Resolver";
}

function ListaModal({
  def,
  porId,
  alAbrir,
}: {
  def: DefLista;
  porId: Map<string, PacienteDelCenso>;
  alAbrir: (id: string | null, pendienteId?: string, desde?: OrigenTarjeta) => void;
}) {
  const piso = usePiso();
  const { regresar, ocupado } = useRegresar();
  const liberarCama = useLiberarCama();
  const asigna = piso.rol === "jefe" || piso.rol === "medico_base";
  const filas = def.filas.filter((f) => !f.pendiente || !piso.oculto(f.pendiente.id));
  if (filas.length === 0) {
    return <EstadoVacio icono="cheque" titulo="Listo" descripcion={def.vacio} className="py-8" />;
  }
  const lista = (
    <ul
      role="list"
      className="esquina-continua flex list-none flex-col overflow-hidden rounded-grupo bg-superficie pl-0"
    >
      {filas.map((f) => {
        const p = f.estanciaId ? porId.get(f.estanciaId) : undefined;
        const paraAsignar = asigna && f.estanciaId ? (f.pendiente ?? f.asignable) : undefined;
        const accion = f.pendiente
          ? accionDeRenglon(f.pendiente.tipo, delCenso(p, f.pendiente.id))
          : null;
        return (
          <li
            key={f.clave}
            data-vigente={f.pendiente?.id}
            className={clases(
              "relative flex min-h-fila items-center gap-3 px-3 py-2.5 after:absolute after:right-0 after:bottom-0 after:left-[3.9rem] after:h-px after:bg-separador after:content-[''] last:after:hidden",
              f.estado && "flex-wrap gap-y-1",
            )}
          >
            <CajaCama
              cama={f.cama}
              ajena={p ? camaAjena(p) : false}
              fuera={!!p?.fuera}
              espera={!!p?.espera_cama}
              tamano="chico"
            />
            <button
              type="button"
              disabled={!f.estanciaId}
              onClick={() =>
                alAbrir(f.estanciaId, f.pendiente?.id, {
                  titulo: def.titulo,
                  ids: filas.map((x) => x.estanciaId),
                })
              }
              aria-describedby={f.estado ? `motivo-${f.clave}` : undefined}
              className={clases(
                "flex min-w-0 flex-1 flex-col text-left disabled:cursor-default",
                // El motivo va debajo, a todo el ancho: tocarlo también abre al paciente.
                f.estado && "after:absolute after:inset-0 after:content-['']",
              )}
            >
              {/* El nombre no compite con la alergia por el ancho (6 dic): si no caben juntos,
                  la alergia baja a su renglón y el nombre conserva todo el ancho. */}
              <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                <NombrePaciente
                  nombre={f.nombre}
                  className="text-encabezado font-semibold text-texto"
                />
                {p ? (
                  <AlertasEnLinea
                    alergias={p.paciente.alergias}
                    anticoagulante={p.anticoagulante}
                    anticoagulanteDetalle={p.anticoagulante_detalle}
                  />
                ) : null}
              </span>
              {f.detalle ? (
                <span className="line-clamp-2 text-subencabezado text-texto-secundario">
                  {f.detalle}
                </span>
              ) : null}
              {f.fuera ? (
                <span className="text-pie text-texto-secundario">
                  <HaceFuera f={f.fuera} umbral={piso.umbralFuera} />
                </span>
              ) : null}
              {f.espera ? (
                <span className="text-pie text-texto-secundario">
                  Esperando <TiempoEspera e={f.espera} umbral={piso.umbralEspera} />
                </span>
              ) : null}
              {f.nuevo || f.delJefe || f.desde || f.prioritario ? (
                <span className="flex flex-wrap items-center gap-1.5 text-pie">
                  {f.prioritario ? <MarcaPrioritario p={f.prioritario} breve /> : null}
                  {f.nuevo ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-acento">
                      <span aria-hidden="true" className="size-1.5 rounded-full bg-acento-solido" />
                      Nuevo
                    </span>
                  ) : null}
                  {f.nuevo && f.delJefe ? <span aria-hidden="true">·</span> : null}
                  {f.delJefe ? <span className="text-texto-secundario">Del jefe</span> : null}
                  {(f.nuevo || f.delJefe) && f.desde ? <span aria-hidden="true">·</span> : null}
                  {f.desde ? (
                    <span className="text-texto-secundario">
                      <TextoAntiguedad
                        nacio={f.desde}
                        umbral={piso.umbralAntiguedad}
                        sinAlerta={f.sinAlerta}
                      />
                    </span>
                  ) : null}
                </span>
              ) : null}
            </button>
            {f.pendiente && f.estanciaId && pendienteConFoto(f.pendiente.tipo) ? (
              // Lugar fijo de la foto (VPO, VPA, ECG, tele, Rx de control): discreto, en gris.
              <button
                type="button"
                aria-label={`Tomar foto: ${f.pendiente.texto} de ${f.nombre}`}
                onClick={() =>
                  piso.tomarFoto({
                    pendienteId: f.pendiente!.id,
                    estanciaId: f.estanciaId!,
                    tipo: f.pendiente!.tipo as TipoPendienteConFoto,
                    paciente: f.nombre,
                  })
                }
                className="boton-resorte relative inline-flex size-9 shrink-0 items-center justify-center rounded-full text-texto-secundario after:absolute after:-inset-1 after:content-[''] hover:bg-relleno"
              >
                <Icono nombre="camara" tamano={18} grosor={2.1} />
              </button>
            ) : null}
            {paraAsignar ? (
              // Asignar, aparte y a la mano; lo primero del renglón es lo que toca hacer (Ángel, 26 dic).
              <button
                type="button"
                aria-label={`Asignar: ${paraAsignar.texto} de ${f.nombre}`}
                title="Asignar"
                data-asignar-renglon={paraAsignar.id}
                onClick={() =>
                  piso.asignar(paraAsignar.id, `${paraAsignar.texto} · ${f.nombre}`, {
                    estanciaId: f.estanciaId!,
                    tipo: paraAsignar.tipo,
                    paciente: f.nombre,
                  })
                }
                className="boton-resorte relative inline-flex size-9 shrink-0 items-center justify-center rounded-full text-acento after:absolute after:-inset-1 after:content-[''] hover:bg-relleno"
              >
                <Icono nombre="persona-mas" tamano={19} grosor={2.1} />
              </button>
            ) : null}
            {f.pendiente && accion ? (
              <button
                type="button"
                // Las preguntas del ingreso se contestan en su hoja (D1), no se palomean. Una
                // solicitud en su primer tiempo se imprime (0401).
                aria-label={`${accion}: ${f.pendiente.texto} de ${f.nombre}`}
                data-accion-renglon={accion}
                onClick={() =>
                  piso.resolver(
                    f.pendiente!.id,
                    `${f.pendiente!.texto} · ${f.nombre}`,
                    f.estanciaId
                      ? { estanciaId: f.estanciaId, tipo: f.pendiente!.tipo, paciente: f.nombre }
                      : undefined,
                  )
                }
                className="boton-resorte relative inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-verde-suave text-verde-texto after:absolute after:-inset-0.5 after:content-['']"
              >
                <Icono
                  nombre={
                    {
                      Elegir: "clip",
                      "Imprimir solicitud": "imprimir",
                      Cerrar: "cheque",
                      Contestar: "cheque",
                      Resolver: "cheque",
                    }[accion] as NombreIcono
                  }
                  tamano={20}
                  grosor={2.6}
                />
              </button>
            ) : f.fuera && f.estanciaId ? (
              <span className="flex shrink-0 items-center gap-1.5">
                {/* «Liberar su cama» también desde aquí (decisión del dueño, 1 dic): un toque,
                    con aviso y Deshacer, mientras su cama siga apartada. */}
                {f.cama && !f.fuera.cama_liberada_en ? (
                  <button
                    type="button"
                    disabled={liberarCama.ocupado}
                    aria-label={`Liberar su cama: ${f.nombre}`}
                    onClick={() =>
                      liberarCama.liberar(
                        { estanciaId: f.estanciaId!, nombre: f.nombre, cama: f.cama! },
                        () => {},
                      )
                    }
                    className="boton-resorte inline-flex h-9 shrink-0 items-center rounded-full px-2.5 text-pie font-semibold text-acento disabled:opacity-50"
                  >
                    Liberar cama
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={ocupado}
                  aria-label={`Regresó: ${f.nombre}`}
                  onClick={() =>
                    regresar({
                      estanciaId: f.estanciaId!,
                      nombre: f.nombre,
                      cama: f.cama,
                      camaLiberada: p && fueraSinCama(p) ? (p.fuera?.cama_liberada ?? null) : null,
                    })
                  }
                  className="boton-resorte inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-acento-suave px-3.5 text-subencabezado font-semibold text-acento disabled:opacity-50"
                >
                  <Icono nombre="entrar" tamano={16} grosor={2.2} />
                  Regresó
                </button>
              </span>
            ) : f.sigueIgual && f.estanciaId ? (
              <span className="relative z-[1] inline-flex shrink-0">
                <BotonSigueIgual estanciaId={f.estanciaId} nombre={f.nombre} />
              </span>
            ) : f.enlace ? (
              <EnlaceTransicion
                href={f.enlace.href}
                transicion="presentar"
                className="boton-resorte inline-flex h-9 shrink-0 items-center rounded-full bg-acento-suave px-3.5 text-subencabezado font-semibold text-acento"
              >
                {f.enlace.etiqueta}
              </EnlaceTransicion>
            ) : null}
            {f.estado ? (
              // Alineado con el nombre (la caja de la cama mide 40 px).
              <span id={`motivo-${f.clave}`} className="min-w-0 basis-full pl-[52px]">
                <EstadoConMotivo {...f.estado} />
              </span>
            ) : null}
            {f.sigueIgual && f.estanciaId ? (
              // El mismo flujo de la ficha, con este paciente (Ángel, 27 dic): al terminar regresa aquí.
              <EnlaceTransicion
                href={`/censo/${f.estanciaId}/actualizar`}
                transicion="presentar"
                aria-label={`Actualizar hoy: ${f.nombre}`}
                className="boton-resorte relative z-[1] mt-1 ml-[52px] inline-flex h-9 shrink-0 items-center rounded-full bg-acento-suave px-3.5 text-subencabezado font-semibold text-acento"
              >
                Actualizar hoy
              </EnlaceTransicion>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
  return (
    <>
      {lista}
      {liberarCama.tarjeta}
    </>
  );
}
