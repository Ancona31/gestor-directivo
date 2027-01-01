"use client";

/**
 * `useEnVivo`: la pantalla se pone al día sola cuando otra persona del MISMO servicio cambia algo
 * (u4; Ángel, 4 dic: «tendría que actualizarse solo en todos los dispositivos que estén viendo
 * esa pantalla»; l1, 6 dic: «la íbamos a aplicar para toda la app»).
 *
 *  - Cuándo pedir datos frescos lo decide `crearPuestaAlDia` (src/lib/en-vivo/al-dia.ts), un solo
 *    lugar para todas las pantallas: avisos del canal en ráfaga (400 ms, nunca más de 1.5 s), y la
 *    huella con que se pintó la pantalla (`huella`, leída por el servidor antes que los datos)
 *    comparada con la de ahora al quedar suscrito el canal, al reconectar, al volver a la pestaña y,
 *    sin canal, en el sondeo de respaldo (q2). Si cambió, una lectura; si no, nada.
 *  - Lo que guarda quien mira (`yo`) no relee dos veces: su acción ya trajo los datos. Su aviso
 *    compara la huella y relee solo si cambió algo más (otro equipo suyo, o alguien en medio).
 *  - Los datos llegan releyendo la página en su lugar, en una transición: nada se desmonta, no se
 *    pierde el desplazamiento ni lo que se escribe (ver `releer`).
 *  - Con la pestaña oculta no se lee nada: se anota y se pone al día al volver.
 *  - Modo «cuidadoso» (toda la app): no se mueve la pantalla mientras alguien escribe, tiene una
 *    hoja o un diálogo abierto o un envío en curso (la definición única de
 *    `momento-seguro.ts`); se aplica al terminar. Modo «directo» (el pase de visita, como lo
 *    aprobó Ángel en u4): se aplica aunque haya una hoja abierta (se ve el renglón irse detrás).
 *  - `versiones`: cuántas veces se puso al día cada paciente. Las partes de la ficha que se leen
 *    aparte (historial, fotos, estudios, labs, registro) se vuelven a leer solo si cambió SU
 *    paciente (o llegó un «algo cambió» sin paciente, o la huella cambió): la ficha de otro no se
 *    recarga.
 *  - `sinConexion` se enciende solo tras unos segundos sin canal (no parpadea al entrar).
 *  - `deOtros`: los pacientes que otra persona cambió hace poco (para resaltar sus renglones).
 *
 * Con el interruptor del registro de cambios encendido en el servicio (fase 3), la huella es un cursor y
 * todo lo anterior lo hace `mirarPantalla` (src/lib/en-vivo/pantalla-por-cambios.ts): el aviso dice qué
 * cambió y la pantalla se relee solo si es de lo suyo (`pantalla`). Lo demás es igual.
 *
 * Una conexión por pestaña (`suscribirEnVivo`), se cierra al salir. Lo monta UNA vez por pantalla
 * `ProveedorEnVivo` (EnVivo.tsx), en el marco del piso; las piezas lo leen con `useEnVivoDelPiso`.
 */
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import {
  suscribirEnVivo,
  transporteSoloSondeo,
  transporteSupabase,
  type TransporteEnVivo,
} from "@/lib/en-vivo/conexion";
import { subirVersiones, VERSIONES_INICIALES, type VersionesEnVivo } from "@/lib/en-vivo/aplicador";
import { releer } from "@/lib/navegacion/direccion-de-la-pantalla";
import { pedirRevisarSesion } from "@/lib/navegacion/sesion-cerrada";
import { crearPuestaAlDia, type Comparacion } from "@/lib/en-vivo/al-dia";
import { crearFiltroQuirofano, seguirIds } from "@/lib/en-vivo/filtro-quirofano";
import { esCursor, juntarHasta, type Hasta } from "@/lib/en-vivo/cursor";
import { HUELLA_INCOMPLETA } from "@/lib/en-vivo/huella";
import {
  mirarPantalla,
  type OpcionesPantalla,
  type PantallaAlDia,
} from "@/lib/en-vivo/pantalla-por-cambios";
import { estanciaDe, interesaA, type PantallaQueMira } from "@/lib/en-vivo/por-cambios";
import { vigilarToques } from "@/lib/en-vivo/toques";
import { mirarCambios, oirCambios } from "@/lib/en-vivo/vigia-de-la-pestana";
import {
  alSoltarOcupacion,
  esMomentoSeguro,
  leerSenales,
  OPCIONES_EN_VIVO,
} from "@/lib/navegacion/momento-seguro";
import { empezarActualizacion } from "./actualizando";
import { useLlegando } from "./AlInstante";
import { vieneRefrescoAjeno } from "./memoria-de-modulos";
import { fallaDeAccionCallada, sinConexionCallada } from "@/lib/navegacion/acciones";
import { leerAparte } from "@/lib/navegacion/fila";

