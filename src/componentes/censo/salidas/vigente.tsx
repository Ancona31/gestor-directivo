"use client";

/**
 * Lo que el paciente tiene ahora, según la última lectura de la pantalla. Con «atrás» el embudo se enseña con lo de antes y se
 * relee en su lugar (AlVolver.tsx): si algo cambió, EmbudoPasos lo dice y no guarda sobre lo que nadie vio.
 */
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, useTransition } from "react";
import type { ReactNode } from "react";
import {
  empezarActualizacion,
  esperarLoDeAhora,
  useActualizando,
} from "@/app/(personal)/_piso/actualizando";
import { Aviso } from "@/componentes/ui";
import {
  ETIQUETA_PENDIENTE,
  ETIQUETA_RESULTADO_VALORACION,
  ETIQUETA_VALOR_ACTUALIZACION,
  escribirDatoDeCama,
  firmaDe,
  loQueYaNoEsIgual,
  vigenteValido,
  type DatoVigente,
  type DecisionVista,
  type EnvioAnterior,
  type LoVistoDelEmbudo,
  type Vigente,
} from "@/lib/dominio/censo";
import { congelar } from "@/lib/dominio/guardado";
import { tituloDeError } from "@/lib/navegacion/acciones";
import { FallaDeLectura, leerApi } from "@/lib/navegacion/leer-api";
import { releer } from "@/lib/navegacion/direccion-de-la-pantalla";

/** Lo que se revisa justo antes de guardar, si el embudo no dice otra cosa. */
const TODO_LO_QUE_CUENTA: readonly DatoVigente[] = ["cama", "estado", "pendientes"];

interface DelPaciente {
  estanciaId: string;
  /** El pendiente de la valoración que se contesta. */
  valoracion: string | null;
  /** En «Completar protocolo»: se lee también lo que ahí se captura. */
  protocolo?: boolean;
  ahora: Vigente;
}
const Contexto = createContext<DelPaciente | null>(null);

export function ProveedorVigente({
  de,
  children,
}: {
  de: DelPaciente | null;
  children: ReactNode;
}) {
  return <Contexto value={de}>{children}</Contexto>;
}

/** Como lo titula la tarjeta de choque. */
const YA_CAMBIO: Record<DatoVigente, string> = {
  cama: "Ya lo cambiaron de cama",
  estado: "Ya cambió su estado",
  grave: "Ya cambiaron si está grave",
  cirugia: "Ya contestaron si requiere cirugía",
  material: "Ya contestaron si requiere material",
  pendientes: "Cambiaron sus pendientes",
  hoy: "Ya lo actualizaron",
  valoracion: "Ya contestaron esta valoración",
  vpo: "Ya contestaron la VPO",
  vpa: "Ya contestaron la VPA",
  labs: "Cambiaron sus laboratorios",
  estudios: "Cambiaron sus estudios",
  decisiones: "Ya se decidió",
};
/** Tras un envío sin respuesta, lo que cambió puede ser lo de quien toca: no se dice que fue otra persona. */
const QUIZA_LO_TUYO: Partial<Record<DatoVigente, string>> = {
  cama: "Su cama cambió",
  grave: "Cambió si está grave",
  hoy: "Ya está actualizado",
  valoracion: "Esta valoración ya tiene respuesta",
  decisiones: "Ya está decidido",
  vpo: "La VPO ya tiene respuesta",
  vpa: "La VPA ya tiene respuesta",
};
const RESPUESTA: Record<string, string> = {
  no_apto: "No apta",
  sin_pendientes: "Por su parte se puede operar",
  pidio_y_vuelve: "Pidió algo y vuelve a valorar",
  pidio_y_no_vuelve: "Pidió algo más y ya no vuelve",
};

const LABORATORIO = { hb: "Hb", tp: "TP", plaquetas: "Plaquetas", glucosa: "Glucosa", tsh: "TSH" };

