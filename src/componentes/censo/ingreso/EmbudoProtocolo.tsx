"use client";

/**
 * "Completar protocolo" de un recién ingresado (maqueta aprobada, embudo 5): recorre SOLO lo que
 * le falta (labs faltantes → ECG → tele → VPO → VPA) y el resumen dice cómo queda con su
 * semáforo (reglas de src/lib/dominio/censo). Guarda con las operaciones del censo.
 */
import { enOrden, los, TIPOS } from "@/app/(personal)/_piso/cierres-en-orden";
import { useRouter } from "next/navigation";
import { pantallaComentario } from "./ComentarioValoracion";
import { SESION_VENCIDA, sesionVencida } from "./Estados";
import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { useCuidarDia, useReloj, useUltimo } from "@/componentes/RelojDelHospital";
import {
  AlertaEnLinea,
  Aviso,
  BloqueRiesgo,
  BotonPie,
  EmbudoGuiado,
  EstadoResumen,
  FichaResumen,
  FilaResumen,
  GrupoOpcionesEmbudo,
  GrupoResumen,
  OpcionEmbudo,
  PendientesResumen,
  avanzarFlujo,
  editarDesdeResumen,
  estadoFlujoValido,
  guardarBorrador,
  iniciarFlujo,
  leerBorradores,
  marcarPaso,
  desmarcarPasos,
  pasosRestantes,
  posicionEnFlujo,
  quitarBorrador,
  retrocederFlujo,
  type EstadoFlujo,
} from "@/componentes/ui";
import {
  DATOS_DEL_PROTOCOLO,
  ETIQUETA_PENDIENTE,
  ETIQUETA_ESTADO,
  ETIQUETA_RESULTADO_VALORACION,
  esAvisoDelProtocolo,
  estadoVisible,
  semaforoPrequirurgico,
  type ConfigCenso,
  type ResultadoValoracion,
  type TipoPendiente,
  type Vigente,
} from "@/lib/dominio/censo";
import { guardarProtocolo, type ClavesProtocolo } from "@/app/(personal)/censo/ingresar/acciones";
import {
  definicionProtocolo,
  definicionesLabs,
  faltaConLoContestado,
  formatoLab,
  guardaAlgoDelProtocolo,
  minusculaInicial,
  protocoloEnBlanco,
  renglonesProtocolo,
  type ClaveLab,
  type DatosProtocolo,
  type FaltaProtocolo,
} from "./flujo-ingreso";
import {
  AtajosFecha,
  CapturaBateria,
  atajoMarcado,
  conAtajo,
} from "@/componentes/censo/bateria/CapturaBateria";
import {
  bateriaEnBlanco,
  problemaBateria,
  textoDia,
  valoresBateria,
  type BorradorBateria,
  esRenglonClasico,
  type FijoBateria,
} from "@/lib/dominio/censo";
import { AvisosDeLoVigente, useVigente } from "@/componentes/censo/salidas/vigente";
import { tituloDeError, TEXTO_SIN_RESPUESTA } from "@/lib/navegacion/acciones";

const VERSION = 1;
const nuevaClave = () => crypto.randomUUID();

export interface PacienteProtocolo {
  estanciaId: string;
  /** ISO: la toma no puede ser de más de dos años antes (DIAS_MAXIMOS_TOMA). */
  ingresoEn: string;
  nombre: string;
  edad: number;
  sexo: "M" | "F" | null;
  nss: string | null;
  agregado: string | null;
  diagnostico: string;
  alergias: string[];
  anticoagulante: string | null;
  comorbilidades: string[];
  labs: Partial<Record<ClaveLab, { valor: number; fecha: string } | null>>;
  /** Lo capturado que no es de los cinco básicos (proBNP, creatinina): solo se enseña (pedido 98). */
  demasLabs?: { nombre: string; valor: string; fecha: string; fuera: boolean }[];
  valoraciones: { vpo: ResultadoValoracion | null; vpa: ResultadoValoracion | null };
  pendientes: TipoPendiente[];
  /** El abierto que cierra cada valoración. */
  porCerrar: { vpo: string | null; vpa: string | null };
  grave: boolean;
  impedimentos: string[];
}

