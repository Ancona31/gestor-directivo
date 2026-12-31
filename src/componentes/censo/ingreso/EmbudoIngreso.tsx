"use client";

/**
 * Embudo de INGRESO real (maqueta aprobada docs/maquetas/embudos-ingreso.html): las cuatro vías
 * contra Supabase, con la lógica de src/lib/dominio/censo y los envoltorios de src/lib/datos/censo.
 * Una pregunta por pantalla; al tocar una opción avanza sola; "Ir al resumen" en cuanto están
 * los obligatorios; resumen editable con un solo confirmar; borrador que se retoma.
 */
import { enOrden } from "@/app/(personal)/_piso/cierres-en-orden";
import { useRouter } from "next/navigation";
import { SESION_VENCIDA, sesionVencida } from "./Estados";
import {
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { flushSync } from "react-dom";
import { fechaEnZona, paredEnZona } from "@/lib/dominio/fechas";
import { useCuidarDia, useReloj, useUltimo, type Reloj } from "@/componentes/RelojDelHospital";
import {
  AlertaEnLinea,
  Aviso,
  BloqueRiesgo,
  Boton,
  BotonPie,
  CampoEmbudo,
  CapaProceso,
  Insignia,
  CasillaEmbudo,
  CasillasConNinguna,
  EmbudoGuiado,
  EncabezadoGrupo,
  EstadoResumen,
  FichaResumen,
  FilaResumen,
  GrupoOpcionesEmbudo,
  GrupoResumen,
  Icono,
  OpcionEmbudo,
  PendientesResumen,
  SegmentosCampo,
  SugerenciasTexto,
  TarjetaEleccion,
  TarjetaNota,
  avanzarFlujo,
  desmarcarPasos,
  editarDesdeResumen,
  estadoFlujoValido,
  guardarBorrador,
  anotarReanudar,
  olvidarReanudar,
  tomarReanudar,
  iniciarFlujo,
  irAlResumen,
  leerBorradores,
  marcarPaso,
  pasosRestantes,
  posicionEnFlujo,
  prefiereMenosMovimiento,
  quitarBorrador,
  retrocederFlujo,
  type Borrador,
  type EstadoFlujo,
  type TonoCampo,
} from "@/componentes/ui";
import {
  motivoDeCampo,
  TEXTOS_CONFIGURANDO,
  useLecturaDeCartilla,
} from "@/componentes/cartilla/LectorCartilla";
import {
  leerConLectorLocal,
  precargarLectorLocal,
  type RespuestaLectura,
} from "@/lib/cartilla/cliente";
import type { DatosParaIngreso, PacientePorNss } from "@/lib/datos/censo/ingreso";
import { ZONA_HORARIA } from "@/lib/dominio/fechas";
import {
  COMPLEMENTO_MAX,
  ETIQUETA_LADO,
  repiteDescripcionOficial,
  formatoDiagnostico,
  formatoProcedimiento,
  ladoDeTexto,
  ETIQUETA_RESULTADO_VALORACION,
  MOTIVOS_GRAVE,
  type ViaIngreso,
} from "@/lib/dominio/censo";
import { pantallaComentario } from "./ComentarioValoracion";
import { HojaSinEstudio } from "./HojaSinEstudio";
import { OpcionesAntecedente, TEXTO_PREGUNTA } from "./OpcionesAntecedente";
import { OpcionesLado } from "./OpcionesLado";
import {
  VERSION_BORRADOR,
  borradoresVisibles,
  datosDeBorrador,
  marcarConfirmado,
  type ContenidoBorrador,
} from "./borrador-ingreso";
import { validarAgregado } from "@/lib/dominio/agregado";
import { MENSAJE_VERIFICADOR_NSS, validarNss, validarNssCaptura } from "@/lib/dominio/nss";
import {
  buscarCirugiasLigables,
  buscarPorNss,
  confirmarIngreso,
  type ClavesIngreso,
} from "@/app/(personal)/censo/ingresar/acciones";
import { BuscadorProcedimiento } from "@/componentes/quirofano/BuscadorProcedimiento";
import { nombreDelCatalogo } from "@/lib/dominio/quirofano/cie";
import { fechaDiaMes } from "@/lib/dominio/quirofano/dia";
import { PETICION_DEL_BASE, TOPE_RAZON_DEL_BASE } from "@/lib/dominio/censo/peticion-del-base";
import { EXPLICACION_COMPLEMENTO } from "@/lib/dominio/complemento";
import { useBuscadorDiagnosticos } from "@/componentes/censo/useBuscadorDiagnosticos";
import { buscarOperacionExterna } from "@/lib/servidor/quirofano/solicitud-externa";
import { MOTIVOS_URGENCIA, nombreMotivo } from "@/lib/dominio/quirofano/urgencias";
import {
  CRONICAS,
  ESTUDIOS_PROTOCOLO,
  LABS_ESPECIALES_OPCIONES,
  MOTIVOS_EVOLUCION_POSQX,
  motivoDeEvolucion,
  MOTIVOS_OTRO_SERVICIO,
  PEDIDO_HB_POSQX,
  PEDIDO_HB_POSQX_FABRICA,
  SERVICIOS_ORIGEN,
  SIN_IR_AL_RESUMEN,
  VIAS,
  agregadoDe,
  agregadoNuevoOk,
  agregadoOk,
  complementoOk,
  complementoDxOk,
  conciliarConocido,
  familiarParecido,
  conocerPaciente,
  precargadosAlConocer,
  esReingreso,
  nombreDe,
  soltarConocido,
  type ConsultaNss,
  type PacienteConocido,
  conProtocolo,
  datosEnBlanco,
  definicionIngreso,
  definicionesLabs,
  flujoAlRetomar,
  edadDe,
  eligeTratante,
  cirujanosDelPosquirurgico,
  medicoDelPosquirurgico,
  estadoPrevisto,
  formatoLab,
  hbPosqxSugerida,
  mayorPorRegla,
  identidadOk,
  labsDelIngreso,
  labsDe,
  hbpqDe,
  problemaBateriaIngreso,
  lineaResuelto,
  alternarEstudio,
  resultadoValoracion,
  textoNingunoTodavia,
  valoracionesDelIngreso,
  VALORACIONES_PROTOCOLO,
  nombreOk,
  nssOk,
  obligatoriosOk,
  obligatoriosSalvoMaterial,
  razonDelBaseOk,
  operacionOk,
  materialOk,
  pedidoHbPosqx,
  pendientesPrevistos,
  preqSugerido,
  textoFuente,
  tiroides,
  tratanteMostrado,
  type ClaveTeclado,
  type DatosEmbudoIngreso,
  esperaDetalleDe,
  lugarEsperaDe,
  textoEsperaCamaIngreso,
  TRATAMIENTO_DE_PROPOSITO,
  cirugiaALigar,
  ligablesDelProposito,
  alCambiarDePersona,
  pasoPorLigar,
  suspendidaALigar,
  suspendidasAparte,
  pideMaterial,
  posoperadoDeExterna,
  urgenciaRegistrada,
  urgenciaSinRegistro,
} from "./flujo-ingreso";
import { DetalleEspera } from "@/componentes/censo/LugarEspera";
import {
  LARGO_MAXIMO_CAMA,
  NOMBRE_LUGAR_ESPERA,
  OPCIONES_CARGO,
  type LugarEspera,
} from "@/lib/dominio/censo";
import {
  AtajosFecha,
  CapturaBateria,
  atajoMarcado,
  conAtajo,
  type JuicioRenglon,
} from "@/componentes/censo/bateria/CapturaBateria";
import {
  bateriaTieneValores,
  horaCorta,
  instanteDeHoraPasada,
  textoDia,
  textoFecha,
  atajoDeFecha,
  ETIQUETA_ATAJO,
  valoresBateria,
  type BorradorBateria,
  esRenglonClasico,
  type FijoBateria,
} from "@/lib/dominio/censo";
import { FotoHoja } from "@/componentes/censo/bateria/FotoHoja";
import { RecorteDocumento } from "@/componentes/fotos/RecorteDocumento";
import { claveDeCama, modoDeRecorte } from "@/lib/dominio/censo";
import { useFotoComoPdf } from "@/componentes/fotos/useFotoComoPdf";
import { RanurasDeEstudio, type FotoTomada } from "@/componentes/fotos/RanurasDeEstudio";
import { useFotosDeEstudio } from "@/componentes/fotos/useFotosDeEstudio";
import { cerrarEstudioConFotosAccion } from "@/app/(personal)/_piso/acciones-adjuntos";
import {
  MAX_MOTIVO_SIN_ESTUDIO,
  estudioContestado,
  lineaDeEstudio,
  motivoOtroValido,
  type EstudioCapturado,
} from "@/lib/dominio/censo/estudios-de-imagen";
import { abrirCamara, abrirGaleria } from "@/app/(personal)/_piso/FotoDePendiente";
import { liberarEsaCamaAccion } from "@/app/(personal)/censo/[estancia]/acciones-salidas";
import { CamasApartadas, falloAlLiberar } from "@/componentes/censo/salidas/CamasApartadas";
import { camaApartadaDe } from "@/componentes/censo/salidas/camas-apartadas";
import {
  tituloDeError,
  fallaDeAccionCallada,
  noSabemos,
  TEXTO_SIN_RESPUESTA,
} from "@/lib/navegacion/acciones";
import { conTope, soloLeer } from "@/lib/navegacion/fila";

const buscarOperacionExternaConTope = conTope(buscarOperacionExterna);

const ESPERA_TOQUE = 170;

interface Estado {
  d: DatosEmbudoIngreso;
  flujo: EstadoFlujo;
  dir: 1 | -1 | 0;
  /** Texto del teclado numérico del paso actual. */
  kp: string;
  /** Esperando el avance automático (no se aceptan más toques). */
  ocupado: boolean;
  notaYa: boolean;
  riesgo: { titulo: string; subtitulo: string; detalle: string } | null;
}

type Accion =
  | {
      tipo: "cambiar";
      cambio: (d: DatosEmbudoIngreso) => DatosEmbudoIngreso;
      /** Pasos que dejan de estar resueltos y los que pasan a venir ya resueltos. */
      previos?: { limpiar: readonly string[]; marcar: readonly string[] };
    }
  | {
      tipo: "responder";
      paso: string;
      cambio?: (d: DatosEmbudoIngreso) => DatosEmbudoIngreso;
      marca?: "hecho" | "despues";
      olvidar?: readonly string[];
    }
  | { tipo: "avanzarSi"; paso: string }
  | { tipo: "atras" }
  | { tipo: "resumen" }
  | { tipo: "editar"; paso: string }
  | { tipo: "kp"; texto: string }
  | { tipo: "esperar"; notaYa?: boolean; riesgo?: Estado["riesgo"] }
  | { tipo: "reiniciar"; estado: Estado };

const nuevaClave = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
        (Number(c) ^ ((Math.random() * 16) >> (Number(c) / 4))).toString(16),
      );
const nuevasClaves = (): ClavesIngreso => ({
  ingreso: nuevaClave(),
  bateria: nuevaClave(),
  hbpq: nuevaClave(),
  vpo: nuevaClave(),
  vpa: nuevaClave(),
  material: nuevaClave(),
});

/** Nota bajo un renglón de la batería: fuera de corte (rojo discreto) o plaquetas en miles. */
function juzgarRenglon(
  labsDef: ReturnType<typeof definicionesLabs>,
  clave: ClaveTeclado,
): (k: FijoBateria, v: number) => JuicioRenglon | null {
  return (k, v) => {
    if (!esRenglonClasico(k)) return null;
    const L = labsDef[k === "hb" ? clave : k];
    if (L.fuera(v)) return { fuera: true, texto: L.nota(v) };
    const alerta = L.alerta?.(v) ?? null;
    if (alerta) return { fuera: false, alerta: true, texto: alerta };
    if (k === "plaquetas")
      return { fuera: false, texto: `= ${formatoLab(v * 1000, 0)} plaquetas por µL` };
    return null;
  };
}

/** El riesgo real de la batería (bloque rojo en el paso): glucosa, TSH, Hb posquirúrgica. */
function riesgoBateria(
  labsDef: ReturnType<typeof definicionesLabs>,
  b: BorradorBateria,
  renglones: readonly FijoBateria[],
  posqx: boolean,
) {
  const v = valoresBateria(b);
  for (const k of renglones) {
    const x = v[k];
    if (x === undefined || !esRenglonClasico(k)) continue;
    const r = labsDef[k === "hb" && posqx ? "hbpq" : k].riesgo?.(x) ?? null;
    if (r) return r;
  }
  return null;
}

const hora = (iso: string, zona: string | null) => paredEnZona(new Date(iso), zona).slice(11, 16);

/** «Hoy 30 nov · 14:20»; el borrador que pasó la medianoche dice «Ayer 29 nov · 23:50». */
function textoIngreso(iso: string, reloj: Pick<Reloj, "ahora" | "zona">): string {
  const dia = fechaEnZona(new Date(iso), reloj.zona);
  const atajo = atajoDeFecha(dia, reloj.ahora(), reloj.zona);
  const fecha = textoFecha(dia).replace(/^\S+ /, "");
  return `${atajo === "otra" ? "" : `${ETIQUETA_ATAJO[atajo]} `}${fecha} · ${hora(iso, reloj.zona)}`;
}

export interface PropsEmbudoIngreso {
  datos: DatosParaIngreso;
  /** Vía elegida antes (?via=…); null muestra la tarjeta "¿Por dónde llega?". */
  viaInicial: ViaIngreso | null;
  /** "ingreso:<personal>": los borradores de cada quien. */
  espacio: string;
  /** Borrador a retomar (?retomar=…). */
  retomar: string | null;
}

const RUTA_INGRESO = "/censo/ingresar";

/**
 * Cada visita a /censo/ingresar empieza de cero (cuelgue del 3-dic,
 * docs/estado/reportes/m1-reingreso-y-cuelgue.md). Con `cacheComponents`, Next conserva ocultas
 * (<Activity>) hasta tres rutas CON SU ESTADO, y al volver a /censo/ingresar con «Ingresar» mostraba
 * la visita anterior tal como quedó: cerrada (ni la tarjeta «¿Por dónde llega?» ni el embudo
 * abiertos: pantalla en blanco sin salida en la app instalada) o en el resumen de un ingreso ya
 * confirmado (con sus claves de idempotencia). La llave `bfcacheId` cambia en cada navegación
 * nueva (push o replace) y se conserva en atrás/adelante. Lo capturado a medias no se pierde: va
 * en el borrador.
 */
export function EmbudoIngreso(props: PropsEmbudoIngreso) {
  const { bfcacheId } = useRouter();
  return <EmbudoIngresoDeEstaVisita key={bfcacheId} {...props} />;
}