/** Cuánto sin canal antes de decir «Sin conexión en vivo». */
const GRACIA_MS = 5_000;
/** Cuánto dura un paciente como «lo cambió otra persona» (para resaltar al llegar los datos). */
const RECIENTE_MS = 12_000;
/** «Actualizando» al volver con «atrás» no se queda más de esto si no hay con qué saber. */
const TOPE_AL_VOLVER_MS = 6_000;
const VACIO: ReadonlyMap<string, number> = new Map();

export function transporteDeSiempre(): TransporteEnVivo {
  return process.env.NEXT_PUBLIC_EN_VIVO === "sondeo"
    ? transporteSoloSondeo
    : transporteSupabase(() => leerAparte("canalDelPiso"));
}

/** Pantallas a la vista que se ponen al día solas (al ocultarse, sus efectos se quitan). */
let enVivoALaVista = 0;
export const hayEnVivo = () => enVivoALaVista > 0;

/** «cuidadoso»: espera el momento seguro. «directo»: aplica aunque haya una hoja abierta. */
export type ModoEnVivo = "cuidadoso" | "directo";

export interface EnVivo {
  /** Lleva un rato sin canal: la pantalla lo dice, discreto. */
  sinConexion: boolean;
  /** Pacientes que otra persona cambió hace poco → cuántos avisos. */
  deOtros: ReadonlyMap<string, number>;
  /** Cuántos avisos han llegado, también los que esperan un buen momento para poner al día la pantalla. */
  avisos: number;
  /** Cuántas veces se puso al día cada paciente (ver `versionDe`). */
  versiones: VersionesEnVivo;
  /**
   * Si lo último fue un aviso de lo que guardó quien mira: la huella de la base al comprobarlo. Lo que
   * se haya leído con esa huella ya lo trae y no se vuelve a leer. null: fue otra cosa; se relee.
   * Con el registro de cambios: hasta dónde debe llegar lo leído, sea de quien sea el cambio.
   */
  leidoCon: string | Hasta | null;
  /** El servicio lee por el registro de cambios; false: sigue la huella. */
  porCambios: boolean;
  /** Entonces, con qué cursor se pintó la página; null si no se leyó entera. */
  cursor: string | null;
  /** La página se relee con lo que cambie en los pendientes: nadie más tiene que pedirlo. */
  conPendientes: boolean;
  /** Quien mira. */
  yo: string | null;
  /** ¿Cambió algo desde que se pintó? Si cambió, el en vivo ya pide los datos frescos. */
  comparar: () => Promise<Comparacion>;
  /** La pantalla sabe leer a unos pacientes sin releerse entera. Devuelve cómo quitarlo. */
  porPaciente: (leer: LectorPorPaciente) => () => void;
}

/** Ver `releerSolo` en src/lib/en-vivo/pantalla-por-cambios.ts. */
export type LectorPorPaciente = NonNullable<OpcionesPantalla["releerSolo"]>;

/** ¿Se puede mover la pantalla ahora? (la definición única, con los matices del en vivo). */
function momentoSeguroEnVivo(): boolean {
  return esMomentoSeguro(leerSenales(document, OPCIONES_EN_VIVO));
}

