"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ahoraDelServidor } from "@/lib/dominio/reloj";
import {
  AlertaClinica,
  BarraBusqueda,
  BarraHerramientas,
  BotonHerramienta,
  Burbuja,
  BurbujaIcono,
  clases,
  ControlSegmentado,
  EnlaceTransicion,
  EstadoVacio,
  FilaLista,
  Icono,
  Indicador,
  Lista,
  Menu,
  Pantalla,
  SimboloSemaforo,
  sinPrefijoFalta,
  TablaDatos,
  useTeclaMando,
  type ColumnaDatos,
} from "@/componentes/ui";
import type { CensoDelDia, PacienteDelCenso } from "@/lib/datos/censo";
import type { EgresosDeHoy } from "@/lib/dominio/censo";
import type { ConfigLabs } from "@/lib/dominio/historico-labs";
import {
  ETIQUETA_ESTADO,
  camaAjena,
  fueraSinCama,
  umbralEsperaCama,
  lugarDe,
  lugarEspera,
  porTiempoDeEspera,
  faltanDelIngreso,
  textoEsperaCama,
  textoPorCompletar,
  TRATANTE_POR_ELEGIR,
  textoManejoConjunto,
  esOrdenable,
  esOrdenDeFabrica,
  moverA,
  moverEntreVisibles,
  ordenarSegun,
  SIEMPRE_PRENDIDAS,
  sonApagadasDeFabrica,
  type EstadoVisible,
  conPendientesAbiertos,
  labsNoBasicos,
} from "@/lib/dominio/censo";
import {
  COLUMNA_TAREA,
  contextoVista,
  describirFiltros,
  describirRapidos,
  esClaveVista,
  esMiPaciente,
  esFiltrable,
  filtrarPorColumnas,
  filtrarRapidos,
  filtroVacio,
  hayFiltros,
  hayFiltrosRapidos,
  nombreFiltro,
  NOMBRE_GRUPO_ESTADO as GRUPO_ESTADO,
  ORDEN_ESTADO,
  valoresDeColumna,
  valorOrden,
  type ClaveFiltrable,
  type ClaveVista,
  type ContextoVista,
  type FiltroColumna,
  type FiltrosColumnas,
  type FiltrosRapidos,
  type OrdenFilas,
  type PestanaCenso,
} from "@/lib/dominio/censo/vista";
import { afiliacionParaCopiar } from "@/lib/dominio/censo/afiliacion";
import type { MiVistaCenso } from "@/lib/datos/censo/vista";
import { IndicadorActividad } from "@/componentes/ui/Boton";
import { useEnCaminoDe } from "../_piso/en-camino";
import { ordenarFilas, type Orden } from "@/componentes/ui/tabla-orden";
import { useConsultaMedia } from "@/componentes/calendario/useConsultaMedia";
import { ProveedorPiso, usePiso } from "../_piso/contexto";
import { sigueNuevo, useVistos } from "../_piso/vistos";
import { medicoCorto } from "@/lib/dominio/censo/medicos";
import { AvisoFiltrado, BotonFiltroColumna, FiltrosTelefono } from "./FiltroColumna";
import { usePorPaciente } from "../_piso/por-paciente";
import { useVistaCenso } from "./vista-cliente";
import { ChipEstado } from "@/componentes/censo/ChipEstado";
import {
  MarcaLabsAlterados,
  MarcaReprogramar,
  MarcaSinProtocolo,
} from "@/componentes/censo/MarcaReprogramar";
import { leyendaLabsAlterados, leyendaSinProtocolo } from "@/lib/dominio/censo/sin-protocolo";
import { MarcaPorCompletar } from "@/componentes/censo/MarcaPorCompletar";
import { MarcaRecienIngresado } from "@/componentes/censo/MarcaRecienIngresado";
import { NombrePaciente } from "@/componentes/censo/NombrePaciente";
import { TextoCama, type TamanosCama } from "@/componentes/censo/TextoCama";
import type { PresentacionImpreso } from "./imprimir";
import { useModalImprimir } from "./ModalImprimir";
import type { EstiloImpresoGuardado } from "@/lib/datos/censo/estilo-impreso";
import { PanelColumnas, useColumnasApagadas, useOrdenColumnas } from "./PanelColumnas";
import { egresosQueCoinciden, ListaEgresosDeHoy, TablaEgresosDeHoy } from "./EgresosDeHoy";
import { AvisoDatosPrueba } from "../_piso/AvisoDatosPrueba";
import { useDetallesPersonal } from "../_piso/detalles-personal";
import { AvisoSesionVencida } from "../_piso/Estados";
import { MarcaEspera, TiempoEspera } from "../_piso/EsperaCama";
import { MarcaFuera } from "../_piso/FueraDeUnidad";
import { MarcaConjunto } from "../_piso/ManejoConjunto";
import { AgregarPendiente, ENCABEZADO_COPIA, textoCopia, textoDiagnostico } from "../_piso/Ficha";
import { TarjetaPaciente } from "../_piso/TarjetaPaciente";
import { SinToquesDePaso } from "../_piso/recien-movido";
import { useLlevarAlPendiente } from "../_piso/llevar-al-pendiente";
import { FranjaAsignados, MarcaParaTi, useAbrirAsignado, useAsignados } from "../_piso/Asignados";
import { marcaParaTi } from "@/lib/dominio/asignados";
import {
  CajaCama,
  CLASE_TEXTO_CAMA_AJENA,
  conComparteCama,
  fechaCorta,
  MarcaComparteCama,
  plural,
  textoCama,
} from "../_piso/piezas";

/** «Egresos»: los egresos desde el último corte, las 07:00 (0221, 1376), en lugar de los internados. */
type Filtro = "todos" | "pendientes" | "estancia" | "sin_actualizar" | "egresos";

/*
 * Grupos de la lista: ORDEN_ESTADO y sus nombres (GRUPO_ESTADO) vienen de dominio/censo/vista, en
 * el orden del recorrido del paciente (los graves van aparte, arriba).
 */

const PREQUIRURGICOS: EstadoVisible[] = [
  "recien_ingresado",
  "en_protocolo",
  "listo_para_programar",
];

function semaforoDe(p: PacienteDelCenso) {
  return PREQUIRURGICOS.includes(p.estadoEfectivo) ? p.semaforo.color : null;
}

function nivelHb(p: PacienteDelCenso): "rojo" | "amarillo" | null {
  const a = p.alertasLab.filter((x) => x.estudio === "hb");
  if (a.some((x) => x.nivel !== "amarillo")) return "rojo";
  return a.length ? "amarillo" : null;
}

const SIN_OCULTAS: ClaveVista[] = [];
const SIN_FILTROS: FiltrosColumnas = {};

function etiquetaFila(p: PacienteDelCenso) {
  return `${p.paciente.nombre}, ${textoCama(p.cama, camaAjena(p), p.espera_cama, !!p.fuera).toLowerCase()}`;
}

/** La cama en la celda de la tabla: con 8 caracteres anchos («WWWWWWWW», 0500) la letra baja. */
const TAMANOS_CELDA_CAMA: TamanosCama = {
  normal: "",
  media: "text-[13px]",
  chica: "text-[11px]",
};

/**
 * Columnas de la tabla densa (§11). Solo la cama queda fija (siempre al inicio); nombre y NSS no
 * se ocultan. El orden del resto es el del servicio (lo dicta el jefe, 0206): aquí van en el de
 * fábrica y `ordenarSegun` las acomoda.
 */
