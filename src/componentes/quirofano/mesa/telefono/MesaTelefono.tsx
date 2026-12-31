"use client";

import { useLugaresMesa, type LoVistoMesa } from "../useLugaresMesa";
import { usePathname } from "next/navigation";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { useDireccionPropia } from "@/componentes/navegacion/useDireccionPropia";
import { Alerta, Icono, Modal, Notificacion, useZona } from "@/componentes/ui";
import { paredEn } from "@/lib/dominio/fechas";
import { duracionDeAviso } from "@/lib/dominio/quirofano/duracion-aviso";
import { lunesDe, sumarDias } from "@/lib/dominio/quirofano/dia";
import { avisosEnLista } from "@/lib/dominio/quirofano/mesa/extemporanea";
import type { LecturaOficial } from "@/lib/dominio/quirofano/mesa/oficial";
import { deLaCola, YA_NO_ESTA } from "@/lib/dominio/quirofano/mesa/cola";
import { enFecha, permisosDeLaSemana, permisosMesa } from "@/lib/dominio/quirofano/mesa/permisos";
import type { LecturaCirugias } from "@/lib/dominio/quirofano/mesa/cirugias";
import { diaCorto, noSabemosSi } from "@/lib/dominio/quirofano/mesa/textos";
import type {
  AvisoMesa,
  BandejaMesa,
  CirugiaMesa,
  ItemCola,
  LecturaMesa,
  PeticionMesa,
  ResultadoMesa,
  TurnoMesa,
} from "@/lib/dominio/quirofano/mesa/tipos";
import { RUTA_QUIROFANO } from "@/lib/navegacion/bloques";
import { fallaDeAccion, fallaDeAccionCallada, llamarAccion } from "@/lib/navegacion/acciones";
import {
  llegueAccion,
  responderPeticionAccion,
  responderPropuestaAccion,
} from "@/lib/servidor/quirofano/mesa/mesa";
import { CapaArrastre } from "../../mi-servicio/arrastre/CapaArrastre";
import {
  useArrastreMs,
  type DestinoArrastreMs,
  type OrigenArrastreMs,
} from "../../mi-servicio/arrastre/useArrastreMs";
import { useLectura } from "../autorizar/usar-lectura";
import { CirugiasSemana, veLasCirugias, type Regreso } from "../CirugiasSemana";
import { FranjaLiberar } from "../oficial/FranjaLiberar";
import { useAlSoltarLlegada } from "../../mi-servicio/useAlSoltarLlegada";
import { CapturaCodigo, faltaCodigoDe } from "../CapturaCodigo";
import { crearClaves } from "../claves";
import { Contexto, type ContextoMesa, type OpcionesEjecutar } from "../contexto";
import { HojaPedirLugar } from "../HojaPedirLugar";
import {
  claveTurno,
  duracionDeTomada,
  enlaceMiServicio,
  evaluarSoltar,
  mapaServicios,
  pacienteCorto,
  rangoSemana,
  servicioDeTomada,
  type Tomada,
} from "../util";
import { BarraToma, BotonIcono, CabeceraTelefono, PieTelefono } from "../../telefono";
import { CalendarioColegiada, type VistaTelefono } from "./CalendarioColegiada";
import {
  apilarPaso,
  pasosMesaQueSePueden,
  completarPasoMesa,
  vistoDePaso,
  cambiarId,
  lugarDe,
  sigueComoQuedo,
  type LugarTel,
  type PasoMesa,
} from "./deshacer";
import { FichaTelefono, type AccionFicha } from "./FichaTelefono";
import { HojaColas } from "./HojaColas";
import { HojaColaTelefono } from "./HojaColaTelefono";
import { HojaJunta } from "./HojaJunta";
import { HojaMas } from "./HojaMas";
import { HojaPendientes } from "./HojaPendientes";
import { cirugiaPorProgramacion, duracionDe, servicioDe, textoDuracion } from "./logica";
import { quienEs, Siglas } from "./piezas";
import { useSemana } from "./useSemana";
import "../lista.css";
import "../mesa.css";
import "../../mi-servicio/mi-servicio.css";
import "./telefono.css";
import { leerAparte } from "@/lib/navegacion/fila";

export interface PropsMesaTelefono {
  lectura: LecturaMesa;
  cola: ItemCola[];
  /** «‹» de vuelta, para quien no tiene más app que /colegiada (los demás llevan su bloque). */
  inicio?: ReactNode;
  /** Vista y día con que abre (los de la dirección). */
  vista?: string;
  dia?: string;
  /** «Anotar cirugía» (médico de la colegiada). */
  enlaceSubir?: string | null;
  /** Se llegó a las cirugías desde «Mi servicio»: el regreso, con un toque. */
  regreso?: Regreso | null;
  /** A dónde llevan los ajustes del moderador. */
  rutaConfiguracion?: string;
  /** Las copias guardadas de las colegiadas, según por dónde se entró. */
  rutaAnteriores: string;
  /** Los avisos sin leer, leídos con la mesa. */
  avisos?: AvisoMesa[];
  /** La programación oficial que toca, solo a moderadores (la franja «Liberar la de mañana»). */
  oficial?: LecturaOficial | null;
  /** «Todas las cirugías» de la semana leída: llegan detrás de la mesa. */
  cirugias?: Promise<LecturaCirugias | null> | null;
  /** `?programar=<cirugía>` («Reprogramar»): llega tomada; si algo la detiene, se abre la cola, que dice por qué. */
  programar?: string | null;
  /** Sube con cada llegada con la mesa ya armada. */
  llegada?: number;
  /** La que llegó ya no está tomada. */
  alSoltarLlegada?: () => void;
}