/** ¿Hay un envío en curso? */
export function guardando(): boolean {
  return leerSenales(document, OPCIONES_EN_VIVO).enviosEnCurso > 0;
}

export function useEnVivo({
  yo,
  pantalla = "todas",
  modo = "cuidadoso",
  huella = null,
  enQuirofano,
}: {
  yo: string | null;
  /** Qué le importa, con el registro de cambios. */
  pantalla?: PantallaQueMira;
  modo?: ModoEnVivo;
  /** La huella con que el servidor pintó la pantalla (q2); null si no la pudo leer. */
  huella?: string | null;
  /** Lo que enseña una pantalla de Quirófano; sin él, todo aviso relee. */
  enQuirofano?: object;
}): EnVivo {
  const router = useRouter();
  const [refrescando, iniciar] = useTransition();
  const [vivo, setVivo] = useState<boolean | null>(null);
  const [sinConexion, setSinConexion] = useState(false);
  const [avisos, setAvisos] = useState(0);
  const [deOtros, setDeOtros] = useState<ReadonlyMap<string, number>>(VACIO);
  const [{ versiones, leidoCon }, setVersiones] = useState<Pick<EnVivo, "versiones" | "leidoCon">>({
    versiones: VERSIONES_INICIALES,
    leidoCon: null,
  });
  const yoRef = useRef(yo);
  useEffect(() => {
    yoRef.current = yo;
  }, [yo]);
  /** La huella del último pintado (cada `router.refresh` trae la suya). */
  const huellaRef = useRef(huella);
  const idsRef = useRef<(() => ReadonlySet<string>) | null>(null);
  const lectorRef = useRef<LectorPorPaciente | null>(null);
  const filtroRef = useRef<ReturnType<typeof crearFiltroQuirofano> | null>(null);
  /** Se ve lo último del módulo y lo de ahora ya viene (AlInstante): comparar pediría otra lectura. */
  const llegando = useLlegando();
  const llegandoRef = useRef(llegando);
  /** Se regresó a esta pantalla tal como estaba («atrás»): se dice hasta saber que está al día. */
  const estuvo = useRef(false);
  const pidio = useRef(false);
  const alDiaTrasVolver = useRef<(() => void) | null>(null);
  const filtra = enQuirofano !== undefined;
  const alDiaRef = useRef<Omit<PantallaAlDia, "filtro"> | null>(null);
  // Una lectura incompleta (o sin huella) no dice por cuál de los dos caminos: sigue el que iba.
  const [porCambios, setPorCambios] = useState(() => esCursor(huella));
  if (huella !== null && huella !== HUELLA_INCOMPLETA && esCursor(huella) !== porCambios)
    setPorCambios(!porCambios);

  // Va antes que la suscripción, que ya lo necesita. Al llegar lo de esta visita, lo que cambió
  // mientras venía se compara una vez, como al entrar.
  useEffect(() => {
    if (llegandoRef.current === llegando) return;
    llegandoRef.current = llegando;
    if (!llegando) alDiaRef.current?.revisar();
  }, [llegando]);

  useEffect(() => {
    enVivoALaVista += 1;
    return () => void (enVivoALaVista -= 1);
  }, []);

  // Canal y huella → una lectura fresca cuando haga falta y sea buen momento.
  useEffect(() => {
    const olvidos = new Set<ReturnType<typeof setTimeout>>();
    const resaltar = (estancia: string) => {
      setDeOtros((m) => new Map(m).set(estancia, (m.get(estancia) ?? 0) + 1));
      const t = setTimeout(() => {
        olvidos.delete(t);
        setDeOtros((m) => {
          if (!m.has(estancia)) return m;
          const n = new Map(m);
          n.delete(estancia);
          return n;
        });
      }, RECIENTE_MS);
      olvidos.add(t);
    };
    const releerPagina = () => {
      pidio.current = true;
      iniciar(() => {
        if (releer(router)) vieneRefrescoAjeno();
      });
    };
    const seguro = modo === "directo" ? () => true : momentoSeguroEnVivo;
    const visible = () => document.visibilityState === "visible";
    const filtrar = (pasar: (estancia: string | null, propio: boolean) => void) =>
      crearFiltroQuirofano({
        visible,
        enPantalla: () => idsRef.current?.() ?? null,
        preguntar: (e) =>
          leerAparte("pacientesEnQuirofano", { estancias: e }).catch(fallaDeAccionCallada),
        pasar,
      });
    /** Se regresó a esta pantalla tal como estaba: se dice hasta que `comparar` lo resuelva. */
    const empezarTrasVolver = () => {
      if (estuvo.current && !llegandoRef.current) {
        const terminar = empezarActualizacion();
        const tope = setTimeout(terminar, TOPE_AL_VOLVER_MS);
        alDiaTrasVolver.current = () => {
          clearTimeout(tope);
          terminar();
        };
      }
      estuvo.current = true;
    };
    const terminarTrasVolver = () => {
      alDiaTrasVolver.current?.();
      alDiaTrasVolver.current = null;
    };
    // Comparado y sin cambios: ya está al día. Si cambió, termina al llegar la lectura (abajo).
    const compararTrasVolver = (vivo: boolean) => {
      if (!vivo || !alDiaTrasVolver.current) return;
      void alDiaRef.current?.comparar().then((r) => {
        if (r !== "cambio") terminarTrasVolver();
      });
    };
    const soltar = () => {
      terminarTrasVolver();
      filtroRef.current = null;
      alDiaRef.current = null;
      olvidos.forEach(clearTimeout);
    };

    if (porCambios) {
      const suya = mirarPantalla({
        pantalla: filtra ? "quirofano" : pantalla,
        pintada: () => huellaRef.current,
        seguro: () => !llegandoRef.current && seguro(),
        guardando,
        yo,
        releer: releerPagina,
        releerSolo: (estancias, hasta) =>
          lectorRef.current?.(estancias, hasta)?.then((listo) => {
            if (listo) terminarTrasVolver();
            return listo;
          }) ?? null,
        cambiaron: (lote, hasta) =>
          setVersiones((v) => ({
            versiones: subirVersiones(v.versiones, lote),
            // Dos cambios pueden pintarse juntos: cuenta lo de los dos.
            leidoCon: juntarHasta(v.leidoCon, hasta),
          })),
        filtro: filtra ? filtrar : undefined,
        mirar: mirarCambios,
      });
      alDiaRef.current = suya;
      filtroRef.current = suya.filtro;
      empezarTrasVolver();
      const algo = interesaA("todas");
      const dejarDeOir = oirCambios(
        ({ cambios, por }) => {
          if (cambios === "todo" || cambios.some(algo)) setAvisos((n) => n + 1);
          if (cambios === "todo" || (por !== null && por === yo)) return;
          for (const e of new Set(cambios.map(estanciaDe))) if (e) resaltar(e);
        },
        (v) => {
          setVivo(v);
          compararTrasVolver(v);
        },
      );
      return () => {
        dejarDeOir();
        suya.cancelar();
        soltar();
      };
    }

    const toques = vigilarToques();
    const alDia = crearPuestaAlDia({
      visible: () => visible() && !llegandoRef.current,
      seguro,
      pintada: () => huellaRef.current,
      leerHuella: async () => {
        const h = await leerAparte("versionDelPiso").catch(sinConexionCallada);
        // El servidor contestó sin huella: no se pudo leer, o la sesión se bloqueó.
        if (h === null) pedirRevisarSesion();
        return h;
      },
      aplicar: (lote) => {
        releerPagina();
        setVersiones((v) => ({ versiones: subirVersiones(v.versiones, lote), leidoCon: null }));
      },
      // Lo propio ya está leído, salvo lo que la ficha lee aparte y aún no lo traiga.
      sinCambios: (lote) => {
        const leidoCon = huellaRef.current;
        setVersiones((v) => ({ versiones: subirVersiones(v.versiones, lote), leidoCon }));
      },
      guardando,
      pudoSerAqui: toques.recientes,
      graciaMs: GRACIA_MS,
    });
    alDiaRef.current = alDia;
    // Se compara en cuanto hay canal (la suscripción de aquí abajo).
    empezarTrasVolver();
    const filtro = filtra ? filtrar(alDia.aviso) : null;
    filtroRef.current = filtro;
    const quitar = suscribirEnVivo(
      {
        alAviso: (a) => {
          const { estancia, por } = a;
          const propio = por !== null && por === yoRef.current;
          setAvisos((n) => n + 1);
          (filtro ?? alDia).aviso(estancia, propio);
          if (estancia && !propio) resaltar(estancia);
        },
        alEstado: (v) => {
          setVivo(v);
          alDia.estado(v);
          compararTrasVolver(v);
        },
      },
      transporteDeSiempre,
    );
    // Momentos en que puede volverse seguro (o visible): si ya se intentó y espera, se intenta en
    // el acto, sin esperar el reintento. Mientras la ráfaga junta avisos, no se adelanta (un foco
    // que se suelta no debe pedir datos dos veces). Al cerrar una hoja, el <dialog> tarda un
    // cuadro en soltar `open`.
    const yaMismo = () => setTimeout(alDia.yaMismo, 0);
    // Al volver a la pestaña, además, se compara la huella: un teléfono puede dormir el websocket
    // sin que el canal se entere.
    const alVolver = () => {
      if (!visible()) return;
      yaMismo();
      alDia.revisar();
    };
    const dejarDeOir = alSoltarOcupacion(yaMismo);
    document.addEventListener("visibilitychange", alVolver);
    document.addEventListener("close", yaMismo, true);
    document.addEventListener("focusout", yaMismo, true);
    return () => {
      soltar();
      quitar();
      toques.quitar();
      filtro?.cancelar();
      alDia.cancelar();
      dejarDeOir();
      document.removeEventListener("visibilitychange", alVolver);
      document.removeEventListener("close", yaMismo, true);
      document.removeEventListener("focusout", yaMismo, true);
    };
  }, [router, modo, filtra, porCambios, pantalla, yo]);

  // El pintado nuevo trae su huella. Va ANTES que el aviso de «aterrizó» (mismo commit): la
  // comparación que esperaba al refresco ya ve la huella nueva.
  useEffect(() => {
    huellaRef.current = huella;
    alDiaRef.current?.pintadaNueva();
  }, [huella]);
  useEffect(() => {
    if (!enQuirofano) return;
    return seguirIds(enQuirofano, (ids) => {
      idsRef.current = ids;
      filtroRef.current?.pintado();
    });
  }, [enQuirofano]);
  useEffect(() => {
    if (refrescando) return;
    alDiaRef.current?.refrescoTermino();
    if (!pidio.current) return;
    pidio.current = false;
    alDiaTrasVolver.current?.();
    alDiaTrasVolver.current = null;
  }, [refrescando]);

  // «Sin conexión en vivo», con gracia.
  useEffect(() => {
    if (vivo) {
      const t = setTimeout(() => setSinConexion(false), 0);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setSinConexion(true), GRACIA_MS);
    return () => clearTimeout(t);
  }, [vivo]);

  const comparar = useCallback(
    async (): Promise<Comparacion> => (await alDiaRef.current?.comparar()) ?? "no-se-pudo",
    [],
  );

  const porPaciente = useCallback((leer: LectorPorPaciente) => {
    lectorRef.current = leer;
    return () => {
      if (lectorRef.current === leer) lectorRef.current = null;
    };
  }, []);

  const cursor = porCambios && esCursor(huella) ? huella : null;
  return {
    sinConexion,
    deOtros,
    avisos,
    versiones,
    leidoCon,
    porCambios,
    cursor,
    conPendientes: !filtra,
    yo,
    comparar,
    porPaciente,
  };
}
