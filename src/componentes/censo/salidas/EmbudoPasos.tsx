"use client";

/**
 * Embudo de salida sobre EmbudoGuiado, a partir de pasos declarados (flujo-salidas.ts): una
 * pregunta por pantalla, avance al tocar (170 ms, como iOS), "Otra…" abre un campo, "Después"
 * deja pendiente, una opción `inmediata` guarda en ese toque, y al final el resumen donde cada
 * renglón se corrige. Con `unaPregunta`, contestar la última guarda sin resumen (embudos de un
 * toque: alta demorada, actualizar hoy, grave, cama). Con `sinRevision`, los embudos cortos que
 * se deshacen (salir de la unidad, egreso de un listo para alta) también guardan al contestar la
 * última pregunta, sin «Revisa y confirma» (entrevista del 2-dic, punto 7): «Deshacer» va en la
 * barra «Sigue».
 */
import { usePathname } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useCuidarDia } from "@/componentes/RelojDelHospital";
import {
  Aviso,
  BotonPie,
  CampoEmbudo,
  CasillaEmbudo,
  EmbudoGuiado,
  FilaResumen,
  GrupoOpcionesEmbudo,
  GrupoResumen,
  OpcionEmbudo,
  avanzarFlujo,
  desmarcarPasos,
  editarDesdeResumen,
  irAPasoFlujo,
  anotarReanudar,
  estadoFlujoValido,
  guardarBorrador,
  leerBorradores,
  quitarBorrador,
  tomarReanudar,
  marcarPaso,
  posicionEnFlujo,
  retrocederFlujo,
  type DefinicionFlujo,
  type EstadoFlujo,
  type NombreIcono,
} from "@/componentes/ui";
import {
  DESPUES,
  OTRA,
  RESUMEN,
  dependenciasDe,
  faltaContestar,
  textoRespuesta,
  type OpcionPaso,
  type PasoSalida,
  type Respuestas,
} from "./flujo-salidas";
import { tituloDeError, TEXTO_SIN_RESPUESTA } from "@/lib/navegacion/acciones";
import type { LoVistoDelEmbudo } from "@/lib/dominio/censo";
import { TarjetaDeChoque, type PreguntaDeChoque } from "@/componentes/censo/TarjetaDeChoque";
import { flujoInicial, hayContestado, seguirLoVigente } from "./seguir-lo-vigente";
import {
  AvisosDeLoVigente,
  CAMBIO_AL_ELEGIR,
  PARA_VERLO_MS,
  useVigente,
  type LoQueAdemasSeVe,
} from "./vigente";
import type { DatoVigente, Vigente } from "@/lib/dominio/censo";

/** Otra persona cambió antes lo mismo (1419): qué se pregunta y qué hace cada botón. */
export interface ChoqueDelEmbudo extends Omit<PreguntaDeChoque, "elegir"> {
  elegir: {
    titulo: string;
    alAbrir?: string;
    textoDejar: string;
    textoPoner: string;
    poner: () => Promise<ResultadoGuardado>;
    /** Si «Dejar…» también guarda algo (la salida, con la cama que ya tiene). Sin ella, sale del embudo sin guardar. */
    dejar?: () => Promise<ResultadoGuardado>;
  } | null;
}

export type ResultadoGuardado =
  | { ok: true }
  | {
      ok: false;
      codigo: string;
      error: string;
      choque?: ChoqueDelEmbudo;
      /** Otra persona cambió algo de lo que enseña el embudo: se dice igual que al revisar antes de guardar. */
      cambio?: boolean;
      /** El paciente ya egresó, y el error dice quién y cuándo: releer se llevaría la pantalla con ese aviso. */
      yaSalio?: boolean;
    };

/** Lo que necesita una pantalla propia (`aparte`) para contestar, regresar y guardar con este mismo motor. */
export interface ControlDelPaso {
  /** El paso a la vista, o `RESUMEN`. */
  paso: string;
  lista: readonly PasoSalida[];
  a: Respuestas;
  /** false mientras se contesta en la tarjeta del embudo, o al salir. */
  abierto: boolean;
  ocupado: boolean;
  enviando: boolean;
  /** Lo que cambió otra persona y el error de guardar. */
  avisos: ReactNode;
  /** Ya dicen que algo cambió mientras se contestaba. */
  hayCambios: boolean;
  elegir: (id: string, valor: string) => void;
  /** Cambia respuestas sin avanzar. */
  poner: (cambios: Respuestas) => void;
  continuar: () => void;
  editar: (id: string) => void;
  atras: () => void;
  cerrar: () => void;
  guardar: () => void;
}