function crearColumnas(
  ctx: ContextoVista,
  zona: string | null,
  configLabs: ConfigLabs,
): ColumnaDatos<PacienteDelCenso>[] {
  const medicos = ctx.medicos;
  const lista: ColumnaDatos<PacienteDelCenso>[] = [
    {
      clave: "cama",
      titulo: "Cama",
      // Cabe completa la cama más ancha que se puede escribir (8 caracteres, 0500: «WWWWWWWW»).
      ancho: 92,
      fija: true,
      // Sin cama (espera cama, fuera sin cama): vacío, así quedan siempre al final (0410).
      valor: (p) => p.cama ?? null,
      numerica: true,
      celda: (p) =>
        camaAjena(p) ? (
          <span
            className={`inline-flex max-w-full min-w-0 items-center gap-1 font-semibold ${CLASE_TEXTO_CAMA_AJENA}`}
          >
            <BurbujaIcono
              titulo="Cama de otro servicio"
              texto={p.cama ? `Está en la ${p.cama}, prestada por otro servicio.` : "Sin cama."}
            >
              <Icono nombre="edificio" tamano={12} grosor={2.2} />
            </BurbujaIcono>
            {p.cama ? <TextoCama cama={p.cama} tamanos={TAMANOS_CELDA_CAMA} /> : "Sin cama"}
          </span>
        ) : p.cama ? (
          <TextoCama cama={p.cama} tamanos={TAMANOS_CELDA_CAMA} className="font-semibold" />
        ) : p.fuera ? (
          // Fuera de la unidad sin cama (0191): no espera cama mientras está fuera.
          <span className="inline-flex items-center gap-1 font-semibold text-texto-secundario">
            <BurbujaIcono
              titulo="Fuera de la unidad"
              texto={p.fuera.cama_liberada ? `Se liberó la ${p.fuera.cama_liberada}.` : "Sin cama."}
            >
              <Icono nombre="salir" tamano={12} grosor={2.2} />
            </BurbujaIcono>
            Fuera
          </span>
        ) : p.espera_cama ? (
          // Espera cama (0193, 0410): se lee dónde ("URG · Camilla 4", "REC") y cuánto lleva.
          <CeldaEspera p={p} />
        ) : (
          <span className="inline-flex items-center gap-1 font-semibold text-naranja-texto">
            <BurbujaIcono titulo="Espera cama" texto="Sin cama asignada en el servicio.">
              <Icono nombre="reloj" tamano={12} grosor={2.2} />
            </BurbujaIcono>
            Espera
          </span>
        ),
    },
    {
      clave: "numero",
      titulo: "#",
      ancho: 40,
      valor: (p) => p.numero,
      numerica: true,
      secundaria: true,
    },
    {
      clave: "nombre",
      titulo: "Nombre",
      ancho: 196,
      ocultable: false,
      copiable: true,
      envolver: true,
      valor: (p) => p.paciente.nombre,
      texto: (p) => p.paciente.nombre,
      celda: (p) => (
        <span className="flex flex-col gap-0.5 leading-tight">
          <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span className="font-semibold">{p.paciente.nombre}</span>
            {p.recienIngresado ? <MarcaRecienIngresado /> : null}
            <MarcaPorCompletar faltan={faltanDelIngreso(p)} corta />
            <MarcaParaTi estanciaId={p.estancia_id} />
            <AlertasDeFila p={p} />
            <MarcaAdjuntos p={p} />
            <MarcaCadera p={p} />
          </span>
          {/* Dónde espera, con todas sus letras: la celda de la cama solo cabe abreviada. */}
          {p.espera_cama && faltanDelIngreso(p).length ? (
            <span className="text-pie text-texto-secundario">{textoEsperaCama(p.espera_cama)}</span>
          ) : null}
          <MarcaComparteCama p={p} />
          {/* Manejo conjunto (0556): la marca a la vista, bajo el nombre. */}
          {p.manejo_conjunto ? (
            <MarcaConjunto conjunto={p.manejo_conjunto} className="self-start" />
          ) : null}
          {/* «Fuera · estudio en…» va en su propia línea, bajo el nombre (punto 8). */}
          {p.fuera ? (
            <MarcaFueraFila
              f={p.fuera}
              sinCama={fueraSinCama(p)}
              conHace={false}
              envolver
              className="max-w-full self-start text-pie"
            />
          ) : null}
        </span>
      ),
    },
    {
      clave: "nss",
      titulo: "NSS",
      ancho: 132,
      ocultable: false,
      copiable: true,
      valor: (p) => p.paciente.nss ?? "",
      texto: (p) => afiliacionParaCopiar(p.paciente.nss_completo ?? p.paciente.nss),
      numerica: true,
    },
    {
      clave: "agregado",
      titulo: "Agregado",
      ancho: 92,
      valor: (p) => p.paciente.agregado ?? "",
      numerica: true,
    },
    {
      clave: "edad",
      titulo: "Edad · gén.",
      ancho: 80,
      valor: (p) => p.paciente.edad,
      numerica: true,
      celda: (p) => `${p.paciente.edad} · ${p.paciente.sexo ?? "—"}`,
    },
    {
      clave: "ingreso",
      titulo: "Ingreso",
      ancho: 70,
      valor: (p) => p.ingreso_en,
      numerica: true,
      secundaria: true,
      celda: (p) => fechaCorta(p.ingreso_en),
    },
    {
      clave: "dias",
      titulo: "Días",
      ancho: 54,
      valor: (p) => p.dias_estancia,
      alinear: "fin",
      numerica: true,
      celda: (p) => (
        <span
          className={
            p.estanciaProlongada
              ? "rounded-[5px] bg-naranja-suave px-1.5 py-0.5 font-semibold text-naranja-texto"
              : ""
          }
        >
          {p.dias_estancia}
        </span>
      ),
    },
    {
      clave: "diagnostico",
      titulo: "Diagnóstico",
      // "CÓDIGO - Complemento" (formatoDiagnostico): un poco más ancho por el código delante. 230
      // (antes 260) para que a 1280 px Pendientes se lea sin desplazar (orden de fábrica, 0350).
      ancho: 230,
      valor: (p) => textoDiagnostico(p),
      // Siempre completo: se parte en líneas dentro de la columna (punto 9).
      envolver: true,
      celda: (p) => <span className="leading-snug">{textoDiagnostico(p)}</span>,
    },
    {
      clave: "medico",
      titulo: "Médico tratante",
      ancho: 132,
      // Por apellido («Dra. Cámara»; con el segundo si se repite el paterno, punto 10).
      valor: (p) => medicoCorto(medicos, p.medico_tratante?.nombre) ?? "",
      // Tratante temporal (un residente): su grado y guardia debajo, como en la ficha.
      celda: (p) => <CeldaMedico p={p} medicos={medicos} />,
      secundaria: true,
    },
    {
      clave: "estado",
      titulo: "Estado",
      // Cabe completo el chip más largo («Listo para programar») con el semáforo delante.
      ancho: 220,
      // Ordena por el recorrido del paciente (grupos por estado), no alfabético.
      valor: (p) =>
        `${p.grave ? "a" : "b"}${String.fromCharCode(97 + ORDEN_ESTADO.indexOf(p.estadoEfectivo))}-${p.cama ?? "zzz"}`,
      texto: (p) => ETIQUETA_ESTADO[p.estadoEfectivo],
      celda: (p) => {
        const s = semaforoDe(p);
        // El semáforo abre su burbuja; el estado ya no se cambia a mano (Ángel, 3 dic, 0422).
        return (
          <span
            className="inline-flex max-w-full min-w-0 items-center gap-1"
            // Programado: día, turno y hora completos de Quirófano (E1); el chip dice el día.
            title={
              p.estadoEfectivo === "programado"
                ? (p.quirofano?.programacion?.texto ?? undefined)
                : undefined
            }
          >
            {s ? <BurbujaSemaforo p={p} estado={s} /> : null}
            <ChipEstado
              estado={p.estadoEfectivo}
              atencion={!!p.alertaTiempo}
              cirugia={{ fecha: p.cirugia?.fecha_programada, ahora: ahoraDelServidor(), zona }}
            />
          </span>
        );
      },
    },
    {
      clave: "hb",
      titulo: "Hb",
      ancho: 58,
      valor: (p) => p.labs.hb?.valor ?? null,
      alinear: "fin",
      numerica: true,
      celda: (p) => {
        if (!p.labs.hb) return <span className="text-texto-secundario">—</span>;
        const n = nivelHb(p);
        return (
          <span
            className={
              n === "rojo"
                ? "font-semibold text-rojo-texto"
                : n
                  ? "font-semibold text-amarillo-texto"
                  : ""
            }
          >
            {p.labs.hb.valor.toFixed(1)}
          </span>
        );
      },
    },
    {
      clave: "labs",
      titulo: "Laboratorios",
      ancho: 170,
      valor: (p) => p.alertasLab.map((a) => a.texto).join(" · "),
      celda: (p) => {
        const otros = p.alertasLab.filter((a) => a.estudio !== "hb");
        const rojo = otros.some((a) => a.nivel !== "amarillo");
        const basicos = Object.values(p.labs).some(Boolean);
        // Lo que no es de los cinco básicos (proBNP, creatinina): se ve, y no se dice «En rango» (pedido 98).
        const demas = labsNoBasicos(p, configLabs);
        return (
          <span className="flex max-w-[10rem] flex-col">
            {otros.length ? (
              <span
                className={clases(
                  "truncate font-semibold",
                  rojo ? "text-rojo-texto" : "text-amarillo-texto",
                )}
              >
                {otros.map((a) => a.texto).join(" · ")}
              </span>
            ) : basicos || !demas.length ? (
              <span className="text-texto-secundario">
                {!basicos ? "Sin laboratorios" : demas.length ? "Básicos en rango" : "En rango"}
              </span>
            ) : null}
            {demas.length ? (
              <span className="truncate" title={demas.map((x) => x.texto).join(" · ")}>
                {demas.map((x, i) => (
                  <span key={x.texto}>
                    {i ? " · " : null}
                    <span className={x.fuera ? "font-semibold text-rojo-texto" : undefined}>
                      {x.texto}
                    </span>
                  </span>
                ))}
              </span>
            ) : null}
          </span>
        );
      },
    },
    {
      clave: "pendientes",
      titulo: "Pendientes",
      // Más ancha de fábrica: todos los pendientes completos, juntos (punto 12).
      ancho: 380,
      envolver: true,
      valor: (p) => p.pendientes.length,
      texto: (p) => p.pendientesTexto.join(", "),
      celda: (p) => <CeldaPendientes p={p} />,
    },
    {
      clave: "valoraciones",
      titulo: "VPO · VPA",
      ancho: 130,
      secundaria: true,
      valor: (p) =>
        `${p.valoraciones.vpo ? ETIQUETA_CORTA[p.valoraciones.vpo.resultado] : "—"} · ${p.valoraciones.vpa ? ETIQUETA_CORTA[p.valoraciones.vpa.resultado] : "—"}`,
    },
  ];
  // Cada columna ordena con el mismo valor que el impreso (valorOrden, src/lib/dominio/censo/vista).
  return lista.map((c) => (c.valor ? { ...c, valor: (p) => valorOrden(c.clave, p, ctx) } : c));
}

const ETIQUETA_CORTA = {
  apto: "Apto",
  no_apto: "No apto",
  apto_con_recomendaciones: "Apto c/rec.",
} as const;

/** Solo el jefe: columna para asignar un pendiente al equipo sin abrir la ficha. */
function columnaTareaJefe(
  alAgregar: (p: PacienteDelCenso) => void,
): ColumnaDatos<PacienteDelCenso> {
  return {
    clave: "tarea",
    titulo: "Tarea",
    ancho: 104,
    celda: (p) => (
      <button
        type="button"
        onClick={() => alAgregar(p)}
        aria-label={`Agregar pendiente a ${p.paciente.nombre}`}
        className="boton-resorte relative inline-flex h-6 items-center gap-1 rounded-[6px] bg-acento-suave px-2 text-pie font-semibold text-acento after:absolute after:-inset-1 after:content-['']"
      >
        <Icono nombre="mas" tamano={12} grosor={2.6} />
        Pendiente
      </button>
    ),
  };
}