function decirLabs(l: Vigente["labs"]): string {
  const valores = (Object.keys(LABORATORIO) as (keyof typeof LABORATORIO)[]).flatMap((k) => {
    const x = l?.valores[k];
    return x ? [`${LABORATORIO[k]} ${x.valor.toLocaleString("es-MX")}`] : [];
  });
  const pedido = l?.pedido && { por_pedir: "falta pedirlos", pedidos: "ya se pidieron" }[l.pedido];
  return [...valores, pedido].filter(Boolean).join(" · ") || "sin resultados";
}

const DECISION: Record<NonNullable<DecisionVista["decision"]>, string> = {
  se_va_sin_operarse: "Se va sin operarse",
  otra_opinion: "Otra opinión",
  se_opera_con_riesgo: "Se opera aceptando el riesgo",
  otra_forma: "Se pide de otra forma",
  revalorar_asi: "Se pide la revaloración así",
  jefe: "Lo decide el jefe",
};

function decirAhora(d: DatoVigente, v: Vigente): string {
  if (d === "hoy") {
    const hoy = [v.hoy?.valor && ETIQUETA_VALOR_ACTUALIZACION[v.hoy.valor], v.hoy?.texto];
    return `Ahora: ${hoy.filter(Boolean).join(" · ") || "sin actualizar"}`;
  }
  if (d === "valoracion") {
    const x = v.valoracion;
    return x
      ? `Ahora: ${[x.quien, RESPUESTA[x.respuesta], x.motivo].filter(Boolean).join(" · ")}`
      : "Ahora: sin respuesta";
  }
  if (d === "vpo" || d === "vpa") {
    const x = v[d];
    return `Ahora: ${x ? [ETIQUETA_RESULTADO_VALORACION[x.resultado], x.nota].filter(Boolean).join(" · ") : "sin resultado"}`;
  }
  if (d === "labs") return `Ahora: ${decirLabs(v.labs)}`;
  if (d === "estudios") {
    const faltan = (v.estudios ?? []).map(
      (x) => `${ETIQUETA_PENDIENTE[x.tipo]}${x.pedido ? " (ya se pidió)" : ""}`,
    );
    return `Ahora: ${faltan.length ? `faltan ${faltan.join(", ")}` : "ninguno pendiente"}`;
  }
  if (d === "decisiones") {
    const x = v.decisiones?.findLast((y) => y.decision);
    return x?.decision
      ? `Ahora: ${x.tipo.toUpperCase()} · ${DECISION[x.decision]}`
      : "Ahora: sin decidir";
  }
  if (d !== "pendientes") return `Ahora: ${escribirDatoDeCama(d, v[d])}`;
  const n = v.pendientes.length;
  return n === 0 ? "Ahora: ninguno abierto" : `Ahora: ${n} ${n === 1 ? "abierto" : "abiertos"}`;
}

/** Lo que cambió desde que se abrió, con lo que hay ahora. */
export function loQueCambio(
  alAbrir: Vigente | null,
  ahora: Vigente | null,
  datos: readonly DatoVigente[],
  quizaLoTuyo = false,
): { dato: DatoVigente; titulo: string; ahora: string }[] {
  if (!alAbrir || !ahora) return [];
  // Un borrador de la versión anterior no dice si se había contestado cirugía o material: de eso no se avisa.
  const conocidos = datos.filter((d) => alAbrir[d] !== undefined);
  return loQueYaNoEsIgual(alAbrir, ahora, conocidos).map((d) => ({
    dato: d,
    titulo: (quizaLoTuyo && QUIZA_LO_TUYO[d]) || YA_CAMBIO[d],
    ahora: decirAhora(d, ahora),
  }));
}

/** Un cambio cuenta como visto si la pantalla ya lo enseñó este rato. */
export const PARA_VERLO_MS = 1_000;
const TOPE_LECTURA_MS = 8_000;

export const SIN_LEER =
  "No se pudo leer cómo está ahora el paciente. No se guardó nada: revisa la conexión e intenta de nuevo.";
export const CAMBIO_AL_ELEGIR =
  "Algo del paciente cambió mientras elegías. No se guardó nada: revísalo y vuelve a tocar.";

export const SIN_SABER =
  "No se sabe si algo del paciente cambió desde que empezaste. No se guardó nada: revísalo y vuelve a tocar.";