interface Contenido {
  p: DatosProtocolo;
  flujo: EstadoFlujo;
  claves: ClavesProtocolo;
  /** Cómo estaba el paciente al contestar. Un borrador de antes no los trae. */
  vigente?: Vigente | null;
  labsQueFaltaban?: ClaveLab[];
  quizaGuardado?: boolean;
}
/** El resumen es largo: el error queda al final y hay que llevarlo a la vista. */
const aLaVista = (n: HTMLElement | null) => n?.scrollIntoView({ block: "nearest" });

interface Estado {
  p: DatosProtocolo;
  flujo: EstadoFlujo;
  dir: 1 | -1 | 0;
  kp: string;
  ocupado: boolean;
  notaYa: boolean;
  riesgo: { titulo: string; subtitulo: string; detalle: string } | null;
}

export function EmbudoProtocolo({
  paciente,
  falta: faltaAhora,
  config: cfg,
  espacio,
  otros = [],
  siNada,
}: {
  paciente: PacienteProtocolo;
  falta: FaltaProtocolo;
  config: ConfigCenso;
  espacio: string;
  /**
   * Lo que la base dice que le falta y este embudo no captura ni predice (0640: lo que detiene a
   * «Programar», el estado, «Actualizar laboratorios» sin toma aquí). Con algo aquí, el resumen
   * nunca dice «Tiene protocolo completo».
   */
  otros?: readonly { texto: string }[];
  /** Ya no hay qué capturar: se enseña esto, salvo que haya algo contestado sin guardar. */
  siNada?: React.ReactNode;
}) {
  const router = useRouter();
  const labsDef = useMemo(() => definicionesLabs(cfg), [cfg]);
  const primero = definicionProtocolo(() => faltaAhora).pasos(protocoloEnBlanco())[0];
  const [abierto, setAbierto] = useState(true);
  const [claves, setClaves] = useState<ClavesProtocolo>(() => ({
    labs: nuevaClave(),
    vpo: nuevaClave(),
    vpa: nuevaClave(),
  }));
  const [enviando, setEnviando] = useState(false);
  const enviandoRef = useRef(false);
  /** `aviso`: va arriba, con lo que cambió. */
  const [error, setError] = useState<{ codigo: string; texto: string; aviso?: boolean } | null>(
    null,
  );
  const temporizador = useRef<number | null>(null);

  type Accion =
    | { tipo: "responder"; paso: string; cambio?: (p: DatosProtocolo) => DatosProtocolo }
    | {
        tipo: "cambiar";
        cambio: (p: DatosProtocolo) => DatosProtocolo;
        olvidar?: readonly string[];
      }
    | { tipo: "atras" }
    | { tipo: "editar"; paso: string }
    | { tipo: "kp"; texto: string }
    | { tipo: "esperar"; notaYa?: boolean; riesgo?: Estado["riesgo"] }
    | { tipo: "reiniciar"; estado: Estado };
  const [labsQueFaltaban, setLabsQueFaltaban] = useState(faltaAhora.labs);
  const faltaCon = (p: DatosProtocolo) => faltaConLoContestado(faltaAhora, p, labsQueFaltaban);
  const def = definicionProtocolo(faltaCon);
  function reductor(e: Estado, a: Accion): Estado {
    const entrar = (flujo: EstadoFlujo, dir: 1 | -1, p = e.p): Estado => ({
      ...e,
      p,
      flujo,
      dir,
      kp: "",
      ocupado: false,
      notaYa: false,
      riesgo: null,
    });
    switch (a.tipo) {
      case "responder": {
        const p = a.cambio ? a.cambio(e.p) : e.p;
        return entrar(avanzarFlujo(def, p, marcarPaso(e.flujo, a.paso, "hecho")), 1, p);
      }
      case "cambiar":
        return {
          ...e,
          p: a.cambio(e.p),
          flujo: a.olvidar ? desmarcarPasos(e.flujo, a.olvidar) : e.flujo,
        };
      case "atras": {
        const f = retrocederFlujo(def, e.p, e.flujo);
        return f ? entrar(f, -1) : e;
      }
      case "editar":
        return entrar(editarDesdeResumen(def, e.p, e.flujo, a.paso), 1);
      case "kp":
        return { ...e, kp: a.texto, notaYa: false, riesgo: null };
      case "esperar":
        return { ...e, ocupado: true, notaYa: a.notaYa ?? e.notaYa, riesgo: a.riesgo ?? e.riesgo };
      case "reiniciar":
        return a.estado;
    }
  }
  const reloj = useReloj();
  const { cuidar, confirmando } = useCuidarDia();
  const [e, enviar] = useReducer(reductor, null, () => ({
    p: protocoloEnBlanco(),
    flujo: iniciarFlujo(primero),
    dir: 0 as const,
    kp: "",
    ocupado: false,
    notaYa: false,
    riesgo: null,
  }));
  const { p, flujo } = e;
  const paso = flujo.actual;
  const falta = faltaCon(p);
  const ocupado = e.ocupado || enviando || confirmando;
  const hayAlgo = Object.keys(flujo.marcas).length > 0;
  const vigente = useVigente({ contestando: hayAlgo || ocupado, revisa: DATOS_DEL_PROTOCOLO });
  /** Mientras se guarda no se avisa de lo que cambió: puede ser lo propio. */
  const [avisosFijos, setAvisosFijos] = useState<typeof vigente.cambios | null>(null);
  /** Un envío anterior quedó a medias o sin respuesta: lo que cambió puede ser lo propio, y lo distingue el servidor. */
  const [quizaGuardado, setQuizaGuardado] = useState(false);

  // Borrador: uno por paciente; se retoma solo al volver a abrir su protocolo.
  useEffect(() => {
    const b = leerBorradores<Contenido>(espacio, VERSION).find((x) => x.id === paciente.estanciaId);
    if (b && estadoFlujoValido(b.datos.flujo)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage solo existe en el navegador
      setClaves(b.datos.claves);
      setLabsQueFaltaban(b.datos.labsQueFaltaban ?? faltaAhora.labs);
      vigente.retomar(b.datos.vigente, false);
      setQuizaGuardado(b.datos.quizaGuardado === true);
      enviar({
        tipo: "reiniciar",
        estado: {
          // Borradores de antes de la batería: sin fecha (la elige quien captura al retomar).
          p: { ...b.datos.p, bateria: b.datos.p.bateria ?? bateriaEnBlanco() },
          flujo: b.datos.flujo,
          dir: 0,
          kp: "",
          ocupado: false,
          notaYa: false,
          riesgo: null,
        },
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!hayAlgo || !abierto) return;
    const t = window.setTimeout(() => {
      const faltan = pasosRestantes(def, p, flujo);
      guardarBorrador<Contenido>(espacio, {
        id: paciente.estanciaId,
        version: VERSION,
        titulo: "Borrador · Protocolo",
        detalle: `${paciente.nombre} · ${faltan ? `faltan ${faltan}` : "en el resumen"}`,
        datos: { p, flujo, claves, vigente: vigente.loVisto(), labsQueFaltaban, quizaGuardado },
      });
    }, 250);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- lo demás se lee al guardarlo
  }, [hayAlgo, abierto, p, flujo, claves, labsQueFaltaban, quizaGuardado, espacio, paciente]);
  useEffect(
    () => () => {
      if (temporizador.current !== null) window.clearTimeout(temporizador.current);
    },
    [],
  );

  const reducido = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  function programar(pasoActual: string, ms: number, msR: number) {
    if (temporizador.current !== null) window.clearTimeout(temporizador.current);
    temporizador.current = window.setTimeout(
      () => {
        temporizador.current = null;
        enviar({ tipo: "responder", paso: pasoActual });
      },
      reducido() ? msR : ms,
    );
  }
  function elegir(cambio: (p: DatosProtocolo) => DatosProtocolo, olvidar?: readonly string[]) {
    if (ocupado) return;
    enviar({ tipo: "cambiar", cambio, olvidar });
    enviar({ tipo: "esperar" });
    programar(paso, 170, 40);
  }
  // ── Batería de laboratorios ──
  const tiroideo = paciente.comorbilidades.includes("tiroides");
  const renglones: FijoBateria[] = renglonesProtocolo(falta, tiroideo);
  const [errorBateria, setErrorBateria] = useState<string | null>(null);
  const cambiarBateria = (c: (b: BorradorBateria) => BorradorBateria) => {
    setErrorBateria(null);
    enviar({ tipo: "cambiar", cambio: (x) => ({ ...x, bateria: c(x.bateria) }) });
  };
  /** Si se acaba de elegir el día y la hora se está confirmando, espera y sigue con ese día. */
  function terminarBateria() {
    if (!ocupado) cuidar(seguirConLaBateria, setErrorBateria);
  }
  const seguirConLaBateria = useUltimo(() => {
    if (ocupado) return;
    const problema = problemaBateria(
      p.bateria,
      new Date(paciente.ingresoEn),
      reloj.ahora(),
      renglones,
      reloj.zona,
    );
    if (problema) {
      setErrorBateria(problema);
      return;
    }
    enviar({ tipo: "responder", paso });
  });

  function confirmar() {
    if (vigente.porVer()) return;
    cuidar(
      () => void mandar(),
      (texto) => setError({ codigo: "dato", texto }),
    );
  }

  async function mandar() {
    if (enviandoRef.current || vigente.porVer()) return;
    enviandoRef.current = true;
    setEnviando(true);
    setError(null);
    setAvisosFijos(vigente.cambios);
    /** No se dice qué cambió: ya se guardó, o quizá. */
    let callar = false;
    try {
      const no = await vigente.revisar([], quizaGuardado);
      if (no) {
        setError({ codigo: "dato", texto: no, aviso: vigente.porVer() });
        return;
      }
      const r = await enOrden(guardarProtocolo, {
        de: (d) => los(TIPOS.protocolo)(d.estanciaId),
      })({
        estanciaId: paciente.estanciaId,
        falta,
        datos: p,
        claves,
        pendientes: paciente.porCerrar,
        visto: vigente.loQueSeVio(),
      });
      if (r.ok) {
        callar = true;
        quitarBorrador(espacio, paciente.estanciaId);
        router.replace(`/censo/ingresar/listo?e=${paciente.estanciaId}&r=protocolo`);
        return;
      }
      // Ya se dijo por qué no: se pone al día y con eso se decide.
      const rechazado = r.codigo === "regla";
      const texto = r.cambio ? vigente.cambioAlGuardar() : r.error;
      if (rechazado && !r.cambio) vigente.seRechazo();
      callar = !rechazado && r.codigo !== "sesion";
      if (rechazado || callar) setQuizaGuardado(callar || !!r.enParte);
      // Lo de uno que sí quedó no se dice como de otra persona.
      if (r.enParte) vigente.respondio(false);
      setError({ codigo: r.codigo, texto: r.enParte ? r.error : texto, aviso: rechazado });
    } catch {
      callar = true;
      setQuizaGuardado(true);
      setError(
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
      if (!callar) setAvisosFijos(null);
    }
  }

  // ── Cómo queda (semáforo del dominio con lo de antes más lo de ahora) ──
  const nuevos: Partial<Record<FijoBateria, number>> =
    p.labsModo === "capt" && p.bateria ? valoresBateria(p.bateria) : {};
  const valor = (k: ClaveLab): number | null => {
    const nuevo = renglones.includes(k) ? nuevos[k] : undefined;
    if (typeof nuevo === "number") return k === "plaquetas" ? nuevo * 1000 : nuevo;
    // Una toma vencida (0155) falta para el protocolo: no cuenta en el semáforo de "cómo queda".
    if (faltaAhora.labs.includes(k)) return null;
    return paciente.labs[k]?.valor ?? null;
  };
  const abiertos = paciente.pendientes.filter(
    (t) =>
      !(t === "ecg" && p.ecg) &&
      !(t === "rx_lesion" && p.rxLesion) &&
      !(t === "rx_torax" && p.tele) &&
      !(t === "vpo" && p.vpo && p.vpo !== "pedir") &&
      !(t === "vpa" && p.vpa && p.vpa !== "pedir"),
  );
  const sem = semaforoPrequirurgico(
    {
      grave: paciente.grave,
      impedimentos: paciente.impedimentos,
      comorbilidades: paciente.comorbilidades,
      labs: Object.fromEntries(
        (["hb", "tp", "plaquetas", "glucosa", "tsh"] as const).map((k) => [
          k,
          valor(k) === null ? null : { valor: valor(k) as number },
        ]),
      ),
      valoraciones: {
        vpo: p.vpo && p.vpo !== "pedir" ? p.vpo : paciente.valoraciones.vpo,
        vpa: p.vpa && p.vpa !== "pedir" ? p.vpa : paciente.valoraciones.vpa,
      },
      pendientesAbiertos: abiertos,
      enProtocolo: true,
    },
    cfg,
  );
  const quedan: { texto: string }[] = [];
  const labsFaltan = faltaAhora.labs.filter((k) => typeof nuevos[k] !== "number");
  if (labsFaltan.length)
    quedan.push({
      texto:
        p.labsModo === "tomados"
          ? ETIQUETA_PENDIENTE.labs_tomados
          : `${ETIQUETA_PENDIENTE.labs_prequirurgicos} (${labsFaltan.map((k) => labsDef[k].corto).join(", ")})`,
    });
  for (const t of abiertos)
    if (!["labs_prequirurgicos", "labs_tomados", "tomar_tsh"].includes(t))
      quedan.push({ texto: ETIQUETA_PENDIENTE[t] });

  const RES = ETIQUETA_RESULTADO_VALORACION;
  /** La que ya capturó otra persona, si ya no falta. */
  const yaDada = (k: "vpo" | "vpa") => {
    const r = paciente.valoraciones[k];
    return r && !faltaAhora[k] ? RES[r] : null;
  };
  const pantalla = (): {
    seccion?: string;
    pregunta: string;
    ayuda?: string;
    contenido: React.ReactNode;
    pie?: React.ReactNode;
  } => {
    switch (paso) {
      case "pl": {
        const nombres = (faltaAhora.labs.length ? faltaAhora : falta).labs.map((k) =>
          k === "tp" ? "TP" : k === "tsh" ? "TSH" : labsDef[k].nombre.toLowerCase(),
        );
        const y =
          nombres.length < 2
            ? nombres.join("")
            : `${nombres.slice(0, -1).join(", ")} y ${nombres.at(-1)}`;
        return {
          seccion: "Laboratorios",
          pregunta: `Faltan ${y}`,
          ayuda: "¿Ya llegaron los resultados?",
          contenido: (
            <>
              <GrupoOpcionesEmbudo titulo="Sí, ¿de cuándo son?">
                <div className="px-0.5 pb-1">
                  <AtajosFecha
                    etiqueta="Sí, ¿de cuándo son?"
                    marcado={
                      p.labsModo === "capt" && p.bateria ? atajoMarcado(p.bateria, reloj) : null
                    }
                    alElegir={(a) => {
                      setErrorBateria(null);
                      // eslint-disable-next-line react-hooks/refs -- solo corre al tocar
                      elegir((x) => ({
                        ...x,
                        labsModo: "capt",
                        bateria: conAtajo(x.bateria ?? bateriaEnBlanco(), a, reloj),
                      }));
                    }}
                  />
                </div>
              </GrupoOpcionesEmbudo>
              <GrupoOpcionesEmbudo etiqueta="Laboratorios">
                <OpcionEmbudo
                  id="o-pl-tomados"
                  titulo="Se tomaron, falta el resultado"
                  descripcion="Queda «¿Ya llegaron?»"
                  icono="reloj-arena"
                  color="gris"
                  seleccionada={p.labsModo === "tomados"}
                  onClick={() => elegir((x) => ({ ...x, labsModo: "tomados" }))}
                />
                <OpcionEmbudo
                  id="o-pl-pedir"
                  titulo="Aún no se piden"
                  descripcion="Queda «Pedir laboratorios»"
                  icono="reloj"
                  color="gris"
                  seleccionada={p.labsModo === "pedir"}
                  onClick={() => elegir((x) => ({ ...x, labsModo: "pedir" }))}
                />
              </GrupoOpcionesEmbudo>
            </>
          ),
        };
      }
      case "bateria": {
        const riesgo = (() => {
          for (const k of renglones) {
            const v = nuevos[k];
            const r =
              v === undefined || !esRenglonClasico(k) ? null : (labsDef[k].riesgo?.(v) ?? null);
            if (r) return r;
          }
          return null;
        })();
        return {
          seccion: "Laboratorios",
          pregunta: "Resultados de laboratorio",
          ayuda: "Escribe los que tengas; los vacíos no se guardan.",
          contenido: (
            <CapturaBateria
              valor={p.bateria}
              alCambiar={cambiarBateria}
              renglones={renglones}
              faltan={falta.labs}
              juzgar={(k, v) =>
                !esRenglonClasico(k)
                  ? null
                  : labsDef[k].fuera(v)
                    ? { fuera: true, texto: labsDef[k].nota(v) }
                    : labsDef[k].alerta?.(v)
                      ? { fuera: false, alerta: true, texto: labsDef[k].alerta!(v)! }
                      : k === "plaquetas"
                        ? { fuera: false, texto: `= ${formatoLab(v * 1000, 0)} plaquetas por µL` }
                        : null
              }
              ingresoEn={paciente.ingresoEn}
              alTerminar={terminarBateria}
              error={errorBateria}
              // La fecha ya se eligió en «Sí, ¿de cuándo son?» (D9): no se pregunta otra vez.
              fechaYaElegida
              pie={riesgo ? <BloqueRiesgo {...riesgo} /> : null}
            />
          ),
          pie: (
            <>
              <BotonPie
                variante="despues"
                id="f-nolab"
                onClick={() =>
                  !ocupado &&
                  enviar({
                    tipo: "responder",
                    paso,
                    cambio: (x) => ({ ...x, labsModo: "pedir" }),
                  })
                }
              >
                Sin resultados · pedirlos
              </BotonPie>
              <BotonPie id="f-ok" cargando={confirmando} onClick={terminarBateria}>
                Siguiente
              </BotonPie>
            </>
          ),
        };
      }
      case "ecg":
      case "rxLesion":
      case "tele": {
        const k = paso;
        return {
          seccion: "Estudios",
          pregunta:
            k === "ecg"
              ? "¿Ya tiene electrocardiograma?"
              : k === "rxLesion"
                ? "¿Ya tiene radiografía de la lesión?"
                : "¿Ya tiene tele de tórax?",
          contenido: (
            <GrupoOpcionesEmbudo etiqueta="Estudio">
              <OpcionEmbudo
                id={`o-${k}-si`}
                titulo="Sí, ya está"
                icono="cheque"
                color="verde"
                seleccionada={p[k] === true}
                onClick={() => elegir((x) => ({ ...x, [k]: true }))}
              />
              <OpcionEmbudo
                id={`o-${k}-no`}
                titulo="Aún no"
                descripcion="Sigue pendiente"
                icono="reloj"
                color="gris"
                seleccionada={p[k] === false}
                onClick={() => elegir((x) => ({ ...x, [k]: false }))}
              />
            </GrupoOpcionesEmbudo>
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
                  seleccionada={p[k] === r}
                  onClick={() =>
                    elegir(
                      (x) => ({ ...x, [k]: r, [`${k}Nota`]: x[k] === r ? x[`${k}Nota`] : null }),
                      p[k] === r ? undefined : [`${k}Nota`],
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
                seleccionada={p[k] === "pedir"}
                onClick={() => elegir((x) => ({ ...x, [k]: "pedir", [`${k}Nota`]: null }))}
              />
            </GrupoOpcionesEmbudo>
          ),
        };
      }
      case "vpoNota":
      case "vpaNota": {
        const k = paso === "vpoNota" ? "vpo" : "vpa";
        const r = p[k];
        if (!r || r === "pedir") return { pregunta: "", contenido: null };
        return pantallaComentario({
          tipo: k,
          resultado: r,
          nota: p[`${k}Nota`] ?? "",
          alCambiar: (t) => enviar({ tipo: "cambiar", cambio: (x) => ({ ...x, [`${k}Nota`]: t }) }),
          alListo: () => !ocupado && enviar({ tipo: "responder", paso }),
        });
      }
      default: {
        const ed = (x: string) => () => enviar({ tipo: "editar", paso: x });
        // Un solo juez (0640): lo que el semáforo predice y lo que la base dice fuera del embudo.
        // Las analíticas fuera de rango avisan, no faltan (Ángel, 6 dic).
        const faltan = [...sem.motivos.filter((m) => !esAvisoDelProtocolo(m.clave)), ...otros];
        const avisos = sem.motivos.filter((m) => esAvisoDelProtocolo(m.clave));
        const bloquea = faltan.some((m) => "nivel" in m && m.nivel === "rojo");
        const detalleColor =
          faltan.length === 0
            ? avisos.length
              ? `Tiene protocolo completo, con analíticas anormales: ${avisos
                  .map((m) => minusculaInicial(m.texto))
                  .join(", ")}.`
              : "Tiene protocolo completo."
            : `${bloquea ? "No operable por ahora" : "Le falta protocolo"}: ${faltan
                .slice(0, 4)
                .map((m) => minusculaInicial(m.texto))
                .join(", ")}${faltan.length > 4 ? "…" : "."}`;
        return {
          seccion: "Último paso",
          pregunta: "Revisa y guarda",
          ayuda: "Toca un renglón para cambiarlo.",
          contenido: (
            <div className="flex flex-col">
              <FichaResumen
                titulo={paciente.nombre}
                linea={`${paciente.nss ? `NSS ${paciente.nss}` : "Sin NSS"} · ${paciente.agregado ?? "sin agregado"} · ${paciente.sexo === "F" ? "Mujer" : paciente.sexo === "M" ? "Hombre" : ""}${paciente.sexo ? ", " : ""}${paciente.edad} años`}
                alertas={
                  paciente.alergias.length || paciente.anticoagulante ? (
                    <>
                      {paciente.alergias.length ? (
                        <AlertaEnLinea tipo="alergia">
                          Alergia: {paciente.alergias.join(", ")}
                        </AlertaEnLinea>
                      ) : null}
                      {paciente.anticoagulante ? (
                        <AlertaEnLinea tipo="anticoagulante">
                          {paciente.anticoagulante}
                        </AlertaEnLinea>
                      ) : null}
                    </>
                  ) : undefined
                }
              />
              <EstadoResumen
                color={
                  faltan.length === 0
                    ? avisos.length
                      ? "amarillo"
                      : "verde"
                    : bloquea
                      ? "rojo"
                      : "amarillo"
                }
                titulo={`Queda como: ${
                  faltan.length === 0
                    ? ETIQUETA_ESTADO.listo_para_programar
                    : // «Completar protocolo» (lo que dirá el censo; «Recién ingresado» es la marca).
                      ETIQUETA_ESTADO[estadoVisible("recien_ingresado")]
                }`}
                detalle={detalleColor}
              />
              <GrupoResumen titulo="Protocolo prequirúrgico">
                {(["hb", "tp", "plaquetas", "glucosa", "tsh"] as const)
                  .filter((k) => falta.labs.includes(k) || paciente.labs[k])
                  .map((k) => {
                    const L = labsDef[k];
                    const nuevo = renglones.includes(k) ? nuevos[k] : undefined;
                    const antes = paciente.labs[k];
                    const v =
                      typeof nuevo === "number"
                        ? nuevo
                        : antes
                          ? k === "plaquetas"
                            ? antes.valor / 1000
                            : antes.valor
                          : null;
                    return (
                      <FilaResumen
                        key={k}
                        id={`s-${k}`}
                        clave={L.nombre}
                        valor={
                          v === null
                            ? p.labsModo === "tomados"
                              ? "Tomado, sin resultado"
                              : "—"
                            : `${formatoLab(v, L.decimales)} ${L.unidad}`
                        }
                        detalle={
                          typeof nuevo === "number"
                            ? p.bateria.fecha
                              ? textoDia(p.bateria.fecha, reloj.ahora(), reloj.zona)
                              : "Sin fecha"
                            : antes
                              ? `${antes.fecha} · ya estaba`
                              : undefined
                        }
                        tono={
                          v !== null && L.fuera(v)
                            ? "rojo"
                            : v !== null && L.alerta?.(v)
                              ? "amarillo"
                              : undefined
                        }
                        etiqueta={v === null ? "pendiente" : null}
                        disabled={!falta.labs.includes(k)}
                        onClick={
                          falta.labs.includes(k)
                            ? ed(p.labsModo === "capt" ? "bateria" : "pl")
                            : undefined
                        }
                      />
                    );
                  })}
                {(paciente.demasLabs ?? []).map((x) => (
                  <FilaResumen
                    key={x.nombre}
                    clave={x.nombre}
                    valor={x.valor}
                    detalle={`${x.fecha} · ya estaba`}
                    tono={x.fuera ? "rojo" : undefined}
                    disabled
                  />
                ))}
                {falta.ecg ? (
                  <FilaResumen
                    id="s-ecg"
                    clave="Electrocardiograma"
                    valor={p.ecg ? "Ya está" : "—"}
                    etiqueta={p.ecg ? null : "pendiente"}
                    onClick={ed("ecg")}
                  />
                ) : null}
                {falta.rxLesion ? (
                  <FilaResumen
                    id="s-rxLesion"
                    clave="Radiografía de la lesión"
                    valor={p.rxLesion ? "Ya está" : "—"}
                    etiqueta={p.rxLesion ? null : "pendiente"}
                    onClick={ed("rxLesion")}
                  />
                ) : null}
                {falta.tele ? (
                  <FilaResumen
                    id="s-tele"
                    clave="Tele de tórax"
                    valor={p.tele ? "Ya está" : "—"}
                    etiqueta={p.tele ? null : "pendiente"}
                    onClick={ed("tele")}
                  />
                ) : null}
                {falta.vpo ? (
                  <FilaResumen
                    id="s-vpo"
                    clave="VPO"
                    valor={p.vpo && p.vpo !== "pedir" ? RES[p.vpo] : (yaDada("vpo") ?? "—")}
                    detalle={
                      p.vpo === "no_apto"
                        ? p.vpoNota?.trim() || "Sin motivo"
                        : p.vpo === "apto_con_recomendaciones"
                          ? p.vpoNota?.trim() || "Faltan las recomendaciones"
                          : undefined
                    }
                    tono={p.vpo === "no_apto" ? "rojo" : undefined}
                    etiqueta={
                      ((!p.vpo || p.vpo === "pedir") && !yaDada("vpo")) ||
                      (p.vpo && p.vpo !== "pedir" && p.vpo !== "apto" && !p.vpoNota?.trim())
                        ? "pendiente"
                        : null
                    }
                    onClick={ed(
                      p.vpo !== "apto" && p.vpo !== "pedir" && p.vpo && !p.vpoNota?.trim()
                        ? "vpoNota"
                        : "vpo",
                    )}
                  />
                ) : null}
                {falta.vpa ? (
                  <FilaResumen
                    id="s-vpa"
                    clave="VPA"
                    valor={p.vpa && p.vpa !== "pedir" ? RES[p.vpa] : (yaDada("vpa") ?? "—")}
                    detalle={
                      p.vpa === "no_apto"
                        ? p.vpaNota?.trim() || "Sin motivo"
                        : p.vpa === "apto_con_recomendaciones"
                          ? p.vpaNota?.trim() || "Faltan las recomendaciones"
                          : undefined
                    }
                    tono={p.vpa === "no_apto" ? "rojo" : undefined}
                    etiqueta={
                      ((!p.vpa || p.vpa === "pedir") && !yaDada("vpa")) ||
                      (p.vpa && p.vpa !== "pedir" && p.vpa !== "apto" && !p.vpaNota?.trim())
                        ? "pendiente"
                        : null
                    }
                    onClick={ed(
                      p.vpa !== "apto" && p.vpa !== "pedir" && p.vpa && !p.vpaNota?.trim()
                        ? "vpaNota"
                        : "vpa",
                    )}
                  />
                ) : null}
              </GrupoResumen>
              <PendientesResumen pendientes={quedan} />
              {error && !error.aviso ? (
                <div key={error.texto} ref={aLaVista} className="mt-4">
                  <Aviso
                    tono={
                      error.codigo === "dato" || error.codigo === "regla" ? "atencion" : "error"
                    }
                    titulo={tituloDeError(error.codigo)}
                    anunciar="urgente"
                  >
                    {error.texto}
                  </Aviso>
                </div>
              ) : null}
            </div>
          ),
          pie: (
            <BotonPie
              id="f-confirm"
              icono="cheque"
              cargando={enviando || confirmando}
              onClick={confirmar}
            >
              {enviando ? "Guardando…" : "Guardar protocolo"}
            </BotonPie>
          ),
        };
      }
    }
  };
  if (siNada && !guardaAlgoDelProtocolo(p)) return siNada;
  const v = pantalla();

  return (
    <EmbudoGuiado
      abierto={abierto}
      titulo={`Completar protocolo de ${paciente.nombre}`}
      paso={paso}
      direccion={e.dir}
      seccion={v.seccion}
      pregunta={v.pregunta}
      ayuda={v.ayuda}
      pie={v.pie}
      posicion={posicionEnFlujo(def, p, flujo)}
      iconoResuelto="persona"
      resuelto={
        <>
          <b className="font-semibold text-texto">{paciente.nombre}</b> · {paciente.edad} años ·{" "}
          {paciente.diagnostico}
        </>
      }
      alAtras={() => {
        if (ocupado) return;
        if (flujo.historial.length === 0) setAbierto(false);
        else enviar({ tipo: "atras" });
      }}
      alCerrar={() => !enviando && !confirmando && setAbierto(false)}
      alCerrado={() => {
        if (window.history.length > 1 && document.referrer.startsWith(window.location.origin))
          router.back();
        else router.push("/censo");
      }}
      ocupado={enviando}
    >
      <AvisosDeLoVigente
        cambios={avisosFijos ?? vigente.cambios}
        noSeGuardo={error?.aviso ? error : null}
        {...vigente.avisos}
      />
      {v.contenido}
    </EmbudoGuiado>
  );
}