export function Censo(props: {
  censo: CensoDelDia;
  /** «Mi vista» y la última pestaña de quien mira (0290). */
  miVista: MiVistaCenso;
  /** Estilo del censo impreso: el de la jefatura y el último de quien mira (0360). */
  estiloImpreso: EstiloImpresoGuardado;
  /** «Egresos de hoy» (0221); null si no se pudo leer (el filtro lo dice con «Reintentar»). */
  egresos: EgresosDeHoy | null;
  esJefe: boolean;
  /** Tipo de personal de quien mira: «Mis pacientes» es del médico de base (punto 18). */
  tipo?: "jefe" | "medico_base" | "residente" | null;
  /** Id de personal de quien mira (de la sesión): sus pacientes como tratante. */
  yo?: string | null;
  pacienteInicial: string | null;
  /** Con `pacienteInicial`: el pendiente al que se lleva su ficha (`/censo?…&pendiente=`). */
  pendienteInicial?: string | null;
  /**
   * Abrir con «Mis pacientes» puesto (`/censo?mios=1`, desde «Ver mis pacientes» de Hoy). Solo un
   * indicador: quién es «mío» lo dice la sesión, nunca la URL.
   */
  misPacientesInicial?: boolean;
}) {
  const alDia = usePorPaciente(props.censo, props.egresos, "renglonesDelCenso");
  const censo = alDia.censo ?? props.censo;
  return (
    <ProveedorPiso
      configLabs={censo.configLabs}
      esJefe={props.esJefe}
      rol={props.tipo ?? (props.esJefe ? "jefe" : null)}
      pacientes={censo.pacientes}
      versionCenso={props.censo.generadoEn}
      cuotaAdjuntos={{
        archivos: censo.config.adjuntos_max_por_estancia,
        mb: censo.config.adjuntos_mb_por_estancia,
      }}
      umbralAntiguedad={censo.config.alerta_pendiente_horas}
      umbralFuera={censo.config.fuera_alerta_horas}
      umbralEspera={umbralEsperaCama(censo.config)}
    >
      <Contenido {...props} censo={censo} egresos={alDia.resto} />
    </ProveedorPiso>
  );
}