export const QUIZA_SE_GUARDO =
  "No llegó la respuesta de lo que tocaste antes, y pudo guardarse. Revisa cómo está ahora; si falta algo, vuelve a tocar.";
export const SE_GUARDO_Y_CAMBIO =
  "Lo que tocaste antes sí se guardó, y después algo cambió. Revísalo; si falta algo, vuelve a tocar.";

/** Lo que enseña la pantalla, y su firma. */
interface Lectura {
  vigente: Vigente | null;
  /** Lo que además enseña este embudo (`LoQueAdemasSeVe`), en JSON. */
  ademas?: string;
  firma: string;
}

/** Lo que un embudo enseña y no está en `Vigente`: se compara, se avisa y va en el borrador igual que lo demás. */
export interface LoQueAdemasSeVe {
  /** En JSON. */
  ahora: string;
  /** Qué cambió desde `antes`. */
  cambios: (antes: string) => { dato: string; titulo: string; ahora: string }[];
}

/** Qué versión se vio, para no guardar sobre una que no. Sin React. */
export function memoriaDeLoVisto(primera: Lectura) {
  let pantalla = primera;
  /** null: no se sabe (un borrador de antes). */
  let vista: Lectura | null = primera;
  /** No se guardó y se dijo por qué, pero ese aviso todavía no se ha visto: los toques de mientras no cuentan. */
  let porVer = false;
  return {
    llego: (l: Lectura) => void (pantalla = l),
    seVio() {
      vista = pantalla;
      porVer = false;
    },
    loVisto: () => vista?.vigente ?? null,
    ademasVisto: () => vista?.ademas ?? null,
    enPantalla: () => pantalla.vigente,
    retomar: (l: Lectura | null) => void (vista = l),
    avisar: () => void (porVer = true),
    porVer: () => porVer,
    /** ¿Hay algo que no se ha visto? `leida`: la firma de lo que la base dice en este momento. */
    sinVer(leida: string = pantalla.firma): "cambio" | "no_se_sabe" | null {
      if (!vista) return "no_se_sabe";
      return pantalla.firma === leida && leida === vista.firma ? null : "cambio";
    },
  };
}

/** Corre `hacer` cuando `nodo` lleva `PARA_VERLO_MS` seguido a la vista: pintado, dentro de la pantalla y sin cambiar de app. */
function cuandoSeVea(nodo: HTMLElement, hacer: () => void): () => void {
  let dentro = false;
  let reloj: number | undefined;
  const contar = () => {
    window.clearTimeout(reloj);
    if (dentro && document.visibilityState === "visible")
      reloj = window.setTimeout(hacer, PARA_VERLO_MS);
  };
  const ojo = new IntersectionObserver(
    (entradas) => {
      const { intersectionRect: v, boundingClientRect: e } = entradas[entradas.length - 1];
      const alto = nodo.closest("[data-paso]")?.clientHeight ?? window.innerHeight;
      // Uno más alto que la pantalla cuenta cuando la llena.
      const ahora = v.width >= e.width * 0.95 && v.height >= Math.min(e.height, alto) * 0.95;
      if (ahora === dentro) return;
      dentro = ahora;
      contar();
    },
    { threshold: Array.from({ length: 21 }, (_, i) => i / 20) },
  );
  ojo.observe(nodo);
  document.addEventListener("visibilitychange", contar);
  return () => {
    window.clearTimeout(reloj);
    ojo.disconnect();
    document.removeEventListener("visibilitychange", contar);
  };
}

/** Si no se ve entero, su principio queda arriba. */
function traerALaVista(nodo: HTMLElement) {
  const caja = nodo.closest("[data-paso]")?.getBoundingClientRect();
  const { top, bottom } = nodo.getBoundingClientRect();
  if (caja && (top < caja.top || bottom > caja.bottom)) nodo.scrollIntoView({ block: "start" });
}

