"use client";

import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { Notificacion, type NombreIcono } from "@/componentes/ui";
import {
  EMBUDO_DE_PENDIENTE,
  PREGUNTA_DE_PENDIENTE,
  UMBRAL_ANTIGUEDAD_FABRICA,
  UMBRAL_FUERA_FABRICA,
  UMBRAL_ESPERA_FABRICA,
  type TareaPreparacion,
  type TipoPendiente,
} from "@/lib/dominio/censo";
import {
  FotoDePendiente,
  pendienteConFoto,
  tituloFotoPendiente,
  type ControlFotoPendiente,
  type ObjetivoFoto,
} from "./FotoDePendiente";
import { HojaPregunta, type PreguntaAbierta } from "./HojaPregunta";
import {
  contestarPreguntaAccion,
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
import { FICHA_FORMATO, folioImpreso, formatoAlCompletar } from "@/lib/dominio/formatos";
import { HojaSolicitud, type SolicitudAbierta } from "./formatos/HojaSolicitud";
import { HojaFormatos, type FormatosAbiertos } from "./formatos/HojaFormatos";

interface AvisoPiso {
  titulo: string;
  mensaje?: string;
  icono: NombreIcono;
  tono: "acento" | "verde" | "naranja" | "rojo";
  accion?: { etiqueta: string; alElegir: () => void };
  accionIcono?: { etiqueta: string; icono: NombreIcono; texto?: string; alElegir: () => void };
  /**
   * Siempre en la página, aunque haya un diálogo abierto: para avisos que se dan al cerrar una
   * hoja que puede desmontarse con los datos nuevos (p. ej. anular un pendiente).
   */
  enPagina?: boolean;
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
}

interface ValorPiso {
  /** Pendientes resueltos con un toque que aún no desaparecen del servidor (optimista). */
  oculto: (pendienteId: string) => boolean;
  /**
   * Resolver con un toque. Con `de` (tipo y estancia), si es VPO, VPA o ECG el aviso ofrece
   * además "Foto" (opcional; no bloquea nada).
   */
  resolver: (pendienteId: string, texto: string, de?: ContextoPendiente) => void;
  /**
   * Contestar una pregunta del ingreso (alergias, crónicas, anticoagulante): abre la hoja de
   * opciones del ingreso; la respuesta se guarda y cierra su pendiente. `resolver` la abre sola
   * para los pendientes «Preguntar …»; esto sirve para la que ya no tiene pendiente abierto.
   */
  contestar: (p: PreguntaAbierta) => void;
  /** Tareas de "Preparar para mañana" marcadas aquí antes de que el servidor responda. */
  tarea: (cirugiaId: string, tarea: TareaPreparacion, servidor: boolean) => boolean;
  marcarTarea: (cirugiaId: string, tarea: TareaPreparacion, hecho: boolean) => void;
  avisar: (a: AvisoPiso) => void;
  /** Manejo común del resultado de una acción: error o sesión vencida. */
  revisar: <T>(r: Resultado<T>) => r is { ok: true; valor: T };
  sesionVencida: boolean;
  /** Quien mira es el jefe con su cuenta (reasignar, retirar por error, tareas del jefe). */
  esJefe: boolean;
  /** Cuota de adjuntos por internamiento (banderas.censo): para avisar antes de subir. */
  cuotaAdjuntos: { archivos: number; mb: number };
  /**
   * Foto de un pendiente (VPO, VPA, ECG, tele, Rx de control) desde su lugar fijo: abre la
   * cámara en el mismo toque. Siempre disponible, también después de resuelto.
   */
  tomarFoto: (o: ObjetivoFoto) => void;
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
  /** «Formatos» de la ficha: emitir sin pendiente o reimprimir. */
  abrirFormatos: (f: FormatosAbiertos) => void;
}

const Contexto = createContext<ValorPiso | null>(null);

export function usePiso(): ValorPiso {
  const v = useContext(Contexto);
  if (!v) throw new Error("usePiso fuera de <ProveedorPiso>");
  return v;
}

const CUOTA_FABRICA = { archivos: 30, mb: 60 };

/** Cada cuánto, como mínimo, se piden datos frescos al volver a la pestaña. */
const FRESCURA_MS = 20_000;

/**
 * Estado compartido de una pantalla del piso: lo optimista de los toques (pendientes resueltos,
 * tareas marcadas), el aviso con "Deshacer" y los datos frescos al volver a la pestaña o a la
 * red (router.refresh: nada de pacientes se guarda en el navegador ni en el service worker).
 */
export function ProveedorPiso({
  children,
  esJefe = false,
  cuotaAdjuntos = CUOTA_FABRICA,
  umbralAntiguedad = UMBRAL_ANTIGUEDAD_FABRICA,
  umbralFuera = UMBRAL_FUERA_FABRICA,
  umbralEspera = UMBRAL_ESPERA_FABRICA,
  versionDatos,
}: {
  children: ReactNode;
  /**
   * Cambia con cada lectura nueva del servidor (p. ej. `generado_en`): suelta las casillas de
   * «Preparar para mañana» ya confirmadas, que a partir de ahí vienen en los datos.
   */
  versionDatos?: string;
  esJefe?: boolean;
  cuotaAdjuntos?: { archivos: number; mb: number };
  umbralAntiguedad?: number;
  umbralFuera?: number;
  umbralEspera?: number;
}) {
  const router = useRouter();
  const [, iniciar] = useTransition();
  const [ocultos, setOcultos] = useState<ReadonlySet<string>>(() => new Set());
  const [tareas, setTareas] = useState<TareasOptimistas>(() => new Map());
  const toques = useRef(0);
  const [aviso, setAviso] = useState<AvisoPiso | null>(null);
  const [sesionVencida, setSesionVencida] = useState(false);
  const ultimaCarga = useRef(0);

  useEffect(() => {
    ultimaCarga.current = Date.now();
    const refrescar = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - ultimaCarga.current < FRESCURA_MS) return;
      ultimaCarga.current = Date.now();
      iniciar(() => router.refresh());
    };
    document.addEventListener("visibilitychange", refrescar);
    window.addEventListener("online", refrescar);
    window.addEventListener("focus", refrescar);
    return () => {
      document.removeEventListener("visibilitychange", refrescar);
      window.removeEventListener("online", refrescar);
      window.removeEventListener("focus", refrescar);
    };
  }, [router]);

  // Con una tarjeta modal abierta (lista de Hoy en el piso), el resto de la página queda inerte:
  // el aviso con "Deshacer" se pinta dentro del <dialog> para poder tocarlo.
  const [destino, setDestino] = useState<Element | null>(null);
  const foto = useRef<ControlFotoPendiente>(null);
  const [versionFotos, setVersionFotos] = useState(0);
  const tomarFoto = useCallback((o: ObjetivoFoto) => foto.current?.tomar(o), []);
  const mostrar = useCallback((a: AvisoPiso | null) => {
    // Uno que ya se está cerrando (data-cerrando, useDialogo) no cuenta: el aviso se iría con él.
    setDestino(
      a && !a.enPagina ? document.querySelector("dialog[open]:not([data-cerrando])") : null,
    );
    setAviso(a);
  }, []);
  const avisar = useCallback((a: AvisoPiso) => mostrar(a), [mostrar]);
  // Si el diálogo donde se pintó el aviso se cierra (p. ej. la hoja desde la que se actuó), el
  // aviso pasa a la página: no se va con él.
  useEffect(() => {
    if (!destino) return;
    const alCerrarDialogo = () => setDestino(null);
    destino.addEventListener("close", alCerrarDialogo);
    return () => destino.removeEventListener("close", alCerrarDialogo);
  }, [destino]);

  const revisar = useCallback(
    <T,>(r: Resultado<T>): r is { ok: true; valor: T } => {
      if (r.ok) return true;
      if (r.sesionVencida) setSesionVencida(true);
      mostrar({ titulo: r.error, icono: "atencion", tono: "rojo" });
      return false;
    },
    [mostrar],
  );

  const quitar = useCallback(
    (id: string) =>
      setOcultos((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      }),
    [],
  );

  // Formatos imprimibles: «Imprimir solicitud» tras «Hecho» y «Formatos» de la ficha.
  const [solicitud, setSolicitud] = useState<SolicitudAbierta | null>(null);
  const [formatosDe, setFormatosDe] = useState<FormatosAbiertos | null>(null);
  const imprimirSolicitud = useCallback((x: SolicitudAbierta) => {
    setFormatosDe(null);
    setSolicitud(x);
  }, []);
  const abrirFormatos = useCallback((f: FormatosAbiertos) => setFormatosDe(f), []);

  // Pregunta del ingreso que se está contestando (D1: sin respuesta no se cierra).
  const [pregunta, setPregunta] = useState<PreguntaAbierta | null>(null);
  const [contestando, iniciarContestar] = useTransition();
  const contestar = useCallback((p: PreguntaAbierta) => setPregunta(p), []);
  const alContestar = useCallback(
    (respuesta: string[]) => {
      const p = pregunta;
      if (!p) return;
      iniciarContestar(async () => {
        const r = await contestarPreguntaAccion(p.estanciaId, p.pregunta, respuesta);
        if (!revisar(r)) return;
        if (p.pendienteId) {
          const id = p.pendienteId;
          setOcultos((s) => new Set(s).add(id));
        }
        setPregunta(null);
        mostrar({
          titulo: "Anotado",
          mensaje: p.paciente ? `${r.valor.nota} · ${p.paciente}` : r.valor.nota,
          icono: "cheque",
          tono: "verde",
        });
      });
    },
    [pregunta, revisar, mostrar],
  );

  const resolver = useCallback(
    (pendienteId: string, texto: string, de?: ContextoPendiente) => {
      // Los que no se palomean (Programar, "¿Va a requerir cirugía?", anotar cama): a su embudo.
      const embudo = de ? EMBUDO_DE_PENDIENTE[de.tipo] : undefined;
      if (de && embudo) {
        router.push(`/censo/${de.estanciaId}/${embudo.embudo}`);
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
      setOcultos((s) => new Set(s).add(pendienteId));
      iniciar(async () => {
        const r = await resolverPendienteAccion(pendienteId);
        if (!revisar(r)) {
          quitar(pendienteId);
          return;
        }
        const tipoFoto = de && pendienteConFoto(de.tipo) ? de.tipo : null;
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
                foto.current?.tomar({
                  pendienteId,
                  estanciaId: de.estanciaId,
                  tipo: tipoFoto,
                  paciente: de.paciente,
                })
            : null;
        if (de?.enFicha) {
          // Barra «Sigue» (mesa de Piso, paquete 1): lo hecho, «Deshacer» y lo siguiente.
          mostrar(null);
          mostrarSigue({
            titulo: "Resuelto",
            detalle: r.valor.siguiente ? `${texto} · sigue "¿ya se tomaron?"` : texto,
            estanciaId: de.estanciaId,
            conIcono:
              tipoFoto && tomarFotoDe
                ? {
                    etiqueta: `Tomar foto: ${tituloFotoPendiente(tipoFoto)}`,
                    texto: "Foto",
                    icono: "camara",
                    alElegir: tomarFotoDe,
                  }
                : null,
            imprimir:
              formato && imprimirDe
                ? {
                    etiqueta: `Imprimir solicitud: ${FICHA_FORMATO[formato].nombre}`,
                    alElegir: imprimirDe,
                  }
                : null,
            deshacer: {
              hacer: async () => {
                const d = await deshacerPendienteAccion(pendienteId);
                if (!d.ok) {
                  if (d.sesionVencida) setSesionVencida(true);
                  return d.error;
                }
                quitar(pendienteId);
                return null;
              },
            },
            textoDeshecho: `Se deshizo · ${texto}`,
          });
          return;
        }
        mostrar({
          titulo: "Resuelto",
          mensaje: r.valor.siguiente ? `${texto} · sigue "¿ya se tomaron?"` : texto,
          icono: "cheque",
          tono: "verde",
          accionIcono:
            !tipoFoto && formato && imprimirDe
              ? {
                  etiqueta: `Imprimir solicitud: ${FICHA_FORMATO[formato].nombre}`,
                  texto: "Imprimir",
                  icono: "imprimir",
                  alElegir: imprimirDe,
                }
              : de && tipoFoto
                ? {
                    etiqueta: `Tomar foto: ${tituloFotoPendiente(tipoFoto)}`,
                    texto: "Foto",
                    icono: "camara",
                    alElegir: () =>
                      foto.current?.tomar({
                        pendienteId,
                        estanciaId: de.estanciaId,
                        tipo: tipoFoto,
                        paciente: de.paciente,
                      }),
                  }
                : undefined,
          accion: {
            etiqueta: "Deshacer",
            alElegir: () =>
              iniciar(async () => {
                const d = await deshacerPendienteAccion(pendienteId);
                if (revisar(d)) {
                  quitar(pendienteId);
                  mostrar({
                    titulo: "Se deshizo",
                    mensaje: texto,
                    icono: "deshacer",
                    tono: "acento",
                  });
                }
              }),
          },
        });
      });
    },
    [revisar, quitar, mostrar, router, imprimirSolicitud],
  );

  // Lo optimista se queda hasta la siguiente lectura del servidor (ver tareas-optimistas.ts:
  // borrarlo al responder la acción hacía que la casilla se desmarcara y volviera a aparecer).
  const marcarTarea = useCallback(
    (cirugiaId: string, tarea: TareaPreparacion, hecho: boolean) => {
      const clave = claveTarea(cirugiaId, tarea);
      const toque = ++toques.current;
      setTareas((m) => marcar(m, clave, hecho, toque));
      iniciar(async () => {
        const r = await marcarPreparacionAccion(cirugiaId, tarea, hecho).catch(() => ({
          ok: false as const,
          error: "No se pudo guardar. Revisa la conexión y vuelve a intentarlo.",
        }));
        setTareas((m) => (r.ok ? confirmar(m, clave, toque) : revertir(m, clave, toque)));
        revisar(r);
      });
    },
    [revisar],
  );
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- llegó una lectura nueva del servidor
    setTareas(soltarConfirmadas);
  }, [versionDatos]);

  const valor = useMemo<ValorPiso>(
    () => ({
      oculto: (id) => ocultos.has(id),
      resolver,
      contestar,
      tarea: (cirugiaId, t, servidor) => valorTarea(tareas, claveTarea(cirugiaId, t), servidor),
      marcarTarea,
      avisar,
      revisar,
      sesionVencida,
      esJefe,
      cuotaAdjuntos,
      tomarFoto,
      versionFotos,
      umbralAntiguedad,
      umbralFuera,
      umbralEspera,
      imprimirSolicitud,
      abrirFormatos,
    }),
    [
      ocultos,
      resolver,
      contestar,
      tareas,
      marcarTarea,
      avisar,
      revisar,
      sesionVencida,
      esJefe,
      cuotaAdjuntos,
      tomarFoto,
      versionFotos,
      umbralAntiguedad,
      umbralFuera,
      umbralEspera,
      imprimirSolicitud,
      abrirFormatos,
    ],
  );

  return (
    <Contexto.Provider value={valor}>
      {children}
      {(() => {
        const n = (
          <Notificacion
            visible={aviso !== null}
            alCerrar={() => mostrar(null)}
            titulo={aviso?.titulo ?? ""}
            mensaje={aviso?.mensaje}
            icono={aviso?.icono}
            tono={aviso?.tono}
            accion={aviso?.accion}
            accionIcono={aviso?.accionIcono}
            duracion={aviso?.accionIcono ? 9000 : aviso?.accion ? 6000 : 3200}
          />
        );
        // Sin diálogo abierto, al <body>: en el teléfono la ficha es una hoja fija por encima de
        // la escena, y el aviso (con Deshacer y Foto) quedaba debajo de ella, sin poder tocarse.
        return destino?.isConnected
          ? createPortal(n, destino)
          : typeof document !== "undefined"
            ? createPortal(n, document.body)
            : n;
      })()}
      <HojaPregunta
        abierta={pregunta}
        alCerrar={() => setPregunta(null)}
        alContestar={alContestar}
        guardando={contestando}
      />
      <HojaFormatos
        abierta={formatosDe}
        alCerrar={() => setFormatosDe(null)}
        alElegir={imprimirSolicitud}
      />
      <HojaSolicitud
        abierta={solicitud}
        alCerrar={() => setSolicitud(null)}
        alImpreso={({ folio, formato, paciente }) => {
          setSolicitud(null);
          mostrar({
            titulo: "Solicitud impresa",
            mensaje: [
              FICHA_FORMATO[formato].nombre,
              folio ? `folio ${folioImpreso(folio)}` : null,
              paciente,
            ]
              .filter(Boolean)
              .join(" · "),
            icono: "imprimir",
            tono: "verde",
            enPagina: true,
          });
        }}
      />
      <FotoDePendiente
        ref={foto}
        alGuardando={() =>
          mostrar({ titulo: "Guardando la foto…", icono: "reloj-arena", tono: "acento" })
        }
        alGuardar={(o, aviso) => {
          if (aviso)
            mostrar({
              titulo: "Foto guardada",
              mensaje: `${tituloFotoPendiente(o.tipo)}${o.paciente ? ` · ${o.paciente}` : ""} · en Estudios y labs`,
              icono: "documento",
              tono: "verde",
            });
          setVersionFotos((v) => v + 1);
          iniciar(() => router.refresh());
        }}
      />
    </Contexto.Provider>
  );
}