function Contenido({
  censo,
  egresos,
  miVista,
  estiloImpreso,
  esJefe,
  tipo = null,
  yo = null,
  pacienteInicial,
  pendienteInicial = null,
  misPacientesInicial = false,
}: {
  censo: CensoDelDia;
  egresos: EgresosDeHoy | null;
  miVista: MiVistaCenso;
  estiloImpreso: EstiloImpresoGuardado;
  esJefe: boolean;
  tipo?: "jefe" | "medico_base" | "residente" | null;
  yo?: string | null;
  pacienteInicial: string | null;
  /** Con `pacienteInicial`: el pendiente al que se lleva su ficha (`/censo?…&pendiente=`). */
  pendienteInicial?: string | null;
  /**
   * Abrir con «Mis pacientes» puesto (`/censo?mios=1`, desde «Ver mis pacientes» de Hoy). Solo un
   * indicador: quién es «mío» lo dice la sesión, nunca la URL.
   */
  misPacientesInicial?: boolean;
}) {
  const piso = usePiso();
  const mando = useTeclaMando();
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [medico, setMedico] = useState<string | null>(null);
  const [estado, setEstado] = useState<EstadoVisible | "graves" | "espera" | null>(null);
  // «Mis pacientes» (entrevista del 2 dic, puntos 17 y 18): los de quien mira como tratante, a un
  // toque. Del médico de base (y del jefe si es tratante de alguno). El residente no tiene
  // pacientes asignados en el modelo: no ve el botón. El médico de base abre con sus pacientes
  // («al abrir ve sus pacientes»); un toque en «Quitar filtros» o en el chip muestra a todos.
  const misPropios = useMemo(
    () => (yo ? censo.pacientes.filter((p) => esMiPaciente(p, yo)).length : 0),
    [censo.pacientes, yo],
  );
  const puedeMios = !!yo && (tipo === "medico_base" || (tipo === "jefe" && misPropios > 0));
  const [mios, setMios] = useState(
    () => misPropios > 0 && (tipo === "medico_base" || (misPacientesInicial && puedeMios)),
  );
  // Teléfono: mientras se busca, se esconden cifras y chips y la búsqueda sube bajo la barra, para
  // que los resultados no queden bajo el teclado (mesa de Piso, flujo 2).
  const [buscando, setBuscando] = useState(false);
  const cajaBusqueda = useRef<HTMLDivElement>(null);
  const subirBusqueda = useCallback(() => {
    requestAnimationFrame(() => {
      const caja = cajaBusqueda.current;
      if (!caja) return;
      const arriba = caja.getBoundingClientRect().top + window.scrollY - 64;
      if (arriba <= window.scrollY + 4) return;
      const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: arriba, behavior: quieto ? "auto" : "smooth" });
    });
  }, []);
  const [seleccion, setSeleccion] = useState<Set<string>>(() => new Set());
  const [activa, setActiva] = useState<string | null>(pacienteInicial);
  const llevarAlPendiente = useLlevarAlPendiente(pendienteInicial);
  // Lo asignado a quien mira (0595): la franja y el «Ver» del aviso abren la ficha en el pendiente.
  const abrirAsignado = (estanciaId: string, pendienteId: string) => {
    setActiva(estanciaId);
    llevarAlPendiente(pendienteId);
  };
  useAbrirAsignado(abrirAsignado);
  const [densidad, setDensidad] = useState<"compacta" | "comoda">("compacta");
  const buscador = useRef<HTMLInputElement>(null);
  const [agregarA, setAgregarA] = useState<{ p: PacienteDelCenso; abierto: boolean } | null>(null);
  // Orden de columnas del servicio: la cama fija al inicio; solo el jefe las mueve.
  const ordenColumnas = useOrdenColumnas(censo.config.orden_columnas, esJefe);
  const { orden } = ordenColumnas;
  // Columnas que lleva la vista oficial (0218).
  const columnasServicio = useColumnasApagadas(censo.config.columnas_apagadas, esJefe);
  const { apagadas } = columnasServicio;
  // Pestañas «Oficial» y «Mi vista» (0290). Solo presentación: los pacientes son los mismos.
  const vc = useVistaCenso(miVista, orden, apagadas);
  const enMiVista = vc.pestana === "mi_vista";
  const vista = vc.vista;
  // En la oficial, colapsar es solo de esta pantalla (no se guarda ni lo ve nadie más).
  const [colapsadasOficial, setColapsadasOficial] = useState<string[]>([]);
  // Nombre corto de cada médico del censo («Dra. Cámara»), el mismo que en el impreso.
  const ctx = useMemo(() => contextoVista(censo.pacientes, yo), [censo.pacientes, yo]);
  const zona = censo.zonaHoraria;
  const columnas = useMemo(
    () => crearColumnas(ctx, zona, censo.configLabs),
    [ctx, zona, censo.configLabs],
  );
  const columnaTarea = useMemo(
    () => columnaTareaJefe((p) => setAgregarA({ p, abierto: true })),
    [],
  );
  const columnasVista = useMemo(() => {
    if (enMiVista) {
      // Mi vista: su orden, todas movibles; «Tarea» solo existe para el jefe.
      const todas = [...columnas.slice(1), ...(esJefe ? [columnaTarea] : [])].map((c) => ({
        ...c,
        movible: true,
      }));
      return [columnas[0], ...ordenarSegun(todas, vista.orden)];
    }
    const resto = ordenarSegun(columnas.slice(1), orden)
      .filter((c) => !(apagadas as readonly string[]).includes(c.clave))
      .map((c) => (esJefe ? { ...c, movible: true } : c));
    // «Tarea» apagada de fábrica (punto 16): el jefe la prende desde «Columnas».
    return esJefe && vista.tareaOficial
      ? [columnas[0], columnaTarea, ...resto]
      : [columnas[0], ...resto];
  }, [columnas, columnaTarea, enMiVista, esJefe, orden, apagadas, vista.orden, vista.tareaOficial]);
  const ocultas = enMiVista ? vista.ocultas : SIN_OCULTAS;
  const colapsadas = enMiVista ? vista.colapsadas : colapsadasOficial;
  const alternarColapso = (clave: string) => {
    const alternar = <K extends string>(l: readonly K[]) =>
      l.includes(clave as K) ? l.filter((x) => x !== clave) : [...l, clave as K];
    if (enMiVista)
      vc.cambiar((v) => ({
        ...v,
        colapsadas: alternar(v.colapsadas as string[]) as typeof v.colapsadas,
      }));
    else setColapsadasOficial((l) => alternar(l));
  };
  const moverColumna = (clave: string, destino: number) => {
    const movibles = columnasVista
      .filter(
        (c) => c.movible && (c.ocultable === false || !ocultas.includes(c.clave as ClaveVista)),
      )
      .map((c) => c.clave);
    if (enMiVista) {
      if (!esClaveVista(clave)) return;
      vc.cambiar((v) => ({
        ...v,
        orden: moverEntreVisibles(v.orden, movibles.filter(esClaveVista), clave, destino),
      }));
      return;
    }
    if (!esOrdenable(clave)) return;
    ordenColumnas.moverEnTabla(movibles.filter(esOrdenable), clave, destino);
  };
  const alternarColumna = (clave: string) => {
    if (enMiVista) {
      if (!esClaveVista(clave)) return;
      vc.cambiar((v) => ({
        ...v,
        ocultas: v.ocultas.includes(clave)
          ? v.ocultas.filter((x) => x !== clave)
          : [...v.ocultas, clave],
      }));
    } else if (esJefe && esOrdenable(clave)) columnasServicio.alternar(clave);
  };
  const cambiarFiltro = (clave: ClaveFiltrable, f: FiltroColumna | null) =>
    vc.cambiar((v) => {
      const filtros = { ...v.filtros };
      if (f && !filtroVacio(f)) filtros[clave] = f;
      else delete filtros[clave];
      return { ...v, filtros };
    });
  const ordenarFilasVista = (o: OrdenFilas | null) => vc.cambiar((v) => ({ ...v, ordenFilas: o }));

  // El conteo de pendientes descuenta los resueltos con un toque que aún no llegan del servidor.
  const pacientes = useMemo(
    () => censo.pacientes.map((p) => conPendientesAbiertos(p, piso.oculto)),
    [censo.pacientes, piso],
  );

  const medicos = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of pacientes) {
      const n = p.medico_tratante?.nombre ?? "Sin asignar";
      m.set(n, (m.get(n) ?? 0) + 1);
    }
    return [...m].sort((a, b) => a[0].localeCompare(b[0], "es"));
  }, [pacientes]);

  const rapidos: FiltrosRapidos = useMemo(
    () => ({ busqueda, segmento: filtro, estado, medico, mios: puedeMios && mios }),
    [busqueda, filtro, estado, medico, puedeMios, mios],
  );
  const filtrosColumnas = enMiVista ? vista.filtros : SIN_FILTROS;
  const visibles = useMemo(() => {
    const filtrados = filtrarPorColumnas(
      filtrarRapidos(pacientes, rapidos, yo),
      filtrosColumnas,
      ctx,
    );
    // "Espera cama": quien lleva más tiempo esperando, primero.
    return rapidos.estado === "espera" ? porTiempoDeEspera(filtrados) : filtrados;
  }, [pacientes, rapidos, filtrosColumnas, ctx, yo]);
  // Lo que filtra la pantalla, en palabras (para el aviso y el impreso).
  const filtrosEnPalabras = useMemo(
    () => [...describirRapidos(rapidos, ctx), ...describirFiltros(filtrosColumnas)],
    [rapidos, filtrosColumnas, ctx],
  );
  // Lo que se imprime: la pestaña abierta, con sus columnas, orden y filtros (punto 18).
  // Las colapsadas no salen en el papel (punto 19): en «Mi vista» van en la vista; en la oficial,
  // las de esta pantalla.
  const presentacion: PresentacionImpreso = useMemo(
    () => ({
      pestana: vc.pestana,
      rapidos,
      vista: enMiVista ? vista : null,
      colapsadas: enMiVista ? [] : (colapsadasOficial as PresentacionImpreso["colapsadas"]),
    }),
    [vc.pestana, rapidos, enMiVista, vista, colapsadasOficial],
  );
  // «Imprimir» abre el modal con la vista previa del PDF real (puntos 34–37 del 2 dic).
  const impresion = useModalImprimir({
    presentacion,
    hayFiltros: hayFiltrosRapidos(rapidos) || (enMiVista && hayFiltros(vista.filtros)),
    estilo: estiloImpreso,
  });

  const esperan = useMemo(() => pacientes.filter((p) => p.espera_cama).length, [pacientes]);
  // «Egresos»: la lista de los egresos de hoy (solo lectura) en lugar de los internados.
  const verEgresos = filtro === "egresos";
  const egresosVisibles = useMemo(
    () => (egresos ? egresosQueCoinciden(egresos.egresos, busqueda).length : 0),
    [egresos, busqueda],
  );

  const elegido = activa ? (pacientes.find((p) => p.estancia_id === activa) ?? null) : null;

  // «Agregar pendiente» del jefe: siempre a quien se le abrió, aunque ya no venga en la lectura.
  const agregarAhora = pacientes.find((x) => x.estancia_id === agregarA?.p.estancia_id);

  const abrirEnEscritorio = useCallback((p: PacienteDelCenso) => setActiva(p.estancia_id), []);
  // El orden de la tabla en la vista oficial vive aquí (no dentro de la tabla) para que la tarjeta
  // pase de paciente en el mismo orden que se ve; vuelve al de fábrica al cambiar de pestaña.
  const [ordenOficial, setOrdenOficial] = useState<Orden | null>(ORDEN_OFICIAL);
  const [pestanaOrden, setPestanaOrden] = useState(vc.pestana);
  if (pestanaOrden !== vc.pestana) {
    setPestanaOrden(vc.pestana);
    setOrdenOficial(ORDEN_OFICIAL);
  }
  const ordenTabla: Orden | null = enMiVista ? vista.ordenFilas : ordenOficial;

  // ⌘F / Ctrl+F enfoca la búsqueda de la barra de herramientas (escritorio). ⌘P / Ctrl+P imprime
  // el censo real (PDF del servicio) en lugar de la página.
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || window.innerWidth < 1024) return;
      const tecla = e.key.toLowerCase();
      if (tecla === "f") {
        e.preventDefault();
        buscador.current?.focus();
        buscador.current?.select();
      } else if (tecla === "p" && !e.shiftKey) {
        // Con el modal abierto, imprime lo que ya muestra la vista previa; si no, lo abre.
        e.preventDefault();
        if (impresion.abierto) void impresion.entregar();
        else impresion.abrir("escritorio");
      }
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [impresion]);

  const c = censo.contadores;
  const servicio = censo.servicio?.nombre ?? "Servicio";
  const conteoEstado = (e: EstadoVisible) => pacientes.filter((p) => p.estadoEfectivo === e).length;
  const limpiar = () => {
    setMios(false);
    setFiltro("todos");
    setMedico(null);
    setEstado(null);
    setBusqueda("");
    // En «Mi vista» también se quitan los filtros guardados de las columnas.
    if (enMiVista && hayFiltros(vista.filtros)) vc.cambiar((v) => ({ ...v, filtros: {} }));
  };
  const filtrando = !verEgresos && visibles.length < pacientes.length;
  const pestanas = (
    <ControlSegmentado
      etiqueta="Vista del censo"
      valor={vc.pestana}
      alCambiar={(v) => vc.elegirPestana(v as PestanaCenso)}
      opciones={[
        { valor: "oficial", etiqueta: "Oficial" },
        { valor: "mi_vista", etiqueta: "Mi vista" },
      ]}
    />
  );
  // D11: en «Mi vista» se guardan los filtros de las columnas, no los de la barra (búsqueda,
  // Pend., +7 días, Estado, Médico; decisión 1 de c1-censo-correcciones). Se dice en el aviso
  // para que no sorprenda al volver a entrar.
  const rapidosEnPalabras = describirRapidos(rapidos, ctx);
  const detalleAviso =
    enMiVista && rapidosEnPalabras.length
      ? [...filtrosEnPalabras, "los de la barra no se guardan"]
      : filtrosEnPalabras;
  const aviso = filtrando ? (
    <AvisoFiltrado
      n={visibles.length}
      total={pacientes.length}
      detalle={detalleAviso}
      alQuitar={limpiar}
    />
  ) : null;

  const vacio =
    pacientes.length === 0 ? (
      <EstadoVacio
        icono="cama"
        titulo="El censo está vacío"
        descripcion="No hay pacientes internados en el servicio. Los ingresos aparecen aquí al guardarse."
        accion={
          <EnlaceTransicion
            href="/censo/ingresar"
            transicion="presentar"
            className="boton-resorte inline-flex min-h-toque items-center gap-2 rounded-full bg-acento-solido px-5 text-cuerpo font-semibold text-sobre-acento"
          >
            <Icono nombre="persona-mas" tamano={18} grosor={2.2} />
            Ingresar paciente
          </EnlaceTransicion>
        }
      />
    ) : (
      <EstadoVacio
        icono="lupa"
        titulo="Sin resultados"
        descripcion="Ningún paciente coincide con la búsqueda o los filtros."
        accion={
          <button type="button" onClick={limpiar} className="text-cuerpo text-acento">
            Quitar filtros
          </button>
        }
      />
    );

  const filtros = (
    <ControlSegmentado
      etiqueta="Filtrar pacientes"
      valor={filtro}
      alCambiar={(v) => setFiltro(v as Filtro)}
      opciones={[
        { valor: "todos", etiqueta: "Todos" },
        { valor: "pendientes", etiqueta: "Pend.", etiquetaAccesible: "Con pendientes" },
        { valor: "estancia", etiqueta: "+7 días", etiquetaAccesible: "Estancia mayor de 7 días" },
        {
          valor: "sin_actualizar",
          etiqueta: "Sin act.",
          etiquetaAccesible: "Sin actualizar hoy",
        },
        { valor: "egresos", etiqueta: "Egresos", etiquetaAccesible: "Egresos de hoy" },
      ]}
    />
  );

  const opcionesMedico = [
    { etiqueta: "Todos los médicos", marcada: medico === null, alElegir: () => setMedico(null) },
    "separador" as const,
    ...medicos.map(([nombre, n]) => ({
      etiqueta: `${nombre} · ${n}`,
      marcada: medico === nombre,
      alElegir: () => setMedico(nombre),
    })),
  ];
  const opcionesEstado = [
    {
      etiqueta: `Todos · ${pacientes.length}`,
      marcada: estado === null,
      alElegir: () => setEstado(null),
    },
    {
      etiqueta: `Graves · ${c.graves}`,
      marcada: estado === "graves",
      alElegir: () => setEstado("graves"),
    },
    // 0193: los que esperan cama (urgencias, recuperación…), el más antiguo primero.
    {
      etiqueta: `Espera cama · ${esperan}`,
      marcada: estado === "espera",
      alElegir: () => setEstado("espera"),
    },
    "separador" as const,
    // 0580: «recién ingresado» ya no es un estado que se vea (es la marca); cuenta en «Completar
    // protocolo», así que no se ofrece aparte.
    ...ORDEN_ESTADO.filter((e) => e !== "recien_ingresado").map((e) => ({
      etiqueta: `${GRUPO_ESTADO[e]} · ${conteoEstado(e)}`,
      marcada: estado === e,
      alElegir: () => setEstado(e),
    })),
  ];

  // Lista del teléfono: graves arriba, luego por estado. En «Mi vista» ordenada por otra columna,
  // una sola lista en ese orden.
  const ordenTelefono = enMiVista ? vista.ordenFilas : null;
  const grupos = useMemo(() => {
    if (ordenTelefono && ordenTelefono.clave !== "estado") {
      const { clave, direccion } = ordenTelefono;
      return [
        {
          clave: "orden",
          titulo: `Por ${nombreFiltro(clave).toLowerCase()}${direccion === "desc" ? " (al revés)" : ""}`,
          filas: ordenarFilas(visibles, (p) => valorOrden(clave, p, ctx), direccion),
        },
      ];
    }
    const graves = visibles.filter((p) => p.grave);
    // 0193: grupo propio de quien espera cama, el que lleva más tiempo primero.
    const espera = porTiempoDeEspera(visibles.filter((p) => !p.grave && p.espera_cama));
    const resto = visibles.filter((p) => !p.grave && !p.espera_cama);
    return [
      { clave: "graves", titulo: "Graves", filas: graves },
      { clave: "espera", titulo: "Esperando cama", filas: espera },
      ...ORDEN_ESTADO.map((e) => ({
        clave: e,
        titulo: GRUPO_ESTADO[e],
        filas: resto.filter((p) => p.estadoEfectivo === e),
      })),
    ].filter((g) => g.filas.length > 0);
  }, [visibles, ordenTelefono, ctx]);

  // La lista de la tarjeta: los pacientes en el orden que se ven (con el filtro de la pantalla).
  // En escritorio, el de la tabla; en el teléfono, los grupos de arriba abajo.
  const escritorio = useConsultaMedia("(min-width: 1024px)");
  const listaTarjeta = useMemo(() => {
    let filas: readonly PacienteDelCenso[];
    if (escritorio === false) filas = grupos.flatMap((g) => g.filas);
    else {
      const col = ordenTabla ? columnasVista.find((c) => c.clave === ordenTabla.clave) : undefined;
      filas =
        ordenTabla && col?.valor
          ? ordenarFilas(visibles, col.valor, ordenTabla.direccion)
          : visibles;
    }
    const filtro = filtrosEnPalabras.length > 0 ? filtrosEnPalabras.join(" · ") : "Todos";
    return {
      titulo: "Censo",
      subtitulo: `${filtro.charAt(0).toUpperCase()}${filtro.slice(1)} · ${filas.length}`,
      pacientes: filas,
    };
  }, [escritorio, grupos, ordenTabla, columnasVista, visibles, filtrosEnPalabras]);

  // Menú de filtro de cada columna (solo «Mi vista»): tabla y teléfono usan el mismo.
  const menuFiltro = (clave: ClaveFiltrable) => ({
    clave,
    filtro: vista.filtros[clave],
    alCambiarFiltro: (f: FiltroColumna | null) => cambiarFiltro(clave, f),
    orden: vista.ordenFilas,
    alOrdenar: (d: "asc" | "desc" | null) => ordenarFilasVista(d ? { clave, direccion: d } : null),
    valores: () => valoresDeColumna(clave, pacientes, ctx),
  });
  const columnasFiltrables = columnasVista
    .filter((col) => esFiltrable(col.clave) && !ocultas.includes(col.clave as ClaveVista))
    .map((col) => ({ clave: col.clave as ClaveFiltrable, titulo: col.titulo }));

  return (
    <>
      {impresion.modal}
      {/* ───────── Teléfono y tableta vertical: lista agrupada; la ficha entra empujando ───────── */}
      <div className="lg:hidden">
        <Pantalla
          titulo="Censo"
          subtitulo={`${servicio} · bitácora desde las 07:00 · ${plural(pacientes.length, "paciente", "pacientes")}`}
          izquierda={<AvisoDatosPrueba />}
          acciones={
            <Menu
              etiqueta="Opciones del censo"
              titulo="Censo"
              opciones={[
                {
                  etiqueta: "Imprimir censo",
                  icono: "imprimir",
                  alElegir: () => impresion.abrir("telefono"),
                },
                "separador",
                ...opcionesMedico,
              ]}
              disparador={<Icono nombre="mas-opciones" tamano={20} />}
            />
          }
          encabezado={
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-2 [&>div[role=radiogroup]]:flex-1">
                {pestanas}
                {enMiVista ? (
                  <FiltrosTelefono
                    columnas={columnasFiltrables}
                    filtros={vista.filtros}
                    menu={menuFiltro}
                  />
                ) : null}
              </div>
              {/* Al buscar se esconden las cifras: los resultados quedan arriba del teclado. */}
              <div
                ref={cajaBusqueda}
                className="scroll-mt-16"
                onFocus={() => {
                  setBuscando(true);
                  subirBusqueda();
                }}
                onBlur={() => setBuscando(false)}
              >
                <BarraBusqueda
                  valor={busqueda}
                  alCambiar={setBusqueda}
                  marcador="Buscar nombre, NSS o cama"
                />
              </div>
              {/* Filtros rápidos a la vista, de un toque (punto 18): sin abrir menú. */}
              <ChipsRapidos
                oculto={buscando}
                opciones={[
                  ...(puedeMios
                    ? [
                        {
                          clave: "mios",
                          etiqueta: "Mis pacientes",
                          icono: "persona" as const,
                          activo: mios,
                          alTocar: () => setMios((m) => !m),
                        },
                      ]
                    : []),
                  ...SEGMENTOS_TELEFONO.map((s) => ({
                    clave: s.valor,
                    etiqueta: s.etiqueta,
                    accesible: s.accesible,
                    activo: filtro === s.valor,
                    alTocar: () => setFiltro((f) => (f === s.valor ? "todos" : s.valor)),
                  })),
                  ...(medico
                    ? [
                        {
                          clave: "medico",
                          etiqueta: medicoCorto(ctx.medicos, medico) ?? medico,
                          accesible: `Quitar el filtro de ${medico}`,
                          activo: true,
                          quitar: true,
                          alTocar: () => setMedico(null),
                        },
                      ]
                    : []),
                ]}
              />
            </div>
          }
        >
          <div className="flex flex-col gap-6 pb-8">
            {aviso ? (
              <div className="sticky top-[calc(var(--zona-superior)+3.5rem)] z-10 -mb-3">
                {aviso}
              </div>
            ) : null}
            <AvisoSesionVencida esJefe={esJefe} />
            {buscando || busqueda.trim() ? null : (
              <SinToquesDePaso datos={censo}>
                <FranjaAsignados alAbrir={abrirAsignado} />
              </SinToquesDePaso>
            )}
            {buscando || busqueda.trim() ? null : <Contadores censo={censo} />}
            {verEgresos ? (
              <ListaEgresosDeHoy egresos={egresos} busqueda={busqueda} />
            ) : grupos.length === 0 ? (
              vacio
            ) : (
              <SinToquesDePaso datos={censo}>
                {grupos.map((g) => (
                  <Lista
                    key={g.clave}
                    titulo={
                      <span
                        className={
                          g.clave === "graves" ? "font-semibold text-rojo-texto" : undefined
                        }
                      >
                        {g.titulo} · {g.filas.length}
                      </span>
                    }
                  >
                    {g.filas.map((p) => (
                      <FilaPaciente
                        key={p.estancia_id}
                        p={p}
                        alAbrir={() => setActiva(p.estancia_id)}
                      />
                    ))}
                  </Lista>
                ))}
              </SinToquesDePaso>
            )}
          </div>
        </Pantalla>
      </div>

      {/* ───────── Escritorio: barra de herramientas + tabla densa + inspector ───────── */}
      <div className="hidden min-h-dvh flex-col gap-2 py-2 pr-2 lg:flex">
        <BarraHerramientas
          titulo="Censo"
          subtitulo={
            <>
              {plural(pacientes.length, "paciente", "pacientes")}
              <span className="hidden 2xl:inline"> · bitácora {fechaCorta(censo.desde)} 07:00</span>
            </>
          }
          acciones={
            <>
              <Menu
                etiqueta="Filtrar por estado"
                titulo="Estado"
                compacto
                opciones={opcionesEstado}
                disparador={
                  <span className="inline-flex items-center gap-1.5">
                    <Icono nombre="filtro" tamano={16} />
                    {estado
                      ? estado === "graves"
                        ? "Graves"
                        : estado === "espera"
                          ? "Espera cama"
                          : GRUPO_ESTADO[estado]
                      : "Estado"}
                  </span>
                }
                claseDisparador={claseBotonBarra(estado !== null)}
              />
              <Menu
                etiqueta="Filtrar por médico tratante"
                titulo="Médico tratante"
                compacto
                opciones={opcionesMedico}
                disparador={
                  // Por apellido («Dr. Baeza», decisión 10): el nombre completo empujaba la barra
                  // y recortaba las pestañas rápidas a 1280 px (D6).
                  <span
                    className="inline-flex max-w-[11rem] items-center gap-1.5"
                    title={medico ?? undefined}
                  >
                    <Icono nombre="persona" tamano={16} />
                    <span className="truncate">
                      {medico ? (medicoCorto(ctx.medicos, medico) ?? medico) : "Médico"}
                    </span>
                  </span>
                }
                claseDisparador={claseBotonBarra(medico !== null)}
              />
              {enMiVista ? (
                <PanelColumnas
                  modo="mi_vista"
                  orden={vista.orden.filter((k) => esJefe || k !== COLUMNA_TAREA)}
                  ocultas={vista.ocultas}
                  fijasVisibles={SIEMPRE_PRENDIDAS}
                  alAlternar={alternarColumna}
                  alMover={(clave, destino) => {
                    if (esClaveVista(clave))
                      vc.cambiar((v) => ({ ...v, orden: moverA(v.orden, clave, destino) }));
                  }}
                  alRestablecer={vc.restablecer}
                  restablecida={!vc.personalizada}
                  claseDisparador={claseBotonBarra(false)}
                />
              ) : (
                <PanelColumnas
                  modo={esJefe ? "oficial-jefe" : "oficial-lectura"}
                  orden={orden}
                  ocultas={apagadas}
                  fijasVisibles={SIEMPRE_PRENDIDAS}
                  alAlternar={alternarColumna}
                  alMover={(clave, destino) => {
                    if (esOrdenable(clave)) ordenColumnas.moverEnPanel(clave, destino);
                  }}
                  alRestablecer={() => {
                    ordenColumnas.restablecer();
                    columnasServicio.restablecer();
                  }}
                  restablecida={esOrdenDeFabrica(orden) && sonApagadasDeFabrica(apagadas)}
                  claseDisparador={claseBotonBarra(false)}
                  tarea={
                    esJefe
                      ? {
                          visible: vista.tareaOficial,
                          alAlternar: () =>
                            vc.cambiar((v) => ({ ...v, tareaOficial: !v.tareaOficial })),
                        }
                      : undefined
                  }
                  alIrAMiVista={() => vc.elegirPestana("mi_vista")}
                />
              )}
              <BotonHerramienta
                etiqueta={densidad === "compacta" ? "Densidad cómoda" : "Densidad compacta"}
                onClick={() => setDensidad((d) => (d === "compacta" ? "comoda" : "compacta"))}
                activo={densidad === "comoda"}
              >
                <Icono nombre="densidad" tamano={16} />
              </BotonHerramienta>
              <BotonHerramienta
                etiqueta="Imprimir censo"
                atajo={`${mando}P`}
                onClick={() => impresion.abrir("escritorio")}
                aria-haspopup="dialog"
              >
                <Icono nombre="imprimir" tamano={16} />
                <span aria-hidden="true">Imprimir</span>
              </BotonHerramienta>
              <EnlaceTransicion
                href="/censo/ingresar"
                transicion="presentar"
                className="boton-resorte ml-1 inline-flex h-8 items-center gap-1.5 rounded-[0.5rem] bg-acento-solido px-3 text-pie font-semibold text-sobre-acento"
              >
                <Icono nombre="mas" tamano={15} grosor={2.4} />
                Ingresar
              </EnlaceTransicion>
            </>
          }
        >
          <label className="relative flex h-8 w-[clamp(11rem,17vw,20rem)] items-center rounded-[0.5rem] bg-relleno">
            <span className="sr-only">Buscar en el censo</span>
            <Icono nombre="lupa" tamano={14} className="absolute left-2 text-texto-secundario" />
            <input
              ref={buscador}
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar nombre, NSS o cama"
              className="h-full w-full bg-transparent pr-10 pl-7 text-pie text-texto outline-none placeholder:text-texto-secundario"
            />
            <kbd className="tecla absolute right-1.5">{mando}F</kbd>
          </label>
          {filtros}
        </BarraHerramientas>

        <div className="flex min-w-0 flex-col gap-2">
          <AvisoSesionVencida esJefe={esJefe} />
          <SinToquesDePaso datos={censo}>
            <FranjaAsignados alAbrir={abrirAsignado} />
          </SinToquesDePaso>
          <div className="flex min-h-9 items-center gap-3">
            {pestanas}
            {/* «Mis pacientes» junto a las pestañas: un toque, sin apretar la barra (D6). */}
            {puedeMios ? (
              <button
                type="button"
                aria-pressed={mios}
                data-mis-pacientes=""
                onClick={() => setMios((m) => !m)}
                title={`Solo tus pacientes como tratante · ${misPropios}`}
                className={clases(
                  "boton-resorte relative inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-pie whitespace-nowrap after:absolute after:-inset-1 after:content-['']",
                  mios
                    ? "bg-acento-solido font-semibold text-sobre-acento"
                    : "bg-relleno font-medium text-texto [@media(hover:hover)]:hover:bg-relleno-suave",
                )}
              >
                <Icono nombre="persona" tamano={15} grosor={2.2} />
                Mis pacientes
                <span className="tabular-nums opacity-80">{misPropios}</span>
              </button>
            ) : null}
            {aviso ? <div className="min-w-0 flex-1">{aviso}</div> : <span className="flex-1" />}
            {enMiVista && !aviso ? (
              <span className="shrink-0 pr-2 text-leyenda text-texto-secundario">
                {vc.editable ? "Solo para ti · se guarda sola" : "Elige tu nombre para guardarla"}
              </span>
            ) : null}
          </div>
          {verEgresos ? (
            <TablaEgresosDeHoy
              egresos={egresos}
              busqueda={busqueda}
              densidad={densidad}
              alCopiar={(m) => piso.avisar({ titulo: m, icono: "copiar", tono: "verde" })}
            />
          ) : (
            <SinToquesDePaso datos={censo}>
              <TablaDatos
                key={vc.pestana}
                titulo="Pacientes del censo (datos de prueba)"
                columnas={columnasVista}
                filas={visibles}
                claveFila={(p) => p.estancia_id}
                ocultas={ocultas}
                densidad={densidad}
                seleccion={seleccion}
                alCambiarSeleccion={setSeleccion}
                activa={activa}
                alActivar={abrirEnEscritorio}
                textoFila={textoCopia}
                encabezadoCopia={ENCABEZADO_COPIA}
                alCopiar={(m) => piso.avisar({ titulo: m, icono: "copiar", tono: "verde" })}
                etiquetaFila={etiquetaFila}
                orden={ordenTabla}
                alCambiarOrden={
                  enMiVista
                    ? (o) =>
                        ordenarFilasVista(
                          o && esFiltrable(o.clave)
                            ? { clave: o.clave, direccion: o.direccion }
                            : null,
                        )
                    : setOrdenOficial
                }
                colapsadas={colapsadas}
                alAlternarColapso={alternarColapso}
                accionEncabezado={
                  enMiVista
                    ? (col) =>
                        esFiltrable(col.clave) ? (
                          <BotonFiltroColumna
                            titulo={col.titulo}
                            {...menuFiltro(col.clave)}
                            alColapsar={() => alternarColapso(col.clave)}
                          />
                        ) : null
                    : undefined
                }
                alMoverColumna={esJefe || enMiVista ? moverColumna : undefined}
                altoMaximo="calc(100dvh - 9.5rem)"
                vacio={vacio}
              />
            </SinToquesDePaso>
          )}

          <div className="flex h-5 items-center gap-x-4 overflow-hidden px-2 text-leyenda whitespace-nowrap text-texto-secundario">
            <ul className="flex list-none items-center gap-3 pl-0 xl:gap-4">
              {[
                ["Hospitalizados", c.hospitalizados],
                ["Ingresos ayer", c.ingresos],
                // Los de «Egresos de hoy» (desde el corte de las 07:00, 1376): el mismo número que la lista.
                ["Egresos", egresos ? egresos.egresos.length : "—"],
                ["Por egresar", c.pendientesDeEgresar],
                ["Estancia > 7 d", c.estanciaProlongada.numero],
                ["Cirugías ayer", c.cirugiasRealizadas],
              ].map(([t, n]) => (
                <li key={t as string} className="flex items-baseline gap-1">
                  <b className="text-subencabezado font-bold text-texto tabular-nums">{n}</b>
                  {t}
                </li>
              ))}
              {c.ocupacion.porcentaje !== null ? (
                <li
                  data-aviso={c.ocupacion.sobreocupacion ? "sobreocupacion" : undefined}
                  className={`flex items-baseline gap-1 ${c.ocupacion.sobreocupacion ? "text-naranja-texto" : ""}`}
                >
                  <b
                    className={`text-subencabezado font-bold tabular-nums ${
                      c.ocupacion.sobreocupacion ? "text-naranja-texto" : "text-texto"
                    }`}
                  >
                    {Math.round(c.ocupacion.porcentaje)} %
                  </b>
                  {/* Camas propias ocupadas; con sobreocupación, la carga real (0243). */}
                  {c.ocupacion.sobreocupacion
                    ? `ocupación · carga real ${c.ocupacion.cargaReal ?? ""} %`
                    : "ocupación"}
                </li>
              ) : null}
            </ul>
            <span aria-hidden="true" className="h-3 w-px bg-separador" />
            <span className="tabular-nums">
              {verEgresos
                ? `${egresosVisibles} visibles`
                : seleccion.size > 0
                  ? `${seleccion.size} seleccionado${seleccion.size === 1 ? "" : "s"}`
                  : `${visibles.length} visibles`}
            </span>
            <span className="flex items-center gap-1">
              <kbd className="tecla">{mando}C</kbd> copia la selección como tabla
            </span>
            <span className="hidden items-center gap-1 2xl:flex">
              <kbd className="tecla">↑</kbd>
              <kbd className="tecla">↓</kbd> moverse · <kbd className="tecla">↵</kbd> abrir
            </span>
          </div>
        </div>
      </div>

      {esJefe && agregarA ? (
        <AgregarPendiente
          abierto={agregarA.abierto}
          // Se queda en ese paciente: si no se guardó, lo escrito regresa a su hoja.
          alCerrar={() => setAgregarA((a) => a && { ...a, abierto: false })}
          p={agregarAhora ?? agregarA.p}
          egresado={!agregarAhora}
        />
      ) : null}

      <TarjetaPaciente
        p={elegido}
        lista={listaTarjeta}
        alElegir={setActiva}
        alCerrar={() => setActiva(null)}
        volverEtiqueta="Censo"
      />
    </>
  );
}