/** La pantalla propia, como componente: recibe el control igual que recibiría sus botones. */
const Aparte = ({
  pintar,
  control,
}: {
  pintar: (c: ControlDelPaso) => ReactNode;
  control: ControlDelPaso;
}) => pintar(control);

/** De una acción del piso: «regla» si la base la rechazó por cómo está ahora el paciente. */
export const codigoDe = (r: object) =>
  "codigo" in r && r.codigo === "red" ? "red" : "regla" in r && r.regla ? "regla" : "dato";

export interface PropsEmbudoPasos {
  /** Nombre del diálogo ("Salida del operado"); puede depender de lo contestado (defunción). */
  titulo: (a: Respuestas) => string;
  resuelto: ReactNode;
  iconoResuelto?: NombreIcono;
  pasos: (a: Respuestas) => PasoSalida[];
  /** Respuestas precargadas: esos pasos no se preguntan (se corrigen desde el resumen). */
  inicial?: Respuestas;
  unaPregunta?: boolean;
  /**
   * Con estas respuestas, contestar la última pregunta guarda sin «Revisa y confirma» (embudo
   * corto que se deshace). Si devuelve false (p. ej. otro tipo de egreso), queda el resumen.
   */
  sinRevision?: (a: Respuestas) => boolean;
  textoConfirmar?: (a: Respuestas) => string;
  /** Defunción: tono sobrio (botón neutro). */
  sobrio?: (a: Respuestas) => boolean;
  /** Bloques del resumen, antes y después de la lista de respuestas. */
  arribaDelResumen?: (a: Respuestas) => ReactNode;
  abajoDelResumen?: (a: Respuestas) => ReactNode;
  /** Arriba de las opciones del primer paso (p. ej. la nota opcional de "Actualizar hoy"). */
  arribaDeOpciones?: ReactNode;
  /**
   * Debajo de las opciones del primer paso (p. ej. "¿No puede irse aún?" en el egreso). Lo que guarde desde ahí, con
   * `useGuardarAparte`.
   */
  debajoDelPrimero?: ReactNode;
  /** Pasos (o `RESUMEN`) que no van en la tarjeta del embudo: los pinta quien lo usa (la alerta de la cirugía programada, 1475). */
  aparte?: { pasos: readonly string[]; pintar: (c: ControlDelPaso) => ReactNode };
  /** `loVisto`: lo que enseña el embudo y la base compara al guardar (1459); null si no se sabe. */
  alGuardar: (
    a: Respuestas,
    inmediata: OpcionPaso | null,
    loVisto: LoVistoDelEmbudo | null,
  ) => Promise<ResultadoGuardado>;
  /** Cerrar sin guardar (✕, Escape, Atrás en el primer paso). */
  alSalir: () => void;
  /**
   * Borrador en sessionStorage (por persona): si la página se va a medias (bloqueo por
   * inactividad, recarga), al volver a la misma ruta el embudo reabre en el mismo paso.
   */
  borrador?: { espacio: string; id: string; titulo: string; detalle: string };
  /**
   * Lo que la persona vio al abrir (`useVisto`). Va en el borrador: las respuestas que se retoman se comparan con lo que
   * se veía al contestarlas, no con lo que haya al volver.
   */
  visto?: {
    valor: object;
    /** Lo mismo, como está ahora; con `alDia` pasa a ser lo visto. */
    ahora: object;
    alDia: () => void;
    retomar: (guardado: unknown) => void;
  };
  /** Lo que se revisa justo antes de guardar (vigente.tsx) y va con el guardado. Sin ella, todo si no hay `visto`. */
  revisa?: readonly DatoVigente[];
  /** De eso, lo que con estas respuestas la base sí mira al guardar, y dice mejor qué falta. */
  loMiraLaBase?: (a: Respuestas) => readonly DatoVigente[];
  /** Estos dos, de `useVigente`. */
  claveDelEnvio?: () => string;
  alVerElCambio?: (v: Vigente) => void;
  /** De qué es la pregunta, si después puede seguir otra igual. Lo contestado para una nunca pasa a la siguiente. */
  sobre?: PreguntaDe;
  /** Lo que además se enseña aquí: si cambia, se avisa y no se guarda hasta que se vea. */
  ademas?: LoQueAdemasSeVe;
}
interface PreguntaDe {
  id: string;
  texto: string;
}

type Guardar = (f: () => Promise<ResultadoGuardado>) => Promise<ResultadoGuardado>;
const GuardarAparte = createContext<Guardar>((f) => f());
/** Guardar desde `debajoDelPrimero`: mismo candado y misma tarjeta de choque; su error lo dice quien llama. */
export const useGuardarAparte = () => useContext(GuardarAparte);