function EmbudoIngresoDeEstaVisita({ datos, viaInicial, espacio, retomar }: PropsEmbudoIngreso) {
  const reloj = useReloj();
  const { cuidar, confirmando } = useCuidarDia();
  const [errorHora, setErrorHora] = useState<string | null>(null);
  const router = useRouter();
  const cfg = datos.config;
  const def = useMemo(() => definicionIngreso(cfg), [cfg]);
  const labsDef = useMemo(() => definicionesLabs(cfg), [cfg]);
  const ctx = useMemo(
    () => ({
      siguienteRol: datos.siguienteRol,
      yo: datos.yo
        ? { id: datos.yo.id, nombre: datos.yo.nombre, esMedico: datos.yo.tipo === "medico_base" }
        : null,
    }),
    [datos.siguienteRol, datos.yo],
  );
  const ctxTratante = useMemo(
    () => ({ ...ctx, modo: datos.tratanteModo }),
    [ctx, datos.tratanteModo],
  );
  /** Solo el jefe cambia el tratante de urgencias o de otro servicio (decisión del 29-nov). */
  const esJefe = datos.yo?.tipo === "jefe";

  const [tarjeta, setTarjeta] = useState(viaInicial === null && retomar === null);
  const [abierto, setAbierto] = useState(viaInicial !== null);
  const [borradores, setBorradores] = useState<Borrador<ContenidoBorrador>[]>([]);
  const [idBorrador, setIdBorrador] = useState(() => nuevaClave());
  const [claves, setClaves] = useState<ClavesIngreso>(nuevasClaves);
  const [errorBateria, setErrorBateria] = useState<string | null>(null);
  // Foto de la hoja (opcional; nunca sustituye los valores, 0157). Vive en memoria: el borrador
  // no guarda fotos. Se sube al confirmar, ligada a la batería ya guardada.
  const [hojaTomada, setHojaTomada] = useState<File | null>(null);
  const [hoja, setHoja] = useState<Blob | null>(null);
  const subidaHoja = useFotoComoPdf("");
  const [fallaHoja, setFallaHoja] = useState<{ ir: () => void } | null>(null);
  // Fotos del estudio de la lesión y del resultado (1129): solo en memoria, nunca en el borrador.
  // Se suben al confirmar, al pendiente que deja listo el ingreso, y lo cierran.
  const [fotosLesion, setFotosLesion] = useState<FotoTomada[]>([]);
  const [fotosResultado, setFotosResultado] = useState<FotoTomada[]>([]);
  const subidaLesion = useFotosDeEstudio();
  const subidaResultado = useFotosDeEstudio();
  const [hojaSinEstudio, setHojaSinEstudio] = useState(false);
  const [subiendoEstudio, setSubiendoEstudio] = useState(false);
  const [fallaEstudio, setFallaEstudio] = useState<{
    reintentar: () => void;
    seguir: () => void;
    error: string | null;
  } | null>(null);
  const [hechos, setHechos] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const enviandoRef = useRef(false);
  const [errorEnvio, setErrorEnvio] = useState<{ codigo: string; texto: string } | null>(null);
  /** La base no aceptó a ese cirujano: se dice en su pregunta, con lo demás intacto. */
  const [errorCirujano, setErrorCirujano] = useState<{ id: string; texto: string } | null>(null);
  const [errorLectura, setErrorLectura] = useState<string | null>(null);
  const [dxQ, setDxQ] = useState("");
  // Búsqueda en CIE-10 (texto desde 3 letras, código desde 2; la vieja se cancela al escribir).
  const { consulta: dxConsulta, resultados: dxRes, error: dxError } = useBuscadorDiagnosticos(dxQ);
  /** Lo que el servicio ya tiene con ese NSS (y agregado): la respuesta, con las claves que pidió. */
  const [nssInfo, setNssInfo] = useState<
    (PacientePorNss & { nss: string; agregado: string }) | null
  >(null);
  /** Todos los del servicio con este NSS (la familia), para el aviso del agregado. */
  const [familia, setFamilia] = useState<{ nss: string; pacientes: PacienteConocido[] } | null>(
    null,
  );
  const [camaEscrita, setCamaEscrita] = useState("");
  // Camas apartadas que se liberaron aquí con "Liberar y usar" (0191): ya están libres.
  const [liberadas, setLiberadas] = useState<readonly string[]>([]);
  // Sin cama, llegó a Urgencias antes de ahora: la hora escrita (docs/decisiones/2026-12-01-indicadores.md).
  const [llegoAntes, setLlegoAntes] = useState(false);
  const [horaLlego, setHoraLlego] = useState("");
  // Hb posquirúrgica: «Ya tiene resultados» abre la captura (lo principal es pedirla).
  const [verHb, setVerHb] = useState(false);
  const temporizador = useRef<number | null>(null);

  const estadoInicial = (via: ViaIngreso): Estado => {
    const d = datosEnBlanco(via, ctx);
    return {
      d,
      flujo: iniciarFlujo(via === "posquirurgico" ? "qx" : "nss"),
      dir: 0,
      kp: "",
      ocupado: false,
      notaYa: false,
      riesgo: null,
    };
  };

  function reductor(e: Estado, a: Accion): Estado {
    const entrar = (flujo: EstadoFlujo, dir: 1 | -1 | 0, d = e.d): Estado => ({
      ...e,
      d,
      flujo,
      dir,
      kp: "",
      ocupado: false,
      notaYa: false,
      riesgo: null,
    });
    switch (a.tipo) {
      case "cambiar": {
        if (!a.previos) return { ...e, d: a.cambio(e.d) };
        const limpio = desmarcarPasos(e.flujo, a.previos.limpiar);
        return {
          ...e,
          d: a.cambio(e.d),
          flujo: a.previos.marcar.reduce((f, x) => marcarPaso(f, x, "previo"), limpio),
        };
      }
      case "responder": {
        const d = a.cambio ? a.cambio(e.d) : e.d;
        let flujo = marcarPaso(e.flujo, a.paso, a.marca ?? "hecho");
        if (a.olvidar) flujo = desmarcarPasos(flujo, a.olvidar);
        return entrar(avanzarFlujo(def, d, flujo), 1, d);
      }
      case "avanzarSi":
        if (e.flujo.actual !== a.paso) return e;
        return entrar(avanzarFlujo(def, e.d, e.flujo), 1);
      case "atras": {
        const f = retrocederFlujo(def, e.d, e.flujo);
        return f ? entrar(f, -1) : e;
      }
      case "resumen":
        return entrar(irAlResumen(def, e.d, e.flujo), 1);
      case "editar":
        return entrar(editarDesdeResumen(def, e.d, e.flujo, a.paso), 1);
      case "kp":
        return { ...e, kp: a.texto, notaYa: false, riesgo: null };
      case "esperar":
        return { ...e, ocupado: true, notaYa: a.notaYa ?? e.notaYa, riesgo: a.riesgo ?? e.riesgo };
      case "reiniciar":
        return a.estado;
    }
  }
  const [e, enviar] = useReducer(reductor, viaInicial ?? "urgencias", estadoInicial);
  const { d, flujo } = e;
  const paso = flujo.actual;
  const posicion = posicionEnFlujo(def, d, flujo);

  const retomarAlAbrir = useUltimo(retomarBorrador);
  // ── Borradores: se leen al montar y se guardan en cada cambio ──
  useEffect(() => {
    const lista = borradoresVisibles(espacio);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage solo existe en el navegador
    setBorradores(lista);
    // Tras un bloqueo por inactividad (o una recarga) a media captura: de vuelta al mismo punto.
    const reanudar = viaInicial === null && !retomar ? tomarReanudar(RUTA_INGRESO) : null;
    if (viaInicial !== null || retomar) olvidarReanudar();
    const id = retomar ?? reanudar;
    if (id) {
      const b = lista.find((x) => x.id === id);
      if (b) retomarAlAbrir(b);
      else setTarjeta(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hayAlgo = Object.values(flujo.marcas).some((m) => m !== "previo") || d.nombre !== "";
  const terminado = useRef(false);
  const guardarAhora = () => {
    if (!hayAlgo || terminado.current) return;
    const via = VIAS.find((v) => v.via === d.via)?.titulo ?? "";
    const faltan = pasosRestantes(def, d, flujo);
    guardarBorrador<ContenidoBorrador>(espacio, {
      id: idBorrador,
      version: VERSION_BORRADOR,
      titulo: `Borrador · ${via}`,
      detalle: `${nombreDe(d) || "Sin nombre aún"} · ${faltan ? `faltan ${faltan}` : "en el resumen"}`,
      // Sin fotos ni lo que el servidor puede volver a dar (cirugías, búsquedas por NSS).
      datos: {
        d: { ...d, dudosos: {}, ligables: undefined, internado: undefined },
        flujo,
        claves,
        hechos,
      },
    });
  };
  const guardarRef = useRef(guardarAhora);
  useEffect(() => {
    guardarRef.current = guardarAhora;
  });
  useEffect(() => {
    if (!abierto || !hayAlgo) return;
    const t = window.setTimeout(() => guardarRef.current(), 250);
    return () => window.clearTimeout(t);
  }, [abierto, hayAlgo, d, flujo, claves, hechos]);
  // Si la página se va con el embudo a medias (el vigilante del bloqueo hace navegación
  // completa a /desbloquear), se guarda y se anota para reabrirlo en el mismo paso al volver.
  useEffect(() => {
    if (!abierto || !hayAlgo) return;
    const alIrse = () => {
      if (terminado.current) return;
      guardarRef.current();
      anotarReanudar(RUTA_INGRESO, idBorrador);
    };
    window.addEventListener("pagehide", alIrse);
    return () => window.removeEventListener("pagehide", alIrse);
  }, [abierto, hayAlgo, idBorrador]);

  useEffect(
    () => () => {
      if (temporizador.current !== null) window.clearTimeout(temporizador.current);
    },
    [],
  );

  // ── Por NSS: ya internado, o paciente que ya existe en el servicio (0440) ──
  // La base busca solo en el servicio de la sesión. En el paso del NSS se pide sin agregado (todos
  // los de ese número: titular y beneficiarios); después, con el agregado (esa persona).
  const nssCanonico = validarNss(d.nss);
  const nssClave = nssCanonico.valido ? nssCanonico.nss : "";
  const agrClave = agregadoOk(d.agregado) ? d.agregado.toUpperCase() : "";
  const agrConsulta = paso === "nss" && !d.ocr ? "" : agrClave;
  useEffect(() => {
    if (!nssClave || !abierto) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- limpiar el aviso al borrar el NSS
      setNssInfo(null);
      return;
    }
    let vigente = true;
    const sinRespuesta = { activo: null, pacientes: [] };
    void soloLeer(buscarPorNss, nssClave, agrConsulta || undefined)
      .then((r) => {
        if (!vigente) return;
        setNssInfo({ ...(r.ok ? r.valor : sinRespuesta), nss: nssClave, agregado: agrConsulta });
        if (r.ok && !agrConsulta)
          setFamilia({ nss: nssClave, pacientes: conocidosDe({ ...r.valor, nss: nssClave }) });
      })
      // Sin red: se sigue como paciente nuevo (la base no duplica ni pisa el nombre guardado).
      .catch((e: unknown) => {
        fallaDeAccionCallada(e);
        if (vigente) setNssInfo({ ...sinRespuesta, nss: nssClave, agregado: agrConsulta });
      });
    return () => {
      vigente = false;
    };
  }, [nssClave, agrConsulta, abierto]);
  const nssRespondido =
    !nssClave || (nssInfo?.nss === nssClave && nssInfo.agregado === agrConsulta);
  const consultaNss: ConsultaNss | null = nssInfo
    ? { nss: nssInfo.nss, agregado: nssInfo.agregado, pacientes: conocidosDe(nssInfo) }
    : null;
  const porConciliar = conciliarConocido(d, nssClave, agrClave, consultaNss);
  useEffect(() => {
    if (!porConciliar) return;
    enviar({
      tipo: "cambiar",
      cambio: (x) => conciliarConocido(x, nssClave, agrClave, consultaNss)?.cambio ?? x,
      previos: porConciliar.previos,
    });
  });
  /** Hasta saber si ya existe, no se avanza (decide si se pregunta el nombre). */
  const esperandoNss = !nssRespondido || porConciliar !== null;

  // Ya internado en el servicio (con su agregado, que distingue a la persona): conserva a su
  // tratante, así que «Médico tratante» no se pregunta aunque quien operó no pueda serlo (1242).
  const internado =
    nssClave && agrClave && nssInfo?.nss === nssClave && nssInfo.agregado === agrClave
      ? !!nssInfo.activo && !nssInfo.activo.otroServicio
      : undefined;
  const tratantePrevio = flujo.marcas.med === "previo";
  const porAnotarInternado =
    d.via === "posquirurgico" &&
    internado !== undefined &&
    (d.internado !== internado || tratantePrevio !== internado);
  useEffect(() => {
    if (!porAnotarInternado) return;
    enviar({
      tipo: "cambiar",
      cambio: (x) => ({ ...x, internado }),
      previos: {
        limpiar: tratantePrevio ? ["med"] : [],
        marcar: internado ? ["med"] : [],
      },
    });
  });

  /** Posquirúrgico de quien ya está internado: la base no lo duplica ni le cambia al tratante. */
  const conservaTratante = d.via === "posquirurgico" && !!d.internado;

  // La familia de este NSS (sin agregado), si aún no se tiene: al volver de un borrador o al
  // corregir el agregado desde el resumen. Sin red no hay aviso (la base no duplica a nadie).
  const faltaFamilia =
    abierto && !!nssClave && familia?.nss !== nssClave && (paso === "agregado" || !!d.conocido);
  useEffect(() => {
    if (!faltaFamilia) return;
    let vigente = true;
    void soloLeer(buscarPorNss, nssClave)
      .then((r) => {
        if (vigente && r.ok)
          setFamilia({ nss: nssClave, pacientes: conocidosDe({ ...r.valor, nss: nssClave }) });
      })
      .catch(fallaDeAccionCallada);
    return () => {
      vigente = false;
    };
  }, [faltaFamilia, nssClave]);
  const familiares = familia?.nss === nssClave ? familia.pacientes : [];

  // ── Su cirugía en Quirófano (0951, 0967) y su suspendida (1528), por cualquier vía ──
  // Con NSS y agregado válidos, las cirugías ligables de ese paciente (en el servicio de la sesión).
  const deQuienSon = useRef("");
  useEffect(() => {
    if (!abierto || !nssClave || !agrClave) return;
    let vigente = true;
    // Otra persona: lo contestado de la anterior no se hereda.
    const quien = `${nssClave}|${agrClave}`;
    const otra = alCambiarDePersona(deQuienSon.current, quien);
    if (otra)
      enviar({
        tipo: "cambiar",
        cambio: (x) => ({ ...x, ...otra.cambio }),
        previos: otra.previos,
      });
    deQuienSon.current = quien;
    void soloLeer(buscarCirugiasLigables, nssClave, agrClave)
      .then((r) => {
        if (vigente)
          enviar({ tipo: "cambiar", cambio: (x) => ({ ...x, ligables: r.ok ? r.valor : null }) });
      })
      .catch((e: unknown) => {
        fallaDeAccionCallada(e);
        if (vigente) enviar({ tipo: "cambiar", cambio: (x) => ({ ...x, ligables: null }) });
      });
    return () => {
      vigente = false;
    };
  }, [abierto, nssClave, agrClave]);
  /** Escribió un agregado casi igual al de alguien ya guardado: ¿es la misma persona? */
  const parecido =
    paso === "agregado" && !d.conocido && agregadoOk(d.agregado) && !esperandoNss
      ? familiarParecido(d.agregado, familiares)
      : null;

  // ── Cartilla ──
  const leer = useMemo(() => leerConLectorLocal(), []);
  const alLeer = (r: RespuestaLectura) => {
    if (!r.ok) {
      setErrorLectura(r.mensaje);
      return;
    }
    const res = r.resultado;
    const conVerificador =
      res.nss.valor && res.nss.verificador
        ? `${res.nss.valor}${res.nss.verificador}`
        : res.nss.valor;
    const nss = validarNss(conVerificador).valido ? conVerificador : res.nss.valor;
    const dudosos: DatosEmbudoIngreso["dudosos"] = {};
    for (const k of ["nombre", "nss", "agregado"] as const) {
      const m = motivoDeCampo(res[k]);
      if (m) dudosos[k] = m;
    }
    setErrorLectura(null);
    enviar({
      tipo: "responder",
      paso: "nss",
      olvidar: ["revisar", "agregado", "nombre"],
      cambio: (x) => ({
        ...x,
        ocr: true,
        nombre: res.nombre.valor,
        nss,
        agregado: res.agregado.valor.toUpperCase(),
        dudosos,
      }),
    });
  };
  const lectura = useLecturaDeCartilla(leer, alLeer);
  const campoRazon = useRef<HTMLDivElement>(null);

  // ── Acciones de los pasos ──
  const ocupado = e.ocupado || enviando || confirmando;
  /** Un toque: queda marcado, y a los 170 ms avanza solo (como iOS). */
  function elegir(
    cambio: (d: DatosEmbudoIngreso) => DatosEmbudoIngreso,
    olvidar?: readonly string[],
    previos?: { limpiar: readonly string[]; marcar: readonly string[] },
  ) {
    if (ocupado) return;
    const p = paso;
    enviar({ tipo: "cambiar", cambio, previos });
    enviar({ tipo: "esperar" });
    if (temporizador.current !== null) window.clearTimeout(temporizador.current);
    temporizador.current = window.setTimeout(
      () => {
        temporizador.current = null;
        enviar({ tipo: "responder", paso: p, olvidar });
      },
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? 40 : ESPERA_TOQUE,
    );
  }
  const listo = (
    cambio?: (d: DatosEmbudoIngreso) => DatosEmbudoIngreso,
    olvidar?: readonly string[],
  ) => {
    if (ocupado) return;
    enviar({ tipo: "responder", paso, cambio, olvidar });
  };
  const despues = (cambio: (d: DatosEmbudoIngreso) => DatosEmbudoIngreso) => {
    if (ocupado) return;
    enviar({ tipo: "responder", paso, cambio, marca: "despues" });
  };
  const cambiar = (cambio: (d: DatosEmbudoIngreso) => DatosEmbudoIngreso) =>
    enviar({ tipo: "cambiar", cambio });
  /**
   * Complemento escrito: si el código admite lado y el texto ya lo dice ("…derecho"), el lado
   * queda resuelto y no se pregunta (un toque menos).
   */
  function terminarComplemento() {
    if (ocupado || !complementoDxOk(e.d)) return;
    const leido = e.d.dx?.admiteLado ? ladoDeTexto(e.d.complemento) : null;
    if (leido)
      enviar({
        tipo: "cambiar",
        cambio: (x) => ({ ...x, lado: leido }),
        previos: { limpiar: [], marcar: ["lado"] },
      });
    listo();
  }

  function empezar(via: ViaIngreso) {
    setTarjeta(false);
    setIdBorrador(nuevaClave());
    setClaves(nuevasClaves());
    setHechos([]);
    setErrorEnvio(null);
    setErrorCirujano(null);
    setDxQ("");
    setCamaEscrita("");
    setVerHb(false);
    setLlegoAntes(false);
    setHoraLlego("");
    setFotosLesion([]);
    setFotosResultado([]);
    enviar({ tipo: "reiniciar", estado: estadoInicial(via) });
    setAbierto(true);
  }
  function retomarBorrador(b: Borrador<ContenidoBorrador>) {
    const c = b.datos;
    if (!c || !estadoFlujoValido(c.flujo) || !c.d) return;
    setTarjeta(false);
    setIdBorrador(b.id);
    // Borradores de antes de la batería no traen su clave.
    setClaves({
      ...c.claves,
      bateria: c.claves.bateria ?? nuevaClave(),
      material: c.claves.material ?? nuevaClave(),
    });
    setHechos(c.hechos ?? []);
    setErrorEnvio(null);
    setErrorCirujano(null);
    setDxQ("");
    // Las fotos no se guardan en el borrador: al retomar se toman otra vez (datosDeBorrador).
    setFotosLesion([]);
    setFotosResultado([]);
    const leido = datosDeBorrador(c.d);
    // La plantilla pudo cambiar (o el borrador es de antes de 1242): se revisa si quien operó puede
    // ser tratante.
    const dRetomado =
      leido.via === "posquirurgico" ? { ...leido, medico: medicoPosqx(leido) } : leido;
    enviar({
      tipo: "reiniciar",
      estado: {
        d: dRetomado,
        // Borradores de antes del complemento obligatorio de la cirugía: se vuelve a preguntar.
        flujo: flujoAlRetomar(def, dRetomado, c.flujo),
        dir: 0,
        kp: "",
        ocupado: false,
        notaYa: false,
        riesgo: null,
      },
    });
    setAbierto(true);
  }
  function descartar(id: string) {
    quitarBorrador(espacio, id);
    setBorradores(borradoresVisibles(espacio));
  }

  /** ✕, Escape o Atrás en el primer paso: se guarda el borrador (ya va guardándose) y se cierra. */
  function cerrar() {
    if (enviando || confirmando) return;
    guardarAhora();
    setAbierto(false);
  }
  function alCerrado() {
    if (
      typeof window !== "undefined" &&
      window.history.length > 1 &&
      document.referrer.startsWith(window.location.origin)
    ) {
      router.back();
      return;
    }
    setBorradores(borradoresVisibles(espacio));
    setTarjeta(true);
  }

  function confirmar() {
    cuidar(
      () => void mandar(),
      (texto) => setErrorEnvio({ codigo: "dato", texto }),
    );
  }

  async function mandar() {
    if (enviandoRef.current || !obligatoriosOk(d)) return;
    const conLabs =
      (conProtocolo(d) && d.via !== "posquirurgico" && d.labsModo === "capt") ||
      (d.via === "posquirurgico" && hbPosqxSugerida(d, cfg) && typeof hbpqDe(d) === "number");
    const problema = conLabs ? problemaBateriaIngreso(d, reloj.ahora(), reloj.zona) : null;
    if (problema) {
      setErrorEnvio({ codigo: "dato", texto: `Laboratorios: ${problema}.` });
      return;
    }
    // El borrador queda exactamente con lo que se manda (se guarda con 250 ms de espera): si se
    // confirma enseguida de llegar al resumen, "Deshacer" debe volver aquí y no a un paso viejo.
    guardarAhora();
    enviandoRef.current = true;
    setEnviando(true);
    setErrorEnvio(null);
    setErrorCirujano(null);
    try {
      const r = await confirmarIngreso({ claves, datos: d, hechos });
      if (r.ok) {
        terminado.current = true;
        const b = leerBorradores<ContenidoBorrador>(espacio, VERSION_BORRADOR).find(
          (x) => x.id === idBorrador,
        );
        // Se conserva oculto durante el plazo de anular: "Deshacer" lo devuelve al embudo.
        if (b && r.valor.resultado !== "ya_internado")
          marcarConfirmado(espacio, b, r.valor.estanciaId);
        else quitarBorrador(espacio, idBorrador);
        const aviso = r.valor.avisos?.[0];
        const ir = (otroAviso?: string) => {
          const a = aviso ?? otroAviso;
          router.replace(
            `/censo/ingresar/listo?e=${r.valor.estanciaId}&r=${r.valor.resultado}&b=${idBorrador}${a ? `&aviso=${encodeURIComponent(a)}` : ""}`,
          );
        };
        // 1129: las fotos del estudio, a su pendiente (con su vista), y lo cierran. Si falla, el
        // ingreso ya quedó y el pendiente sigue abierto: se ofrece reintentar o seguir.
        const estudios = r.valor.estudios ?? {};
        const porSubir = (
          [
            ["lesion", fotosLesion, subidaLesion, d.estudioLesion],
            ["resultado", fotosResultado, subidaResultado, d.estudioResultado],
          ] as const
        ).filter(([m, f, , est]) => est?.decision === "fotos" && f.length > 0 && !!estudios[m]);
        const subirEstudios = async () => {
          setFallaEstudio(null);
          setSubiendoEstudio(true);
          try {
            for (const [m, f, subida] of porSubir) {
              const pendienteId = estudios[m] as string;
              const ok = await subida.subir(
                { estanciaId: r.valor.estanciaId, pendienteId },
                f,
                async (guardado) => {
                  const c = await enOrden(cerrarEstudioConFotosAccion)(
                    pendienteId,
                    true,
                    guardado,
                  ).catch(noSabemos);
                  return c.ok ? { ok: true } : { ok: false, error: c.error };
                },
              );
              if (!ok) return false;
            }
            return true;
          } finally {
            setSubiendoEstudio(false);
          }
        };
        const seguirConEstudios = async () => {
          setFallaHoja(null);
          if (porSubir.length && !(await subirEstudios())) {
            const fallida = porSubir.find(([, , s]) => s.fase === "error") ?? porSubir[0];
            setFallaEstudio({
              error: null,
              reintentar: () => void seguirConEstudios(),
              seguir: () =>
                ir(
                  `No se guardaron las fotos del estudio de ${fallida[0] === "lesion" ? "la lesión" : "el resultado posquirúrgico"}: su pendiente quedó abierto para subirlas.`,
                ),
            });
            return;
          }
          ir();
        };
        // La hoja va junto a la batería ya guardada (con valores). Si falla, el paciente y los
        // laboratorios ya quedaron: se ofrece reintentar la foto o seguir sin ella.
        if (hoja && r.valor.bateriaId && bateriaTieneValores(d.bateria)) {
          const ok = await subidaHoja.guardar(hoja, {
            titulo: "Hoja de laboratorio",
            bateriaId: r.valor.bateriaId,
            estanciaId: r.valor.estanciaId,
          });
          if (!ok) {
            setFallaHoja({ ir: () => void seguirConEstudios() });
            return;
          }
        }
        await seguirConEstudios();
        return;
      }
      if (r.parcial) setHechos(r.parcial.hechos);
      // Trae una suspendida que no se alcanzó a preguntar: a esa pregunta.
      const falta = r.ligables && pasoPorLigar({ ...d, ligables: r.ligables });
      if (falta) {
        enviar({ tipo: "cambiar", cambio: (x) => ({ ...x, ligables: r.ligables }) });
        enviar({ tipo: "editar", paso: falta });
        return;
      }
      if (r.campo === "cirujano" && !r.parcial && d.cirujano && def.pasos(d).includes("cirujano")) {
        setErrorCirujano({ id: d.cirujano.id, texto: r.error });
        enviar({ tipo: "editar", paso: "cirujano" });
        // La lista pudo cambiar desde que se abrió.
        router.refresh();
        return;
      }
      setErrorEnvio({ codigo: r.codigo, texto: r.error });
    } catch {
      setErrorEnvio(
        (await sesionVencida())
          ? { codigo: "sesion", texto: SESION_VENCIDA }
          : {
              codigo: "red",
              texto: TEXTO_SIN_RESPUESTA,
            },
      );
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  }

  const avisoDeHora = errorHora ? (
    <p role="alert" className="mx-1.5 text-pie text-rojo-texto">
      {errorHora}
    </p>
  ) : null;

  // ── Batería de laboratorios ──
  const cambiarBateria = (c: (b: BorradorBateria) => BorradorBateria) => {
    setErrorBateria(null);
    cambiar((x) => ({ ...x, bateria: c(x.bateria) }));
  };
  /**
   * Continuar desde la batería: con fecha y valores que la base acepte. Si se acaba de elegir el día
   * y la hora se está confirmando, espera y sigue con ese día.
   */
  function terminarBateria(extra?: (x: DatosEmbudoIngreso) => DatosEmbudoIngreso) {
    if (!ocupado) cuidar(() => seguirConLaBateria(extra), setErrorBateria);
  }
  function pasarDeLaBateria(extra?: (x: DatosEmbudoIngreso) => DatosEmbudoIngreso) {
    if (ocupado) return;
    const problema = problemaBateriaIngreso(d, reloj.ahora(), reloj.zona);
    if (problema) {
      setErrorBateria(problema);
      return;
    }
    setErrorBateria(null);
    listo(extra);
  }
  const seguirConLaBateria = useUltimo(pasarDeLaBateria);

  // ── Pistas en vivo de identidad ──
  const agrPartes = partesAgregado(d.agregado);
  const agr = validarAgregado(d.agregado);
  const pistaNss = pistaDeNss(d);
  const pistaAgregado: { tono: TonoCampo; texto: ReactNode } = agr.valido
    ? {
        tono: "ok",
        texto: (
          <Deduccion
            texto={`${agr.sexo === "F" ? "Mujer" : "Hombre"} · nació en ${agr.anioNacimiento} · ${edadDe(d) ?? "?"} años aprox.`}
          />
        ),
      }
    : d.agregado.length === 8 || agrPartes.some((s) => s.estado === "mal")
      ? {
          tono: "error",
          texto: (
            <>
              <Icono nombre="atencion" tamano={15} />
              No coincide con el formato 1M1990OR.
            </>
          ),
        }
      : { tono: null, texto: null };

  const activo = nssRespondido ? (nssInfo?.activo ?? null) : null;
  const avisosNss = activo ? (
    <TarjetaNota icono="cama" color="naranja" titulo="Ya está en el censo">
      {activo.otroServicio
        ? "Tiene un internamiento activo en otro servicio."
        : `${activo.nombre ?? "Este paciente"}${agrConsulta || !activo.agregado ? "" : ` (${activo.agregado})`} sigue internado${activo.cama ? ` en la ${activo.cama}` : " (espera cama)"}. Al confirmar no se duplica.`}
    </TarjetaNota>
  ) : null;
  /** El paciente ya existe en el servicio: «Reingreso» si egresó antes; su nombre guardado manda. */
  const notaConocido = d.conocido ? (
    <TarjetaNota
      icono={esReingreso(d) ? "reloj" : "persona"}
      color="azul"
      titulo={esReingreso(d) ? "Reingreso" : "Ya está registrado en el servicio"}
    >
      <span data-conocido="">
        {`${d.conocido.nombre}${d.conocido.egresoEn ? ` egresó el ${fechaCorta(d.conocido.egresoEn)}` : ""}. Sus datos ya están cargados.`}
      </span>
    </TarjetaNota>
  ) : null;

  // ── Pantalla del paso actual ──
  const p = pantallaDelPaso();
  function pantallaDelPaso(): {
    seccion?: ReactNode;
    pregunta: ReactNode;
    ayuda?: ReactNode;
    contenido: ReactNode;
    pie?: ReactNode;
  } {
    const vacio = { contenido: null };
    switch (paso) {
      case "qx":
        return {
          seccion: "Cirugía",
          pregunta: "¿De qué cirugía viene?",
          ayuda:
            "Si eliges una, sus datos ya vienen llenos y su cirujano queda como médico tratante.",
          contenido: (
            <>
              <CasillaEmbudo
                id="o-qx-suplido"
                titulo="El médico fue suplido"
                descripcion="Márcalo antes de elegir; luego eliges a su médico tratante"
                marcada={d.suplido}
                onClick={() =>
                  enviar({
                    tipo: "cambiar",
                    cambio: (x) => {
                      const suplido = !x.suplido;
                      const y = { ...x, suplido, titular: suplido ? x.titular : null };
                      return { ...y, medico: medicoPosqx(y) };
                    },
                    previos: { limpiar: ["med"], marcar: [] },
                  })
                }
              />
              <GrupoOpcionesEmbudo
                titulo={
                  datos.cirugias.length
                    ? "Terminadas hoy"
                    : "No hay cirugías terminadas en las últimas 36 h"
                }
              >
                {datos.cirugias.map((c) => (
                  <OpcionEmbudo
                    key={c.id}
                    data-cirugia={c.id}
                    titulo={c.paciente.nombre}
                    descripcion={[
                      // Con su código (1137), como el diagnóstico.
                      formatoProcedimiento({ cie9: c.procedimientoCie9, texto: c.procedimiento }),
                      c.fin ? `terminó ${hora(c.fin, reloj.zona)}` : null,
                      c.cirujano?.nombre,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    icono="tijeras"
                    color="morado"
                    seleccionada={d.cirugia === c.id}
                    onClick={() => elegirCirugia(c.id)}
                  />
                ))}
                <OpcionEmbudo
                  id="o-qx-urgencia"
                  titulo="Cirugía de urgencia sin programar"
                  descripcion="Capturas sus datos aquí"
                  icono="ambulancia"
                  color="gris"
                  seleccionada={d.cirugia === "urgencia"}
                  onClick={() => elegirCirugia("urgencia")}
                />
              </GrupoOpcionesEmbudo>
            </>
          ),
        };
      case "cirujano":
      case "titular": {
        const titular = paso === "titular";
        // El jefe solo se ofrece como quien operó, nunca como tratante.
        const lista = titular
          ? cirujanosDelPosquirurgico(datos.medicos, []).filter((m) => m.id !== d.cirujano?.id)
          : cirujanosDelPosquirurgico(datos.medicos, datos.jefes, datos.cirujanosDeFuera);
        return {
          seccion: "Cirugía",
          pregunta: titular ? "¿Quién es su médico tratante?" : "¿Quién lo operó?",
          ayuda: titular
            ? `${d.cirujano?.nombre ?? "El cirujano"} operó en suplencia.`
            : d.suplido
              ? "Operó en suplencia; después eliges a su médico tratante."
              : "Si es médico de base, queda como su médico tratante. El rol no avanza.",
          contenido: (
            <>
              {!titular && errorCirujano?.id === d.cirujano?.id && errorCirujano ? (
                <Aviso tono="atencion" titulo={tituloDeError("dato")} anunciar="urgente">
                  {errorCirujano.texto}
                </Aviso>
              ) : null}
              <GrupoOpcionesEmbudo etiqueta={titular ? "Médicos de base" : "Médicos del servicio"}>
                {lista.map((m) => (
                  <OpcionEmbudo
                    key={m.id}
                    titulo={m.nombre}
                    descripcion={
                      m.esJefe
                        ? "Jefe de servicio · después eliges a su médico tratante"
                        : m.termino
                          ? "Ya no está en el servicio"
                          : undefined
                    }
                    icono="persona"
                    color="azul"
                    seleccionada={(titular ? d.titular?.id : d.cirujano?.id) === m.id}
                    onClick={() =>
                      elegir(
                        (x) => {
                          const y = titular
                            ? { ...x, titular: { id: m.id, nombre: m.nombre } }
                            : {
                                ...x,
                                cirujano: { id: m.id, nombre: m.nombre },
                                titular: x.titular?.id === m.id ? null : x.titular,
                              };
                          return { ...y, medico: medicoPosqx(y) };
                        },
                        undefined,
                        titular ? undefined : { limpiar: ["med"], marcar: [] },
                      )
                    }
                  />
                ))}
              </GrupoOpcionesEmbudo>
            </>
          ),
        };
      }
      case "nss": {
        // Los que ya existen en el servicio con este número (titular y beneficiarios): se elige
        // uno y su identidad se carga sola (decisión del 3-dic). Sin ellos, sigue el agregado.
        const conocidos = nssRespondido && consultaNss ? consultaNss.pacientes : [];
        const lista = !d.ocr && nssOk(d.nss) ? conocidos : [];
        return {
          seccion: "Identificación",
          pregunta: "Número de seguridad social",
          ayuda: lista.length
            ? "Ya está en el servicio con este número. Toca quién es y sus datos se cargan solos."
            : "Si ya estuvo en el servicio, sus datos se cargan solos.",
          contenido: (
            <>
              <CampoEmbudo
                etiqueta="NSS"
                nombreCampo="nss"
                enfocar
                valor={d.nss}
                monoespaciado
                inputMode="numeric"
                maxLength={11}
                placeholder="0000000000"
                enterKeyHint="next"
                limpiar={(v) => v.replace(/\D/g, "").slice(0, 11)}
                alEnter={() => nssOk(d.nss) && !esperandoNss && !lista.length && listo()}
                alCambiar={(v) => cambiar((x) => ({ ...x, nss: v, ocr: false, dudosos: {} }))}
                tono={pistaNss.tono}
                pista={pistaNss.texto}
                debajo={avisosNss}
              />
              {lista.length ? (
                <GrupoOpcionesEmbudo etiqueta="Pacientes del servicio con este número">
                  {lista.map((c) => (
                    <OpcionEmbudo
                      key={c.agregado}
                      data-conocido={c.agregado}
                      titulo={c.nombre}
                      descripcion={descripcionConocido(c)}
                      icono="persona"
                      color="azul"
                      etiqueta={c.egresoEn ? "Reingreso" : undefined}
                      seleccionada={d.conocido?.agregado === c.agregado}
                      onClick={() =>
                        elegir((x) => conocerPaciente(x, c), undefined, {
                          limpiar: [],
                          marcar: ["agregado", "nombre", ...precargadosAlConocer(d, c)],
                        })
                      }
                    />
                  ))}
                  <OpcionEmbudo
                    id="o-nss-otro"
                    titulo="Es otro paciente con este número"
                    descripcion="Escribes su agregado y su nombre"
                    icono="persona-mas"
                    color="gris"
                    onClick={() =>
                      elegir(
                        (x) => (x.conocido ? { ...soltarConocido(x), agregado: "" } : x),
                        undefined,
                        {
                          limpiar: ["agregado", "nombre"],
                          marcar: [],
                        },
                      )
                    }
                  />
                </GrupoOpcionesEmbudo>
              ) : null}
              {lectura.selector}
              {errorLectura ? (
                <Aviso tono="atencion" titulo="No se pudo leer" anunciar="cortes">
                  {errorLectura}
                </Aviso>
              ) : null}
              {lista.length ? null : (
                <GrupoOpcionesEmbudo etiqueta="O con la cartilla">
                  <OpcionEmbudo
                    id="o-foto-foto"
                    titulo={errorLectura ? "Tomar otra foto" : "Tomar foto de la cartilla"}
                    descripcion="Llena NSS, agregado y nombre · después revisas"
                    icono="camara"
                    color="indigo"
                    tamano="chica"
                    seleccionada={d.ocr}
                    onClick={() => {
                      if (ocupado) return;
                      precargarLectorLocal();
                      lectura.abrir();
                    }}
                  />
                </GrupoOpcionesEmbudo>
              )}
            </>
          ),
          pie: lista.length ? undefined : (
            <BotonPie
              id="f-ok"
              disabled={!nssOk(d.nss) || esperandoNss}
              cargando={nssOk(d.nss) && esperandoNss}
              onClick={() => listo()}
            >
              Continuar
            </BotonPie>
          ),
        };
      }
      case "revisar":
        return {
          seccion: "Identificación",
          pregunta: "Revisa lo que se leyó",
          ayuda: "Compara con la cartilla. Toca un dato para corregirlo.",
          contenido: (
            <>
              {/* Ya existe en el servicio: manda su nombre guardado (se corrige desde el resumen). */}
              {d.conocido ? (
                notaConocido
              ) : (
                <CampoEmbudo
                  etiqueta="Nombre"
                  etiquetaVisible
                  nombreCampo="nombre"
                  valor={d.nombre}
                  autoCapitalize="words"
                  alCambiar={(v) =>
                    cambiar((x) => ({
                      ...x,
                      nombre: v,
                      dudosos: { ...x.dudosos, nombre: undefined },
                    }))
                  }
                  tono={
                    d.dudosos.nombre
                      ? "aviso"
                      : nombreOk(d.nombre)
                        ? null
                        : d.nombre
                          ? "error"
                          : null
                  }
                  pista={
                    d.dudosos.nombre ? (
                      <>
                        <Icono nombre="atencion" tamano={15} />
                        {d.dudosos.nombre}
                      </>
                    ) : null
                  }
                />
              )}
              <CampoEmbudo
                etiqueta="NSS"
                etiquetaVisible
                nombreCampo="nss"
                valor={d.nss}
                monoespaciado
                inputMode="numeric"
                maxLength={11}
                limpiar={(v) => v.replace(/\D/g, "").slice(0, 11)}
                alCambiar={(v) =>
                  cambiar((x) => ({ ...x, nss: v, dudosos: { ...x.dudosos, nss: undefined } }))
                }
                tono={pistaNss.tono}
                pista={pistaNss.texto}
                debajo={avisosNss}
              />
              <CampoEmbudo
                etiqueta="Agregado"
                etiquetaVisible
                nombreCampo="agregado"
                valor={d.agregado}
                monoespaciado
                mayusculas
                maxLength={8}
                autoCapitalize="characters"
                limpiar={(v) =>
                  v
                    .toUpperCase()
                    .replace(/[^0-9A-Z]/g, "")
                    .slice(0, 8)
                }
                alCambiar={(v) =>
                  cambiar((x) => ({
                    ...x,
                    agregado: v,
                    dudosos: { ...x.dudosos, agregado: undefined },
                  }))
                }
                tono={d.dudosos.agregado ? "aviso" : pistaAgregado.tono}
                pista={
                  d.dudosos.agregado ? (
                    <>
                      <Icono nombre="atencion" tamano={15} />
                      {d.dudosos.agregado}
                    </>
                  ) : (
                    pistaAgregado.texto
                  )
                }
                debajo={<SegmentosCampo segmentos={agrPartes} />}
              />
            </>
          ),
          pie: (
            <BotonPie id="f-ok" disabled={!identidadOk(d) || esperandoNss} onClick={() => listo()}>
              Sí, están correctos
            </BotonPie>
          ),
        };
      case "nombre": {
        // Paciente que ya existe: solo se llega desde el resumen, para corregir a propósito su
        // nombre guardado (un nombre mal tecleado no lo pisa; decisión del 3-dic).
        const guardado = d.conocido?.nombre ?? null;
        const normal = (t: string) => t.trim().replace(/\s+/g, " ");
        const corregido = guardado !== null && nombreOk(d.nombre) && normal(d.nombre) !== guardado;
        return {
          seccion: "Identificación",
          pregunta: guardado ? "Corregir el nombre" : "¿Cómo se llama?",
          ayuda: guardado
            ? `Guardado en el servicio: ${guardado}. Cámbialo solo si está mal escrito.`
            : "Nombre completo, como viene en la cartilla.",
          contenido: (
            <>
              <CampoEmbudo
                etiqueta="Nombre completo"
                nombreCampo="nombre"
                enfocar
                valor={d.nombre}
                placeholder="Nombre y apellidos"
                autoCapitalize="words"
                enterKeyHint={guardado ? "done" : "next"}
                alEnter={() =>
                  guardado
                    ? corregido && listo((x) => ({ ...x, corregirNombre: true }))
                    : nombreOk(d.nombre) && listo()
                }
                alCambiar={(v) => cambiar((x) => ({ ...x, nombre: v }))}
              />
              {guardado ? (
                <OpcionEmbudo
                  id="o-nombre-dejar"
                  titulo="Dejar el nombre guardado"
                  descripcion={guardado}
                  icono="deshacer"
                  color="gris"
                  tamano="chica"
                  onClick={() => elegir((x) => ({ ...x, nombre: guardado, corregirNombre: false }))}
                />
              ) : null}
            </>
          ),
          pie: guardado ? (
            <BotonPie
              id="f-ok"
              disabled={!corregido}
              onClick={() => listo((x) => ({ ...x, corregirNombre: true }))}
            >
              Guardar el nombre corregido
            </BotonPie>
          ) : (
            <BotonPie id="f-ok" disabled={!nombreOk(d.nombre)} onClick={() => listo()}>
              Continuar
            </BotonPie>
          ),
        };
      }
      case "actualizarAgregado": {
        // Cambio de régimen (muy raro; 0445): solo se llega desde el resumen, con un paciente que
        // ya existe. Como «Corregir el nombre»: nada cambia hasta tocar «Guardar el agregado
        // nuevo»; salir con Atrás o «Dejar el agregado guardado» no cambia nada.
        const guardado = d.conocido?.agregado ?? "";
        const nuevo = (d.agregadoNuevo ?? "").toUpperCase();
        const puede = agregadoNuevoOk(d, familiares);
        const deOtro = familiares.find((f) => f.agregado === nuevo && f.agregado !== guardado);
        const partes = partesAgregado(nuevo);
        const v = validarAgregado(nuevo);
        return {
          seccion: "Identificación",
          pregunta: "Actualizar el agregado",
          ayuda: `Guardado: ${guardado}. Cámbialo solo si su agregado cambió, por ejemplo de régimen. Queda a tu nombre.`,
          contenido: (
            <>
              <CampoEmbudo
                etiqueta="Agregado nuevo"
                nombreCampo="agregadoNuevo"
                enfocar
                valor={d.agregadoNuevo ?? ""}
                monoespaciado
                mayusculas
                maxLength={8}
                placeholder={guardado}
                autoCapitalize="characters"
                enterKeyHint="done"
                limpiar={(x) =>
                  x
                    .toUpperCase()
                    .replace(/[^0-9A-Z]/g, "")
                    .slice(0, 8)
                }
                alEnter={() => puede && listo((x) => ({ ...x, actualizarAgregado: true }))}
                alCambiar={(x) =>
                  cambiar((y) => ({ ...y, agregadoNuevo: x, actualizarAgregado: false }))
                }
                tono={deOtro || (nuevo.length === 8 && !v.valido) ? "error" : null}
                pista={
                  deOtro
                    ? `${nuevo} es de ${deOtro.nombre}: es otra persona. Elígela desde el NSS.`
                    : nuevo.length === 8 && !v.valido
                      ? v.mensaje
                      : null
                }
                debajo={<SegmentosCampo segmentos={partes} />}
              />
              <OpcionEmbudo
                id="o-agr-dejar"
                titulo="Dejar el agregado guardado"
                descripcion={guardado}
                icono="deshacer"
                color="gris"
                tamano="chica"
                onClick={() =>
                  elegir((x) => ({ ...x, agregadoNuevo: guardado, actualizarAgregado: false }))
                }
              />
            </>
          ),
          pie: (
            <BotonPie
              id="f-ok"
              disabled={!puede}
              onClick={() => listo((x) => ({ ...x, actualizarAgregado: true }))}
            >
              Guardar el agregado nuevo
            </BotonPie>
          ),
        };
      }
      case "agregado": {
        // El NSS es por familia (decisión del 3-dic): si ya hay pacientes con este número, se ven
        // aquí para confirmar que es otra persona. Un agregado casi igual al de alguien guardado
        // pregunta «¿Es la misma persona?» en lugar de «Continuar» (sin toques de más para un
        // familiar nuevo de verdad: «No, es otra persona» ocupa el lugar de «Continuar»).
        const otros = d.conocido ? [] : familiares;
        return {
          seccion: "Identificación",
          pregunta: "Agregado",
          ayuda: otros.length
            ? "Este número ya tiene pacientes. Escribe el agregado de la cartilla de esta persona."
            : "Como viene en la cartilla, por ejemplo 1M1990OR.",
          contenido: (
            <>
              <CampoEmbudo
                etiqueta="Agregado"
                nombreCampo="agregado"
                enfocar
                valor={d.agregado}
                monoespaciado
                mayusculas
                maxLength={8}
                placeholder="1M1990OR"
                autoCapitalize="characters"
                enterKeyHint="next"
                limpiar={(v) =>
                  v
                    .toUpperCase()
                    .replace(/[^0-9A-Z]/g, "")
                    .slice(0, 8)
                }
                alEnter={() => agregadoOk(d.agregado) && !esperandoNss && !parecido && listo()}
                alCambiar={(v) => cambiar((x) => ({ ...x, agregado: v }))}
                tono={pistaAgregado.tono}
                pista={pistaAgregado.texto}
                debajo={
                  <>
                    <SegmentosCampo segmentos={agrPartes} />
                    {notaConocido ?? avisosNss}
                  </>
                }
              />
              {parecido ? (
                <GrupoOpcionesEmbudo titulo="¿Es la misma persona?">
                  <OpcionEmbudo
                    id="o-agr-misma"
                    data-misma={parecido.agregado}
                    titulo={`Sí, es ${parecido.nombre}`}
                    descripcion={`Guardado con ${parecido.agregado} · se usan sus datos`}
                    icono="persona"
                    color="azul"
                    onClick={() =>
                      elegir(
                        (x) => conocerPaciente(x, parecido, x.agregado.toUpperCase()),
                        undefined,
                        { limpiar: [], marcar: ["nombre", ...precargadosAlConocer(d, parecido)] },
                      )
                    }
                  />
                  <OpcionEmbudo
                    id="o-agr-otra"
                    titulo="No, es otra persona"
                    descripcion={`Paciente nuevo con ${d.agregado.toUpperCase()}`}
                    icono="persona-mas"
                    color="gris"
                    onClick={() => elegir((x) => x)}
                  />
                </GrupoOpcionesEmbudo>
              ) : null}
              {otros.length ? (
                <TarjetaNota
                  icono="personas"
                  color="gris"
                  titulo={
                    otros.length === 1
                      ? "Ya hay 1 paciente con este número"
                      : `Ya hay ${otros.length} pacientes con este número`
                  }
                >
                  {/* El agregado primero: es lo que se compara con la cartilla. */}
                  <ul className="mt-1.5 flex flex-col gap-1" data-familia="">
                    {otros.map((f) => (
                      <li
                        key={f.agregado}
                        data-familiar={f.agregado}
                        className="flex items-baseline gap-2.5 text-texto"
                      >
                        <span className="shrink-0 font-mono text-texto-secundario">
                          {f.agregado}
                        </span>
                        <span className="min-w-0">{f.nombre}</span>
                      </li>
                    ))}
                  </ul>
                </TarjetaNota>
              ) : null}
            </>
          ),
          pie: parecido ? undefined : (
            <BotonPie
              id="f-ok"
              disabled={!agregadoOk(d.agregado) || esperandoNss}
              cargando={agregadoOk(d.agregado) && esperandoNss}
              onClick={() => listo()}
            >
              Continuar
            </BotonPie>
          ),
        };
      }
      case "dx": {
        const lista = dxConsulta ? (dxRes ?? []) : datos.frecuentes;
        return {
          seccion: "Diagnóstico",
          pregunta: "¿Cuál es el diagnóstico?",
          ayuda:
            "Código CIE-10 (obligatorio): toca uno frecuente o búscalo. En seguida escribes el complemento.",
          contenido: (
            <>
              <CampoEmbudo
                etiqueta="Buscar diagnóstico"
                nombreCampo="dx"
                icono="lupa"
                type="search"
                valor={dxQ}
                placeholder="Buscar: cadera, S72, tobillo…"
                enterKeyHint="search"
                alCambiar={setDxQ}
              />
              <GrupoOpcionesEmbudo titulo={dxConsulta ? "Resultados" : "Frecuentes en ortopedia"}>
                {lista.map((c) => (
                  <OpcionEmbudo
                    key={c.cie10}
                    data-cie={c.cie10}
                    tamano="chica"
                    titulo={c.descripcion}
                    descripcion={c.cie10}
                    seleccionada={d.dx?.cie10 === c.cie10}
                    onClick={() =>
                      elegir(
                        (x) => ({
                          ...x,
                          dx: {
                            cie10: c.cie10,
                            texto: c.descripcion,
                            admiteLado: c.admiteLado,
                            mayor: c.mayor,
                          },
                          lado: x.dx?.cie10 === c.cie10 ? x.lado : null,
                        }),
                        d.dx?.cie10 === c.cie10 ? undefined : ["lado"],
                      )
                    }
                  />
                ))}
              </GrupoOpcionesEmbudo>
              {dxConsulta && dxRes && dxRes.length === 0 ? (
                <p className="m-1.5 text-subencabezado text-texto-secundario">
                  Sin resultados en CIE-10. Prueba con otra palabra o con el código (p. ej. S72).
                </p>
              ) : null}
              {dxError ? (
                <p className="m-1.5 text-subencabezado text-texto-secundario">
                  No se pudo buscar ahora. Vuelve a intentarlo o elige uno frecuente.
                </p>
              ) : null}
            </>
          ),
          // El código es obligatorio (1137: «el código es obligatorio en todos lados»): ya no hay
          // «Después»; se avanza al elegir uno.
        };
      }
      case "operacion":
        return {
          seccion: "Cirugía",
          pregunta: "¿Qué cirugía se le hizo?",
          ayuda: "Queda registrada como cirugía de urgencia de la guardia en Quirófano.",
          contenido: (
            <>
              {/* El buscador de procedimientos de Quirófano (solo cirugías, jerga del cirujano y
                  sugerencias), el mismo de «Solicitar cirugía de urgencia». */}
              <BuscadorProcedimiento
                comoEnPiso
                buscar={buscarOperacionExternaConTope}
                codigo={
                  d.operacion
                    ? { codigo: d.operacion.cie9, descripcion: d.operacion.descripcion }
                    : null
                }
                texto={d.operacionTexto ?? ""}
                alCambiar={({ codigo, texto }) =>
                  cambiar((x) => ({
                    ...x,
                    // El nombre OFICIAL del código (1137), no el nombre común de la lista del
                    // servicio: es el respaldo que se muestra y contra el que se compara el
                    // complemento.
                    operacion: codigo
                      ? { cie9: codigo.codigo, descripcion: nombreDelCatalogo(codigo) }
                      : null,
                    operacionTexto: texto,
                  }))
                }
                autoFocus
              />
              {/* El aviso es del embudo (el buscador es de Quirófano). Que es obligatorio ya lo dice
                  la etiqueta del complemento (1136); aquí queda solo lo que la etiqueta no dice. */}
              {d.operacion &&
              !operacionOk(d) &&
              repiteDescripcionOficial(d.operacionTexto, d.operacion.descripcion) ? (
                <p
                  className="mx-1.5 text-subencabezado text-texto-secundario"
                  data-falta="complemento-operacion"
                >
                  El complemento no puede ser solo el nombre del código: escribe la cirugía como la
                  dices tú (técnica, niveles, lado).
                </p>
              ) : null}
            </>
          ),
          // El complemento es obligatorio (decisión de Ángel): sin él no se continúa.
          pie: (
            <BotonPie id="f-operacion" disabled={!operacionOk(d)} onClick={() => listo()}>
              Continuar
            </BotonPie>
          ),
        };
      case "motivoUrg":
        return {
          seccion: "Cirugía",
          pregunta: "¿Por qué fue de urgencia?",
          contenido: (
            <>
              <GrupoOpcionesEmbudo etiqueta="Motivo de la urgencia">
                {MOTIVOS_URGENCIA.map((m) => (
                  <OpcionEmbudo
                    key={m.valor}
                    tamano="chica"
                    titulo={m.etiqueta}
                    seleccionada={d.motivoUrg === m.valor}
                    onClick={() =>
                      m.valor === "otro"
                        ? cambiar((x) => ({ ...x, motivoUrg: "otro" }))
                        : elegir((x) => ({ ...x, motivoUrg: m.valor, motivoUrgTexto: "" }))
                    }
                  />
                ))}
              </GrupoOpcionesEmbudo>
              {d.motivoUrg === "otro" ? (
                <CampoEmbudo
                  etiqueta="¿Cuál?"
                  nombreCampo="motivoUrgTexto"
                  enfocar
                  valor={d.motivoUrgTexto ?? ""}
                  maxLength={120}
                  placeholder="p. ej. Herida por proyectil"
                  autoCapitalize="sentences"
                  enterKeyHint="next"
                  alEnter={() => (d.motivoUrgTexto ?? "").trim().length >= 3 && listo()}
                  alCambiar={(v) => cambiar((x) => ({ ...x, motivoUrgTexto: v }))}
                />
              ) : null}
            </>
          ),
          pie:
            d.motivoUrg === "otro" ? (
              <BotonPie
                id="f-motivo-urgencia"
                disabled={(d.motivoUrgTexto ?? "").trim().length < 3}
                onClick={() => listo()}
              >
                Continuar
              </BotonPie>
            ) : undefined,
        };
      case "ligar":
      case "suspendida": {
        // «suspendida»: la que esperaba fecha de quien entra por otra cosa.
        const aparte = paso === "suspendida";
        const operada = !aparte && d.proposito === "posoperado";
        const lista = aparte ? suspendidasAparte(d) : ligablesDelProposito(d);
        const elegida = aparte ? suspendidaALigar(d) : cirugiaALigar(d);
        const ligarla = (id: string) => (x: DatosEmbudoIngreso) =>
          aparte ? { ...x, ligarSuspendida: id } : { ...x, ligar: id };
        return {
          seccion: aparte ? "Cirugía" : "Consulta externa",
          pregunta: operada ? "¿De qué cirugía viene?" : "¿Cuál es su cirugía?",
          ayuda: operada
            ? "Ya está cerrada en Quirófano: se liga y no se captura dos veces."
            : !lista.some((c) => c.suspendida)
              ? "Ya está programada en Quirófano: entra «Programado» con su día."
              : lista.length > 1
                ? "Elige la que se le va a hacer."
                : "Se suspendió y espera fecha: se reprograma esa misma.",
          contenido: (
            <GrupoOpcionesEmbudo etiqueta="Cirugías en Quirófano">
              {lista.map((c) => (
                <OpcionEmbudo
                  key={c.cirugiaId}
                  data-ligable={c.cirugiaId}
                  titulo={
                    formatoProcedimiento(c.procedimiento) || (c.diagnostico.texto ?? "Cirugía")
                  }
                  descripcion={[
                    c.programada?.texto,
                    c.suspendida && `Suspendida el ${fechaDiaMes(c.suspendida.fecha)}`,
                    c.suspendida?.causa,
                    c.cirujano?.nombre,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  icono={operada ? "tijeras" : "calendario"}
                  color={operada ? "morado" : "turquesa"}
                  seleccionada={elegida?.cirugiaId === c.cirugiaId}
                  onClick={() => elegir(ligarla(c.cirugiaId))}
                />
              ))}
              <OpcionEmbudo
                id="o-ligar-ninguna"
                titulo="Ninguna de estas"
                descripcion="Ingresa sin ligar una cirugía"
                icono="cruz"
                color="gris"
                seleccionada={(aparte ? d.ligarSuspendida : d.ligar) === ""}
                onClick={() => elegir(ligarla(""))}
              />
            </GrupoOpcionesEmbudo>
          ),
          pie: elegida ? (
            <BotonPie id="f-ligar" onClick={() => listo(ligarla(elegida.cirugiaId))}>
              Continuar
            </BotonPie>
          ) : undefined,
        };
      }
      case "material":
        return {
          seccion: "Protocolo",
          pregunta: "¿Requiere material de osteosíntesis?",
          ayuda: "Quirófano lo pide antes de programar. Contesta Sí o No.",
          contenido: (
            <GrupoOpcionesEmbudo etiqueta="Material de osteosíntesis">
              <OpcionEmbudo
                id="o-material-si"
                titulo="Sí requiere material"
                descripcion="Nace el pendiente «Elegir material de osteosíntesis»"
                icono="clip"
                color="azul"
                seleccionada={d.material === "si"}
                onClick={() => elegir((x) => ({ ...x, material: "si" }))}
              />
              <OpcionEmbudo
                id="o-material-no"
                titulo="No requiere material"
                icono="cruz"
                color="gris"
                seleccionada={d.material === "no"}
                onClick={() => elegir((x) => ({ ...x, material: "no" }))}
              />
            </GrupoOpcionesEmbudo>
          ),
        };
      case "complemento": {
        const vista = formatoDiagnostico({
          cie10: d.dx?.cie10,
          complemento: d.complemento,
          lado: d.lado,
        });
        return {
          seccion: "Diagnóstico",
          pregunta: "Complemento diagnóstico",
          ayuda: d.dx
            ? `${d.dx.cie10} · escribe el diagnóstico como lo maneja el servicio.`
            : "Escribe el diagnóstico como lo maneja el servicio.",
          contenido: (
            <>
              {/* La etiqueta lleva el paréntesis común de qué es y por qué es obligatorio
                  (src/lib/dominio/complemento.ts, el mismo de Quirófano). */}
              <CampoEmbudo
                etiqueta={`Complemento diagnóstico ${EXPLICACION_COMPLEMENTO.cie10}`}
                etiquetaVisible
                nombreCampo="complemento"
                enfocar
                valor={d.complemento}
                maxLength={COMPLEMENTO_MAX}
                placeholder="p. ej. Fractura de olécranon derecho"
                autoCapitalize="sentences"
                enterKeyHint="next"
                alEnter={terminarComplemento}
                alCambiar={(v) => cambiar((x) => ({ ...x, complemento: v }))}
              />
              {complementoDxOk(d) ? (
                <p className="mx-1.5 text-subencabezado text-texto-secundario">
                  En el censo: <span className="text-texto">{vista}</span>
                </p>
              ) : complementoOk(d) ? (
                // La regla de la base (app.exigir_complemento): no solo el nombre del código.
                <p
                  className="mx-1.5 text-subencabezado text-texto-secundario"
                  data-falta="complemento-diagnostico"
                >
                  El complemento no puede ser solo el nombre del código: escríbelo con tus palabras
                  (lado, grado, nivel o clasificación).
                </p>
              ) : null}
            </>
          ),
          pie: (
            <BotonPie id="f-ok" disabled={!complementoDxOk(d)} onClick={terminarComplemento}>
              Continuar
            </BotonPie>
          ),
        };
      }
      case "lado":
        return {
          seccion: "Diagnóstico",
          pregunta: "¿De qué lado?",
          ayuda: formatoDiagnostico({ cie10: d.dx?.cie10, complemento: d.complemento }),
          contenido: (
            <OpcionesLado valor={d.lado} alElegir={(l) => elegir((x) => ({ ...x, lado: l }))} />
          ),
        };
      case "imagenLesion":
      case "imagenResultado":
        return pantallaEstudio(paso === "imagenLesion" ? "lesion" : "resultado");
      case "servicio":
        return {
          seccion: "Otro servicio",
          pregunta: "¿En qué servicio está internado?",
          contenido: (
            <GrupoOpcionesEmbudo etiqueta="Servicios">
              {SERVICIOS_ORIGEN.map((s) => (
                <OpcionEmbudo
                  key={s.valor}
                  tamano="chica"
                  titulo={s.valor}
                  icono={s.icono}
                  color={s.color}
                  seleccionada={d.servicio === s.valor}
                  onClick={() =>
                    elegir(
                      (x) => ({
                        ...x,
                        servicio: s.valor,
                        camaOtro: x.servicio === s.valor ? x.camaOtro : null,
                      }),
                      d.servicio === s.valor ? undefined : ["camaOtro"],
                    )
                  }
                />
              ))}
            </GrupoOpcionesEmbudo>
          ),
          pie: <Despues onClick={() => despues((x) => ({ ...x, servicio: null }))} />,
        };
      case "camaOtro": {
        const escrita = d.camaOtro && d.camaOtro !== "nose" ? d.camaOtro : "";
        return {
          seccion: "Otro servicio",
          pregunta: `¿En qué cama de ${d.servicio ?? "ese servicio"}?`,
          ayuda: "Escríbela como la anota ese servicio.",
          contenido: (
            <>
              <GrupoOpcionesEmbudo etiqueta="Sin cama">
                <OpcionEmbudo
                  id="o-camaotro-nose"
                  titulo="No sé la cama"
                  descripcion="Se anota después"
                  icono="reloj-arena"
                  color="naranja"
                  seleccionada={d.camaOtro === "nose"}
                  onClick={() => elegir((x) => ({ ...x, camaOtro: "nose" }))}
                />
              </GrupoOpcionesEmbudo>
              <EncabezadoGrupo>O escríbela</EncabezadoGrupo>
              <CampoEmbudo
                etiqueta="Cama del otro servicio"
                nombreCampo="camaOtro"
                valor={escrita}
                monoespaciado
                mayusculas
                contador={LARGO_MAXIMO_CAMA}
                placeholder="p. ej. 214-B"
                autoCapitalize="characters"
                enterKeyHint="next"
                limpiar={(v) =>
                  v
                    .toUpperCase()
                    .replace(/[^0-9A-Z\- ]/g, "")
                    .slice(0, LARGO_MAXIMO_CAMA)
                }
                alEnter={() => escrita.trim() && listo()}
                alCambiar={(v) => cambiar((x) => ({ ...x, camaOtro: v.trim() ? v : null }))}
              />
            </>
          ),
          pie: (
            <BotonPie
              id="f-ok"
              disabled={!escrita.trim()}
              onClick={() => listo((x) => ({ ...x, camaOtro: escrita.trim() }))}
            >
              Continuar
            </BotonPie>
          ),
        };
      }
      case "cargo":
        // Ángel, 4 dic: ¿pasa a cargo de Ortopedia o es interconsulta (manejo conjunto)?
        return {
          seccion: "Otro servicio",
          pregunta: "¿Quién lo lleva?",
          ayuda: `Viene de ${d.servicio ?? "otro servicio"}.`,
          contenido: (
            <GrupoOpcionesEmbudo etiqueta="A cargo de">
              {OPCIONES_CARGO.map((o) => (
                <OpcionEmbudo
                  key={o.valor}
                  id={`o-cargo-${o.valor}`}
                  titulo={o.titulo}
                  descripcion={
                    o.valor === "conjunto"
                      ? `Sigue a cargo de ${d.servicio ?? "ellos"}; Ortopedia lo valora y lo resuelve`
                      : o.descripcion
                  }
                  icono={o.valor === "ortopedia" ? "entrar" : "personas"}
                  color={o.valor === "ortopedia" ? "azul" : "morado"}
                  seleccionada={d.cargo === o.valor}
                  onClick={() =>
                    elegir((x) => ({
                      ...x,
                      cargo: o.valor,
                      camaQueda: o.valor === "ortopedia" ? x.camaQueda : null,
                      motivoOtro: o.valor === "conjunto" ? x.motivoOtro : null,
                    }))
                  }
                />
              ))}
            </GrupoOpcionesEmbudo>
          ),
        };
      case "camaQueda": {
        const suya = d.camaOtro && d.camaOtro !== "nose" ? d.camaOtro : null;
        return {
          seccion: "Cama",
          pregunta: "¿Se queda en su cama o cama nueva?",
          contenido: (
            <GrupoOpcionesEmbudo etiqueta="Cama">
              <OpcionEmbudo
                id="o-camaqueda-misma"
                titulo="Se queda en su cama"
                descripcion={
                  suya
                    ? `Sigue en la ${suya} de ${d.servicio ?? "ese servicio"}`
                    : "Sin anotar todavía"
                }
                icono="cama"
                color="azul"
                etiqueta="Sugerido"
                seleccionada={d.camaQueda === "misma"}
                onClick={() => elegir((x) => ({ ...x, camaQueda: "misma", cama: null }))}
              />
              <OpcionEmbudo
                id="o-camaqueda-nueva"
                titulo="Cama nueva de Ortopedia"
                descripcion={
                  datos.camasLibres.length
                    ? `${datos.camasLibres.length} libres ahora`
                    : "Escríbela en el siguiente paso"
                }
                icono="entrar"
                color="verde"
                seleccionada={d.camaQueda === "nueva"}
                onClick={() => elegir((x) => ({ ...x, camaQueda: "nueva" }))}
              />
            </GrupoOpcionesEmbudo>
          ),
        };
      }
      case "motivoOtro":
        return {
          seccion: "Otro servicio",
          pregunta: "¿Por qué está con ese servicio?",
          ayuda: "Manejo conjunto: pedirá una actualización diaria.",
          contenido: (
            <GrupoOpcionesEmbudo etiqueta="Motivos">
              {MOTIVOS_OTRO_SERVICIO.map((m) => (
                <OpcionEmbudo
                  key={m}
                  tamano="chica"
                  titulo={m}
                  descripcion={
                    m === "Manejo conjunto" ? "Ortopedia solo da seguimiento" : undefined
                  }
                  seleccionada={d.motivoOtro === m}
                  onClick={() => elegir((x) => ({ ...x, motivoOtro: m }))}
                />
              ))}
            </GrupoOpcionesEmbudo>
          ),
          pie: <Despues onClick={() => despues((x) => ({ ...x, motivoOtro: null }))} />,
        };
      case "proposito":
        return {
          seccion: "Consulta externa",
          pregunta: "¿Para qué ingresa?",
          contenido: (
            <GrupoOpcionesEmbudo etiqueta="Propósito">
              <OpcionEmbudo
                id="o-proposito-posoperado"
                titulo="Posoperado"
                descripcion="Entró programado a quirófano y sube ya operado"
                icono="tijeras"
                color="morado"
                seleccionada={d.proposito === "posoperado"}
                onClick={() => elegir((x) => ({ ...x, proposito: "posoperado", ligar: undefined }))}
              />
              <OpcionEmbudo
                id="o-proposito-cirugia"
                titulo="Se interna para operarse"
                descripcion="Al día siguiente o en fecha próxima"
                icono="calendario"
                color="turquesa"
                seleccionada={d.proposito === "cirugia"}
                onClick={() => elegir((x) => ({ ...x, proposito: "cirugia", ligar: undefined }))}
              />
              <OpcionEmbudo
                id="o-proposito-otra"
                titulo="Otra razón (no es cirugía)"
                descripcion="Impregnación antibiótica, toma de un estudio…"
                icono="radiografia"
                color="gris"
                seleccionada={d.proposito === "estudios"}
                onClick={() => elegir((x) => ({ ...x, proposito: "estudios", ligar: undefined }))}
              />
            </GrupoOpcionesEmbudo>
          ),
          pie: <Despues onClick={() => despues((x) => ({ ...x, proposito: null }))} />,
        };
      case "cama": {
        const escrita = camaEscrita.trim().toUpperCase();
        const camasLibres = [...datos.camasLibres, ...liberadas];
        // «S 6» y «S6» son la misma, como en la base (1376).
        const conocidas = datos.camasCatalogo ? [...datos.camasLibres, ...datos.camasOcupadas] : [];
        const clave = claveDeCama(escrita, conocidas);
        const apartadas = datos.camasApartadas
          .filter((c) => !liberadas.includes(c.cama))
          .map(camaApartadaDe);
        const ocupada =
          escrita !== "" &&
          datos.camasOcupadas.some(
            (c) => claveDeCama(c, conocidas) === clave && !liberadas.includes(c),
          );
        // Con catálogo, una cama escrita que no está en él se acepta pero no es censable.
        const fueraDeCatalogo =
          datos.camasCatalogo &&
          escrita !== "" &&
          !ocupada &&
          !camasLibres.some((c) => claveDeCama(c, conocidas) === clave);
        return {
          seccion: "Cama",
          pregunta: "¿En qué cama queda?",
          ayuda: datos.camasCatalogo
            ? "Camas libres del piso ahora mismo."
            : camasLibres.length
              ? "Camas que el piso usó hace poco y hoy están libres."
              : "Escríbela. Si no hay cama, al final: espera cama.",
          // Ronda del 2-dic (puntos 22 y 23): primero escribirla y las camas disponibles; lo de sin
          // cama va al final y es un solo botón (la hora de llegada se pregunta en el paso siguiente).
          contenido: (
            <>
              <EncabezadoGrupo>Escríbela</EncabezadoGrupo>
              <CampoEmbudo
                etiqueta="Otra cama"
                nombreCampo="cama"
                valor={camaEscrita}
                monoespaciado
                mayusculas
                contador={LARGO_MAXIMO_CAMA}
                placeholder="p. ej. 318-A"
                autoCapitalize="characters"
                limpiar={(v) =>
                  v
                    .toUpperCase()
                    .replace(/[^0-9A-Z\- ]/g, "")
                    .slice(0, LARGO_MAXIMO_CAMA)
                }
                alCambiar={setCamaEscrita}
                alEnter={() =>
                  camaEscrita.trim() &&
                  !ocupada &&
                  listo((x) => ({ ...x, cama: camaEscrita.trim() }))
                }
                tono={ocupada ? "error" : fueraDeCatalogo ? "aviso" : null}
                pista={
                  ocupada ? (
                    <>
                      <Icono nombre="atencion" tamano={15} />
                      Esa cama está ocupada. Elige otra o déjalo en espera.
                    </>
                  ) : fueraDeCatalogo ? (
                    <>
                      <Icono nombre="info" tamano={15} />
                      No está en el catálogo de camas: se guarda escrita y no cuenta como censable.
                    </>
                  ) : null
                }
              />
              {camasLibres.length ? (
                <GrupoOpcionesEmbudo
                  titulo={`O elige una libre · ${camasLibres.length}`}
                  columnas={4}
                >
                  {camasLibres.map((c) => (
                    <button
                      key={c}
                      type="button"
                      data-resorte
                      data-cama={c}
                      aria-pressed={d.cama === c}
                      onClick={() => elegir((x) => ({ ...x, cama: c }))}
                      className={`esquina-continua flex min-h-16 flex-col items-center justify-center gap-px rounded-[16px] bg-superficie text-[18px] font-bold tracking-[-0.02em] tabular-nums shadow-[0_0_0_0.5px_var(--vidrio-canto)] ${d.cama === c ? "bg-[color-mix(in_srgb,var(--color-acento-solido)_8%,var(--color-superficie))] shadow-[inset_0_0_0_2.5px_var(--color-acento-solido)]" : ""}`}
                    >
                      {c}
                      <small className="text-[11px] font-semibold tracking-normal text-texto-secundario">
                        Libre
                      </small>
                    </button>
                  ))}
                </GrupoOpcionesEmbudo>
              ) : null}
              <CamasApartadas
                apartadas={apartadas}
                libres={camasLibres}
                alUsar={async (c) => {
                  // Se libera ya (queda registrado quién); el ingreso la ocupa al confirmar.
                  const r = await liberarEsaCamaAccion(
                    c.estanciaId,
                    c.cama,
                    crypto.randomUUID(),
                  ).catch(noSabemos);
                  if (!r.ok) {
                    router.refresh();
                    return falloAlLiberar(r);
                  }
                  setLiberadas((x) => [...x, c.cama]);
                  elegir((x) => ({ ...x, cama: c.cama }));
                  return null;
                }}
                alUsarLibre={async (cama) => {
                  elegir((x) => ({ ...x, cama }));
                  return null;
                }}
              />
              {/* De otro servicio a una cama nueva de Ortopedia: ya tiene la suya, no espera cama. */}
              {d.via === "otro_servicio" ? null : (
                <GrupoOpcionesEmbudo titulo="¿No hay cama?" etiqueta="Espera cama">
                  {/* «Espera cama» y dónde (0410): un toque elige el lugar; posquirúrgico, recuperación primero. */}
                  {(d.via === "posquirurgico"
                    ? (["recuperacion", "urgencias", "otro"] as const)
                    : (["urgencias", "recuperacion", "otro"] as const)
                  ).map((l: LugarEspera, i) => (
                    <OpcionEmbudo
                      key={l}
                      id={i === 0 ? "o-cama-espera" : `o-cama-espera-${l}`}
                      data-lugar-espera={l}
                      titulo={
                        l === "otro"
                          ? "Espera cama en otro lugar"
                          : `Espera cama en ${NOMBRE_LUGAR_ESPERA[l].toLowerCase()}`
                      }
                      descripcion={
                        i === 0
                          ? `Cuenta sus horas en ${NOMBRE_LUGAR_ESPERA[l].toLowerCase()} hasta que tenga cama`
                          : undefined
                      }
                      icono="reloj-arena"
                      color="naranja"
                      tamano={i === 0 ? "normal" : "chica"}
                      seleccionada={d.cama === "espera" && lugarEsperaDe(d) === l}
                      onClick={() =>
                        elegir((x) => ({
                          ...x,
                          cama: "espera",
                          esperaLugar: l,
                          esperaDetalle: lugarEsperaDe(x) === l ? x.esperaDetalle : null,
                        }))
                      }
                    />
                  ))}
                </GrupoOpcionesEmbudo>
              )}
            </>
          ),
          pie: camaEscrita.trim() ? (
            <BotonPie
              id="f-ok"
              disabled={ocupada}
              onClick={() => listo((x) => ({ ...x, cama: camaEscrita.trim() }))}
            >
              Continuar
            </BotonPie>
          ) : undefined,
        };
      }
      case "llegada": {
        const horaValida = instanteDeHoraPasada(horaLlego, reloj.ahora(), reloj.zona);
        const conHora = llegoAntes || !!d.esperaLlego;
        const lugar = lugarEsperaDe(d);
        // «Otro» necesita el lugar escrito antes de seguir.
        const faltaLugar = lugar === "otro" && !esperaDetalleDe(d);
        const donde = lugar === "otro" ? "ahí" : `en ${NOMBRE_LUGAR_ESPERA[lugar].toLowerCase()}`;
        const detalle = (
          <DetalleEspera
            lugar={lugar}
            valor={d.esperaDetalle ?? ""}
            enfocar={lugar === "otro"}
            alCambiar={(v) => cambiar((x) => ({ ...x, esperaDetalle: v || null }))}
          />
        );
        return {
          seccion: "Cama",
          pregunta:
            lugar === "otro"
              ? "¿Desde qué hora espera cama ahí?"
              : `¿Desde qué hora está ${donde}?`,
          ayuda:
            lugar === "otro"
              ? "Escribe dónde espera. De la hora arranca el contador de espera."
              : `De ahí arranca el contador de horas ${donde}.`,
          contenido: (
            <>
              {lugar === "otro" ? detalle : null}
              <GrupoOpcionesEmbudo etiqueta={`Desde qué hora está ${donde}`}>
                <OpcionEmbudo
                  id="o-llegada-ahora"
                  titulo="Acaba de llegar"
                  descripcion="Cuenta desde ahora"
                  icono="reloj-arena"
                  color="naranja"
                  disabled={faltaLugar}
                  seleccionada={
                    e.flujo.marcas.llegada !== undefined &&
                    !d.esperaLlego &&
                    !d.esperaAproximada &&
                    !llegoAntes
                  }
                  onClick={() => {
                    setLlegoAntes(false);
                    elegir((x) => ({ ...x, esperaLlego: null, esperaAproximada: false }));
                  }}
                />
                <OpcionEmbudo
                  id="o-llegada-hora"
                  titulo="Poner la hora"
                  descripcion={
                    d.esperaLlego && !llegoAntes
                      ? `Llegó a las ${horaCorta(d.esperaLlego, reloj.ahora(), reloj.zona)}`
                      : "Llegó antes: escribe a qué hora"
                  }
                  icono="reloj"
                  color="naranja"
                  seleccionada={conHora || (!!d.esperaAproximada && llegoAntes)}
                  onClick={() => {
                    if (d.esperaLlego && !horaLlego)
                      setHoraLlego(horaCorta(d.esperaLlego, reloj.ahora(), reloj.zona));
                    setLlegoAntes(true);
                  }}
                />
              </GrupoOpcionesEmbudo>
              {llegoAntes ? (
                <>
                  <CampoEmbudo
                    etiqueta={
                      lugar === "otro"
                        ? "Llegó a las"
                        : `Llegó a ${NOMBRE_LUGAR_ESPERA[lugar].toLowerCase()}`
                    }
                    nombreCampo="esperaLlego"
                    type="time"
                    valor={horaLlego}
                    enfocar
                    alCambiar={setHoraLlego}
                    tono={horaLlego && !horaValida ? "error" : null}
                    pista={
                      <>
                        <Icono nombre="info" tamano={15} />
                        Nunca futura: si es de antes de la medianoche, se toma la de ayer.
                      </>
                    }
                  />
                  {avisoDeHora}
                  <button
                    type="button"
                    id="o-llegada-aprox"
                    aria-pressed={!!d.esperaAproximada}
                    disabled={faltaLugar}
                    onClick={() => {
                      setLlegoAntes(false);
                      listo((x) => ({ ...x, esperaLlego: null, esperaAproximada: true }));
                    }}
                    className="boton-resorte mx-1.5 min-h-11 self-start py-2 text-left text-pie font-semibold text-acento"
                  >
                    No se sabe la hora: contar desde el ingreso, aproximada
                  </button>
                </>
              ) : d.esperaAproximada ? (
                <p className="mx-1.5 text-pie text-texto-secundario">
                  Hora aproximada: cuenta desde el ingreso.
                </p>
              ) : null}
              {lugar !== "otro" ? (
                <>
                  <EncabezadoGrupo>
                    {lugar === "urgencias"
                      ? "Dónde en urgencias (opcional)"
                      : "Dónde en recuperación (opcional)"}
                  </EncabezadoGrupo>
                  {detalle}
                </>
              ) : null}
            </>
          ),
          pie: llegoAntes ? (
            <BotonPie
              id="f-ok"
              disabled={!horaValida || faltaLugar}
              onClick={() => {
                setErrorHora(null);
                cuidar(
                  () =>
                    listo((x) => ({
                      ...x,
                      esperaLlego: instanteDeHoraPasada(horaLlego, reloj.ahora(), reloj.zona),
                      esperaAproximada: false,
                    })),
                  setErrorHora,
                );
              }}
            >
              Continuar
            </BotonPie>
          ) : undefined,
        };
      }
      case "mayor": {
        const sugerida = mayorPorRegla(d) ? "si" : "no";
        return {
          seccion: "Laboratorios de control",
          pregunta: "¿Fue cirugía mayor?",
          ayuda: "Si fue mayor, se sugiere la Hb de control.",
          contenido: (
            <GrupoOpcionesEmbudo etiqueta="Cirugía mayor">
              {(["si", "no"] as const).map((v) => (
                <OpcionEmbudo
                  key={v}
                  id={`o-mayor-${v}`}
                  letra={v === "si" ? "Sí" : "No"}
                  color={v === "si" ? "morado" : "gris"}
                  titulo={v === "si" ? "Sí, cirugía mayor" : "No"}
                  descripcion={
                    v === "si"
                      ? "Cirugía grande que probablemente requiera internamiento para seguimiento"
                      : "Cirugía pequeña que egresa pronto"
                  }
                  etiqueta={sugerida === v ? "Sugerido" : undefined}
                  seleccionada={d.mayor === v}
                  onClick={() => elegir((x) => ({ ...x, mayor: v }))}
                />
              ))}
            </GrupoOpcionesEmbudo>
          ),
        };
      }
      case "labesp":
        return {
          seccion: "Laboratorios de control",
          pregunta: "¿Pidieron algún laboratorio especial?",
          ayuda: "Por ejemplo, el internista o el anestesiólogo.",
          contenido: (
            <CasillasConNinguna
              idPrefijo="o-labesp"
              ninguna={{ titulo: "Ninguno" }}
              encabezado="Sí: marca cuáles"
              columnas={1}
              opciones={LABS_ESPECIALES_OPCIONES}
              valor={d.labEsp}
              alElegirNinguna={() => elegir((x) => ({ ...x, labEsp: [] }))}
              alCambiar={(v) => cambiar((x) => ({ ...x, labEsp: v }))}
            />
          ),
          pie: (
            <>
              <Despues onClick={() => despues((x) => ({ ...x, labEsp: null }))} />
              <BotonPie id="f-ok" disabled={!d.labEsp?.length} onClick={() => listo()}>
                Listo
              </BotonPie>
            </>
          ),
        };
      case "cronicas":
        return {
          seccion: "Antecedentes",
          pregunta: TEXTO_PREGUNTA.cronicas,
          contenido: (
            <OpcionesAntecedente
              pregunta="cronicas"
              valor={d.cronicas}
              alElegirNinguna={() =>
                elegir((x) => ({ ...x, cronicas: [] }), ["tsh", "val", "vpo", "vpa"])
              }
              alCambiar={(v) => cambiar((x) => ({ ...x, cronicas: v }))}
            />
          ),
          pie: (
            <>
              <Despues onClick={() => despues((x) => ({ ...x, cronicas: null }))} />
              <BotonPie id="f-ok" disabled={!d.cronicas?.length} onClick={() => listo()}>
                Listo
              </BotonPie>
            </>
          ),
        };
      case "alergias":
        return {
          seccion: "Antecedentes",
          pregunta: TEXTO_PREGUNTA.alergias,
          contenido: (
            <OpcionesAntecedente
              pregunta="alergias"
              valor={d.alergias}
              alElegirNinguna={() => elegir((x) => ({ ...x, alergias: [] }))}
              alCambiar={(v) => cambiar((x) => ({ ...x, alergias: v }))}
            />
          ),
          pie: (
            <>
              <Despues onClick={() => despues((x) => ({ ...x, alergias: null }))} />
              <BotonPie id="f-ok" disabled={!d.alergias?.length} onClick={() => listo()}>
                Listo
              </BotonPie>
            </>
          ),
        };
      case "anticoag":
        return {
          seccion: "Antecedentes",
          pregunta: TEXTO_PREGUNTA.anticoagulante,
          contenido: (
            <OpcionesAntecedente
              pregunta="anticoagulante"
              valor={d.anticoag}
              alElegir={(a) => elegir((x) => ({ ...x, anticoag: a }))}
            />
          ),
          pie: <Despues onClick={() => despues((x) => ({ ...x, anticoag: null }))} />,
        };
      case "preq": {
        const sug = preqSugerido(d.via);
        if (d.via === "otro_servicio")
          // Decisión del 30 nov (otro servicio): Sí → protocolo como cualquier quirúrgico; No →
          // seguimiento con actualización diaria; No se sabe → pregunta pendiente.
          return {
            seccion: "Otro servicio",
            pregunta: "¿Va a requerir cirugía?",
            ayuda: "Si se va a operar, entra al protocolo prequirúrgico.",
            contenido: (
              <GrupoOpcionesEmbudo etiqueta="¿Va a requerir cirugía?">
                <OpcionEmbudo
                  id="o-preq-si"
                  titulo="Sí, se va a operar"
                  descripcion="Protocolo prequirúrgico: laboratorios, ECG, radiografías y valoraciones"
                  icono="tijeras"
                  color="azul"
                  seleccionada={d.preq === "si"}
                  onClick={() => elegir((x) => ({ ...x, preq: "si", motivoOtro: null }))}
                />
                <OpcionEmbudo
                  id="o-preq-no"
                  titulo="No"
                  descripcion="Seguimiento con actualización diaria"
                  icono="actividad"
                  color="gris"
                  seleccionada={d.preq === "no"}
                  onClick={() => elegir((x) => ({ ...x, preq: "no" }))}
                />
                <OpcionEmbudo
                  id="o-preq-nose"
                  titulo="No se sabe"
                  descripcion="Queda como pregunta pendiente; seguimiento diario mientras"
                  icono="pregunta"
                  color="turquesa"
                  seleccionada={d.preq === "nose"}
                  onClick={() => elegir((x) => ({ ...x, preq: "nose" }))}
                />
              </GrupoOpcionesEmbudo>
            ),
          };
        return {
          seccion: "Protocolo",
          pregunta: "¿Requiere protocolo prequirúrgico?",
          ayuda: "Protocolo para programar cirugía.",
          contenido: (
            <GrupoOpcionesEmbudo etiqueta="Protocolo prequirúrgico">
              <OpcionEmbudo
                id="o-preq-si"
                titulo="Sí, se va a operar"
                descripcion="Se piden laboratorios, ECG, tele y valoraciones"
                icono="tijeras"
                color="azul"
                etiqueta={sug === "si" ? "Sugerido" : undefined}
                seleccionada={d.preq === "si"}
                onClick={() => elegir((x) => ({ ...x, preq: "si" }))}
              />
              <OpcionEmbudo
                id="o-preq-no"
                titulo="No"
                descripcion="Ingresa para impregnación antibiótica, monitorización u otro manejo"
                icono="actividad"
                color="gris"
                etiqueta={sug === "no" ? "Sugerido" : undefined}
                seleccionada={d.preq === "no"}
                onClick={() => elegir((x) => ({ ...x, preq: "no" }))}
              />
            </GrupoOpcionesEmbudo>
          ),
        };
      }
      case "labs":
        return {
          seccion: "Laboratorios",
          pregunta: "¿Ya tiene laboratorios?",
          ayuda: `Hemoglobina, TP, plaquetas y glucosa${tiroides(d) ? ", y TSH por la tiroides" : ""}.`,
          contenido: (
            <>
              <GrupoOpcionesEmbudo titulo="Sí, ¿de cuándo son?">
                <div className="px-0.5 pb-1">
                  <AtajosFecha
                    etiqueta="Sí, ¿de cuándo son?"
                    marcado={d.labsModo === "capt" ? atajoMarcado(d.bateria, reloj) : null}
                    alElegir={(a) => {
                      setErrorBateria(null);
                      elegir((x) => ({
                        ...x,
                        labsModo: "capt",
                        bateria: conAtajo(x.bateria, a, reloj),
                      }));
                    }}
                  />
                </div>
              </GrupoOpcionesEmbudo>
              <GrupoOpcionesEmbudo etiqueta="Laboratorios">
                <OpcionEmbudo
                  id="o-labs-pedir"
                  titulo="No, pedirlos"
                  descripcion="Queda el pendiente «Pedir laboratorios»"
                  icono="reloj"
                  color="gris"
                  seleccionada={d.labsModo === "pedir"}
                  onClick={() => elegir((x) => ({ ...x, labsModo: "pedir" }))}
                />
                <OpcionEmbudo
                  id="o-labs-tomados"
                  titulo="Ya se tomaron, sin resultado"
                  descripcion="Queda «¿Ya llegaron?»"
                  icono="reloj-arena"
                  color="gris"
                  seleccionada={d.labsModo === "tomados"}
                  onClick={() => elegir((x) => ({ ...x, labsModo: "tomados" }))}
                />
              </GrupoOpcionesEmbudo>
            </>
          ),
        };
      case "hbpq":
        if (!(verHb || bateriaTieneValores(d.bateria))) return pantallaPedirHb();
      // falls through: «Ya tiene resultados» captura la Hb como siempre.
      case "bateria": {
        const posqx = paso === "hbpq";
        const renglones: FijoBateria[] = posqx ? ["hb"] : labsDelIngreso(d);
        const riesgo = riesgoBateria(labsDef, d.bateria, renglones, posqx);
        const ayudaHb = `${[d.mayor === "si" || (!d.mayor && mayorPorRegla(d)) ? "Se sugiere por cirugía mayor" : null, d.cirugiaInfo?.sangradoMl != null && d.cirugiaInfo.sangradoMl > cfg.sangrado_sugiere_hb_ml ? `sangró ${formatoLab(d.cirugiaInfo.sangradoMl, 0)} ml` : null].filter(Boolean).join(" y ") || "Si fue cirugía mayor o sangró más de 100 ml, se sugiere"}. ${labsDef.hbpq.rango}`;
        const continuar = () => terminarBateria(posqx ? (x) => ({ ...x, hbpq: null }) : undefined);
        return {
          seccion: posqx ? "Laboratorios de control" : "Laboratorios",
          pregunta: posqx ? "Hemoglobina posquirúrgica" : "Resultados de laboratorio",
          ayuda: posqx
            ? ayudaHb
            : `Escribe los que tengas; los vacíos no se guardan.${d.cronicas?.includes("diabetes") ? " Última glucosa: tiene diabetes." : ""}`,
          contenido: (
            <CapturaBateria
              valor={d.bateria}
              alCambiar={cambiarBateria}
              renglones={renglones}
              nombres={posqx ? { hb: "Hb posquirúrgica" } : undefined}
              juzgar={juzgarRenglon(labsDef, posqx ? "hbpq" : "hb")}
              ingresoEn={d.ingresoEn}
              alTerminar={continuar}
              error={errorBateria}
              // La fecha ya se eligió en «¿Ya tiene laboratorios?» (D9).
              fechaYaElegida={!posqx}
              pie={
                <>
                  {riesgo ? <BloqueRiesgo {...riesgo} /> : null}
                  <FotoHoja
                    hoja={hoja}
                    hayValores={bateriaTieneValores(d.bateria)}
                    alTomar={() => abrirCamara(setHojaTomada)}
                    alGaleria={() => abrirGaleria((f) => setHojaTomada(f[0]))}
                    alQuitar={() => setHoja(null)}
                  />
                </>
              }
            />
          ),
          pie: (
            <>
              <BotonPie
                variante="despues"
                id="f-nolab"
                onClick={() => {
                  if (ocupado) return;
                  setErrorBateria(null);
                  if (posqx) {
                    // De vuelta a «Pedir Hb posquirúrgica» (la lista), sin lo tecleado.
                    setVerHb(false);
                    cambiar((x) => ({ ...x, hbpq: null, bateria: { ...x.bateria, valores: {} } }));
                    return;
                  }
                  listo((x) => ({ ...x, labsModo: "pedir" }));
                }}
              >
                {posqx ? "Mejor pedirla" : "Sin resultados · pedirlos"}
              </BotonPie>
              <BotonPie id="f-ok" cargando={confirmando} onClick={continuar}>
                Siguiente
              </BotonPie>
            </>
          ),
        };
      }
      case "estudios": {
        const proto = conProtocolo(d);
        const marcadas = d.estudios ?? [];
        const alternar = (v: string) => cambiar((x) => alternarEstudio(x, v));
        // VPA siempre con protocolo; VPO solo si la regla la pide (0598).
        const valoraciones = VALORACIONES_PROTOCOLO.filter((o) =>
          valoracionesDelIngreso(d, cfg).includes(o.valor),
        );
        return {
          seccion: "Estudios",
          pregunta: "¿Qué estudios ya tiene?",
          ayuda:
            "Marca lo que ya está hecho. Lo que falte del protocolo queda pendiente; de la valoración marcada se anota el resultado.",
          contenido: (
            <>
              <GrupoOpcionesEmbudo etiqueta="Ninguno">
                <OpcionEmbudo
                  id="o-estudios-ninguno"
                  titulo="Ninguno todavía"
                  descripcion={proto ? textoNingunoTodavia(d, cfg) : undefined}
                  icono="reloj"
                  color="gris"
                  seleccionada={d.estudios !== null && d.estudios.length === 0}
                  onClick={() => elegir((x) => ({ ...x, estudios: [] }))}
                />
              </GrupoOpcionesEmbudo>
              {proto ? (
                <GrupoOpcionesEmbudo titulo="Del protocolo">
                  {[...ESTUDIOS_PROTOCOLO, ...valoraciones].map((o) => (
                    <CasillaEmbudo
                      key={o.valor}
                      id={`o-estudios-${o.valor}`}
                      titulo={o.titulo}
                      marcada={marcadas.includes(o.valor)}
                      onClick={() => alternar(o.valor)}
                    />
                  ))}
                </GrupoOpcionesEmbudo>
              ) : null}
            </>
          ),
          pie: (
            <>
              <Despues onClick={() => despues((x) => ({ ...x, estudios: null }))} />
              <BotonPie id="f-ok" disabled={!d.estudios?.length} onClick={() => listo()}>
                Listo
              </BotonPie>
            </>
          ),
        };
      }
      case "vpo":
      case "vpa": {
        const k = paso;
        return {
          seccion: "Valoraciones",
          pregunta:
            k === "vpo" ? "Valoración preoperatoria (VPO)" : "Valoración preanestésica (VPA)",
          ayuda: k === "vpo" ? "Medicina interna." : "Anestesiología.",
          contenido: (
            <GrupoOpcionesEmbudo etiqueta="Resultado">
              {(
                [
                  ["apto", "sello", "verde"],
                  ["apto_con_recomendaciones", "atencion", "naranja"],
                  ["no_apto", "cruz", "rojo"],
                ] as const
              ).map(([r, icono, color]) => (
                <OpcionEmbudo
                  key={r}
                  id={`o-${k}-${r}`}
                  titulo={ETIQUETA_RESULTADO_VALORACION[r]}
                  icono={icono}
                  color={color}
                  seleccionada={d[k] === r}
                  onClick={() =>
                    elegir(
                      (x) => ({
                        ...x,
                        [k]: r,
                        [`${k}Nota`]: x[k] === r ? x[`${k}Nota`] : null,
                      }),
                      d[k] === r ? undefined : [`${k}Nota`],
                    )
                  }
                />
              ))}
              <OpcionEmbudo
                id={`o-${k}-pedir`}
                titulo="Aún no"
                descripcion="Queda pendiente"
                icono="reloj"
                color="gris"
                onClick={() =>
                  // «Aún no»: no la tiene; se desmarca y nace pendiente.
                  elegir((x) => ({
                    ...x,
                    estudios: (x.estudios ?? []).filter((y) => y !== k),
                    [k]: null,
                    [`${k}Nota`]: null,
                  }))
                }
              />
            </GrupoOpcionesEmbudo>
          ),
        };
      }
      case "vpoNota":
      case "vpaNota": {
        const k = paso === "vpoNota" ? "vpo" : "vpa";
        const r = d[k];
        if (!r) return { pregunta: "", contenido: null };
        return pantallaComentario({
          tipo: k,
          resultado: r,
          nota: d[`${k}Nota`] ?? "",
          alCambiar: (t) => cambiar((x) => ({ ...x, [`${k}Nota`]: t })),
          alListo: () => listo(),
        });
      }
      case "grave":
        return {
          seccion: "Gravedad",
          pregunta: "¿Está grave?",
          ayuda: "Los graves van arriba en el censo y siempre en la entrega de guardia.",
          contenido: (
            <GrupoOpcionesEmbudo etiqueta="Gravedad">
              <OpcionEmbudo
                id="o-grave-no"
                titulo="No"
                icono="cheque"
                color="verde"
                seleccionada={d.grave === false}
                onClick={() => elegir((x) => ({ ...x, grave: false, graveMotivo: "" }))}
              />
              <OpcionEmbudo
                id="o-grave-si"
                titulo="Sí, está grave"
                descripcion="Pide el motivo"
                icono="atencion"
                color="rojo"
                seleccionada={d.grave === true}
                onClick={() => elegir((x) => ({ ...x, grave: true }), ["graveMotivo"])}
              />
            </GrupoOpcionesEmbudo>
          ),
        };
      case "graveMotivo":
        return {
          seccion: "Gravedad",
          pregunta: "¿Por qué está grave?",
          ayuda: "Toca uno o escríbelo.",
          contenido: (
            <>
              <CampoEmbudo
                etiqueta="Motivo de grave"
                nombreCampo="graveMotivo"
                enfocar
                valor={d.graveMotivo}
                maxLength={200}
                placeholder="p. ej. Traumatismo craneoencefálico"
                alCambiar={(t) => cambiar((x) => ({ ...x, graveMotivo: t }))}
                alEnter={() => d.graveMotivo.trim() && listo()}
              />
              <SugerenciasTexto
                etiqueta="Motivos frecuentes"
                sugerencias={MOTIVOS_GRAVE}
                valor={d.graveMotivo}
                alCambiar={(t) => cambiar((x) => ({ ...x, graveMotivo: t }))}
              />
            </>
          ),
          pie: (
            <BotonPie id="f-ok" disabled={!d.graveMotivo.trim()} onClick={() => listo()}>
              Continuar
            </BotonPie>
          ),
        };
      case "salida":
        return {
          seccion: "Después de la cirugía",
          pregunta: "¿Cómo sigue?",
          contenido: (
            <GrupoOpcionesEmbudo etiqueta="Salida">
              <OpcionEmbudo
                id="o-salida-alta"
                titulo="Alta"
                descripcion="Menos de 24 h; puede irse hoy"
                icono="puerta"
                color="verde"
                seleccionada={d.salida === "alta"}
                onClick={() =>
                  elegir((x) => ({ ...x, salida: "alta", motivoEvol: null }), ["motivoEvol"])
                }
              />
              <OpcionEmbudo
                id="o-salida-prealta"
                titulo="Prealta"
                descripcion="Más de 24 h; pasa sola a listo para alta"
                icono="reloj"
                color="turquesa"
                seleccionada={d.salida === "prealta"}
                onClick={() =>
                  elegir((x) => ({ ...x, salida: "prealta", motivoEvol: null }), ["motivoEvol"])
                }
              />
              <OpcionEmbudo
                id="o-salida-evolucion"
                titulo="En evolución"
                descripcion="Sin fecha: complicación, grave u otro servicio"
                icono="actividad"
                color="naranja"
                seleccionada={d.salida === "en_evolucion"}
                onClick={() => elegir((x) => ({ ...x, salida: "en_evolucion" }))}
              />
            </GrupoOpcionesEmbudo>
          ),
          pie: <Despues onClick={() => despues((x) => ({ ...x, salida: null }))} />,
        };
      case "motivoEvol":
        return {
          seccion: "Después de la cirugía",
          pregunta: "¿Por qué queda en evolución?",
          ayuda: "El motivo es obligatorio en «En evolución».",
          contenido: (
            <>
              <GrupoOpcionesEmbudo etiqueta="Motivos">
                {MOTIVOS_EVOLUCION_POSQX.map((m) => (
                  <OpcionEmbudo
                    key={m}
                    tamano="chica"
                    titulo={m}
                    seleccionada={d.motivoEvol === m}
                    onClick={() => {
                      const elegido = (x: DatosEmbudoIngreso) => ({ ...x, motivoEvol: m });
                      if (m !== PETICION_DEL_BASE) return elegir(elegido);
                      // En el mismo toque: después, el teléfono no abre el teclado.
                      flushSync(() => cambiar(elegido));
                      campoRazon.current
                        ?.querySelector<HTMLElement>("input")
                        ?.focus({ preventScroll: true });
                    }}
                  />
                ))}
              </GrupoOpcionesEmbudo>
              {d.motivoEvol === PETICION_DEL_BASE ? (
                <CampoQueAparece ref={campoRazon}>
                  <CampoEmbudo
                    etiqueta="Razón del médico de base"
                    nombreCampo="razonBase"
                    valor={d.razonBase ?? ""}
                    maxLength={TOPE_RAZON_DEL_BASE}
                    placeholder="La razón, en pocas palabras"
                    autoCapitalize="sentences"
                    enterKeyHint="next"
                    alEnter={() => !!motivoDeEvolucion(d) && listo()}
                    alCambiar={(v) => cambiar((x) => ({ ...x, razonBase: v }))}
                  />
                </CampoQueAparece>
              ) : null}
            </>
          ),
          pie:
            d.motivoEvol === PETICION_DEL_BASE ? (
              <BotonPie id="f-razon-base" disabled={!motivoDeEvolucion(d)} onClick={() => listo()}>
                Continuar
              </BotonPie>
            ) : undefined,
        };
      case "hora": {
        const ahora = reloj.ahora().getTime();
        return {
          seccion: "Ingreso",
          pregunta: "¿A qué hora ingresó?",
          ayuda: "Viene puesta la hora de ahora.",
          contenido: (
            <GrupoOpcionesEmbudo etiqueta="Hora">
              {[
                ["Ahora", 0],
                ["Hace 1 hora", 1],
                ["Hace 2 horas", 2],
                ["Hace 4 horas", 4],
                ["Hace 8 horas", 8],
              ].map(([t, h]) => {
                const iso = new Date(ahora - Number(h) * 3_600_000).toISOString();
                return (
                  <OpcionEmbudo
                    key={String(h)}
                    tamano="chica"
                    titulo={String(t)}
                    descripcion={hora(iso, reloj.zona)}
                    icono="reloj"
                    color="gris"
                    onClick={() => {
                      setErrorHora(null);
                      cuidar(() => elegir((x) => ({ ...x, ingresoEn: iso })), setErrorHora);
                    }}
                  />
                );
              })}
              {avisoDeHora}
            </GrupoOpcionesEmbudo>
          ),
        };
      }
      case "med": {
        const elige = eligeTratante(d);
        return {
          seccion: "Ingreso",
          pregunta: elige ? "¿Quién es su médico tratante?" : "Médico tratante",
          ayuda: elige
            ? `Lo operó ${d.cirujano?.nombre}, que no puede ser su médico tratante. Elige a un médico de base.`
            : d.via === "posquirurgico"
              ? "Es el cirujano que lo operó. Si lo cambias a mano, el rol no avanza."
              : d.via === "consulta_externa"
                ? "Quien lo mandó a programar. El rol no avanza."
                : "Solo el jefe lo cambia. El rol no avanza.",
          contenido: (
            <GrupoOpcionesEmbudo etiqueta="Médicos de base">
              {datos.medicos.map((m) => (
                <OpcionEmbudo
                  key={m.id}
                  titulo={m.nombre}
                  descripcion={
                    m.id === datos.yo?.id ? "Tú" : m.id === d.cirujano?.id ? "Lo operó" : undefined
                  }
                  icono="persona"
                  color="azul"
                  seleccionada={tratanteMostrado(d, ctxTratante)?.id === m.id}
                  onClick={() =>
                    elegir((x) => ({
                      ...x,
                      medico: {
                        id: m.id,
                        nombre: m.nombre,
                        fuente:
                          x.via === "posquirurgico"
                            ? m.id === x.cirujano?.id && !x.suplido
                              ? "cirujano"
                              : eligeTratante(x)
                                ? "elegido"
                                : "manual"
                            : x.via === "consulta_externa" && m.id === datos.yo?.id
                              ? "propio"
                              : "manual",
                      },
                    }))
                  }
                />
              ))}
            </GrupoOpcionesEmbudo>
          ),
        };
      }
      case "resumen":
        return {
          seccion: "Último paso",
          pregunta: "Revisa y confirma",
          ayuda: "Toca un renglón para cambiarlo.",
          contenido: renderResumen(),
          pie: (
            <BotonPie
              id="f-confirm"
              icono="cheque"
              disabled={!obligatoriosOk(d)}
              cargando={enviando || confirmando}
              onClick={confirmar}
            >
              {enviando
                ? "Ingresando…"
                : obligatoriosOk(d)
                  ? "Ingresar al censo"
                  : "Faltan datos obligatorios"}
            </BotonPie>
          ),
        };
      default:
        return { pregunta: "", ...vacio };
    }
  }

  function medicoPosqx(x: DatosEmbudoIngreso): DatosEmbudoIngreso["medico"] {
    return medicoDelPosquirurgico(x, datos.medicos);
  }

  function elegirCirugia(id: string) {
    const c = datos.cirugias.find((x) => x.id === id);
    const previos = [
      "nss",
      "revisar",
      "agregado",
      "nombre",
      "dx",
      "complemento",
      "lado",
      "cronicas",
      "alergias",
      "anticoag",
    ];
    elegir(
      (x) => {
        const limpio: DatosEmbudoIngreso = {
          ...x,
          cirugia: id,
          cirugiaInfo: null,
          cirujano: id === "urgencia" ? null : x.cirujano,
          ...(x.cirugia && x.cirugia !== "urgencia" && x.cirugia !== id
            ? {
                nombre: "",
                nss: "",
                agregado: "",
                conocido: null,
                corregirNombre: false,
                dx: null,
                lado: null,
                complemento: "",
                cronicas: null,
                alergias: null,
                anticoag: null,
                ocr: false,
              }
            : {}),
          medico: x.medico?.fuente === "manual" || x.cirugia === id ? x.medico : null,
          internado: x.cirugia === id ? x.internado : undefined,
        };
        if (!c) return { ...limpio, medico: medicoPosqx(limpio) };
        const titularValido = x.titular && x.titular.id !== c.cirujano?.id ? x.titular : null;
        const y: DatosEmbudoIngreso = {
          ...limpio,
          cirujano: c.cirujano,
          titular: titularValido,
          cirugiaInfo: {
            procedimiento: c.procedimiento,
            cie9: c.procedimientoCie9,
            fin: c.fin,
            sangradoMl: c.sangradoMl,
            mayor: c.mayor,
          },
          nombre: c.paciente.nombre,
          nss: c.paciente.nss ?? "",
          agregado: c.paciente.agregado ?? "",
          ocr: false,
          dx: c.diagnostico.cie10
            ? {
                cie10: c.diagnostico.cie10,
                texto: c.diagnostico.descripcion ?? "",
                admiteLado: c.diagnostico.admiteLado,
                mayor: c.mayor,
              }
            : null,
          // El complemento de la solicitud de cirugía, si lo tiene (si no, se pregunta).
          complemento: c.diagnostico.texto?.trim() || limpio.complemento,
          lado: c.lado ?? (c.diagnostico.admiteLado ? ladoDeTexto(c.diagnostico.texto) : null),
          cronicas: c.antecedentes?.comorbilidades ?? null,
          alergias:
            c.paciente.alergias.length || c.paciente.sinAlergiasConocidas
              ? c.paciente.alergias
              : null,
          anticoag: c.antecedentes?.anticoagulante
            ? (c.antecedentes.anticoagulanteDetalle ?? "Otro")
            : c.antecedentes?.anticoagulante === false
              ? "no"
              : null,
        };
        return { ...y, medico: medicoPosqx(y) };
      },
      ["cirujano", "titular"],
      {
        // Otra cirugía es otro paciente: si hay que elegir a su tratante, se pregunta otra vez.
        limpiar: c && d.cirugia === id ? previos : [...previos, "med"],
        marcar: previosDe(c),
      },
    );
  }
  /** Lo que vino de la cirugía no se pregunta (queda como "previo"). */
  function previosDe(c: DatosParaIngreso["cirugias"][number] | undefined): string[] {
    if (!c) return [];
    const pre: string[] = [];
    if (
      c.paciente.nss &&
      c.paciente.agregado &&
      validarNss(c.paciente.nss).valido &&
      agregadoOk(c.paciente.agregado)
    )
      pre.push("nss", "revisar", "agregado", "nombre");
    if (c.diagnostico.cie10) pre.push("dx");
    // El complemento que acepta la base (1137): no solo el nombre oficial del código.
    if (
      complementoOk({ complemento: c.diagnostico.texto ?? "" }) &&
      !repiteDescripcionOficial(c.diagnostico.texto, c.diagnostico.descripcion)
    )
      pre.push("complemento");
    if (c.lado || !c.diagnostico.admiteLado || ladoDeTexto(c.diagnostico.texto)) pre.push("lado");
    // Lo que nadie contestó en el internamiento anterior se pregunta.
    if (c.antecedentes?.comorbilidades) pre.push("cronicas");
    if (typeof c.antecedentes?.anticoagulante === "boolean") pre.push("anticoag");
    if (c.paciente.alergias.length || c.paciente.sinAlergiasConocidas) pre.push("alergias");
    return pre;
  }

  /**
   * Hb posquirúrgica al revés (ronda del 2-dic, punto 25): lo principal es pedirla, con lista corta
   * (biometría hemática marcada de entrada); «Ya tiene resultados» es lo discreto y abre la captura
   * de siempre. Nunca bloquea: «Pedir Hb posquirúrgica» siempre avanza.
   */
  /**
   * «Fotos del estudio de la lesión» y, ya operado, «Resultado posquirúrgico · AP y lateral»
   * (1129). Obligatorio: con fotos (una proyección basta), sin estudio (con motivo; solo la
   * lesión), aún no hay (solo el resultado) o no aplica.
   */
  function pantallaEstudio(momento: "lesion" | "resultado") {
    const lesion = momento === "lesion";
    const est = lesion ? d.estudioLesion : d.estudioResultado;
    const fotos = lesion ? fotosLesion : fotosResultado;
    const poner =
      (v: EstudioCapturado | null) =>
      (x: DatosEmbudoIngreso): DatosEmbudoIngreso =>
        lesion ? { ...x, estudioLesion: v } : { ...x, estudioResultado: v };
    const conFotos = (f: readonly FotoTomada[]): EstudioCapturado | null =>
      f.length
        ? { decision: "fotos", vistas: f.map((x) => ({ vista: x.vista, modalidad: x.modalidad })) }
        : null;
    const alCambiarFotos = (f: FotoTomada[]) => {
      if (lesion) setFotosLesion(f);
      else setFotosResultado(f);
      // Ya se había contestado con fotos: lo contestado sigue a las fotos.
      if (est?.decision === "fotos") cambiar(poner(conFotos(f)));
    };
    const escribiendoOtro = est?.decision === "sin_estudio" && est.motivo === "otro";
    return {
      seccion: lesion ? "Estudio de la lesión" : "Resultado posquirúrgico",
      pregunta: lesion
        ? "Fotos del estudio de la lesión"
        : "Resultado posquirúrgico · AP y lateral",
      ayuda: lesion
        ? "Para ingresar hace falta. Toma la foto de la placa o de la pantalla."
        : "La foto del fluoroscopio o de la placa. Si todavía no hay, queda pendiente en Piso.",
      contenido: (
        <div className="flex flex-col gap-4">
          <RanurasDeEstudio
            prefijo={momento}
            fotos={fotos}
            alCambiar={alCambiarFotos}
            tipos={lesion ? ["rx", "tac", "rm"] : ["rx"]}
          />
          {escribiendoOtro ? (
            <CampoEmbudo
              etiqueta="Por qué ingresa sin estudio"
              etiquetaVisible
              nombreCampo="motivo-sin-estudio"
              enfocar
              valor={est.texto ?? ""}
              maxLength={MAX_MOTIVO_SIN_ESTUDIO}
              enterKeyHint="done"
              alEnter={() => motivoOtroValido(est.texto) && listo()}
              alCambiar={(v) => cambiar(poner({ ...est, texto: v }))}
            />
          ) : est && est.decision !== "fotos" ? (
            <p className="text-pie text-texto-secundario" data-decision-estudio={momento}>
              {lineaDeEstudio(est)}
            </p>
          ) : null}
          <button
            type="button"
            id={`o-${momento}-no-aplica`}
            onClick={() => elegir(poner({ decision: "no_aplica" }))}
            className="inline-flex min-h-11 items-center self-start text-subencabezado text-acento"
          >
            {lesion
              ? "No aplica: la lesión no requiere estudio de imagen"
              : "No aplica: no requiere radiografía de control"}
          </button>
          {lesion ? (
            <HojaSinEstudio
              abierto={hojaSinEstudio}
              alCerrar={() => setHojaSinEstudio(false)}
              alElegir={(motivo) => {
                if (motivo === "otro")
                  cambiar(poner({ decision: "sin_estudio", motivo: "otro", texto: "" }));
                else elegir(poner({ decision: "sin_estudio", motivo }));
              }}
            />
          ) : null}
        </div>
      ),
      pie: escribiendoOtro ? (
        <>
          <BotonPie variante="despues" id="f-tomar-foto" onClick={() => cambiar(poner(null))}>
            Tomar foto
          </BotonPie>
          <BotonPie id="f-ok" disabled={!motivoOtroValido(est.texto)} onClick={() => listo()}>
            Listo
          </BotonPie>
        </>
      ) : (
        <>
          {lesion ? (
            <BotonPie
              variante="despues"
              id="f-sin-estudio"
              icono="reloj"
              onClick={() => !ocupado && setHojaSinEstudio(true)}
            >
              Sin estudio
            </BotonPie>
          ) : (
            <BotonPie
              variante="despues"
              id="f-en-espera"
              icono="reloj"
              onClick={() => elegir(poner({ decision: "en_espera" }))}
            >
              Aún no hay
            </BotonPie>
          )}
          <BotonPie
            id="f-ok"
            disabled={!fotos.length}
            onClick={() => listo(poner(conFotos(fotos)))}
          >
            Listo
          </BotonPie>
        </>
      ),
    };
  }

  function pantallaPedirHb() {
    const marcados = d.hbpqPedido ?? PEDIDO_HB_POSQX_FABRICA;
    const alternar = (v: string) =>
      cambiar((x) => {
        const a = x.hbpqPedido ?? [...PEDIDO_HB_POSQX_FABRICA];
        return { ...x, hbpqPedido: a.includes(v) ? a.filter((y) => y !== v) : [...a, v] };
      });
    const motivo =
      [
        d.mayor === "si" || (!d.mayor && mayorPorRegla(d)) ? "Se sugiere por cirugía mayor" : null,
        d.cirugiaInfo?.sangradoMl != null && d.cirugiaInfo.sangradoMl > cfg.sangrado_sugiere_hb_ml
          ? `sangró ${formatoLab(d.cirugiaInfo.sangradoMl, 0)} ml`
          : null,
      ]
        .filter(Boolean)
        .join(" y ") || "Se sugiere tras la cirugía";
    return {
      seccion: "Laboratorios de control",
      pregunta: "Hemoglobina posquirúrgica",
      ayuda: `${motivo}. Marca lo que se pide; queda como pendiente.`,
      contenido: (
        <>
          {/* Lo discreto, siempre a la vista (también con «Otro» abierto y el teclado arriba). */}
          <div className="mx-1.5 mt-1 flex items-center justify-between gap-3">
            <p className="text-pie font-semibold text-texto-secundario">Qué se pide</p>
            <button
              type="button"
              id="o-hbpq-resultados"
              onClick={() => setVerHb(true)}
              className="boton-resorte -my-2 min-h-11 py-2 text-right text-pie font-semibold text-acento"
            >
              Ya tiene resultados
            </button>
          </div>
          <GrupoOpcionesEmbudo etiqueta="Qué se pide">
            {PEDIDO_HB_POSQX.map((o, i) => (
              <CasillaEmbudo
                key={o}
                id={`o-hbpq-pedido-${i}`}
                titulo={o}
                marcada={marcados.includes(o)}
                onClick={() => alternar(o)}
              />
            ))}
            <CasillaEmbudo
              id="o-hbpq-otro"
              titulo="Otro"
              marcada={d.hbpqOtro != null}
              onClick={() => cambiar((x) => ({ ...x, hbpqOtro: x.hbpqOtro != null ? null : "" }))}
            />
          </GrupoOpcionesEmbudo>
          {d.hbpqOtro != null ? (
            <CampoEmbudo
              etiqueta="¿Qué otro?"
              nombreCampo="hbpqOtro"
              valor={d.hbpqOtro}
              enfocar
              maxLength={60}
              placeholder="p. ej. Ferritina"
              alCambiar={(v) => cambiar((x) => ({ ...x, hbpqOtro: v }))}
            />
          ) : null}
        </>
      ),
      pie: (
        <BotonPie
          id="f-ok"
          onClick={() => {
            setErrorBateria(null);
            listo((x) => ({
              ...x,
              hbpq: "pedir",
              hbpqPedido: x.hbpqPedido ?? [...PEDIDO_HB_POSQX_FABRICA],
              bateria: { ...x.bateria, valores: {} },
            }));
          }}
        >
          Pedir Hb posquirúrgica
        </BotonPie>
      ),
    };
  }

  // ── Resumen ──
  function renderResumen() {
    const pend = pendientesPrevistos(d, cfg);
    const est = estadoPrevisto(d, cfg);
    const a = validarAgregado(d.agregado);
    const edad = edadDe(d);
    const idPaso = (k: "nombre" | "nss" | "agregado") => (d.ocr ? "revisar" : k);
    const editar = (p: string) => () => enviar({ tipo: "editar", paso: p });
    const etiquetaObligatorio = (ok: boolean) => (ok ? null : ("obligatorio" as const));
    const pendiente = (falta: boolean) => (falta ? ("pendiente" as const) : null);
    const med = tratanteMostrado(d, ctxTratante);
    const medT = (f: NonNullable<typeof med>["fuente"]) => {
      const t = textoFuente(f, d.cirujano?.nombre);
      return t[0].toUpperCase() + t.slice(1);
    };
    // El personal no reasigna en urgencias ni de otro servicio: solo el jefe (decisión del 29-nov).
    const medEditable =
      !conservaTratante && (d.via === "posquirurgico" || d.via === "consulta_externa" || esJefe);
    const pasoMed =
      d.via === "posquirurgico"
        ? d.suplido
          ? "titular"
          : d.cirugia === "urgencia" && d.medico?.fuente !== "manual" && !eligeTratante(d)
            ? "cirujano"
            : "med"
        : "med";
    const alertas = (
      <>
        {d.alergias?.length ? (
          <AlertaEnLinea tipo="alergia">Alergia: {d.alergias.join(", ")}</AlertaEnLinea>
        ) : null}
        {d.anticoag && d.anticoag !== "no" ? (
          <AlertaEnLinea tipo="anticoagulante">{d.anticoag}</AlertaEnLinea>
        ) : null}
      </>
    );
    const conAlertas = !!(d.alergias?.length || (d.anticoag && d.anticoag !== "no"));
    const cirugia = datos.cirugias.find((c) => c.id === d.cirugia);
    const labsCapt = labsDe(d);
    const hbpq = hbpqDe(d);
    const labsTexto =
      d.labsModo === "pedir"
        ? "Se pedirán"
        : d.labsModo === "tomados"
          ? "Tomados, sin resultado"
          : d.labsModo === "capt"
            ? [
                <span
                  key="fecha"
                  className={d.bateria.fecha ? "whitespace-nowrap" : "text-rojo-texto"}
                >
                  {d.bateria.fecha
                    ? `${textoDia(d.bateria.fecha, reloj.ahora(), reloj.zona)}${d.bateria.hora ? ` ${d.bateria.hora}` : ""}`
                    : "Sin fecha"}
                  {" · "}
                </span>,
                ...labsDelIngreso(d).map((k) => {
                  const v = labsCapt[k];
                  const L = labsDef[k];
                  return (
                    <span
                      key={k}
                      className={`whitespace-nowrap ${typeof v === "number" && L.fuera(v) ? "text-rojo-texto" : typeof v === "number" && L.alerta?.(v) ? "text-amarillo-texto" : typeof v === "number" ? "" : "text-texto-cuaternario"}`}
                    >
                      {L.corto} {typeof v === "number" ? formatoLab(v, L.decimales) : "—"}
                      {k !== labsDelIngreso(d).at(-1) ? " · " : ""}
                    </span>
                  );
                }),
                ...(d.bateria.otros.some((o) => o.nombre.trim())
                  ? [
                      <span key="otros">
                        {` · ${d.bateria.otros
                          .filter((o) => o.nombre.trim())
                          .map((o) => o.nombre.trim())
                          .join(", ")}`}
                      </span>,
                    ]
                  : []),
                ...(hoja && bateriaTieneValores(d.bateria)
                  ? [
                      <span key="hoja" data-resumen-hoja="" className="text-texto-secundario">
                        {" · con foto de la hoja"}
                      </span>,
                    ]
                  : []),
              ]
            : null;
    const proto = conProtocolo(d);
    return (
      <div className="flex flex-col">
        <FichaResumen
          titulo={
            nombreDe(d) ? (
              <>
                {nombreDe(d)}
                {esReingreso(d) ? (
                  <Insignia tono="acento" icono="reloj" className="ml-2 align-[3px]">
                    Reingreso
                  </Insignia>
                ) : null}
              </>
            ) : (
              <span className="text-rojo-texto">Sin nombre</span>
            )
          }
          linea={`${d.nss ? `NSS ${d.nss}` : "Sin NSS"} · ${agregadoDe(d) || "sin agregado"}${a.valido ? ` · ${a.sexo === "F" ? "Mujer" : "Hombre"}, ${edad} años` : ""}`}
          alertas={conAlertas ? alertas : undefined}
        />
        <EstadoResumen color={est.color} titulo={est.titulo} detalle={est.detalle} />
        {errorEnvio ? null : nssInfo?.activo && !nssInfo.activo.otroServicio ? (
          <div className="mt-3">{avisosNss}</div>
        ) : null}
        <GrupoResumen titulo="Ingreso · ya resuelto">
          <FilaResumen
            clave="Vía"
            valor={VIAS.find((v) => v.via === d.via)?.titulo}
            disabled
            aria-disabled="true"
          />
          <FilaResumen
            id="s-hora"
            clave="Fecha y hora"
            valor={textoIngreso(d.ingresoEn, reloj)}
            onClick={editar("hora")}
          />
          <FilaResumen
            id="s-med"
            clave="Médico tratante"
            valor={conservaTratante ? "El que ya tiene" : (med?.nombre ?? "—")}
            detalle={
              conservaTratante
                ? "Ya está internado: no cambia"
                : med
                  ? medT(med.fuente)
                  : eligeTratante(d)
                    ? `Lo operó ${d.cirujano?.nombre}, que no puede serlo: elige a un médico de base`
                    : d.via === "posquirurgico"
                      ? "Quien lo operó"
                      : "Sin médico disponible en el rol: lo asigna el jefe"
            }
            etiqueta={
              conservaTratante
                ? null
                : eligeTratante(d)
                  ? etiquetaObligatorio(!!med)
                  : pendiente(!med)
            }
            disabled={!medEditable}
            onClick={medEditable ? editar(pasoMed) : undefined}
          />
        </GrupoResumen>
        {d.via === "posquirurgico" ? (
          <>
            <GrupoResumen titulo="Cirugía">
              <FilaResumen
                id="s-qx"
                clave="Cirugía"
                valor={
                  cirugia
                    ? formatoProcedimiento(
                        { cie9: cirugia.procedimientoCie9, texto: cirugia.procedimiento },
                        "Cirugía registrada",
                      )
                    : d.cirugia === "urgencia"
                      ? "De urgencia, sin programar"
                      : "—"
                }
                detalle={
                  cirugia?.fin
                    ? `Terminó ${hora(cirugia.fin, reloj.zona)}${cirugia.sangradoMl != null ? ` · sangrado ${formatoLab(cirugia.sangradoMl, 0)} ml` : ""}`
                    : undefined
                }
                etiqueta={pendiente(!d.cirugia)}
                onClick={editar("qx")}
              />
              {urgenciaSinRegistro(d) ? (
                urgenciaRegistrada(d) ? (
                  <FilaResumen
                    id="s-urgencia"
                    clave="En Quirófano"
                    valor="Ya registrada: se liga"
                    detalle={
                      formatoProcedimiento(
                        urgenciaRegistrada(d)?.procedimiento ?? { cie9: null, texto: null },
                      ) || undefined
                    }
                    disabled
                    aria-disabled="true"
                  />
                ) : (
                  <>
                    <FilaResumen
                      id="s-operacion"
                      clave="Operación"
                      valor={
                        d.operacion
                          ? (d.operacionTexto ?? "").trim() || d.operacion.descripcion
                          : "—"
                      }
                      detalle={d.operacion ? `CIE-9 ${d.operacion.cie9}` : undefined}
                      etiqueta={etiquetaObligatorio(operacionOk(d))}
                      onClick={editar("operacion")}
                    />
                    <FilaResumen
                      id="s-motivo-urgencia"
                      clave="Urgencia por"
                      valor={d.motivoUrg ? nombreMotivo(d.motivoUrg, d.motivoUrgTexto) : "—"}
                      etiqueta={etiquetaObligatorio(
                        !!d.motivoUrg &&
                          (d.motivoUrg !== "otro" || (d.motivoUrgTexto ?? "").trim().length >= 3),
                      )}
                      onClick={editar("motivoUrg")}
                    />
                  </>
                )
              ) : null}
              <FilaResumen
                id="s-salida"
                clave="Salida"
                valor={
                  d.salida
                    ? { alta: "Alta", prealta: "Prealta", en_evolucion: "En evolución" }[d.salida]
                    : "—"
                }
                detalle={
                  d.salida === "en_evolucion"
                    ? (motivoDeEvolucion(d) ?? "Falta el motivo")
                    : undefined
                }
                etiqueta={etiquetaObligatorio(razonDelBaseOk(d)) ?? pendiente(!d.salida)}
                onClick={editar(razonDelBaseOk(d) ? "salida" : "motivoEvol")}
              />
            </GrupoResumen>
            <GrupoResumen titulo="Laboratorios de control">
              <FilaResumen
                id="s-mayor"
                clave="Cirugía mayor"
                valor={d.mayor === "si" ? "Sí" : d.mayor === "no" ? "No" : "—"}
                etiqueta={pendiente(!d.mayor)}
                onClick={editar("mayor")}
              />
              {hbPosqxSugerida(d, cfg) ? (
                <FilaResumen
                  id="s-hbpq"
                  clave="Hb posquirúrgica"
                  valor={
                    typeof hbpq === "number"
                      ? `${formatoLab(hbpq, 1)} g/dL · ${d.bateria.fecha ? textoDia(d.bateria.fecha, reloj.ahora(), reloj.zona) : "sin fecha"}`
                      : hbpq === "pedir"
                        ? `Se pedirá: ${pedidoHbPosqx(d).join(", ") || "Hb"}`
                        : "Se pedirá: biometría hemática"
                  }
                  tono={typeof hbpq === "number" && hbpq < cfg.hb_baja ? "rojo" : undefined}
                  etiqueta={pendiente(typeof hbpq !== "number")}
                  onClick={editar("hbpq")}
                />
              ) : null}
              <FilaResumen
                id="s-labesp"
                clave="Especiales"
                valor={d.labEsp === null ? "—" : d.labEsp.length ? d.labEsp.join(", ") : "Ninguno"}
                etiqueta={pendiente(d.labEsp === null)}
                onClick={editar("labesp")}
              />
            </GrupoResumen>
          </>
        ) : null}
        <GrupoResumen titulo="Paciente">
          <FilaResumen
            id="s-nombre"
            clave="Nombre"
            valor={nombreDe(d) || "—"}
            detalle={
              d.conocido
                ? d.corregirNombre
                  ? `Corregido · guardado: ${d.conocido.nombre}`
                  : d.conocido.egresoEn
                    ? `Reingreso · egresó el ${fechaCorta(d.conocido.egresoEn)}`
                    : "Ya registrado en el servicio"
                : undefined
            }
            etiqueta={etiquetaObligatorio(nombreOk(nombreDe(d)))}
            // El nombre guardado de un paciente que ya existe se corrige a propósito, en su paso.
            onClick={editar(d.conocido ? "nombre" : idPaso("nombre"))}
          />
          <FilaResumen
            id="s-nss"
            clave="NSS"
            valor={d.nss || "—"}
            etiqueta={etiquetaObligatorio(nssOk(d.nss))}
            onClick={editar(idPaso("nss"))}
          />
          <FilaResumen
            id="s-agregado"
            clave="Agregado"
            valor={agregadoDe(d) || "—"}
            detalle={
              d.conocido && agregadoDe(d) !== d.agregado
                ? `Actualizado · guardado: ${d.agregado}`
                : a.valido
                  ? `${a.sexo === "F" ? "Mujer" : "Hombre"} · ${edad} años`
                  : undefined
            }
            etiqueta={etiquetaObligatorio(a.valido)}
            // El agregado guardado de un paciente que ya existe solo se cambia a propósito, en su
            // paso (cambio de régimen); otro agregado es otra persona: se elige desde el NSS.
            onClick={editar(d.conocido ? "actualizarAgregado" : idPaso("agregado"))}
          />
        </GrupoResumen>
        <GrupoResumen titulo="Clínico">
          <FilaResumen
            id="s-dx"
            clave="Diagnóstico"
            valor={
              complementoOk(d)
                ? formatoDiagnostico({
                    cie10: d.dx?.cie10,
                    complemento: d.complemento,
                    lado: d.lado,
                  })
                : "—"
            }
            etiqueta={etiquetaObligatorio(complementoDxOk(d))}
            onClick={editar("complemento")}
          />
          <FilaResumen
            id="s-cie"
            clave="Código CIE-10"
            valor={d.dx?.cie10 ?? "—"}
            // Obligatorio en todas las vías (1137).
            etiqueta={etiquetaObligatorio(!!d.dx)}
            onClick={editar("dx")}
          />
          {d.dx?.admiteLado ? (
            <FilaResumen
              id="s-lado"
              clave="Lado"
              valor={d.lado ? ETIQUETA_LADO[d.lado] : "—"}
              etiqueta={etiquetaObligatorio(d.lado !== null)}
              onClick={editar("lado")}
            />
          ) : null}
          <FilaResumen
            id="s-imagen-lesion"
            clave="Estudio de la lesión"
            valor={d.estudioLesion ? lineaDeEstudio(d.estudioLesion) : "—"}
            etiqueta={etiquetaObligatorio(estudioContestado(d.estudioLesion))}
            onClick={editar("imagenLesion")}
          />
          {d.via === "posquirurgico" ? (
            <FilaResumen
              id="s-imagen-resultado"
              clave="Resultado posquirúrgico"
              valor={d.estudioResultado ? lineaDeEstudio(d.estudioResultado) : "—"}
              etiqueta={etiquetaObligatorio(estudioContestado(d.estudioResultado))}
              onClick={editar("imagenResultado")}
            />
          ) : null}
          {d.via === "otro_servicio" ? (
            <>
              <FilaResumen
                id="s-servicio"
                clave="Servicio"
                valor={d.servicio ?? "—"}
                etiqueta={pendiente(!d.servicio)}
                onClick={editar("servicio")}
              />
              <FilaResumen
                id="s-camaotro"
                clave={`Cama en ${d.servicio ?? "el otro servicio"}`}
                valor={d.camaOtro && d.camaOtro !== "nose" ? d.camaOtro : "Sin anotar"}
                onClick={editar("camaOtro")}
              />
              <FilaResumen
                id="s-cargo"
                clave="Lo lleva"
                valor={
                  d.cargo === "ortopedia"
                    ? "Ortopedia"
                    : d.cargo === "conjunto"
                      ? `Manejo conjunto con ${d.servicio ?? "otro servicio"}`
                      : "—"
                }
                etiqueta={pendiente(!d.cargo)}
                onClick={editar("cargo")}
              />
              {d.cargo === "ortopedia" ? (
                <FilaResumen
                  id="s-camaqueda"
                  clave="Cama de Ortopedia"
                  valor={
                    d.camaQueda === "nueva"
                      ? (d.cama ?? "—")
                      : d.camaQueda === "misma"
                        ? "Se queda en su cama"
                        : "—"
                  }
                  onClick={editar("camaQueda")}
                />
              ) : null}
              {d.cargo === "conjunto" && d.preq !== "si" ? (
                <FilaResumen
                  id="s-motivootro"
                  clave="Motivo"
                  valor={d.motivoOtro ?? "—"}
                  etiqueta={pendiente(!d.motivoOtro)}
                  onClick={editar("motivoOtro")}
                />
              ) : null}
            </>
          ) : null}
          {d.via === "consulta_externa" ? (
            <FilaResumen
              id="s-proposito"
              clave="Para qué"
              valor={d.proposito ? TRATAMIENTO_DE_PROPOSITO[d.proposito] : "—"}
              detalle={
                cirugiaALigar(d)
                  ? `Se liga: ${
                      cirugiaALigar(d)?.programada?.texto ??
                      (cirugiaALigar(d)?.suspendida
                        ? `suspendida el ${fechaDiaMes(cirugiaALigar(d)!.suspendida!.fecha)}`
                        : null) ??
                      (formatoProcedimiento(
                        cirugiaALigar(d)?.procedimiento ?? { cie9: null, texto: null },
                      ) ||
                        "su cirugía de Quirófano")
                    }`
                  : undefined
              }
              etiqueta={pendiente(pasoPorLigar(d) === "ligar")}
              onClick={editar(ligablesDelProposito(d).length ? "ligar" : "proposito")}
            />
          ) : null}
          {suspendidasAparte(d).length ? (
            <FilaResumen
              id="s-suspendida"
              clave="Cirugía"
              valor={
                suspendidaALigar(d)
                  ? `Se liga: suspendida el ${fechaDiaMes(suspendidaALigar(d)!.suspendida!.fecha)}`
                  : d.ligarSuspendida === ""
                    ? "Ninguna de estas"
                    : "—"
              }
              etiqueta={pendiente(pasoPorLigar(d) === "suspendida")}
              onClick={editar("suspendida")}
            />
          ) : null}
          {d.via !== "otro_servicio" ? (
            <FilaResumen
              id="s-cama"
              clave="Cama"
              valor={
                d.cama === "espera"
                  ? `${textoEsperaCamaIngreso(d)}${d.esperaLlego ? ` · llegó ${horaCorta(d.esperaLlego, reloj.ahora(), reloj.zona)}` : d.esperaAproximada ? " · llegada aprox. (ingreso)" : ""}`
                  : (d.cama ?? "—")
              }
              etiqueta={pendiente(d.cama === null)}
              onClick={editar("cama")}
            />
          ) : null}
          <FilaResumen
            id="s-cronicas"
            clave="Crónicas"
            valor={
              d.cronicas === null
                ? "—"
                : d.cronicas.length
                  ? d.cronicas
                      .map((c) => CRONICAS.find((x) => x.valor === c)?.titulo ?? c)
                      .join(", ")
                  : "Ninguna"
            }
            etiqueta={pendiente(d.cronicas === null)}
            onClick={editar("cronicas")}
          />
          <FilaResumen
            id="s-alergias"
            clave="Alergias"
            valor={
              d.alergias === null
                ? "—"
                : d.alergias.length
                  ? d.alergias.join(", ")
                  : "Sin alergias conocidas"
            }
            tono={d.alergias?.length ? "rojo" : undefined}
            etiqueta={pendiente(d.alergias === null)}
            onClick={editar("alergias")}
          />
          <FilaResumen
            id="s-anticoag"
            clave="Anticoagulante"
            valor={d.anticoag === null ? "—" : d.anticoag === "no" ? "No toma" : d.anticoag}
            tono={d.anticoag && d.anticoag !== "no" ? "rojo" : undefined}
            etiqueta={pendiente(d.anticoag === null)}
            onClick={editar("anticoag")}
          />
          <FilaResumen
            id="s-grave"
            clave="Grave"
            valor={d.grave ? "Sí" : "No"}
            detalle={d.grave ? d.graveMotivo || "Falta el motivo" : undefined}
            tono={d.grave ? "rojo" : undefined}
            etiqueta={d.grave && !d.graveMotivo.trim() ? "obligatorio" : null}
            onClick={editar("grave")}
          />
        </GrupoResumen>
        {d.via !== "posquirurgico" ? (
          <GrupoResumen titulo="Protocolo prequirúrgico">
            {d.via === "otro_servicio" ? (
              <FilaResumen
                id="s-preq"
                clave="¿Cirugía?"
                valor={
                  d.preq === "si"
                    ? "Sí, se va a operar"
                    : d.preq === "no"
                      ? "No · seguimiento diario"
                      : "No se sabe"
                }
                detalle={
                  proto
                    ? undefined
                    : d.preq === "no"
                      ? "Sin protocolo prequirúrgico"
                      : "Queda como pregunta pendiente"
                }
                etiqueta={d.preq === null ? "pendiente" : null}
                onClick={editar("preq")}
              />
            ) : (
              <FilaResumen
                id="s-preq"
                clave="Protocolo"
                valor={proto ? "Sí, se va a operar" : "Sin protocolo prequirúrgico"}
                detalle={
                  posoperadoDeExterna(d)
                    ? "Sube ya operado"
                    : !proto
                      ? "No se crean pendientes de protocolo"
                      : d.preq === null
                        ? "Sugerido; no se confirmó"
                        : undefined
                }
                disabled={posoperadoDeExterna(d)}
                onClick={posoperadoDeExterna(d) ? undefined : editar("preq")}
              />
            )}
            {pideMaterial(d) ? (
              <FilaResumen
                id="s-material"
                clave="Material"
                valor={
                  d.material === "si"
                    ? "Sí requiere material"
                    : d.material === "no"
                      ? "No requiere material"
                      : "—"
                }
                etiqueta={etiquetaObligatorio(d.material === "si" || d.material === "no")}
                onClick={editar("material")}
              />
            ) : null}
            {proto ? (
              <FilaResumen
                id="s-labs"
                clave="Laboratorios"
                valor={labsTexto ?? "—"}
                etiqueta={pendiente(!labsTexto || (d.labsModo === "capt" && !d.bateria.fecha))}
                onClick={editar("labs")}
              />
            ) : null}
            {proto ? (
              <FilaResumen
                id="s-estudios"
                clave="Estudios"
                valor={
                  d.estudios === null
                    ? "—"
                    : d.estudios.some((x) => x !== "vpo" && x !== "vpa")
                      ? d.estudios
                          // Las valoraciones van en su renglón, con su resultado.
                          .filter((x) => x !== "vpo" && x !== "vpa")
                          .map((x) => ESTUDIOS_PROTOCOLO.find((y) => y.valor === x)?.titulo ?? x)
                          .join(", ")
                      : "Ninguno todavía"
                }
                etiqueta={pendiente(d.estudios === null)}
                onClick={editar("estudios")}
              />
            ) : null}
            {proto ? (
              <>
                {valoracionesDelIngreso(d, cfg).map((k) => {
                  const r = resultadoValoracion(d, k, cfg);
                  const nota = d[`${k}Nota`]?.trim();
                  return (
                    <FilaResumen
                      key={k}
                      id={`s-${k}`}
                      clave={k.toUpperCase()}
                      valor={r ? ETIQUETA_RESULTADO_VALORACION[r] : "Pendiente"}
                      detalle={
                        r === "no_apto"
                          ? (nota ?? "Sin motivo")
                          : r === "apto_con_recomendaciones"
                            ? nota || "Faltan las recomendaciones"
                            : undefined
                      }
                      tono={r === "no_apto" ? "rojo" : r ? undefined : "apagado"}
                      etiqueta={r && r !== "apto" && !nota ? "pendiente" : null}
                      onClick={editar(
                        r && r !== "apto" && !nota
                          ? `${k}Nota`
                          : d.estudios?.includes(k)
                            ? k
                            : "estudios",
                      )}
                    />
                  );
                })}
              </>
            ) : null}
          </GrupoResumen>
        ) : null}
        <PendientesResumen pendientes={pend} />
        {errorEnvio ? (
          <div className="mt-4">
            <Aviso
              tono={
                errorEnvio.codigo === "dato" || errorEnvio.codigo === "regla" ? "atencion" : "error"
              }
              titulo={tituloDeError(errorEnvio.codigo)}
              anunciar="urgente"
            >
              {errorEnvio.texto}
            </Aviso>
          </div>
        ) : null}
      </div>
    );
  }

  // ── Línea de lo ya resuelto ──
  const lr = lineaResuelto(d, tratanteMostrado(d, ctxTratante));
  const resuelto = (
    <>
      <b className="font-semibold text-texto">{lr.via}</b>
      {esReingreso(d) ? (
        <>
          {" · "}
          <b className="font-semibold text-acento">Reingreso</b>
        </>
      ) : null}{" "}
      · hoy {lr.hora} ·{" "}
      {conservaTratante ? (
        "tratante: el que ya tiene"
      ) : lr.medico ? (
        <>
          <b className="font-semibold text-texto">{lr.medico}</b> ({lr.fuente})
        </>
      ) : eligeTratante(d) ? (
        "tratante: falta elegirlo"
      ) : d.via === "posquirurgico" ? (
        "tratante: quien lo operó"
      ) : (
        "tratante: lo asigna el jefe"
      )}
    </>
  );
  const puedeSaltar =
    obligatoriosSalvoMaterial(d) && paso !== "resumen" && !SIN_IR_AL_RESUMEN.has(paso);
  const titulo = `Ingreso · ${VIAS.find((v) => v.via === d.via)?.titulo ?? ""}`;

  return (
    <>
      <TarjetaEleccion
        abierto={tarjeta}
        alCerrar={() => {
          setTarjeta(false);
          if (window.history.length > 1 && document.referrer.startsWith(window.location.origin))
            router.back();
          else router.push("/censo");
        }}
        titulo="Ingresar paciente"
        subtitulo="¿Por dónde llega?"
        opciones={VIAS.map((v) => ({
          valor: v.via,
          titulo: v.titulo,
          descripcion: v.descripcion,
          icono: v.icono,
          color: v.color,
        }))}
        alElegir={(v) => empezar(v as ViaIngreso)}
        antes={
          borradores.length ? (
            <div className="flex flex-col gap-2">
              {borradores.map((b) => (
                <div
                  key={b.id}
                  data-borrador={b.id}
                  className="esquina-continua flex min-h-16 items-center gap-3 rounded-[20px] bg-superficie py-2.5 pr-2 pl-3.5 shadow-[0_0_0_0.5px_var(--vidrio-canto)]"
                >
                  <Icono nombre="lapiz" tamano={20} className="text-texto-secundario" />
                  <div className="min-w-0 flex-1 text-subencabezado">
                    <b className="font-semibold">{b.titulo}</b>
                    <small className="block truncate text-pie text-texto-secundario">
                      {b.detalle}
                    </small>
                  </div>
                  <button
                    type="button"
                    data-resorte
                    onClick={() => retomarBorrador(b)}
                    className="inline-flex min-h-11 items-center rounded-full bg-acento-suave px-3.5 text-[14px] font-semibold text-acento"
                  >
                    Retomar
                  </button>
                  <button
                    type="button"
                    data-resorte
                    onClick={() => descartar(b.id)}
                    aria-label="Descartar borrador"
                    className="inline-flex size-11 items-center justify-center rounded-full text-texto-secundario"
                  >
                    <Icono nombre="cruz" tamano={18} />
                  </button>
                </div>
              ))}
            </div>
          ) : null
        }
      />
      <EmbudoGuiado
        abierto={abierto}
        titulo={titulo}
        paso={paso}
        direccion={e.dir}
        seccion={p.seccion}
        pregunta={p.pregunta}
        ayuda={p.ayuda}
        pie={p.pie}
        posicion={posicion}
        alIrAlResumen={
          puedeSaltar
            ? () =>
                !ocupado &&
                // Falta decir si se liga la suspendida, o el Sí/No del material: primero esa pregunta y,
                // al contestarla, el resumen.
                enviar(
                  pasoPorLigar(d)
                    ? { tipo: "editar", paso: pasoPorLigar(d)! }
                    : materialOk(d)
                      ? { tipo: "resumen" }
                      : { tipo: "editar", paso: "material" },
                )
            : undefined
        }
        resuelto={resuelto}
        alAtras={() => {
          if (ocupado) return;
          if (flujo.historial.length === 0) cerrar();
          else enviar({ tipo: "atras" });
        }}
        alCerrar={cerrar}
        alCerrado={alCerrado}
        ocupado={enviando}
        superposicion={
          subiendoEstudio ? (
            <CapaProceso
              texto="Guardando las fotos del estudio…"
              detalle="El paciente ya ingresó."
              progreso={Math.round(
                ((subidaLesion.fase === "listo" ? 1 : subidaLesion.progreso) +
                  (fotosResultado.length && d.estudioResultado?.decision === "fotos"
                    ? subidaResultado.progreso
                    : 0)) *
                  (fotosResultado.length && d.estudioResultado?.decision === "fotos" ? 50 : 100),
              )}
            />
          ) : fallaEstudio ? (
            <CapaProceso
              texto="No se guardaron las fotos del estudio"
              detalle={`El paciente ya ingresó; su pendiente del estudio queda abierto hasta subirlas. ${subidaLesion.error?.texto ?? subidaResultado.error?.texto ?? ""}`}
              acciones={
                <>
                  {subidaLesion.error?.reintentable !== false &&
                  subidaResultado.error?.reintentable !== false ? (
                    <Boton variante="vidrio" ancho="completo" onClick={fallaEstudio.reintentar}>
                      Reintentar las fotos
                    </Boton>
                  ) : null}
                  <Boton
                    variante="plano"
                    ancho="completo"
                    className="text-white"
                    onClick={fallaEstudio.seguir}
                  >
                    Seguir: queda pendiente subirlas
                  </Boton>
                </>
              }
            />
          ) : fallaHoja ? (
            <CapaProceso
              texto="No se guardó la foto de la hoja"
              detalle={`El paciente ya ingresó y sus laboratorios quedaron guardados; solo falta la foto. ${subidaHoja.error?.texto ?? ""}`}
              acciones={
                <>
                  {subidaHoja.error?.reintentable !== false ? (
                    <Boton
                      variante="vidrio"
                      ancho="completo"
                      cargando={subidaHoja.fase === "preparando" || subidaHoja.fase === "subiendo"}
                      textoCargando="Guardando…"
                      onClick={async () => {
                        if (await subidaHoja.guardar()) fallaHoja.ir();
                      }}
                    >
                      Reintentar la foto
                    </Boton>
                  ) : null}
                  <Boton
                    variante="plano"
                    ancho="completo"
                    className="text-white"
                    onClick={() => fallaHoja.ir()}
                  >
                    Seguir sin la foto
                  </Boton>
                </>
              }
            />
          ) : lectura.etapa === "configurando" ? (
            <CapaProceso
              texto={
                lectura.falloDescarga ? TEXTOS_CONFIGURANDO.errorTitulo : TEXTOS_CONFIGURANDO.titulo
              }
              detalle={lectura.falloDescarga ?? TEXTOS_CONFIGURANDO.detalle}
              progreso={lectura.falloDescarga ? undefined : lectura.porcentaje}
              acciones={
                <>
                  {lectura.falloDescarga ? (
                    <Boton variante="vidrio" ancho="completo" onClick={lectura.reintentar}>
                      Reintentar
                    </Boton>
                  ) : null}
                  <Boton
                    variante="plano"
                    ancho="completo"
                    icono="lapiz"
                    className="text-white"
                    onClick={() => {
                      // Se queda en el paso del NSS, con el campo a la vista.
                      lectura.cancelar();
                      cambiar((x) => ({ ...x, ocr: false, dudosos: {} }));
                    }}
                  >
                    Escribir a mano
                  </Boton>
                </>
              }
            />
          ) : lectura.etapa ? (
            <CapaProceso
              texto={lectura.etapa === "preparando" ? "Preparando el lector…" : "Leyendo cartilla…"}
              detalle={
                lectura.etapa === "preparando"
                  ? "La primera vez se descarga; después es inmediato. La foto no sale del teléfono."
                  : "La foto no sale del teléfono."
              }
            />
          ) : null
        }
      >
        {p.contenido}
      </EmbudoGuiado>
      <RecorteDocumento
        foto={hojaTomada}
        titulo="Recortar · Hoja de laboratorio"
        modoInicial={modoDeRecorte("hoja_laboratorio")}
        ladoSalida={1600}
        alUsar={(r) => {
          setHojaTomada(null);
          setHoja(r);
        }}
        alCancelar={() => setHojaTomada(null)}
      />
    </>
  );
}

// ── Auxiliares ─────────────────────────────────────────────────────────────────
/**
 * Un campo que sale debajo de las opciones: la pantalla baja hasta que se ve completo, por encima del degradado del pie. Al
 * escribir en un equipo táctil sube a donde el teclado no llega, sin preguntar cuánto mide: `visualViewport` no es de fiar en iOS.
 * Mueve solo la pantalla del paso y no toca el foco.
 */
function CampoQueAparece({
  ref,
  children,
}: {
  ref: RefObject<HTMLDivElement | null>;
  children: ReactNode;
}) {
  useEffect(() => {
    const pantalla = ref.current?.closest("[data-paso]");
    if (!ref.current || !pantalla) return;
    const falta =
      ref.current.getBoundingClientRect().bottom - pantalla.getBoundingClientRect().bottom;
    if (falta > 0)
      pantalla.scrollBy({ top: falta, behavior: prefiereMenosMovimiento() ? "auto" : "smooth" });
  }, [ref]);
  const sobreElTeclado = () => {
    const caja = ref.current;
    const pantalla = caja?.closest("[data-paso]");
    if (!caja?.firstElementChild || !pantalla) return;
    if (!window.matchMedia("(pointer: coarse)").matches) return;
    const campo = caja.firstElementChild.getBoundingClientRect();
    const tope = pantalla.getBoundingClientRect().top + campo.height + 8;
    const sube = campo.bottom - Math.max(window.innerHeight * 0.4, tope);
    if (sube <= 0) return;
    const cabe = pantalla.scrollHeight - pantalla.clientHeight - pantalla.scrollTop;
    // Ese espacio se queda: si se quitara al salir del campo, las opciones se moverían bajo el dedo.
    if (sube > cabe) {
      const hay = parseFloat(getComputedStyle(caja).paddingBottom);
      caja.style.paddingBottom = `${hay + sube - cabe}px`;
    }
    pantalla.scrollBy({ top: sube, behavior: "instant" });
  };
  // El espacio de abajo: lo que ocupan el degradado y el borde del foco.
  return (
    <div ref={ref} onFocus={sobreElTeclado} className="pb-6">
      {children}
    </div>
  );
}

function Despues({ onClick }: { onClick: () => void }) {
  return (
    <BotonPie variante="despues" id="f-later" icono="reloj" onClick={onClick}>
      Después
    </BotonPie>
  );
}

function Deduccion({ texto }: { texto: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-[15px] font-semibold text-texto">
      <Icono nombre="cheque" tamano={16} grosor={2.6} className="text-verde" />
      {texto}
    </span>
  );
}

function fechaCorta(iso: string) {
  return new Date(iso).toLocaleDateString("es-MX", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: ZONA_HORARIA,
  });
}

/** «Ana Pérez · 2F1990OR · Mujer, 36 años · egresó el 1 dic 2026». */
function descripcionConocido(c: PacienteConocido): string {
  const edad = edadDe({ agregado: c.agregado, conocido: c });
  const sexo = c.sexo === "F" ? "Mujer" : c.sexo === "M" ? "Hombre" : null;
  return [
    c.agregado,
    [sexo, edad !== null ? `${edad} años` : null].filter(Boolean).join(", ") || null,
    c.egresoEn
      ? `egresó el ${fechaCorta(c.egresoEn)}${c.vuelta ? ` · pasó a ${c.vuelta.servicio}` : ""}`
      : "sin egresos del servicio",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Los de app.paciente_por_nss que el embudo puede reconocer (con agregado: así los guarda). */
function conocidosDe(r: PacientePorNss & { nss: string }): PacienteConocido[] {
  return r.pacientes.flatMap((p) =>
    p.agregado
      ? [
          {
            nombre: p.nombre,
            nss: r.nss,
            agregado: p.agregado,
            sexo: p.sexo,
            fechaNacimiento: p.fechaNacimiento,
            egresoEn: p.egresoEn,
            dias: p.dias,
            vuelta: p.vuelta,
          },
        ]
      : [],
  );
}

/** Cómo va cada parte del agregado: 1 a 6 · M o F · año · OR/ES/PE. */
export function partesAgregado(s: string): { texto: string; estado: "ok" | "mal" | "" }[] {
  const t = s.toUpperCase();
  const a = t[0] ?? "";
  const b = t[1] ?? "";
  const y = t.slice(2, 6);
  const z = t.slice(6, 8);
  const anio = new Date().getFullYear();
  return [
    { texto: "1 a 6", estado: a ? (/[1-6]/.test(a) ? "ok" : "mal") : "" },
    { texto: "M o F", estado: b ? (/[MF]/.test(b) ? "ok" : "mal") : "" },
    {
      texto: "Año",
      estado:
        y.length === 4
          ? /^\d{4}$/.test(y) && +y >= 1900 && +y <= anio
            ? "ok"
            : "mal"
          : y && !/^\d+$/.test(y)
            ? "mal"
            : "",
    },
    {
      texto: "OR · ES · PE",
      estado:
        z.length === 2
          ? /^(OR|ES|PE)$/.test(z)
            ? "ok"
            : "mal"
          : z && !/^[OEP]$/.test(z)
            ? "mal"
            : "",
    },
  ];
}

/** Pista en vivo del NSS: cuántos van, completo, verificador, o la duda de la foto. */
export function pistaDeNss(d: Pick<DatosEmbudoIngreso, "nss" | "dudosos">): {
  tono: TonoCampo;
  texto: ReactNode;
} {
  const s = d.nss;
  if (d.dudosos.nss)
    return {
      tono: "aviso",
      texto: (
        <>
          <Icono nombre="atencion" tamano={15} />
          {d.dudosos.nss}
        </>
      ),
    };
  if (!s) return { tono: null, texto: "10 dígitos; 11 si incluye el verificador." };
  if (s.length < 10) return { tono: null, texto: `Van ${s.length} de 10.` };
  if (s.length === 10)
    return {
      tono: "ok",
      texto: (
        <>
          <Icono nombre="cheque" tamano={15} />
          NSS completo.
        </>
      ),
    };
  // Con el 11.º dígito: la regla de captura (la de Quirófano) lo comprueba.
  return validarNssCaptura(s).valido
    ? {
        tono: "ok",
        texto: (
          <>
            <Icono nombre="cheque" tamano={15} />
            Dígito verificador correcto.
          </>
        ),
      }
    : {
        tono: "aviso",
        texto: (
          <>
            <Icono nombre="atencion" tamano={15} />
            {MENSAJE_VERIFICADOR_NSS}
          </>
        ),
      };
}