/** El orden de fábrica de la tabla oficial: por estado. */
const ORDEN_OFICIAL: Orden = { clave: "estado", direccion: "asc" };

/** Segmentos de la barra que en el teléfono van como chips (sin «Todos»: se quita con otro toque). */
const SEGMENTOS_TELEFONO: { valor: Filtro; etiqueta: string; accesible?: string }[] = [
  { valor: "pendientes", etiqueta: "Con pendientes" },
  { valor: "estancia", etiqueta: "+7 días", accesible: "Estancia mayor de 7 días" },
  { valor: "sin_actualizar", etiqueta: "Sin actualizar", accesible: "Sin actualizar hoy" },
  { valor: "egresos", etiqueta: "Egresos", accesible: "Egresos de hoy" },
];

/**
 * Chips de filtro rápido del teléfono, en una fila que se desliza de lado (punto 18 del 2 dic):
 * un toque prende, otro apaga. Llegan hasta las orillas de la pantalla, como en iOS.
 */
function ChipsRapidos({
  opciones,
  oculto,
}: {
  /** Mientras se escribe en la búsqueda (el teclado está arriba): fuera, para dejar sitio. */
  oculto?: boolean;
  opciones: {
    clave: string;
    etiqueta: string;
    accesible?: string;
    icono?: "persona";
    activo: boolean;
    quitar?: boolean;
    alTocar: () => void;
  }[];
}) {
  return (
    <div
      role="group"
      aria-label="Filtros rápidos"
      data-chips-rapidos=""
      hidden={oculto}
      className="-mx-4 flex gap-2 overflow-x-auto overscroll-x-contain px-4 py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {opciones.map((o) => (
        <button
          key={o.clave}
          type="button"
          aria-pressed={o.quitar ? undefined : o.activo}
          aria-label={o.accesible}
          data-chip={o.clave}
          onClick={o.alTocar}
          className={clases(
            "boton-resorte inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-subencabezado whitespace-nowrap",
            o.activo ? "bg-acento-solido font-semibold text-sobre-acento" : "bg-relleno text-texto",
          )}
        >
          {o.icono ? <Icono nombre={o.icono} tamano={15} grosor={2.2} /> : null}
          {o.etiqueta}
          {o.quitar ? <Icono nombre="cruz" tamano={12} grosor={2.6} /> : null}
        </button>
      ))}
    </div>
  );
}