/** «Junta jue 24, 12:00», «Empezó 12:02», «Semana 28 dic–3 ene»… con su píldora. */
export function textoMomento(
  lectura: LecturaMesa,
  zona: string,
): { pildora: string; texto: string } {
  const c = lectura.ciclo;
  const semana = `Semana ${rangoSemana(lectura.dias[0], lectura.dias[6])}`;
  const p = c ? paredEn(new Date(c.juntaEn), zona) : null;
  switch (lectura.fase) {
    case "carga":
      return {
        pildora: "Carga",
        texto: p ? `Junta ${diaCorto(p.slice(0, 10))}, ${p.slice(11, 16)}` : semana,
      };
    case "en_sesion":
      return { pildora: "En junta", texto: p ? `Empezó ${p.slice(11, 16)}` : semana };
    case "congelada":
      return { pildora: "Por cerrar", texto: "La junta terminó su hora" };
    case "cerrada":
      return { pildora: "Cerrada", texto: semana };
    case "por_abrir":
      return { pildora: "Por abrir", texto: "La carga aún no abre" };
    case "pausada":
      return { pildora: "En pausa", texto: semana };
    default:
      return { pildora: "Sin junta", texto: semana };
  }
}

type Notif = {
  titulo: string;
  mensaje?: string;
  tono: "verde" | "naranja" | "rojo";
  deshacer?: boolean;
  n: number;
};
type Confirmar = {
  titulo: string;
  mensaje: string;
  etiqueta: string;
  destructiva?: boolean;
  hacer: () => void;
};
type HojaTel = "colas" | "pendientes" | "junta" | "mas" | null;
type PideCodigo = { item: ItemCola; seguir: () => void };

const NO_SE_PUDO = "No se pudo. Vuelve a intentarlo.";
const NADA = () => undefined;

/**
 * La colegiada en el teléfono (maqueta de celular del 22-dic, aprobada por Ángel): el calendario abre
 * primero (Día, Semana o Mes) y todo lo demás está a un toque: el momento de la junta, «Mi cola» o
 * «Colas», «Me piden» o «Autorizar» y «Deshacer». Una cirugía se mueve con el dedo mantenido o con
 * «Mover» en su ficha, con las mismas reglas y operaciones de pantalla grande.
 */