/** Lo que cambió y, si con eso no se guardó, por qué: juntos y arriba, para que se vean. */
export function AvisosDeLoVigente({
  cambios,
  noSeGuardo,
  alPintar,
  visto,
}: {
  cambios: readonly { dato: string; titulo: string; ahora: string }[];
  noSeGuardo: { codigo: string; texto: string } | null;
  /** Estos dos, de `avisos` de `useVigente`. */
  alPintar: (nodo: HTMLElement | null) => void;
  visto: boolean;
}) {
  if (!cambios.length && !noSeGuardo) return null;
  return (
    <div
      ref={alPintar}
      data-avisos={visto ? "vistos" : "por-ver"}
      className="mb-3 flex scroll-mt-4 flex-col gap-3"
    >
      {cambios.map((x) => (
        <div key={x.dato} data-cambio={x.dato}>
          <Aviso tono="atencion" titulo={x.titulo} anunciar="cortes">
            {x.ahora}
          </Aviso>
        </div>
      ))}
      {noSeGuardo ? (
        <Aviso
          key={noSeGuardo.texto}
          tono="atencion"
          titulo={tituloDeError(noSeGuardo.codigo)}
          anunciar="urgente"
        >
          {noSeGuardo.texto}
        </Aviso>
      ) : null}
    </div>
  );
}

/** Lo que la base dice en este momento; `v` null si ya no está en el censo. Lanza si no se pudo leer. `clave`: de un envío sin respuesta. */
export async function leerAhora(
  { estanciaId, valoracion, protocolo }: Omit<DelPaciente, "ahora">,
  clave?: string,
): Promise<{ v: Vigente | null; envio: EnvioAnterior }> {
  const consulta = new URLSearchParams({ estancia: estanciaId });
  if (valoracion) consulta.set("valoracion", valoracion);
  if (protocolo) consulta.set("protocolo", "1");
  if (clave) consulta.set("clave", clave);
  const r = await leerApi(`/api/censo/vigente?${consulta}`, AbortSignal.timeout(TOPE_LECTURA_MS));
  const { valor, envio } = (await r.json()) as { valor: unknown; envio?: EnvioAnterior };
  const v = vigenteValido(valor);
  if (valor !== null && !v) throw new Error("La lectura llegó incompleta");
  return { v, envio: envio ?? null };
}

/**
 * `contestando`: ya hay algo elegido, o se está guardando. `visto`: el dato que la base compara al guardar; se pone al día solo
 * cuando el cambio ya se vio, y si no, la base avisa y se elige en la tarjeta. `revisa`: lo que la base no compara; se lee otra
 * vez justo antes de guardar, y si no es lo que se vio, se enseña y no se guarda. `clave`: la del envío, si con ella se sabe si
 * uno sin respuesta sí se guardó. `alVerlo`: el aviso ya se vio, con esto.
 */