function claseBotonBarra(activo: boolean) {
  return clases(
    "boton-resorte texto-sobre-vidrio relative inline-flex h-8 items-center rounded-[0.5rem] px-2 text-pie font-medium after:absolute after:-inset-1.5 after:content-[''] [@media(hover:hover)]:hover:bg-relleno",
    activo ? "bg-acento-suave text-acento" : "text-texto",
  );
}

/** Fila del teléfono: una línea de datos y como máximo una etiqueta (jerarquía 29-nov). */
function FilaPaciente({ p, alAbrir }: { p: PacienteDelCenso; alAbrir: () => void }) {
  const faltan = faltanDelIngreso(p);
  const semaforo = semaforoDe(p);
  const paraTi = marcaParaTi(useAsignados().porEstancia.get(p.estancia_id) ?? []);
  // Lo que dicen las burbujas también va en el nombre de la fila (lector de pantalla, teclado).
  const alertas = [
    paraTi ? paraTi.toLowerCase() : null,
    semaforo && p.semaforo.motivos.length
      ? `${tituloSemaforo(semaforo)}: ${p.semaforo.motivos.map((m) => sinPrefijoFalta(m.texto)).join(", ")}`
      : null,
    p.paciente.alergias.length ? `alergia: ${p.paciente.alergias.join(", ")}` : null,
    p.anticoagulante ? "anticoagulado" : null,
    p.manejo_conjunto ? textoManejoConjunto(p.manejo_conjunto) : null,
    p.recienIngresado ? "recién ingresado" : null,
    textoPorCompletar(faltan)?.toLowerCase(),
  ].filter(Boolean);
  const datos = (
    <span>
      {p.paciente.edad} a · {p.paciente.sexo ?? "—"} ·{" "}
      <span className={p.estanciaProlongada ? "font-semibold text-naranja-texto" : undefined}>
        {p.dias_estancia} d
      </span>{" "}
      · {textoDiagnostico(p)}
    </span>
  );
  return (
    <FilaLista
      onClick={alAbrir}
      etiqueta={`${p.paciente.nombre}, ${textoCama(p.cama, camaAjena(p), p.espera_cama, !!p.fuera)}${p.pendientes.length ? `, ${plural(p.pendientes.length, "pendiente", "pendientes")}` : ""}${alertas.length ? `, ${alertas.join("; ")}` : ""}`}
      inicio={
        <span className="relative inline-flex shrink-0">
          <CajaCama cama={p.cama} ajena={camaAjena(p)} fuera={!!p.fuera} espera={p.espera_cama} />
          {semaforo ? (
            // La fila es un botón: el semáforo abre su burbuja con un toque (no la ficha).
            <BurbujaSemaforo
              p={p}
              estado={semaforo}
              dentroDeControl
              className="absolute -top-1 -right-1 after:absolute after:-inset-2.5 after:content-['']"
            />
          ) : null}
        </span>
      }
      titulo={
        // El nombre nunca compite por ancho con las insignias (el jefe, 6 dic: la 304 «salía sin
        // nombre»). En el teléfono va en su propio renglón y las insignias debajo; desde `sm`,
        // en uno solo mientras quepa, y si no, las insignias bajan y el nombre conserva el ancho.
        <span
          data-titulo-paciente=""
          className="flex min-w-0 flex-col items-start gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-2"
        >
          <NombrePaciente nombre={p.paciente.nombre} className="font-semibold" />
          <span
            data-insignias-paciente=""
            className="flex max-w-full flex-wrap items-center gap-x-2 gap-y-1 empty:hidden"
          >
            {p.recienIngresado ? <MarcaRecienIngresado /> : null}
            <MarcaPorCompletar faltan={faltan} />
            <MarcaCadera p={p} dentroDeControl />
            <MarcaReprogramar texto={p.sugerirReprogramar} dentroDeControl />
            <MarcaSinProtocolo
              leyenda={leyendaSinProtocolo(p.protocolo)}
              faltan={(p.protocolo?.sin_protocolo_completo?.faltan ?? []).map((x) => x.texto)}
              dentroDeControl
            />
            <MarcaSinProtocolo
              leyenda={leyendaLabsAlterados(p.protocolo)}
              faltan={(p.protocolo?.labs_alterados?.registrado ?? []).map((x) => x.texto)}
              etiqueta="Labs alterados"
              dentroDeControl
            />
            <MarcaLabsAlterados
              motivos={
                p.labs_alterados?.alterado ? p.labs_alterados.motivos.map((x) => x.texto) : null
              }
              dentroDeControl
            />
            <AlertasClinicasConBurbuja p={p} dentroDeControl />
          </span>
        </span>
      }
      detalle={conComparteCama(
        p,
        // Lo asignado a quien mira (0595) va arriba de la línea de datos: el nombre no se encoge.
        paraTi ? (
          <span className="flex min-w-0 flex-col items-start gap-0.5">
            <MarcaParaTi estanciaId={p.estancia_id} />
            {!p.fuera && !p.espera_cama && p.manejo_conjunto ? (
              <MarcaConjunto conjunto={p.manejo_conjunto} />
            ) : null}
            {p.fuera ? (
              <MarcaFueraFila f={p.fuera} sinCama={fueraSinCama(p)} className="max-w-full" />
            ) : p.espera_cama ? (
              <MarcaEsperaFila
                e={p.espera_cama}
                completa={faltan.length > 0}
                className="max-w-full"
              />
            ) : (
              datos
            )}
          </span>
        ) : // Fuera de la unidad: la marca ocupa la línea de datos (su cama apartada, o "sin cama").
        p.fuera ? (
          <MarcaFueraFila f={p.fuera} sinCama={fueraSinCama(p)} className="max-w-full" />
        ) : p.espera_cama ? (
          <MarcaEsperaFila e={p.espera_cama} completa={faltan.length > 0} className="max-w-full" />
        ) : p.manejo_conjunto ? (
          <span className="flex min-w-0 flex-col items-start gap-0.5">
            <MarcaConjunto conjunto={p.manejo_conjunto} />
            {datos}
          </span>
        ) : (
          datos
        ),
      )}
      accesorio={
        p.pendientes.length > 0 || totalAdjuntos(p) > 0 ? (
          <span className="flex items-center gap-2">
            {/* Prioritario del jefe (0380): bandera roja con su palabra para el lector. */}
            {p.pendientes.some((x) => x.prioritario) ? (
              <span
                data-marca-prioritario=""
                title="El jefe marcó esto como prioritario"
                className="inline-flex size-6 items-center justify-center rounded-full bg-rojo-suave text-rojo-texto"
              >
                <Icono nombre="bandera" tamano={13} grosor={2.6} />
                <span className="sr-only">Prioritario del jefe</span>
              </span>
            ) : null}
            <MarcaAdjuntos p={p} dentroDeControl />
            {p.pendientes.length > 0 ? (
              <Burbuja
                cantidad={p.pendientes.length}
                tono="neutro"
                etiqueta={plural(p.pendientes.length, "pendiente", "pendientes")}
              />
            ) : null}
          </span>
        ) : undefined
      }
    />
  );
}