export function MesaTelefono({
  lectura: inicial,
  cola,
  avisos: avisosLeidos,
  oficial = null,
  cirugias,
  inicio,
  vista: vistaInicial,
  dia: diaInicial,
  enlaceSubir = null,
  regreso = null,
  rutaConfiguracion,
  rutaAnteriores,
  programar = null,
  llegada = 0,
  alSoltarLlegada,
}: PropsMesaTelefono) {
  const zona = useZona();
  const semana = useSemana(inicial, zona);
  const { lectura, hoy } = semana;
  const rol = inicial.rol;
  const escribe = rol === "jefe" || rol === "moderador";
  const moderador = rol === "moderador";
  const [vista, setVista] = useState<VistaTelefono>(
    vistaInicial === "semana" || vistaInicial === "mes" ? vistaInicial : "dia",
  );
  // «Cirugías»: la lista de la semana, en lugar del calendario.
  const veLista = veLasCirugias(inicial);
  const [enLista, setEnLista] = useState(vistaInicial === "todos" && veLista);
  const ruta = usePathname() ?? "";
  const conMiServicio = ruta.startsWith(RUTA_QUIROFANO);
  const { poner: ponerDireccion } = useDireccionPropia();
  const verLista = (si: boolean) => {
    setEnLista(si);
    // En la dirección: al desplegar el teléfono, la mesa de pantalla grande abre en lo mismo.
    const url = new URL(window.location.href);
    if (si) url.searchParams.set("vista", "todos");
    else url.searchParams.delete("vista");
    ponerDireccion(url);
  };
  const [pedido, setPedido] = useState<string | null>(diaInicial ?? null);
  const dia =
    pedido && lectura.dias.includes(pedido)
      ? pedido
      : lectura.dias.includes(hoy)
        ? hoy
        : lectura.dias[0];
  const alLlegar = (): { tomada?: Tomada; hoja?: HojaTel; aviso?: string | null } => {
    if (!programar) return {};
    const item = deLaCola(cola, programar);
    if (!item) return { aviso: YA_NO_ESTA };
    const p = permisosDeLaSemana(inicial, rol, { esSuyo: true, turnoDeSuServicio: false });
    if (!item.protocolo.completo || !p.apartar) return { hoja: "colas", aviso: p.motivo };
    return { tomada: { tipo: "cola", item, duracionMin: duracionDe(item), completo: false } };
  };
  const [llego] = useState(alLlegar);
  const [hoja, setHoja] = useState<HojaTel>(llego.hoja ?? null);
  const [destino, setDestino] = useState<{ t: TurnoMesa; espacio: number } | null>(null);
  const [fichaId, setFichaId] = useState<string | null>(null);
  const [pedir, setPedir] = useState<CirugiaMesa | null>(null);
  const [tomada, setTomada] = useState<Tomada | null>(llego.tomada ?? null);
  const [arrastrada, setArrastrada] = useState<Tomada | null>(null);
  const [moviendo, setMoviendo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notif, setNotif] = useState<Notif | null>(
    llego.aviso ? { titulo: llego.aviso, tono: "naranja", n: 1 } : null,
  );
  const [confirmar, setConfirmar] = useState<Confirmar | null>(null);
  const [bandeja, setBandeja] = useState<BandejaMesa | null>(null);
  // 1185: el código que le falta a la elegida, antes de apartarla.
  const [codigoPara, setCodigoPara] = useState<PideCodigo | null>(null);
  const conCodigo = useRef(new Set<string>());
  const [pasos, setPila] = useState<PasoMesa[]>([]);
  const pila = pasosMesaQueSePueden(pasos, hoy, !!notif?.deshacer);
  const [ocupado, iniciar] = useTransition();
  /** «Deshacer» tocado mientras la pantalla se actualizaba: ESE paso, que se deshace al terminar. */
  const [porDeshacer, setPorDeshacer] = useState<PasoMesa | null>(null);
  const copia = useRef<HTMLDivElement>(null);

  // Llegó la mesa con el cambio: lo que se soltó ya está en su lugar.
  const [claves] = useState(crearClaves);
  useEffect(() => claves.olvidar(), [claves, lectura]);
  const [leida, setLeida] = useState(lectura);
  if (leida !== lectura) {
    setLeida(lectura);
    setMoviendo(null);
  }
  const [llegadaVista, setLlegadaVista] = useState(llegada);
  if (llegada !== llegadaVista) {
    setLlegadaVista(llegada);
    const x = alLlegar();
    setTomada(x.tomada ?? null);
    setHoja(x.hoja ?? null);
    setNotif((a) => (x.aviso ? { titulo: x.aviso, tono: "naranja", n: (a?.n ?? 0) + 1 } : null));
    setDestino(null);
    setFichaId(null);
    setPedir(null);
    setConfirmar(null);
    setCodigoPara(null);
    setEnLista(vistaInicial === "todos" && veLista);
    if (vista === "mes") setVista("dia");
  }
  useAlSoltarLlegada(
    programar,
    tomada?.tipo === "cola" ? tomada.item.ref.id : null,
    alSoltarLlegada,
  );

  // Lo que le piden y lo que le proponen (de todas las semanas), al abrir y en cada refresco.
  useEffect(() => {
    if (!escribe) return;
    let vivo = true;
    void leerAparte("bandejaDeLaMesa")
      .catch(fallaDeAccionCallada)
      .then((b) => {
        if (vivo && b) setBandeja(b);
      });
    return () => {
      vivo = false;
    };
  }, [escribe, inicial.generadoEn]);
  // Los avisos sin leer cuentan en «Me piden» o «Autorizar» (si le autorizaron o no algo).
  const [avisos] = useLectura(
    () => leerAparte("avisosDeLaMesa").catch(fallaDeAccionCallada),
    escribe,
    `${inicial.generadoEn}|${inicial.porAutorizar}|${hoja === "pendientes"}`,
    avisosLeidos,
  );

  // Presente solo al entrar durante la junta (la base no lo repite si el moderador lo quitó).
  const cicloId = inicial.ciclo?.id ?? null;
  const enJunta = inicial.fase === "en_sesion";
  useEffect(() => {
    if (enJunta && cicloId) void llegueAccion({ cicloId }).catch(fallaDeAccionCallada);
  }, [enJunta, cicloId]);

  const avisar = useCallback(
    (x: Omit<Notif, "n">) => setNotif((a) => ({ ...x, n: (a?.n ?? 0) + 1 })),
    [],
  );
  const irADia = (f: string) => {
    setPedido(f);
    if (!lectura.dias.includes(f)) semana.irA(lunesDe(f));
  };

  const servicios = useMemo(() => mapaServicios(lectura), [lectura]);
  const salas = useMemo(() => new Map(lectura.salas.map((s) => [s.id, s])), [lectura]);
  const turnos = useMemo(
    () => new Map(lectura.turnos.map((t) => [claveTurno(t.salaId, t.fecha, t.turno), t])),
    [lectura],
  );
  const permisos = permisosDeLaSemana(lectura, lectura.rol, {
    esSuyo: true,
    turnoDeSuServicio: false,
  });
  const cirugia = (id: string) => cirugiaPorProgramacion(lectura, id);

  /** «Sala 2 · mié 30, 08:00». */
  const dondeQuedo = (l: LugarTel, instante: string) => {
    const h = instante ? paredEn(new Date(instante), zona).slice(11, 16) : "";
    return `${diaCorto(l.fecha)}, ${salas.get(l.salaId)?.nombre ?? "Sala"}${h ? `, ${h}` : ""}`;
  };

  const nombreDeSala = useCallback(
    (id: string) => lectura.salas.find((s) => s.id === id)?.nombre,
    [lectura],
  );
  /** Sin pisar lo de otra persona; repetir lo mismo tras perder la respuesta manda la misma clave. */
  const { lugares, tarjeta: tarjetaDeLugar } = useLugaresMesa(
    zona,
    lectura.generadoEn,
    nombreDeSala,
  );

  /** Apartar o mover: el mismo camino para tocar, para «Mover» y para arrastrar. */
  function poner(
    x: Tomada,
    l: LugarTel,
    op: { forzar?: boolean; alListo?: () => void; visto?: LoVistoMesa } = {},
  ) {
    setError(null);
    if (
      x.tipo === "cola" &&
      !conCodigo.current.has(x.item.ref.id) &&
      faltaCodigoDe(x.item) !== null
    ) {
      setMoviendo(null);
      setCodigoPara({ item: x.item, seguir: () => poner(x, l, op) });
      return;
    }
    const falla = (mensaje: string) => {
      setMoviendo(null);
      if (destino) setError(mensaje);
      else avisar({ titulo: "No se pudo", mensaje, tono: "rojo" });
    };
    iniciar(async () => {
      const lugar = { ...l, espacio: l.completo ? 1 : l.espacio };
      const nombre = pacienteCorto((x.tipo === "cola" ? x.item : x.cirugia).paciente);
      const visto = op.visto ?? {};
      const r = await llamarAccion(
        x.tipo === "cola"
          ? lugares.apartar(x.item.ref, lugar, x.duracionMin, { nombre, forzar: op.forzar, visto })
          : lugares.mover(x.cirugia, lugar, { nombre, forzar: op.forzar, visto }),
        { callada: true },
      );
      if (!r) return falla(noSabemosSi());
      if (!r.ok) {
        if (r.choque) {
          // La tarjeta ya dijo qué hay y quién la cambió: se vuelve a leer y se ve.
          setMoviendo(null);
          return semana.refrescar();
        }
        if (r.codigo === "confirmar_forzar") {
          setMoviendo(null);
          setConfirmar({
            titulo: "Se pasa del turno",
            mensaje: `${r.mensaje}. ¿La pones de todos modos? Quedará con aviso.`,
            etiqueta: "Ponerla así",
            hacer: () => poner(x, l, { ...op, visto, forzar: true }),
          });
          return;
        }
        if (r.codigo === "ocupado" || r.codigo === "conflicto" || r.codigo === "no_existe")
          semana.refrescar();
        return falla(r.mensaje);
      }
      const q = r.colocada;
      setDestino(null);
      setTomada(null);
      setHoja(null);
      setFichaId(null);
      let paso: PasoMesa | null = null;
      if (!q.porAutorizar) {
        const desde = x.tipo === "mover" ? lugarDe(x.cirugia) : null;
        paso = completarPasoMesa(
          x.tipo === "mover" && desde
            ? { tipo: "mover", programacionId: q.programacionId, desde, hacia: lugar, nombre }
            : { tipo: "apartar", programacionId: q.programacionId, hacia: lugar, nombre },
          q.reemplazo,
        );
        if (paso) {
          const nuevo = paso;
          setPila((a) => apilarPaso(a, nuevo));
        }
      }
      avisar({
        titulo: q.porAutorizar ? "Queda por autorizar" : x.tipo === "mover" ? "Movida" : "Apartada",
        mensaje: [dondeQuedo(lugar, q.inicio), ...r.avisos].join(" · "),
        tono: q.porAutorizar || r.avisos.length ? "naranja" : "verde",
        deshacer: !!paso,
      });
      // Se ve dónde quedó.
      if (vista !== "mes") irADia(lugar.fecha);
      op.alListo?.();
      semana.refrescar();
    });
  }

  /** Tocar un «+»: pone lo tomado o abre la cola. */
  const tocarMas = (t: TurnoMesa, espacio: number) => {
    if (!tomada) {
      setError(null);
      setDestino({ t, espacio });
      return;
    }
    const r = evaluarSoltar(lectura, t, espacio, tomada, hoy);
    if (!r.ok) return avisar({ titulo: r.mensaje, tono: "naranja" });
    poner(tomada, {
      salaId: t.salaId,
      fecha: t.fecha,
      turno: t.turno,
      espacio,
      completo: tomada.completo,
    });
  };

  const accionFicha = (c: CirugiaMesa, a: AccionFicha, forzar = false, visto: LoVistoMesa = {}) => {
    setError(null);
    const nombre = pacienteCorto(c.paciente);
    if (a.tipo === "mover") {
      setFichaId(null);
      setTomada({ tipo: "mover", cirugia: c, completo: c.turnoCompleto });
      if (vista === "mes") setVista("dia");
      if (c.fecha !== dia) irADia(c.fecha);
      return;
    }
    if (a.tipo === "pedir") {
      setFichaId(null);
      setPedir(c);
      return;
    }
    if (a.tipo === "completo") {
      if (!c.turno) return;
      poner(
        { tipo: "mover", cirugia: c, completo: a.completo },
        { salaId: c.salaId, fecha: c.fecha, turno: c.turno, espacio: 1, completo: a.completo },
      );
      return;
    }
    if (a.tipo === "liberar" && !forzar) {
      setConfirmar({
        titulo: "¿Regresarla a la cola?",
        mensaje: permisosMesa(enFecha(lectura, c.fecha).fase, lectura.rol, {
          esSuyo: true,
          turnoDeSuServicio: false,
        }).extemporaneo
          ? "Sigue en su lugar hasta que el moderador lo autorice."
          : "Su lugar queda libre para cualquier servicio.",
        etiqueta: "A la cola",
        destructiva: true,
        hacer: () => accionFicha(c, a, true),
      });
      return;
    }
    iniciar(async () => {
      if (a.tipo === "aceptar") {
        const r = await llamarAccion(
          responderPropuestaAccion({ programacionId: c.programacionId, acepta: a.acepta }),
        );
        if (!r) return;
        if (!r.ok) return fallaDeFicha(r.mensaje);
        setFichaId(null);
        avisar({
          titulo: a.acepta ? "Aceptaste el lugar" : "Le avisamos al moderador",
          tono: "verde",
        });
      } else if (a.tipo === "liberar") {
        const r = await llamarAccion(
          lugares.liberar(c, { nombre, visto, alPerder: fallaDeAccion }),
        );
        if (!r) return;
        if (!r.ok) return r.choque ? semana.refrescar() : fallaDeFicha(r.mensaje);
        setFichaId(null);
        const desde = lugarDe(c);
        // Sin protocolo completo la base no la dejaría volver a apartar: no se ofrece deshacer.
        const paso =
          !r.porAutorizar && desde && c.protocolo.completo
            ? completarPasoMesa(
                {
                  tipo: "liberar",
                  programacionId: c.programacionId,
                  ref: r.suspendida && r.ref ? r.ref : c.ref,
                  desde,
                  duracionMin: c.duracionMin,
                  nombre,
                },
                r.reemplazo,
              )
            : null;
        const puede = !!paso;
        if (paso) setPila((p) => apilarPaso(p, paso));
        avisar({
          titulo: r.porAutorizar
            ? "Queda por autorizar"
            : r.suspendida
              ? "Volvió a la cola, suspendida"
              : "Volvió a la cola",
          tono: r.porAutorizar ? "naranja" : "verde",
          deshacer: puede,
        });
      } else {
        const r = await llamarAccion(
          lugares.tiempo(c, a.duracionMin, { nombre, forzar, visto, alPerder: fallaDeAccion }),
        );
        if (!r) return;
        if (!r.ok) {
          if (r.choque) return semana.refrescar();
          if (r.codigo === "confirmar_forzar")
            return setConfirmar({
              titulo: "Se pasa del turno",
              mensaje: `${r.mensaje}. ¿Lo dejas así? Quedará con aviso.`,
              etiqueta: "Dejarlo así",
              hacer: () => accionFicha(c, a, true, visto),
            });
          return fallaDeFicha(r.mensaje);
        }
        const paso = completarPasoMesa(
          {
            tipo: "duracion",
            programacionId: c.programacionId,
            tenia: c.duracionMin,
            despues: a.duracionMin,
            nombre,
          },
          r.colocada.reemplazo,
        );
        if (paso) setPila((p) => apilarPaso(p, paso));
        avisar({
          titulo: "Tiempo de sala guardado",
          mensaje: textoDuracion(a.duracionMin),
          tono: "verde",
          deshacer: !!paso,
        });
      }
      semana.refrescar();
    });
  };
  const fallaDeFicha = (mensaje: string) => {
    if (fichaId) setError(mensaje);
    else avisar({ titulo: "No se pudo", mensaje, tono: "rojo" });
  };

  const actualizando = ocupado || semana.cargando || semana.atrasada;
  const deshacer = (paso = pila.at(-1)) => {
    if (!paso) return;
    if (actualizando) return setPorDeshacer(paso);
    const c = cirugia(paso.programacionId);
    // Lo que se deshace puede ser de otra semana: primero se abre la suya.
    const donde =
      paso.tipo === "liberar" ? paso.desde : paso.tipo === "duracion" ? null : paso.hacia;
    if (donde && !lectura.dias.includes(donde.fecha)) {
      irADia(donde.fecha);
      return avisar({ titulo: "Abrí su semana: toca «Deshacer» otra vez", tono: "naranja" });
    }
    const quitar = () => setPila((p) => p.filter((x) => x !== paso));
    // Protegida, la base compara y dice quién la cambió y dónde quedó.
    if (!sigueComoQuedo(paso, c) && !(paso.protegido && (c || paso.tipo === "liberar"))) {
      quitar();
      return avisar({
        titulo: "Ya no se puede deshacer",
        mensaje: "Alguien más la cambió.",
        tono: "naranja",
      });
    }
    iniciar(async () => {
      const m = { nombre: paso.nombre, forzar: moderador, alPerder: fallaDeAccion };
      const antes = paso.antes;
      let r: ResultadoMesa<{ colocada?: { programacionId: string } }> | null | undefined;
      if (paso.tipo === "liberar")
        r = await llamarAccion(
          lugares.deshacer.liberar(paso.ref, paso.desde, paso.duracionMin, antes, m),
        );
      else if (paso.tipo === "apartar")
        r = await llamarAccion(
          lugares.deshacer.apartar(c!, { visto: vistoDePaso(paso), antes }, m),
        );
      else if (paso.tipo === "mover")
        r = await llamarAccion(
          lugares.deshacer.mover(c!, paso.desde, { visto: vistoDePaso(paso), antes }, m),
        );
      else r = await llamarAccion(lugares.deshacer.tiempo(c!, paso.despues, paso.tenia, m));
      if (!r) return;
      if (!r.ok) {
        quitar();
        semana.refrescar();
        if (r.choque) return;
        return avisar({ titulo: "Ya no se puede deshacer", mensaje: r.mensaje, tono: "naranja" });
      }
      const nuevo = r.colocada?.programacionId;
      setPila((p) => {
        const resto = p.filter((x) => x !== paso);
        return paso.tipo === "liberar" && nuevo
          ? cambiarId(resto, paso.programacionId, nuevo)
          : resto;
      });
      avisar({ titulo: "Deshecho", tono: "verde" });
      semana.refrescar();
    });
  };

  const deshacerElQueEspera = useEffectEvent((paso: PasoMesa) => {
    setPorDeshacer(null);
    deshacer(paso);
  });
  useEffect(() => {
    if (!porDeshacer || actualizando) return;
    const t = setTimeout(() => deshacerElQueEspera(porDeshacer), 0);
    return () => clearTimeout(t);
  }, [porDeshacer, actualizando]);

  const responderPeticion = (p: PeticionMesa, acepta: boolean) =>
    iniciar(async () => {
      const r = await llamarAccion(responderPeticionAccion({ peticionId: p.id, acepta }));
      if (!r) return;
      if (!r.ok) return avisar({ titulo: "No se pudo", mensaje: r.mensaje, tono: "rojo" });
      avisar({
        titulo: acepta
          ? r.estado === "aceptada"
            ? "Cediste el lugar"
            : "No se pudo ceder"
          : "No aceptaste",
        mensaje: r.aviso ?? undefined,
        tono: acepta && r.estado === "aceptada" ? "verde" : "naranja",
      });
      semana.refrescar();
    });

  // ── Arrastrar con el dedo mantenido (el motor de «Mi servicio»; las reglas son las de tocar) ──
  const loArrastrado = (o: OrigenArrastreMs): Tomada | null => {
    if (o.tipo === "cola") {
      const i = cola.find((x) => x.ref.id === o.refId);
      return i ? { tipo: "cola", item: i, duracionMin: duracionDe(i), completo: false } : null;
    }
    const c = cirugia(o.programacionId);
    return c ? { tipo: "mover", cirugia: c, completo: c.turnoCompleto } : null;
  };
  const lugarDeDestino = (d: DestinoArrastreMs) => {
    if (d.tipo !== "espacio") return null;
    const [salaId, fecha, turno, espacio] = d.clave.split("|");
    return { t: turnos.get(`${salaId}|${fecha}|${turno}`), espacio: Number(espacio) };
  };
  const evaluar = (o: OrigenArrastreMs, d: DestinoArrastreMs) => {
    const x = arrastrada ?? loArrastrado(o);
    const l = lugarDeDestino(d);
    if (!x || !l) return { ok: false, mensaje: "No se puede poner aquí" };
    return evaluarSoltar(lectura, l.t, l.espacio, x, hoy);
  };
  useArrastreMs({
    habilitado: escribe && permisos.apartar && !ocupado,
    copia,
    alIniciar: (o) => {
      setTomada(null);
      setArrastrada(loArrastrado(o));
    },
    evaluar,
    alSoltar: (o, d) => {
      const x = arrastrada ?? loArrastrado(o);
      const l = lugarDeDestino(d);
      if (!x || !l?.t) return;
      if (x.tipo === "mover") setMoviendo(x.cirugia.programacionId);
      poner(x, {
        salaId: l.t.salaId,
        fecha: l.t.fecha,
        turno: l.t.turno,
        espacio: l.espacio,
        completo: x.completo,
      });
    },
    alRechazar: (_o, e) => avisar({ titulo: e.mensaje, tono: "naranja" }),
    alTerminar: () => setArrastrada(null),
    alSalirDeCajon: () => setHoja(null),
    // Quedarse sobre un día de la tira (o del mes) lo abre sin soltarla.
    alSobrevolar: (clave) => {
      const [que, fecha] = clave.split("|");
      if (que !== "dia") return;
      if (vista === "mes") setVista("dia");
      irADia(fecha);
    },
  });

  const ficha = fichaId
    ? (cirugia(fichaId) ?? bandeja?.propuestas.find((c) => c.programacionId === fichaId) ?? null)
    : null;
  const mePiden = (
    bandeja?.mePiden ??
    lectura.peticiones.filter((p) => p.aServicioHospitalId === lectura.miServicioHospitalId)
  ).filter((p) => p.estado === "pendiente");
  const propuestas = moderador
    ? []
    : (bandeja?.propuestas ?? []).filter((c) => c.aceptacion === "pendiente");
  const sinLeer = avisosEnLista(avisos ?? []).filter((a) => !a.porAutorizar).length;
  const pendientes =
    sinLeer + (moderador ? inicial.porAutorizar : mePiden.length + propuestas.length);
  const enCola = moderador
    ? cola.length
    : cola.filter((i) => i.servicioHospitalId === lectura.miServicioHospitalId).length;
  const mio = servicioDe(lectura, lectura.miServicioHospitalId);
  const momento = textoMomento(lectura, zona);
  const activa = arrastrada ?? tomada;

  // Para las piezas de pantalla grande que se reúsan («Pedir este lugar»).
  const contexto: ContextoMesa = {
    lectura,
    cola,
    bandeja: bandeja ?? { porAutorizar: [], mePiden: [], propuestas: [] },
    hoy,
    zona,
    servicios,
    salas,
    turnos,
    borrador: new Map(),
    tomada: activa,
    moviendo,
    resaltar: null,
    moderador,
    servicioEnTurno: null,
    ocupado,
    borradorServicio: null,
    irADia,
    irASemana: (l) => semana.irA(l),
    resaltarServicio: NADA,
    ponerEnTurno: NADA,
    proponer: NADA,
    descartarBorrador: NADA,
    tocarEspacio: tocarMas,
    abrirFicha: (c) => setFichaId(c.programacionId),
    abrir: NADA,
    tomar: setTomada,
    avisar: (titulo) => avisar({ titulo, tono: "verde" }),
    refrescar: semana.refrescar,
    ejecutar: async (
      f: () => Promise<ResultadoMesa<object> | null>,
      op: OpcionesEjecutar = {},
    ): Promise<boolean> => {
      const r = await llamarAccion(f(), { callada: true });
      if (!r) {
        avisar({ titulo: noSabemosSi(), tono: "rojo" });
        return false;
      }
      if (!r.ok && r.choque) {
        // La tarjeta ya dijo qué hay y quién la cambió: se vuelve a leer y se ve.
        op.alChocar?.(r.choque, (r as { dejo?: boolean }).dejo === true);
        semana.refrescar();
        return false;
      }
      avisar({
        titulo: r.ok ? (op.exito ?? "Listo") : "No se pudo",
        mensaje: r.ok ? r.avisos.join(" · ") || undefined : r.mensaje || NO_SE_PUDO,
        tono: r.ok ? "verde" : "rojo",
      });
      semana.refrescar();
      return r.ok;
    },
    lugares,
    claves,
    modoPanel: "hoja",
  };

  return (
    <Contexto.Provider value={contexto}>
      <div className="mt" data-mesa-telefono="" data-rol={rol}>
        <CabeceraTelefono
          siglas={mio?.abreviatura}
          titulo="Colegiada"
          inicio={inicio}
          vista={enLista ? "" : vista}
          alVista={(v) => {
            if (enLista) verLista(false);
            setVista(v as VistaTelefono);
          }}
        >
          <BotonIcono
            icono="mas-opciones"
            etiqueta="Más opciones"
            onClick={() => setHoja("mas")}
            data-mas=""
          />
        </CabeceraTelefono>
        <FranjaLiberar
          inicial={oficial}
          rutaMesa={ruta}
          clave={lectura.generadoEn}
          quieto={!!arrastrada}
          oculta={!!tomada}
          corta
        />
        <div className="mt-estado">
          <button
            type="button"
            className="mt-momento"
            data-momento={lectura.fase}
            onClick={() => setHoja("junta")}
          >
            <span className="mt-pil" data-fase={lectura.fase}>
              {momento.pildora}
            </span>
            <span className="mt-momento-t">{momento.texto}</span>
            <Icono nombre="chevron-derecha" tamano={15} />
          </button>
          {veLista ? (
            <BotonIcono
              icono="lista"
              etiqueta="Cirugías de la semana"
              aria-pressed={enLista}
              onClick={() => verLista(!enLista)}
              data-ver-cirugias=""
            />
          ) : null}
          {vista === "mes" && !enLista ? null : (
            <>
              <BotonIcono
                icono="flecha-izquierda"
                etiqueta="Semana anterior"
                disabled={semana.cargando}
                onClick={() => irADia(sumarDias(dia, -7))}
              />
              <BotonIcono
                icono="flecha-derecha"
                etiqueta="Semana siguiente"
                disabled={semana.cargando}
                onClick={() => irADia(sumarDias(dia, 7))}
              />
            </>
          )}
        </div>
        <div className="mt-lienzo">
          {enLista ? (
            <div className="mt-lista">
              <CirugiasSemana
                lectura={lectura}
                // Otra semana (con las flechas) se lee aparte.
                conLaMesa={lectura === inicial ? cirugias : null}
                hoy={hoy}
                regreso={regreso}
                verEn={(c) => {
                  const suyo = lectura.miServicioHospitalId;
                  const t = c.turno ? turnos.get(claveTurno(c.salaId, c.fecha, c.turno)) : null;
                  return conMiServicio &&
                    suyo &&
                    t?.propiaDe === suyo &&
                    c.servicioHospitalId === suyo
                    ? { texto: "Ver en Mi servicio", href: enlaceMiServicio(c.fecha) }
                    : {
                        texto: "Ver en la mesa",
                        alIr: () => {
                          verLista(false);
                          setVista("dia");
                          irADia(c.fecha);
                        },
                      };
                }}
              />
            </div>
          ) : (
            <CalendarioColegiada
              semana={semana}
              vista={vista}
              dia={dia}
              activa={activa}
              moviendo={moviendo}
              puedeArrastrar={escribe && !ocupado}
              alDia={irADia}
              alVista={setVista}
              alTocarMas={escribe && permisos.apartar ? tocarMas : undefined}
              alTocarCirugia={(c) => {
                setError(null);
                setFichaId(c.programacionId);
              }}
            />
          )}
          {tarjetaDeLugar}
          <Notificacion
            key={notif?.n ?? 0}
            visible={!!notif}
            alCerrar={() => setNotif(null)}
            titulo={notif?.titulo ?? ""}
            mensaje={notif?.mensaje}
            icono={
              notif?.tono === "rojo" ? "error" : notif?.tono === "naranja" ? "atencion" : "exito"
            }
            tono={notif?.tono ?? "verde"}
            duracion={duracionDeAviso(notif?.deshacer ? 5000 : 3500, notif?.titulo, notif?.mensaje)}
            posicion="abajo"
            accion={
              notif?.deshacer && pila.length
                ? { etiqueta: "Deshacer", alElegir: () => deshacer() }
                : undefined
            }
          />
        </div>
        {/* Los avisos salen justo encima de lo de abajo: no tapan la barra ni los días. */}
        {!escribe || enLista ? null : tomada ? (
          <LoTomado
            tomada={tomada}
            lectura={lectura}
            alCambiar={setTomada}
            alSoltar={() => setTomada(null)}
          />
        ) : (
          <PieTelefono>
            <BotonIcono
              icono="deshacer"
              etiqueta="Deshacer el último cambio"
              disabled={!pila.length || ocupado || semana.cargando}
              onClick={() => deshacer()}
              data-deshacer=""
            />
            <button
              type="button"
              className="qt-bt"
              data-tono="solido"
              data-crece=""
              data-abrir-cola=""
              onClick={() => setHoja("colas")}
            >
              {moderador ? "Colas" : "Mi cola"} <span className="qt-cuenta">{enCola}</span>
            </button>
            <button
              type="button"
              className="qt-bt"
              data-abrir-pendientes=""
              onClick={() => setHoja("pendientes")}
            >
              {moderador ? "Autorizar" : "Me piden"}{" "}
              <span className="qt-cuenta" data-cero={pendientes ? undefined : ""}>
                {pendientes}
              </span>
            </button>
          </PieTelefono>
        )}
        <HojaColas
          abierta={hoja === "colas"}
          lectura={lectura}
          cola={cola}
          puedeTomar={escribe && permisos.apartar}
          enlaceSubir={enlaceSubir}
          alTomar={(i) => {
            setHoja(null);
            setTomada({ tipo: "cola", item: i, duracionMin: duracionDe(i), completo: false });
            if (vista === "mes") setVista("dia");
          }}
          alVer={(c) => {
            setHoja(null);
            irADia(c.fecha);
            setFichaId(c.programacionId);
          }}
          alCerrar={() => setHoja(null)}
        />
        <HojaPendientes
          abierta={hoja === "pendientes"}
          lectura={lectura}
          mePiden={mePiden}
          propuestas={propuestas}
          ocupado={ocupado}
          alResponder={responderPeticion}
          alResponderPropuesta={(c, acepta) => accionFicha(c, { tipo: "aceptar", acepta })}
          alAbrirCirugia={(id) => {
            const c = cirugia(id);
            setHoja(null);
            if (c) irADia(c.fecha);
            setFichaId(id);
          }}
          alCerrar={() => setHoja(null)}
        />
        <HojaJunta
          abierta={hoja === "junta"}
          lectura={lectura}
          zona={zona}
          alCerrar={() => setHoja(null)}
          alIniciada={() => {
            avisar({ titulo: "La junta empezó", tono: "verde" });
            semana.refrescar();
          }}
        />
        <HojaMas
          abierta={hoja === "mas"}
          lectura={lectura}
          enlaceSubir={enlaceSubir}
          propia={!!inicio && !moderador}
          rutaConfiguracion={rutaConfiguracion}
          rutaAnteriores={rutaAnteriores}
          alCerrar={() => setHoja(null)}
        />
        <HojaColaTelefono
          lectura={lectura}
          cola={cola}
          destino={destino}
          error={destino ? error : null}
          ocupado={ocupado}
          alElegir={(i, completo) =>
            destino &&
            poner(
              { tipo: "cola", item: i, duracionMin: duracionDe(i), completo },
              {
                salaId: destino.t.salaId,
                fecha: destino.t.fecha,
                turno: destino.t.turno,
                espacio: destino.espacio,
                completo,
              },
            )
          }
          alCerrar={() => setDestino(null)}
        />
        <FichaTelefono
          cirugia={ficha}
          lectura={lectura}
          zona={zona}
          hoy={hoy}
          ocupado={ocupado}
          error={fichaId ? error : null}
          alAccion={(c, a) => accionFicha(c, a)}
          alCerrar={() => {
            setFichaId(null);
            setError(null);
          }}
        />
        {pedir ? <HojaPedirLugar cirugia={pedir} alCerrar={() => setPedir(null)} /> : null}
        {codigoPara ? (
          <Modal
            abierto
            alCerrar={() => setCodigoPara(null)}
            titulo="Falta el código"
            descripcion={codigoPara.item.complemento || "Cirugía"}
          >
            <CapturaCodigo
              item={codigoPara.item}
              falta={faltaCodigoDe(codigoPara.item) ?? { operacion: true, diagnostico: false }}
              zona={zona}
              ajeno={codigoPara.item.servicioHospitalId !== lectura.miServicioHospitalId}
              alCambiar={semana.refrescar}
              alCancelar={() => setCodigoPara(null)}
              alListo={() => {
                const x = codigoPara;
                semana.refrescar();
                conCodigo.current.add(x.item.ref.id);
                setCodigoPara(null);
                x.seguir();
              }}
            />
          </Modal>
        ) : null}
        <Alerta
          abierto={!!confirmar}
          alCerrar={() => setConfirmar(null)}
          titulo={confirmar?.titulo ?? ""}
          mensaje={confirmar?.mensaje}
          acciones={[
            { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setConfirmar(null) },
            {
              etiqueta: confirmar?.etiqueta ?? "Aceptar",
              estilo: confirmar?.destructiva ? "destructiva" : "normal",
              alElegir: () => {
                const c = confirmar;
                setConfirmar(null);
                c?.hacer();
              },
            },
          ]}
        />
        <CapaArrastre
          ref={copia}
          titulo={
            arrastrada
              ? `${servicios.get(servicioDeTomada(arrastrada))?.abreviatura ?? ""} ${quienEs(
                  arrastrada.tipo === "cola"
                    ? arrastrada.item.paciente
                    : arrastrada.cirugia.paciente,
                )}`
              : ""
          }
          sub={arrastrada ? `${textoDuracion(duracionDeTomada(arrastrada))} de sala` : ""}
        />
      </div>
    </Contexto.Provider>
  );
}