/** ¿La tarjeta ya se alcanzó a ver? El toque que venía para «Guardar» no contesta en ella ni la cierra. */
export function useChoqueVisto(choque: ChoqueDelEmbudo | null): () => boolean {
  const visto = useRef<ChoqueDelEmbudo | null>(null);
  useEffect(() => {
    if (!choque) return;
    const t = window.setTimeout(() => void (visto.current = choque), PARA_VERLO_MS);
    return () => window.clearTimeout(t);
  }, [choque]);
  return () => visto.current === choque;
}

/** 2: el borrador lleva lo visto al abrir (1419). */
export const VERSION_BORRADOR_SALIDA = 2;
interface BorradorSalida {
  a: Respuestas;
  flujo: EstadoFlujo;
  visto?: object;
  /** Cómo estaba el paciente a la vista (vigente.tsx) y lo que venía precargado. */
  vigente?: object | null;
  precargado?: Respuestas;
  sinRespuesta?: boolean;
  sobre?: PreguntaDe;
  ademas?: string | null;
}

const OTRA_PREGUNTA = "la pregunta anterior";

const reducido = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function EmbudoPasos({
  titulo,
  resuelto,
  iconoResuelto = "persona",
  pasos,
  inicial = {},
  unaPregunta = false,
  sinRevision,
  textoConfirmar,
  sobrio,
  arribaDelResumen,
  abajoDelResumen,
  arribaDeOpciones,
  debajoDelPrimero,
  aparte,
  alGuardar,
  alSalir,
  borrador,
  visto,
  revisa,
  loMiraLaBase,
  claveDelEnvio,
  alVerElCambio,
  sobre,
  ademas,
}: PropsEmbudoPasos) {
  const ruta = usePathname();
  const [a, setA] = useState<Respuestas>(inicial);
  const lista = useMemo(() => pasos(a), [pasos, a]);
  const def = useMemo<DefinicionFlujo<Respuestas>>(
    () => ({
      pasos: (x) => [...pasos(x).map((p) => p.id), RESUMEN],
      dependencias: dependenciasDe(lista),
    }),
    [pasos, lista],
  );
  const [flujo, setFlujo] = useState<EstadoFlujo>(() =>
    flujoInicial(
      pasos(inicial).map((p) => p.id),
      inicial,
    ),
  );
  /** Lo precargado que ya se aplicó, y lo que se soltó para volver a preguntarlo (seguir-lo-vigente.ts). */
  const [precargado, setPrecargado] = useState(inicial);
  const [soltadas, setSoltadas] = useState<Respuestas>({});
  /** La pregunta que se contesta, y de cuál era lo que se contestó y ya no aplica. */
  const [sobreAhora, setSobreAhora] = useState(sobre);
  const [eraPara, setEraPara] = useState<string | null>(null);
  const [dir, setDir] = useState<1 | -1 | 0>(0);
  const [abierto, setAbierto] = useState(true);
  const [esperando, setEsperando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const enviandoRef = useRef(false);
  /** `aviso`: va arriba, con lo que cambió. */
  const [error, setError] = useState<{ codigo: string; texto: string; aviso?: boolean } | null>(
    null,
  );
  const [choque, setChoque] = useState<ChoqueDelEmbudo | null>(null);
  const yaSeVio = useChoqueVisto(choque);
  const temporizador = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (temporizador.current !== null) window.clearTimeout(temporizador.current);
    },
    [],
  );

  const hayAlgo = hayContestado(a, precargado, flujo);
  const vigente = useVigente({
    // Con lo último ya a la vista para guardar, aunque nada se haya tocado, un cambio no se da por visto solo.
    contestando:
      hayAlgo || esperando || enviando || choque !== null || (!!ademas && flujo.actual === RESUMEN),
    revisa,
    visto,
    clave: claveDelEnvio,
    alVerlo: alVerElCambio,
    ademas,
  });
  /** Mientras se guarda, y ya guardado, no se avisa de lo que cambió: puede ser lo propio. */
  const [avisosFijos, setAvisosFijos] = useState<typeof vigente.cambios | null>(null);
  const loVigente = vigente.loVisto;
  const { ademasVisto } = vigente;
  const { sinRespuesta } = vigente;

  // ── Borrador y reanudación tras una interrupción ──
  const terminado = useRef(false);
  useEffect(() => {
    if (!borrador) return;
    const id = tomarReanudar(ruta);
    if (id !== borrador.id) return;
    const b = leerBorradores<BorradorSalida>(borrador.espacio, VERSION_BORRADOR_SALIDA).find(
      (x) => x.id === borrador.id,
    );
    if (!b || !estadoFlujoValido(b.datos.flujo)) return;
    vigente.retomar(
      b.datos.vigente,
      !!visto && !!b.datos.visto,
      b.datos.sinRespuesta,
      b.datos.ademas,
    );
    if (sobre && b.datos.sobre?.id !== sobre.id) {
      quitarBorrador(borrador.espacio, borrador.id);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage solo existe en el navegador
      setEraPara(b.datos.sobre?.texto ?? OTRA_PREGUNTA);
      return;
    }
    setA(b.datos.a);
    setFlujo(b.datos.flujo);
    if (b.datos.precargado) setPrecargado(b.datos.precargado);
    if (b.datos.visto) visto?.retomar(b.datos.visto);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const loVisto = visto?.valor;
  useEffect(() => {
    if (!borrador || !hayAlgo || terminado.current) return;
    const t = window.setTimeout(
      () =>
        guardarBorrador<BorradorSalida>(borrador.espacio, {
          id: borrador.id,
          version: VERSION_BORRADOR_SALIDA,
          titulo: borrador.titulo,
          detalle: borrador.detalle,
          datos: {
            a,
            flujo,
            visto: loVisto,
            vigente: loVigente(),
            precargado,
            sinRespuesta,
            sobre: sobreAhora,
            ademas: ademasVisto(),
          },
        }),
      200,
    );
    return () => window.clearTimeout(t);
  }, [
    borrador,
    hayAlgo,
    a,
    flujo,
    loVisto,
    loVigente,
    precargado,
    sinRespuesta,
    sobreAhora,
    ademasVisto,
  ]);
  useEffect(() => {
    if (!borrador || !hayAlgo) return;
    const alIrse = () => {
      if (terminado.current) return;
      guardarBorrador<BorradorSalida>(borrador.espacio, {
        id: borrador.id,
        version: VERSION_BORRADOR_SALIDA,
        titulo: borrador.titulo,
        detalle: borrador.detalle,
        datos: {
          a,
          flujo,
          visto: loVisto,
          vigente: loVigente(),
          precargado,
          sinRespuesta,
          sobre: sobreAhora,
          ademas: ademasVisto(),
        },
      });
      anotarReanudar(ruta, borrador.id);
    };
    window.addEventListener("pagehide", alIrse);
    return () => window.removeEventListener("pagehide", alIrse);
  }, [
    borrador,
    hayAlgo,
    a,
    flujo,
    loVisto,
    loVigente,
    precargado,
    sinRespuesta,
    sobreAhora,
    ademasVisto,
    ruta,
  ]);
  const olvidarBorrador = () => {
    terminado.current = true;
    if (borrador) quitarBorrador(borrador.espacio, borrador.id);
  };

  const paso = flujo.actual;
  const actual = lista.find((p) => p.id === paso) ?? null;
  const { cuidar, confirmando } = useCuidarDia();
  const ocupado = esperando || enviando || confirmando;
  // Con algo en camino, o ya guardado, no se mueve lo contestado.
  if (!ocupado && avisosFijos === null && JSON.stringify(precargado) !== JSON.stringify(inicial)) {
    const s = seguirLoVigente({ a, f: flujo }, precargado, inicial, pasos);
    setPrecargado(inicial);
    setSoltadas(s.soltadas);
    setA(s.a);
    setFlujo(s.f);
  }
  if (!ocupado && avisosFijos === null && sobre && sobreAhora?.id !== sobre.id) {
    if (hayAlgo) setEraPara(sobreAhora?.texto ?? OTRA_PREGUNTA);
    setSobreAhora(sobre);
    setPrecargado(inicial);
    setSoltadas({});
    setA(inicial);
    setFlujo(
      flujoInicial(
        pasos(inicial).map((p) => p.id),
        inicial,
      ),
    );
    setDir(0);
    setError(null);
  }
  const errorDeDia = (texto: string) => setError({ codigo: "dato", texto });

  /** Cambia una respuesta; si cambió, olvida lo que dependía de ella (salvo lo que se conserva). */
  function conRespuesta(base: Respuestas, f: EstadoFlujo, id: string, v: string | undefined) {
    const cambio = (base[id] ?? soltadas[id]) !== v;
    const n: Record<string, string | undefined> = { ...base, [id]: v };
    let fl = f;
    if (cambio) {
      const queda = new Set(
        [...pasos(base), ...pasos(n)].filter((p) => p.conserva === id).map((p) => p.id),
      );
      const deps = new Set([
        ...(dependenciasDe(pasos(base))[id] ?? []),
        ...(dependenciasDe(pasos(n))[id] ?? []),
        `${id}_txt`,
      ]);
      for (const d of deps) if (!queda.has(d) && (d !== `${id}_txt` || v !== OTRA)) delete n[d];
      fl = desmarcarPasos(fl, [...deps]);
    }
    return { a: n as Respuestas, f: fl };
  }

  function guardar(respuestas: Respuestas, inmediata: OpcionPaso | null) {
    if (vigente.porVer()) return;
    if (pasos(respuestas).some((p) => p.dia))
      cuidar(() => void enviar(respuestas, inmediata), errorDeDia);
    else void enviar(respuestas, inmediata);
  }

  async function enviar(respuestas: Respuestas, inmediata: OpcionPaso | null) {
    if (enviandoRef.current) return;
    const falta = inmediata ? null : faltaContestar(pasos(respuestas), respuestas);
    if (falta) {
      setFlujo((f) => irAPasoFlujo(def, respuestas, f, falta.id));
      setDir(-1);
      return;
    }
    await correr(
      () => alGuardar(respuestas, inmediata, vigente.loQueSeVio()),
      false,
      loMiraLaBase?.(respuestas),
    );
  }

  /** Un guardado a la vez. `aparte`: su error no va en el embudo, lo dice quien lo pidió. */
  async function correr(
    hacer: () => Promise<ResultadoGuardado>,
    aparte = false,
    sinMirar?: readonly DatoVigente[],
  ): Promise<ResultadoGuardado> {
    const falla = { ok: false, codigo: "red", error: TEXTO_SIN_RESPUESTA } as const;
    if (enviandoRef.current) return falla;
    if (vigente.porVer()) return { ok: false, codigo: "dato", error: CAMBIO_AL_ELEGIR };
    enviandoRef.current = true;
    setEnviando(true);
    setError(null);
    setAvisosFijos(vigente.cambios);
    let guardado = false;
    try {
      const no = await vigente.revisar(sinMirar);
      const r: ResultadoGuardado = no ? { ok: false, codigo: "dato", error: no } : await hacer();
      guardado = r.ok;
      if (!no) vigente.respondio(r.ok || r.codigo !== "red");
      if (r.ok) olvidarBorrador();
      else {
        // La base ya dijo por qué no, y la pantalla se pone al día: con eso se vuelve a elegir.
        // Lo que se guarda aparte se pone al día y lo dice por su cuenta.
        if (!r.choque && !aparte) {
          const texto = r.cambio ? vigente.cambioAlGuardar() : r.error;
          if (!no && !r.cambio && r.codigo === "regla" && !r.yaSalio) vigente.seRechazo();
          setError({ codigo: r.codigo, texto, aviso: vigente.porVer() });
        }
      }
      setChoque(r.ok ? null : (r.choque ?? null));
      return r;
    } catch {
      vigente.respondio(false);
      setChoque(null);
      if (!aparte) setError({ codigo: falla.codigo, texto: falla.error });
      return falla;
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
      if (!guardado) setAvisosFijos(null);
    }
  }

  /** «Dejar…» y el paciente que ya egresó: lo no guardado no se conserva. */
  function salirSinGuardar() {
    setChoque(null);
    olvidarBorrador();
    setAbierto(false);
  }

  function avanzarCon(n: Respuestas, f: EstadoFlujo, id: string) {
    // Las dependencias se recalculan con las respuestas nuevas (abren pasos nuevos).
    const fl = avanzarFlujo(
      { pasos: def.pasos, dependencias: dependenciasDe(pasos(n)) },
      n,
      marcarPaso(f, id, "hecho"),
    );
    if (unaPregunta && fl.actual === RESUMEN) {
      setA(n);
      setFlujo(marcarPaso(f, id, "hecho"));
      guardar(n, null);
      return;
    }
    if (sinRevision?.(n)) {
      // Embudo corto: en cuanto está todo contestado, guarda (sin «Revisa y confirma»); si se
      // llegó al final saltándose algo (p. ej. «Egresó antes: cambiar la hora»), va a lo que falta.
      const falta = faltaContestar(pasos(n), n);
      if (!falta) {
        setA(n);
        setFlujo(marcarPaso(f, id, "hecho"));
        guardar(n, null);
        return;
      }
      if (fl.actual === RESUMEN) {
        setA(n);
        setFlujo(
          irAPasoFlujo(
            { pasos: def.pasos, dependencias: dependenciasDe(pasos(n)) },
            n,
            marcarPaso(f, id, "hecho"),
            falta.id,
          ),
        );
        setDir(1);
        setError(null);
        return;
      }
    }
    setA(n);
    setFlujo(fl);
    setDir(1);
    setError(null);
  }

  function elegir(p: PasoSalida, o: OpcionPaso) {
    // El aviso movió las opciones: el toque que venía para una caería en otra.
    if (ocupado || vigente.porVer()) return;
    if (p.dia) cuidar(() => responder(p, o), errorDeDia);
    else responder(p, o);
  }

  function responder(p: PasoSalida, o: OpcionPaso) {
    const { a: n, f } = conRespuesta(a, flujo, p.id, o.valor);
    setA(n);
    setFlujo(f);
    setEsperando(true);
    if (temporizador.current !== null) window.clearTimeout(temporizador.current);
    temporizador.current = window.setTimeout(
      () => {
        temporizador.current = null;
        setEsperando(false);
        if (o.inmediata) guardar(n, o);
        else avanzarCon(n, f, p.id);
      },
      reducido() ? 40 : 170,
    );
  }

  /** Selección múltiple: un toque marca o desmarca; no avanza (avanza "Continuar"). */
  function alternar(p: PasoSalida, o: OpcionPaso) {
    if (ocupado) return;
    const actuales = (a[p.id] ?? "").split(",").filter(Boolean);
    const nuevos = actuales.includes(o.valor)
      ? actuales.filter((x) => x !== o.valor)
      : [...actuales, o.valor];
    // Conserva el orden de las opciones (resumen estable).
    const orden = (p.opciones ?? []).map((x) => x.valor).filter((x) => nuevos.includes(x));
    setA((x) => {
      const n: Record<string, string | undefined> = { ...x, [p.id]: orden.join(",") || undefined };
      if (!orden.includes("otro")) delete n[`${p.id}_txt`];
      return n as Respuestas;
    });
    setError(null);
  }

  function continuar(p: PasoSalida, v?: string) {
    if (ocupado) return;
    const { a: n, f } = v === undefined ? { a, f: flujo } : conRespuesta(a, flujo, p.id, v);
    avanzarCon(n, f, p.id);
  }

  function editar(id: string) {
    if (ocupado) return;
    setFlujo((f) => editarDesdeResumen(def, a, f, id));
    setDir(1);
  }

  /** Enlace al pie: vuelve a preguntar un paso precargado y sigue el orden normal. */
  function irAPaso(id: string) {
    if (ocupado) return;
    setFlujo((f) => irAPasoFlujo(def, a, desmarcarPasos(f, [id]), id));
    setDir(-1);
  }

  const cerrar = () => {
    if (enviando || confirmando) return;
    setAbierto(false);
  };

  const errorAviso =
    error && !error.aviso ? (
      <div className="mt-4">
        <Aviso
          tono={error.codigo === "dato" || error.codigo === "regla" ? "atencion" : "error"}
          titulo={tituloDeError(error.codigo)}
          anunciar="urgente"
        >
          {error.texto}
        </Aviso>
      </div>
    ) : null;

  let contenido: ReactNode = null;
  let pie: ReactNode = undefined;
  let seccion: string | undefined;
  let pregunta = "";
  let ayuda: string | undefined;

  if (paso === RESUMEN || !actual) {
    const sobrioAhora = sobrio?.(a) ?? false;
    pregunta = "Revisa y confirma";
    seccion = "Último paso";
    ayuda = "Toca un renglón para cambiarlo.";
    const filas = lista.filter((p) => !p.id.endsWith("_txt") && !p.sinResumen);
    contenido = (
      <div className="flex flex-col">
        {arribaDelResumen?.(a)}
        <GrupoResumen titulo="Lo que se guarda">
          {filas.map((p) => (
            <FilaResumen
              key={p.id}
              id={`s-${p.id}`}
              clave={p.resumen}
              valor={textoRespuesta(p, a)}
              etiqueta={a[p.id] === DESPUES && !p.textoDespues ? "pendiente" : null}
              onClick={() => editar(p.id)}
            />
          ))}
        </GrupoResumen>
        {abajoDelResumen?.(a)}
        {errorAviso}
      </div>
    );
    pie = (
      <BotonPie
        id="f-confirm"
        icono={sobrioAhora ? undefined : "cheque"}
        cargando={enviando || confirmando}
        className={sobrioAhora ? "bg-texto! text-fondo!" : undefined}
        onClick={() => guardar(a, null)}
      >
        {enviando ? "Guardando…" : (textoConfirmar?.(a) ?? "Guardar")}
      </BotonPie>
    );
  } else {
    seccion = actual.seccion;
    pregunta = actual.pregunta;
    ayuda = actual.ayuda;
    if (actual.entrada) {
      const v = a[actual.id] === DESPUES ? "" : (a[actual.id] ?? "");
      // Lo escrito que no sirve (p. ej. una hora futura) se dice bajo el campo y no avanza.
      const motivo = v.trim() ? (actual.entrada.validar?.(v, a) ?? null) : null;
      const lleno = v.trim().length > 0 && !motivo;
      contenido = (
        <div className="flex flex-col gap-3">
          <CampoEmbudo
            etiqueta={actual.entrada.etiqueta}
            valor={v}
            alCambiar={(t) => {
              setA((x) => ({ ...x, [actual.id]: t }));
              setError(null);
            }}
            placeholder={actual.entrada.placeholder}
            mayusculas={actual.entrada.mayusculas}
            contador={actual.entrada.contador}
            type={
              actual.entrada.tipo === "hora"
                ? "time"
                : actual.entrada.tipo === "fecha"
                  ? "date"
                  : "text"
            }
            enfocar
            nombreCampo={actual.id}
            tono={motivo ? "aviso" : null}
            pista={motivo ?? undefined}
            alEnter={() => (lleno || (actual.entrada?.opcional && !motivo)) && continuar(actual)}
          />
          {errorAviso}
        </div>
      );
      pie = (
        <>
          {actual.despues ? (
            <BotonPie variante="despues" id="f-despues" onClick={() => continuar(actual, DESPUES)}>
              {actual.despues}
            </BotonPie>
          ) : null}
          <BotonPie
            id="f-ok"
            disabled={!lleno && (!actual.entrada.opcional || !!motivo)}
            cargando={enviando || confirmando}
            onClick={() => continuar(actual)}
          >
            {unaPregunta && lista.at(-1)?.id === actual.id
              ? "Guardar"
              : sinRevision?.(a) &&
                  !faltaContestar(
                    lista.filter((x) => x.id !== actual.id),
                    a,
                  )
                ? (textoConfirmar?.(a) ?? "Guardar")
                : "Continuar"}
          </BotonPie>
        </>
      );
    } else {
      const opciones = actual.opciones ?? [];
      contenido = (
        <div className="flex flex-col gap-3">
          {flujo.historial.length === 0 ? arribaDeOpciones : null}
          {actual.multiple ? (
            <div role="group" aria-label={actual.pregunta} className="flex flex-col gap-2">
              {opciones.map((o) => (
                <CasillaEmbudo
                  key={o.valor}
                  id={`o-${actual.id}-${o.valor}`}
                  titulo={o.titulo}
                  descripcion={o.descripcion}
                  marcada={(a[actual.id] ?? "").split(",").includes(o.valor)}
                  onClick={() => alternar(actual, o)}
                />
              ))}
            </div>
          ) : actual.rejilla ? (
            <div role="group" aria-label={actual.pregunta} className="grid grid-cols-4 gap-2">
              {opciones.map((o) => (
                <button
                  key={o.valor}
                  type="button"
                  data-resorte
                  data-opcion={o.valor}
                  aria-pressed={a[actual.id] === o.valor}
                  onClick={() => elegir(actual, o)}
                  className={
                    "esquina-continua boton-resorte flex min-h-14 items-center justify-center rounded-[16px] px-2 text-[17px] font-semibold tabular-nums " +
                    (a[actual.id] === o.valor
                      ? "bg-acento-solido text-sobre-acento"
                      : "bg-superficie text-texto shadow-[0_0_0_0.5px_var(--vidrio-canto)]") +
                    (o.titulo.length > 6 ? " col-span-2" : "")
                  }
                >
                  {o.titulo}
                </button>
              ))}
            </div>
          ) : (
            <GrupoOpcionesEmbudo etiqueta={actual.pregunta}>
              {opciones.map((o) => (
                <OpcionEmbudo
                  key={o.valor}
                  id={`o-${actual.id}-${o.valor}`}
                  titulo={o.titulo}
                  descripcion={o.descripcion}
                  icono={o.icono}
                  color={o.color}
                  etiqueta={o.sugerida ? "Sugerido" : undefined}
                  seleccionada={a[actual.id] === o.valor}
                  onClick={() => elegir(actual, o)}
                />
              ))}
            </GrupoOpcionesEmbudo>
          )}
          {[actual.enlacePie, actual.otroEnlacePie].map((e) =>
            e ? (
              <button
                key={e.paso + e.texto}
                type="button"
                onClick={() => irAPaso(e.paso)}
                className="mx-auto mt-1 min-h-11 px-3 text-subencabezado font-semibold text-acento"
              >
                {e.texto}
              </button>
            ) : null,
          )}
          {flujo.historial.length === 0 && debajoDelPrimero ? (
            <GuardarAparte value={(f) => correr(f, true)}>{debajoDelPrimero}</GuardarAparte>
          ) : null}
          {errorAviso}
        </div>
      );
      pie = actual.multiple ? (
        <BotonPie
          id="f-ok"
          disabled={!(a[actual.id] ?? "").split(",").filter(Boolean).length}
          onClick={() => continuar(actual)}
        >
          Continuar
        </BotonPie>
      ) : actual.despues ? (
        <BotonPie variante="despues" id="f-despues" onClick={() => continuar(actual, DESPUES)}>
          {actual.despues}
        </BotonPie>
      ) : undefined;
    }
  }

  const enAparte = aparte?.pasos.includes(actual ? paso : RESUMEN) ?? false;
  // Lo pinta quien lo usa: en la tarjeta del embudo, que se va, no se repite.
  if (enAparte) contenido = pie = null;
  const alAtras = () => {
    if (ocupado) return;
    const f = retrocederFlujo(def, a, flujo);
    if (!f) cerrar();
    else {
      setFlujo(f);
      setDir(-1);
    }
  };
  const alCerrado = () => {
    olvidarBorrador();
    alSalir();
  };

  const pos = posicionEnFlujo(def, a, flujo);
  // Grave, altas y egresos no se dan por hechos: se dice que se guarda y se espera a la base.
  const dePaso = enviando
    ? { ...pos, texto: "Guardando", textoFaltan: "" }
    : unaPregunta
      ? {
          texto: "Se guarda al tocar",
          textoFaltan: "",
          fraccion: lista.length > 1 && paso !== lista[0]?.id ? 0.5 : 0,
        }
      : sinRevision?.(a)
        ? // Embudo corto: sin «Revisa y confirma»; la última respuesta guarda (con «Deshacer»).
          { ...pos, texto: "Se guarda al terminar, sin revisión" }
        : pos;
  // Aparte no hay barra que mover: con una fracción, el embudo cerrado animaría algo que no existe.
  const posicion = enAparte ? { ...dePaso, fraccion: null } : dePaso;

  const alElegir = choque?.elegir;
  const tarjeta = choque
    ? {
        ...choque,
        elegir: alElegir
          ? {
              ...alElegir,
              alPoner: () => yaSeVio() && void correr(alElegir.poner),
              alDejar: () => {
                if (!yaSeVio()) return;
                if (alElegir.dejar) void correr(alElegir.dejar);
                else salirSinGuardar();
              },
            }
          : null,
      }
    : null;

  // En una sola tarjeta, la que se ve: el siguiente toque espera a que este aviso se vea, y el de la cerrada nunca se ve.
  const avisos = (
    <>
      <AvisosDeLoVigente
        cambios={avisosFijos ?? vigente.cambios}
        noSeGuardo={error?.aviso ? error : null}
        {...vigente.avisos}
      />
      {eraPara !== null ? (
        <div data-era-para="" className="mb-3">
          <Aviso tono="atencion" titulo="No se guardó lo que contestaste" anunciar="cortes">
            {`Era para: ${eraPara}. Esta es otra pregunta.`}
          </Aviso>
        </div>
      ) : null}
    </>
  );

  return (
    <>
      {aparte ? (
        <Aparte
          pintar={aparte.pintar}
          control={{
            paso: actual ? paso : RESUMEN,
            lista,
            a,
            abierto: abierto && enAparte,
            ocupado,
            enviando: enviando || confirmando,
            avisos: (
              <>
                {enAparte ? avisos : null}
                {errorAviso}
              </>
            ),
            hayCambios: (avisosFijos ?? vigente.cambios).length > 0,
            elegir: (id, v) => {
              const p = lista.find((x) => x.id === id);
              const o = p?.opciones?.find((x) => x.valor === v);
              if (p && o) elegir(p, o);
            },
            poner: (cambios) => {
              // Lo que se escribe no se pierde; lo que se elige espera a que el aviso se vea, como `elegir`.
              const escrito = lista.some((x) => x.entrada && x.id in cambios);
              if (ocupado || (vigente.porVer() && !escrito)) return;
              setA((x) => ({ ...x, ...cambios }));
              setError(null);
            },
            continuar: () => actual && continuar(actual),
            editar,
            atras: alAtras,
            cerrar: () => {
              if (enviando || confirmando) return;
              cerrar();
              alCerrado();
            },
            guardar: () => guardar(a, null),
          }}
        />
      ) : null}
      <EmbudoGuiado
        abierto={abierto && !enAparte}
        titulo={titulo(a)}
        paso={paso}
        direccion={dir}
        seccion={seccion}
        pregunta={pregunta}
        ayuda={ayuda}
        pie={pie}
        posicion={posicion}
        resuelto={resuelto}
        iconoResuelto={iconoResuelto}
        alAtras={alAtras}
        alCerrar={cerrar}
        alCerrado={() => {
          // Pasó a una pantalla propia: no se salió.
          if (!abierto) alCerrado();
        }}
        ocupado={enviando}
      >
        {enAparte ? null : avisos}
        {contenido}
      </EmbudoGuiado>
      <TarjetaDeChoque
        pregunta={tarjeta}
        guardando={enviando}
        alCerrar={() => {
          if (enviando || !yaSeVio()) return;
          if (choque?.elegir) setChoque(null);
          else salirSinGuardar();
        }}
      />
    </>
  );
}