/** Celda de cama de quien espera: "URG · Camilla 4", "REC" (abreviado) y su tiempo debajo. */
function CeldaEspera({ p }: { p: PacienteDelCenso }) {
  const piso = usePiso();
  const e = p.espera_cama!;
  return (
    <span
      data-celda-espera=""
      data-lugar={lugarDe(e)}
      className="inline-flex max-w-full min-w-0 flex-col leading-tight font-semibold text-naranja-texto"
      title={textoEsperaCama(e)}
    >
      <span className="truncate">
        <span className="sr-only">Espera cama · </span>
        {lugarEspera(e)}
      </span>
      <span className="text-pie font-normal text-texto-secundario">
        <TiempoEspera e={e} umbral={piso.umbralEspera} />
      </span>
    </span>
  );
}

/**
 * Reloj de la meta de tiempo (fractura de cadera; decisión del dueño, 1 dic): las horas que lleva
 * desde la llegada (o el ingreso) mientras no entra a quirófano. Discreta; en atención al acercarse
 * (amarillo, 24 h de fábrica) y al pasar la meta (rojo, 48 h).
 */
function MarcaCadera({
  p,
  dentroDeControl = false,
}: {
  p: PacienteDelCenso;
  dentroDeControl?: boolean;
}) {
  const r = p.relojMeta;
  if (!r || r.detenido) return null;
  return (
    <BurbujaIcono
      titulo={r.nombre}
      texto={`${Math.floor(r.horas)} h desde la llegada, sin entrar a quirófano.`}
      dentroDeControl={dentroDeControl}
    >
      <span
        data-reloj-cadera={r.nivel}
        className={clases(
          "inline-flex shrink-0 items-center gap-0.5 text-pie tabular-nums",
          r.nivel === "rojo"
            ? "font-semibold text-rojo-texto"
            : r.nivel === "amarillo"
              ? "font-semibold text-naranja-texto"
              : "text-texto-secundario",
        )}
      >
        <Icono nombre="reloj" tamano={12} grosor={2.2} />
        {Math.floor(r.horas)} h
      </span>
    </BurbujaIcono>
  );
}

/**
 * Médico tratante por apellido («Dra. Cámara»; el nombre completo en el título); si es temporal
 * (residente), «R2 · Guardia A · temporal» debajo.
 */
function CeldaMedico({
  p,
  medicos,
}: {
  p: PacienteDelCenso;
  medicos: ReadonlyMap<string, string>;
}) {
  const t = p.medico_tratante;
  const corto = medicoCorto(medicos, t?.nombre);
  if (!t && faltanDelIngreso(p).includes("tratante"))
    return <span className="text-naranja-texto">{TRATANTE_POR_ELEGIR}</span>;
  if (!t?.temporal) return <span title={t?.nombre ?? undefined}>{corto ?? ""}</span>;
  return <CeldaTemporal id={t.id} nombre={corto} completo={t.nombre} />;
}

/**
 * Todos los pendientes, completos y en el mismo bloque (punto 12): cada uno en su chip discreto,
 * uno tras otro, partiendo renglón solo cuando ya no caben. El nuevo lleva el acento.
 */