/** Lo tomado, en lugar del pie: dónde ponerla, su tiempo de sala y «Turno completo». */
function LoTomado({
  tomada,
  lectura,
  alCambiar,
  alSoltar,
}: {
  tomada: Tomada;
  lectura: LecturaMesa;
  alCambiar: (x: Tomada) => void;
  alSoltar: () => void;
}) {
  const mueve = tomada.tipo === "mover";
  const p = mueve ? tomada.cirugia.paciente : tomada.item.paciente;
  const min = duracionDeTomada(tomada);
  const s = servicioDe(lectura, servicioDeTomada(tomada));
  return (
    <BarraToma
      titulo={
        <>
          {mueve ? "Mover a" : "Colocar a"}{" "}
          {lectura.rol === "moderador" ? <Siglas servicio={s} /> : null} {p.iniciales}
        </>
      }
      sub={tomada.completo ? "Toca un turno vacío en verde" : "Toca un turno verde"}
      alCancelar={alSoltar}
      datos={{ "data-tomada": tomada.tipo }}
    >
      {mueve ? (
        <span className="mt-dur">
          <b>{textoDuracion(min)}</b>
        </span>
      ) : (
        <span className="mt-dur" role="group" aria-label="Tiempo de sala">
          <BotonIcono
            icono="menos"
            etiqueta="Quitar 15 minutos"
            disabled={min <= 15}
            onClick={() => alCambiar({ ...tomada, duracionMin: Math.max(15, min - 15) })}
          />
          <b>{textoDuracion(min)}</b>
          <BotonIcono
            icono="mas"
            etiqueta="Agregar 15 minutos"
            disabled={min >= 960}
            onClick={() => alCambiar({ ...tomada, duracionMin: Math.min(960, min + 15) })}
          />
        </span>
      )}
      <button
        type="button"
        role="switch"
        aria-checked={tomada.completo}
        className="qt-bt"
        data-crece=""
        data-tono={tomada.completo ? "solido" : undefined}
        onClick={() => alCambiar({ ...tomada, completo: !tomada.completo })}
      >
        Turno completo
      </button>
    </BarraToma>
  );
}