export function useVigente({
  contestando,
  revisa,
  visto,
  clave,
  alVerlo,
  ademas,
}: {
  contestando: boolean;
  clave?: () => string;
  alVerlo?: (v: Vigente) => void;
  revisa?: readonly DatoVigente[];
  visto?: { valor: object; ahora: object; alDia: () => void };
  ademas?: LoQueAdemasSeVe;
}) {
  const router = useRouter();
  const de = useContext(Contexto);
  const ahora = de?.ahora ?? null;
  const revisados = revisa ?? (visto ? [] : TODO_LO_QUE_CUENTA);
  const datos = [
    ...new Set<DatoVigente>([
      "cama",
      ...revisados,
      ...((visto ? Object.keys(visto.valor) : []) as DatoVigente[]),
    ]),
  ];
  const ademasAhora = ademas?.ahora;
  const lectura = (v: Vigente | null, tambien = ademasAhora): Lectura => ({
    vigente: v,
    ademas: tambien,
    firma: JSON.stringify(v && revisados.map((d) => firmaDe(v, d))) + (tambien ?? ""),
  });
  const { firma } = lectura(ahora);
  const [alAbrir, setAlAbrir] = useState(ahora);
  const [ademasAlAbrir, setAdemasAlAbrir] = useState(ademasAhora);
  const [memoria] = useState(() => memoriaDeLoVisto(lectura(ahora)));
  /** Cuántas veces no se guardó por eso, y si ese aviso sigue sin verse. */
  const [avisado, setAvisado] = useState({ veces: 0, porVer: false });
  const [avisos, ponerAvisos] = useState<HTMLElement | null>(null);
  /** Un envío quedó sin respuesta. «antes»: se retomó, y ya no se tiene su clave. */
  const [sinRespuesta, setSinRespuesta] = useState<false | "aqui" | "antes">(false);
  /** Cómo estaba el paciente con lo propio ya guardado: eso no se dice como cambio. */
  const [conLoMio, setConLoMio] = useState<Vigente | null>(null);
  const montado = useRef(false);
  const alVer = useRef(alVerlo);
  const alDia = useRef(visto?.alDia);
  useEffect(() => {
    memoria.llego({ vigente: ahora, ademas: ademasAhora, firma });
  }, [memoria, ahora, ademasAhora, firma]);
  useEffect(() => {
    alDia.current = visto?.alDia;
    alVer.current = alVerlo;
  });
  useEffect(() => {
    montado.current = true;
    return () => void (montado.current = false);
  }, []);

  const atrasado = !!visto && JSON.stringify(visto.valor) !== JSON.stringify(visto.ahora);
  const deAhora = visto ? JSON.stringify(visto.ahora) : "";
  useEffect(() => {
    if (contestando || avisado.porVer) return;
    const t = window.setTimeout(() => {
      memoria.seVio();
      if (atrasado) alDia.current?.();
    }, PARA_VERLO_MS);
    return () => window.clearTimeout(t);
  }, [memoria, contestando, avisado.porVer, firma, atrasado, deAhora]);
  // Tras un aviso, el siguiente toque cuenta cuando ese aviso ya se vio con lo de ahora; si lo que dice cambia, o viene en camino,
  // el tiempo empieza de nuevo.
  const actualizando = useActualizando();
  useEffect(() => {
    if (!avisado.porVer) return;
    const seVio = () => {
      memoria.seVio();
      const v = memoria.loVisto();
      if (v) alVer.current?.(v);
      setAvisado((x) => ({ ...x, porVer: false }));
    };
    if (avisos) traerALaVista(avisos);
    if (actualizando) {
      const tope = window.setTimeout(seVio, TOPE_LECTURA_MS);
      return () => window.clearTimeout(tope);
    }
    if (avisos) return cuandoSeVea(avisos, seVio);
    // Lo dice quien lo pidió, fuera de estos avisos.
    const t = window.setTimeout(seVio, PARA_VERLO_MS);
    return () => window.clearTimeout(t);
  }, [memoria, avisado, avisos, firma, deAhora, actualizando]);

  // Poner la pantalla al día; el siguiente guardado espera a que llegue.
  const [releyendo, iniciar] = useTransition();
  const terminar = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!releyendo) return;
    return () => terminar.current?.();
  }, [releyendo]);
  useEffect(() => () => terminar.current?.(), []);
  const ponerAlDia = () => {
    terminar.current?.();
    terminar.current = empezarActualizacion();
    iniciar(() => void releer(router));
  };

  /** No se guardó por algo que la persona no ha visto: se pone al día y se espera a que lo vea. */
  const avisar = () => {
    memoria.avisar();
    setAvisado((x) => ({ veces: x.veces + 1, porVer: true }));
    ponerAlDia();
  };

  return {
    cambios: [
      ...(ademas && ademasAlAbrir ? ademas.cambios(ademasAlAbrir) : []),
      ...loQueCambio(alAbrir, ahora, datos, !!sinRespuesta).filter(
        (x) => !conLoMio || !ahora || firmaDe(conLoMio, x.dato) !== firmaDe(ahora, x.dato),
      ),
    ],
    /** Si quedó un envío sin respuesta; va en el borrador. */
    sinRespuesta: !!sinRespuesta,
    /** Con cada respuesta (o su falta) del servidor. */
    respondio: (si: boolean) => setSinRespuesta(si ? false : "aqui"),
    /** Para `AvisosDeLoVigente`. */
    avisos: { alPintar: ponerAvisos, visto: !avisado.porVer },
    /** Ya se avisó y ese aviso aún no se ve: este toque no cuenta. */
    porVer: memoria.porVer,
    /** Va en el borrador: con qué a la vista se contestó. */
    loVisto: memoria.loVisto,
    ademasVisto: memoria.ademasVisto,
    /** Al retomar un borrador. `comparado`: trae lo que la base compara al guardar. */
    retomar: (
      guardado: unknown,
      comparado: boolean,
      quedoSinRespuesta = false,
      ademasGuardado?: string | null,
    ) => {
      if (quedoSinRespuesta) setSinRespuesta("antes");
      if (!ahora) return;
      const v = vigenteValido(guardado);
      if (v) setAlAbrir(v);
      if (ademasGuardado) setAdemasAlAbrir(ademasGuardado);
      // Un borrador sin eso no dice con qué a la vista se contestó: se avisa antes de guardar.
      const seSabe = !ademas || !!ademasGuardado;
      if (v || !comparado || revisados.length)
        memoria.retomar(v && seSabe ? lectura(v, ademasGuardado ?? undefined) : null);
    },
    /** null: se puede guardar. Si no, por qué no. */
    revisar: async (
      sinMirar: readonly DatoVigente[] = [],
      /** Lo que cambió puede ser lo propio, de un envío sin respuesta: lo distingue quien guarda. */
      loRevisaQuienGuarda = false,
    ): Promise<string | null> => {
      if (!(await esperarLoDeAhora(TOPE_LECTURA_MS))) return SIN_LEER;
      // La lectura trajo otra pantalla (ya egresó, ya se contestó): eso es lo que se ve.
      if (!montado.current) return CAMBIO_AL_ELEGIR;
      if (loRevisaQuienGuarda && memoria.loVisto()) return null;
      let leida: string | undefined;
      let envio: EnvioAnterior = null;
      const mia = sinRespuesta === "aqui" ? clave?.() : undefined;
      let enLaBase: Vigente | null = null;
      if (de && revisados.length) {
        try {
          ({ v: enLaBase, envio } = await leerAhora(de, mia));
        } catch (e) {
          // La sesión terminó, o el equipo ya es de otra persona: eso es lo que se dice.
          return e instanceof FallaDeLectura && e.sesionVencida ? e.message : SIN_LEER;
        }
        // Ya no está en el censo: la base dice qué pasó.
        if (!enLaBase) return null;
        // Lo que la base sí mira con lo contestado no se adelanta aquí.
        const enPantalla = memoria.enPantalla();
        const suelto = enPantalla && sinMirar.map((d) => [d, enPantalla[d]] as const);
        leida = lectura({ ...enLaBase, ...(suelto && Object.fromEntries(suelto)) }).firma;
      }
      const sinVer = memoria.sinVer(leida);
      if (!sinVer) return null;
      // Es lo propio: la base reconoce el envío repetido y dice si ahora se manda otra cosa.
      if (envio === "vigente") {
        setConLoMio(enLaBase);
        return null;
      }
      // Con su clave se sabe que no llegó: el cambio es de otra persona.
      if (mia && !envio) setSinRespuesta(false);
      avisar();
      if (envio) return SE_GUARDO_Y_CAMBIO;
      if (sinRespuesta && !mia) return QUIZA_SE_GUARDO;
      return sinVer === "no_se_sabe" ? SIN_SABER : CAMBIO_AL_ELEGIR;
    },
    /** Tras `revisar`, lo que se vio de lo que revisa: va con el guardado. null: no se sabe. */
    loQueSeVio: (): LoVistoDelEmbudo | null => {
      const v = memoria.loVisto();
      return v && congelar(Object.fromEntries(revisados.map((d) => [d, v[d]])));
    },
    /** No se guardó porque cambió algo de lo que se veía: se enseña lo de ahora y con eso se vuelve a tocar. */
    cambioAlGuardar: (): string => {
      avisar();
      return CAMBIO_AL_ELEGIR;
    },
    /** La base dijo que no por cómo está ahora. */
    seRechazo: avisar,
  };
}