function CeldaPendientes({ p }: { p: PacienteDelCenso }) {
  const vistos = useVistos();
  const guardandose = useEnCaminoDe(p);
  if (p.pendientes.length === 0 && guardandose.length === 0)
    return <span className="text-texto-secundario">—</span>;
  return (
    // Fluyen como texto (en línea, no en bloques): cada renglón se llena antes de pasar al
    // siguiente, así diez pendientes caben en pocas líneas; un pendiente largo puede partirse y
    // su fondo sigue en el renglón nuevo.
    <ul
      aria-label={plural(p.pendientes.length, "pendiente", "pendientes")}
      className="list-none pl-0 leading-[22px]"
      data-pendientes=""
    >
      {/* El prioritario del jefe (0380) va primero, en rojo y con su palabra; ningún filtro ni
          pliegue lo esconde. «Del jefe» sin prioridad sigue como cualquiera. */}
      {p.pendientesTexto
        .map((t, i) => ({ t, x: p.pendientes[i], i }))
        .sort(
          (a, b) =>
            Number(Boolean(b.x?.prioritario)) - Number(Boolean(a.x?.prioritario)) || a.i - b.i,
        )
        .map(({ t, x, i }) => {
          const nuevo = x ? sigueNuevo(x, vistos) : false;
          const prioritario = x?.prioritario ?? null;
          return (
            <li
              key={x?.id ?? i}
              data-pendiente-prioritario={prioritario ? "" : undefined}
              title={prioritario ? "El jefe marcó esto como prioritario" : undefined}
              className={clases(
                "mr-1 inline rounded-[5px] px-1.5 py-[2px] [box-decoration-break:clone] [-webkit-box-decoration-break:clone]",
                // Los cortos no se parten («Tele de tórax» entero); los largos sí, para no dejar huecos.
                t.length <= 34 && "whitespace-nowrap",
                prioritario
                  ? "bg-rojo-suave font-semibold text-rojo-texto"
                  : nuevo
                    ? "bg-acento-suave font-medium text-acento"
                    : "bg-relleno-suave text-texto",
              )}
            >
              {prioritario ? (
                <Icono
                  nombre="bandera"
                  tamano={11}
                  grosor={2.6}
                  className="mr-1 inline align-[-1px]"
                />
              ) : null}
              {t}
              {prioritario ? <span className="sr-only"> (prioritario del jefe)</span> : null}
              {nuevo ? <span className="sr-only"> (nuevo)</span> : null}
            </li>
          );
        })}
      {guardandose.map((x) => (
        <li
          key={x.id}
          data-en-camino={x.id}
          className="mr-1 inline rounded-[5px] px-1.5 py-[2px] text-texto-secundario [box-decoration-break:clone] [-webkit-box-decoration-break:clone]"
        >
          <IndicadorActividad className="mr-1 inline align-[-2px]" />
          Guardando · {x.descripcion}
        </li>
      ))}
    </ul>
  );
}

function CeldaTemporal({
  id,
  nombre,
  completo,
}: {
  id: string;
  nombre: string | null;
  completo: string | null;
}) {
  const detalles = useDetallesPersonal();
  return (
    <span className="flex min-w-0 flex-col leading-tight" data-tratante-temporal="">
      <span className="truncate" title={completo ?? undefined}>
        {nombre ?? ""}
      </span>
      <span className="truncate text-leyenda text-texto-secundario">
        {[detalles[id], "temporal"].filter(Boolean).join(" · ")}
      </span>
    </span>
  );
}

/** La marca "Espera cama · …" con el umbral del jefe. */
function MarcaEsperaFila(props: Omit<Parameters<typeof MarcaEspera>[0], "umbral">) {
  const piso = usePiso();
  return <MarcaEspera {...props} umbral={piso.umbralEspera} />;
}

/** La marca "Fuera · …" con el umbral del jefe (contexto del piso). */
function MarcaFueraFila(props: Omit<Parameters<typeof MarcaFuera>[0], "umbral">) {
  const piso = usePiso();
  return <MarcaFuera {...props} umbral={piso.umbralFuera} />;
}

function totalAdjuntos(p: PacienteDelCenso): number {
  return (p.adjuntos?.estudios ?? 0) + (p.adjuntos?.documentos ?? 0);
}

/** Discreto: clip gris con el número de estudios y documentos (conteo del servidor). */
function MarcaAdjuntos({
  p,
  dentroDeControl = false,
}: {
  p: PacienteDelCenso;
  dentroDeControl?: boolean;
}) {
  const n = totalAdjuntos(p);
  if (n === 0) return null;
  const e = p.adjuntos?.estudios ?? 0;
  const d = p.adjuntos?.documentos ?? 0;
  const texto = [
    e ? `${e} ${e === 1 ? "estudio" : "estudios"}` : null,
    d ? `${d} ${d === 1 ? "documento" : "documentos"}` : null,
  ]
    .filter(Boolean)
    .join(" y ");
  return (
    <BurbujaIcono titulo="Adjuntos" texto={`Tiene ${texto}.`} dentroDeControl={dentroDeControl}>
      <span
        role="img"
        aria-label={`Tiene ${texto}`}
        className="inline-flex shrink-0 items-center gap-0.5 text-pie text-texto-secundario tabular-nums"
      >
        <Icono nombre="clip" tamano={13} grosor={2.2} />
        {n}
      </span>
    </BurbujaIcono>
  );
}

/** Encabezado del censo en el teléfono: tres cifras que importan, sin colores de alarma. */
function Contadores({ censo }: { censo: CensoDelDia }) {
  const c = censo.contadores;
  const datos: [number | string, string][] = [
    [c.hospitalizados, "Internados"],
    [c.ingresos, "Ingresos ayer"],
    [c.pendientesDeEgresar, "Por egresar"],
  ];
  return (
    <div className="grid grid-cols-3 gap-2.5">
      {datos.map(([n, t]) => (
        <div
          key={t}
          className="esquina-continua flex flex-col rounded-grupo bg-superficie px-4 py-3"
        >
          <span className="text-titulo-1 text-texto tabular-nums">{n}</span>
          <span className="truncate text-pie text-texto-secundario">{t}</span>
        </div>
      ))}
    </div>
  );
}

/** Título de la burbuja del semáforo prequirúrgico: «Le falta», «No operable», «Listo». */
function tituloSemaforo(estado: "verde" | "amarillo" | "rojo"): string {
  return estado === "amarillo" ? "Le falta" : estado === "rojo" ? "No operable" : "Listo";
}

/**
 * Semáforo prequirúrgico con su burbuja (punto 32): título corto y la lista limpia («Le falta» ·
 * «hemoglobina · tiempo de protrombina · plaquetas»), no «Le falta algo. Le falta: Falta…».
 */
function BurbujaSemaforo({
  p,
  estado,
  dentroDeControl = false,
  className,
}: {
  p: PacienteDelCenso;
  estado: "verde" | "amarillo" | "rojo";
  dentroDeControl?: boolean;
  className?: string;
}) {
  const lista = p.semaforo.motivos.map((m) => sinPrefijoFalta(m.texto));
  return (
    <BurbujaIcono
      titulo={tituloSemaforo(estado)}
      lista={lista}
      texto={
        lista.length === 0 && estado === "verde" ? "Protocolo completo para programar." : undefined
      }
      dentroDeControl={dentroDeControl}
      className={className}
      datos={{ "data-semaforo": estado }}
    >
      <SimboloSemaforo
        estado={estado}
        className={dentroDeControl ? "size-3.5 rounded-full ring-2 ring-superficie" : "size-4"}
      />
    </BurbujaIcono>
  );
}

/** Alergia y anticoagulante como íconos con su burbuja (tabla y teléfono). */
function AlertasClinicasConBurbuja({
  p,
  dentroDeControl = false,
}: {
  p: PacienteDelCenso;
  dentroDeControl?: boolean;
}) {
  return (
    <>
      {p.paciente.alergias.length > 0 ? (
        <BurbujaIcono
          titulo="Alergia"
          lista={p.paciente.alergias}
          dentroDeControl={dentroDeControl}
          datos={{ "data-burbuja-de": "alergia" }}
        >
          <AlertaClinica
            forma="icono"
            tamano="chico"
            tipo="alergia"
            detalle={p.paciente.alergias.join(", ")}
            sinTitulo
          />
        </BurbujaIcono>
      ) : null}
      {p.anticoagulante ? (
        <BurbujaIcono
          titulo="Anticoagulado"
          texto={p.anticoagulante_detalle ?? undefined}
          dentroDeControl={dentroDeControl}
          datos={{ "data-burbuja-de": "anticoagulante" }}
        >
          <AlertaClinica
            forma="icono"
            tamano="chico"
            tipo="anticoagulante"
            detalle={p.anticoagulante_detalle ?? undefined}
            sinTitulo
          />
        </BurbujaIcono>
      ) : null}
    </>
  );
}

const CUADRO_CHICO = "[&>span]:size-[18px]! [&>span]:rounded-[5px]!";

/** Los íconos junto al nombre en la tabla (grave, alergia, anticoagulante, traslado, sin actualizar). */
function AlertasDeFila({ p }: { p: PacienteDelCenso }) {
  return (
    <>
      {p.grave ? (
        <BurbujaIcono
          titulo="Grave"
          texto={p.grave_motivo ?? undefined}
          datos={{ "data-burbuja-de": "grave" }}
        >
          <Indicador
            icono="atencion"
            tono="rojo"
            texto={`Grave: ${p.grave_motivo ?? ""}`}
            soloIcono
            sinTitulo
            className={CUADRO_CHICO}
          />
        </BurbujaIcono>
      ) : null}
      <AlertasClinicasConBurbuja p={p} />
      {p.envio_tercer_nivel ? (
        <BurbujaIcono
          titulo="Traslado a otra unidad"
          texto={p.envio_tercer_nivel.folio ? `Folio ${p.envio_tercer_nivel.folio}` : undefined}
        >
          <Indicador
            icono="enviar"
            tono="indigo"
            texto="Traslado a otra unidad"
            soloIcono
            sinTitulo
            className={CUADRO_CHICO}
          />
        </BurbujaIcono>
      ) : null}
      {p.faltaActualizacionHoy ? (
        <BurbujaIcono titulo="Sin actualizar hoy" texto="Nadie lo ha actualizado en esta bitácora.">
          <Indicador
            icono="reloj"
            tono="amarillo"
            texto="Sin actualizar hoy"
            soloIcono
            sinTitulo
            className={CUADRO_CHICO}
          />
        </BurbujaIcono>
      ) : null}
    </>
  );
}
