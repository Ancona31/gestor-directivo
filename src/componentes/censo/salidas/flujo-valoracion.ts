/**
 * Embudos de la valoración que no se suelta (entregas 3 y 4 de
 * docs/propuestas/flujo-valoraciones-preoperatorias.md; decisiones del 3 dic). Una pregunta por
 * pantalla, opciones grandes; Argus decide la logística (qué formato, a quién, qué sigue) y cada
 * toque es una decisión real.
 *
 *  - «No apto» (desde «¿Cómo salió?»): ¿Por qué no es apto? → ¿Qué sigue? → ¿Qué pidió? → el
 *    detalle de cada cosa → «Esto va a pasar».
 *  - «¿Qué contestó Neumología?» (una interconsulta del hilo): por su parte se puede operar (con sus
 *    recomendaciones), pidió algo y vuelve a valorar, o pidió algo más y ya no vuelve.
 *  - «Agregar algo que pidieron»: solo ¿Qué pidió? y su detalle.
 *
 * Puro: pasos, lo que se manda a la base (`planNoApto`, `planContesto`, `pedidosDe`) y lo que va
 * a pasar (`loQueVaAPasar`), para el resumen y las pruebas.
 */
import type { Compartible } from "@/lib/dominio/censo/hilo";
import { OTRA, valor, type OpcionPaso, type PasoSalida, type Respuestas } from "./flujo-salidas";

/**
 * Modos (0467–0469 agregan los últimos tres):
 *  - todavia_no  «Todavía no está en condiciones» en la revaloración: ¿Qué falta? (queda registrado
 *                y la valoración vuelve a «en espera»).
 *  - decidir     «¿Qué se decide con este paciente?» (no es candidato; solo la jefatura).
 *  - no_se_pudo  «No se pudo: ecocardiograma. ¿Qué hacemos?».
 */
export type ModoEmbudoValoracion =
  | "no_apto"
  | "contesto"
  | "agregar"
  | "todavia_no"
  | "decidir"
  | "no_se_pudo";

export interface ContextoValoracion {
  modo: ModoEmbudoValoracion;
  /** La valoración del hilo. */
  tipo: "vpo" | "vpa";
  /** Su dueño ahora: «Medicina interna», «Cardiología» o «Anestesiología». */
  dueno: string;
  /** Quién contesta (en «contesto»: el servicio de la interconsulta). */
  quien: string;
  /** Lo que la otra valoración ya pidió y sigue abierto (pedido compartido VPO/VPA). */
  compartibles?: readonly Compartible[];
  /** «No se pudo»: lo que no se pudo («Ecocardiograma») y la nota con que se cerró. */
  noSePudo?: { que: string; nota: string | null } | null;
  /** Quien mira es la jefatura (en «no se pudo» no se le ofrece «Que decida el jefe»). */
  esJefe?: boolean;
  /** «No es candidato»: quién lo dijo y por qué. */
  noCandidato?: { quien: string | null; motivo: string | null } | null;
}

/** Lo que pidió, como lo recibe la base (app.hilo_crear_pedidos, 0463). */
export interface PedidoValoracion {
  que:
    | "laboratorios"
    | "estudio"
    | "interconsulta"
    | "otra_unidad"
    | "indicaciones"
    | "esperar"
    | "otro"
    | "existente";
  texto?: string;
  estudio?: "eco" | "rx" | "especial";
  formato?: "servicios" | "referencia";
  /** «existente»: el pendiente que ya pidió la otra valoración (cuenta para las dos). */
  pendiente?: string;
}

export const SEP = ",";

const sig = (t: "vpo" | "vpa") => t.toUpperCase();

/** Motivos frecuentes de «No apto» (sugerencias: siempre se puede escribir otro). */
export const MOTIVOS_NO_APTO = [
  "Glucosa descontrolada",
  "Presión arterial descontrolada",
  "Infección de vías respiratorias",
  "Anemia",
  "Alteración de electrolitos",
  "Cardiopatía por estudiar",
] as const;

/** Laboratorios que se piden con más frecuencia para revalorar. */
export const LABORATORIOS_SUGERIDOS = [
  "Glucosa central",
  "Hemoglobina glucosilada",
  "Electrolitos séricos",
  "Biometría hemática",
  "Química sanguínea",
  "Enzimas cardiacas",
] as const;

/** Servicios a los que se pide valoración con más frecuencia (además de Cardiología). */
export const SERVICIOS_DEL_HILO = [
  "Neumología",
  "Nefrología",
  "Endocrinología",
  "Geriatría",
  "Hematología",
] as const;

const OTRA_OPCION = (titulo: string): OpcionPaso => ({
  valor: OTRA,
  titulo,
  icono: "lapiz",
  color: "gris",
});

function texto(
  id: string,
  pregunta: string,
  etiqueta: string,
  resumen: string,
  placeholder: string,
  depende?: string,
  opcional = false,
): PasoSalida {
  return {
    id,
    pregunta,
    entrada: { tipo: "texto", etiqueta, placeholder, opcional },
    resumen,
    depende,
  };
}

/** Lo que se puede pedir (casillas). */
function opcionesQue(c: ContextoValoracion): OpcionPaso[] {
  const otra = c.tipo === "vpo" ? "VPA" : "VPO";
  return [
    ...(c.compartibles?.length
      ? [
          {
            valor: "existente",
            titulo: `Lo que ya se pidió para la ${otra}`,
            descripcion: "Cuenta para las dos; no se pide otra vez",
            icono: "clip",
            color: "azul",
          } satisfies OpcionPaso,
        ]
      : []),
    {
      valor: "laboratorios",
      titulo: "Laboratorios",
      descripcion: "Nace su solicitud de laboratorio",
      icono: "matraz",
      color: "azul",
    },
    {
      valor: "estudio",
      titulo: "Un estudio",
      descripcion: "Ecocardiograma, radiografía u otro",
      icono: "radiografia",
      color: "indigo",
    },
    {
      valor: "interconsulta",
      titulo: "Valoración por otro servicio",
      descripcion:
        c.modo === "no_apto" && c.tipo === "vpo"
          ? "Pide sus cosas, deja recomendaciones y la VPO regresa"
          : "Nace la interconsulta con su 4-30-200",
      icono: "estetoscopio",
      color: "morado",
    },
    {
      valor: "indicaciones",
      titulo: "Ajustar indicaciones o tratamiento",
      descripcion: "Insulina, antihipertensivo, antibiótico…",
      icono: "pastilla",
      color: "verde",
    },
    {
      valor: "esperar",
      titulo: "Que mejore el paciente",
      descripcion: "Nace «Revisar si ya está en condiciones»",
      icono: "reloj",
      color: "naranja",
    },
    {
      valor: "otra_unidad",
      titulo: "Algo de otra unidad",
      descripcion: "Con su 4-30-8",
      icono: "edificio",
      color: "gris",
    },
    {
      valor: "otro",
      titulo: "Otra cosa",
      descripcion: "La escribes",
      icono: "lapiz",
      color: "gris",
    },
  ];
}

const QUE_TITULO: Record<PedidoValoracion["que"], string> = {
  laboratorios: "Laboratorios",
  estudio: "Un estudio",
  interconsulta: "Valoración por otro servicio",
  indicaciones: "Ajustar indicaciones",
  esperar: "Que mejore el paciente",
  otra_unidad: "Algo de otra unidad",
  otro: "Otra cosa",
  existente: "Lo que ya se pidió",
};

export function marcados(a: Respuestas, id = "que"): PedidoValoracion["que"][] {
  return (a[id] ?? "").split(SEP).filter((x): x is PedidoValoracion["que"] => x in QUE_TITULO);
}

/** ¿Qué pidió? y el detalle de cada cosa marcada. */
function pasosQue(a: Respuestas, c: ContextoValoracion, depende?: string): PasoSalida[] {
  const pasos: PasoSalida[] = [
    {
      id: "que",
      pregunta:
        c.modo === "contesto"
          ? `¿Qué pidió ${c.quien}?`
          : c.modo === "todavia_no"
            ? "¿Qué falta?"
            : "¿Qué pidió?",
      ayuda:
        c.modo === "todavia_no"
          ? "Queda registrado y la valoración vuelve a «en espera» hasta que esté."
          : "Marca todo lo que pidió. Cada cosa nace con su formato, colgada de la valoración.",
      resumen: c.modo === "todavia_no" ? "Falta" : "Pidió",
      multiple: true,
      depende,
      opciones: opcionesQue(c),
      formato: (v) =>
        v
          .split(SEP)
          .map((x) => QUE_TITULO[x as PedidoValoracion["que"]] ?? x)
          .join(", "),
    },
  ];
  const m = marcados(a);
  if (m.includes("existente") && c.compartibles?.length) {
    pasos.push({
      id: "ya",
      pregunta: `¿Cuál de lo ya pedido para la ${c.tipo === "vpo" ? "VPA" : "VPO"}?`,
      ayuda: "Es el mismo pendiente: cuando esté, cuenta para las dos valoraciones.",
      resumen: "Ya pedido",
      multiple: true,
      depende: "que",
      opciones: c.compartibles.map((x) => ({
        valor: x.pendienteId,
        titulo: textoCompartible(x),
        icono: "clip",
        color: "azul",
      })),
      formato: (v) =>
        v
          .split(SEP)
          .map((id) => {
            const x = c.compartibles?.find((y) => y.pendienteId === id);
            return x ? textoCompartible(x) : id;
          })
          .join(", "),
    });
  }
  if (m.includes("laboratorios")) {
    pasos.push({
      id: "lab",
      pregunta: "¿Qué laboratorios?",
      resumen: "Laboratorios",
      depende: "que",
      opciones: [
        ...LABORATORIOS_SUGERIDOS.map((l) => ({ valor: l, titulo: l })),
        OTRA_OPCION("Otros laboratorios"),
      ],
    });
    if (a.lab === OTRA)
      pasos.push(
        texto(
          "lab_txt",
          "Escribe qué laboratorios",
          "Laboratorios",
          "Laboratorios",
          "p. ej. glucosa y HbA1c",
          "lab",
        ),
      );
  }
  if (m.includes("estudio")) {
    pasos.push({
      id: "est",
      pregunta: "¿Qué estudio?",
      resumen: "Estudio",
      depende: "que",
      opciones: [
        {
          valor: "eco",
          titulo: "Ecocardiograma",
          descripcion: "4-30-200 a electrodiagnóstico",
          icono: "corazon",
          color: "rojo",
        },
        {
          valor: "rx",
          titulo: "Radiografía",
          descripcion: "Solicitud de rayos X",
          icono: "radiografia",
          color: "indigo",
        },
        {
          valor: "especial",
          titulo: "Otro estudio",
          descripcion: "Lo escribes y eliges el formato",
          icono: "lapiz",
          color: "gris",
        },
      ],
      formato: (v) =>
        v === "eco" ? "Ecocardiograma" : v === "rx" ? "Radiografía" : "Otro estudio",
    });
    if (a.est === "rx")
      pasos.push(
        texto(
          "est_rx",
          "¿Qué radiografía?",
          "Radiografía",
          "Radiografía",
          "p. ej. tele de tórax",
          "est",
          true,
        ),
      );
    if (a.est === "especial") {
      pasos.push(
        texto(
          "est_txt",
          "¿Qué estudio?",
          "Estudio",
          "Estudio",
          "p. ej. gammagrama cardiaco",
          "est",
        ),
      );
      pasos.push({
        id: "est_fmt",
        pregunta: "¿Dónde se hace?",
        ayuda: "Argus redacta la hoja que corresponde.",
        resumen: "Se pide con",
        depende: "est",
        opciones: [
          {
            valor: "servicios",
            titulo: "Aquí, en la unidad",
            descripcion: "4-30-200",
            icono: "documento",
            color: "azul",
          },
          {
            valor: "referencia",
            titulo: "En otra unidad",
            descripcion: "4-30-8",
            icono: "edificio",
            color: "naranja",
          },
        ],
        formato: (v) => (v === "referencia" ? "4-30-8" : "4-30-200"),
      });
    }
  }
  if (m.includes("interconsulta")) {
    const conCardio = c.modo !== "no_apto" || c.tipo === "vpa";
    pasos.push({
      id: "ic",
      pregunta: "¿A qué servicio?",
      resumen: "Valoración por",
      depende: "que",
      opciones: [
        ...[...(conCardio ? ["Cardiología"] : []), ...SERVICIOS_DEL_HILO].map((s): OpcionPaso => ({
          valor: s,
          titulo: s,
          icono: "estetoscopio",
          color: "morado",
        })),
        OTRA_OPCION("Otro servicio"),
      ],
    });
    if (a.ic === OTRA)
      pasos.push(
        texto(
          "ic_txt",
          "¿Qué servicio?",
          "Servicio",
          "Valoración por",
          "p. ej. Reumatología",
          "ic",
        ),
      );
  }
  if (m.includes("indicaciones"))
    pasos.push(
      texto(
        "ind",
        "¿Qué indicaciones?",
        "Indicaciones",
        "Indicaciones",
        "p. ej. esquema de insulina",
        "que",
      ),
    );
  if (m.includes("otra_unidad"))
    pasos.push(
      texto(
        "ou",
        "¿Qué se pide a otra unidad?",
        "Qué se pide",
        "Otra unidad",
        "p. ej. resonancia magnética",
        "que",
      ),
    );
  if (m.includes("otro"))
    pasos.push(texto("otro", "¿Qué pidió?", "Qué pidió", "Otra cosa", "Lo que pidió", "que"));
  return pasos;
}

function textoCompartible(x: Compartible): string {
  const d = x.descripcion?.trim();
  if (x.tipo === "interconsulta") return d ? `Interconsulta a ${d}` : "Interconsulta";
  if (x.tipo === "otra_unidad") return d ? `Otra unidad: ${d}` : "Otra unidad";
  if (x.tipo === "en_condiciones") return "Que mejore el paciente";
  return d ?? x.tipo;
}

/** Servicios que dan la VPO (Lee, Detsky, Goldman): solo Medicina interna o Cardiología. */
export const DAN_LA_VPO = ["Medicina interna", "Cardiología"] as const;

/** «¿Qué se decide con este paciente?» (solo la jefatura). */
function pasosDecidir(a: Respuestas, c: ContextoValoracion): PasoSalida[] {
  const pasos: PasoSalida[] = [
    {
      id: "dec",
      pregunta: "¿Qué se decide con este paciente?",
      ayuda: c.noCandidato?.motivo
        ? `${c.noCandidato.quien ?? c.dueno}: «${c.noCandidato.motivo}»`
        : undefined,
      resumen: "Se decide",
      opciones: [
        {
          valor: "se_va_sin_operarse",
          titulo: "Se va sin operarse",
          descripcion: "Manejo conservador · cierra el protocolo",
          icono: "casa",
          color: "gris",
        },
        {
          valor: "otra_opinion",
          titulo: "Pedir otra opinión",
          descripcion:
            c.tipo === "vpa"
              ? "La valoración sigue viva con Anestesiología"
              : "La valoración sigue viva con otro servicio",
          icono: "estetoscopio",
          color: "azul",
        },
        {
          valor: "se_opera_con_riesgo",
          titulo: "Se opera aceptando el riesgo",
          descripcion: "Entra como urgencia · sin valoración ni laboratorios",
          icono: "atencion",
          color: "rojo",
        },
      ],
      formato: (v) =>
        v === "se_va_sin_operarse"
          ? "Se va sin operarse"
          : v === "otra_opinion"
            ? "Pedir otra opinión"
            : "Se opera aceptando el riesgo",
    },
  ];
  if (a.dec === "otra_opinion" && c.tipo === "vpo")
    pasos.push({
      id: "pasa",
      pregunta: "¿Quién da la otra opinión?",
      ayuda: "La valoración preoperatoria solo la dan Medicina interna o Cardiología.",
      resumen: "Otra opinión de",
      depende: "dec",
      opciones: [...DAN_LA_VPO]
        .sort((x, y) => Number(x === c.dueno) - Number(y === c.dueno))
        .map((s) => ({
          valor: s,
          titulo: s,
          descripcion: s === c.dueno ? "Otro médico del mismo servicio" : undefined,
          icono: s === "Cardiología" ? ("corazon" as const) : ("estetoscopio" as const),
          color: s === "Cardiología" ? ("rojo" as const) : ("morado" as const),
        })),
    });
  if (a.dec === "se_va_sin_operarse")
    pasos.push(
      texto("nota", "¿Alguna nota?", "Nota", "Nota", "Se habló con la familia…", "dec", true),
    );
  if (a.dec === "se_opera_con_riesgo")
    pasos.push(
      texto(
        "nota",
        "¿Por qué se opera aceptando el riesgo?",
        "Por qué",
        "Por qué",
        "p. ej. fractura inestable; la familia acepta el riesgo",
        "dec",
      ),
    );
  return pasos;
}

/** «No se pudo: ecocardiograma. ¿Qué hacemos?» */
function pasosNoSePudo(c: ContextoValoracion): PasoSalida[] {
  const que = c.noSePudo?.que ?? "lo que pidió";
  const opciones: OpcionPaso[] = [
    {
      valor: "otra_forma",
      titulo: "Pedirlo de otra forma",
      descripcion: `Nace «Otra unidad: ${que}» con su 4-30-8`,
      icono: "edificio",
      color: "azul",
    },
    {
      valor: "revalorar_asi",
      titulo: "Pedir la revaloración así",
      descripcion: `La 4-30-200 dice que no se pudo ${que.toLowerCase()}`,
      icono: "deshacer",
      color: "naranja",
    },
  ];
  if (!c.esJefe)
    opciones.push({
      valor: "jefe",
      titulo: "Que decida el jefe",
      descripcion: "Pasa a «Solo tú lo resuelves» del jefe",
      icono: "persona",
      color: "gris",
    });
  return [
    {
      id: "nsp",
      pregunta: `No se pudo: ${que.toLowerCase()}. ¿Qué hacemos?`,
      ayuda: c.noSePudo?.nota ?? undefined,
      resumen: "Hacemos",
      opciones,
      formato: (v) => opciones.find((o) => o.valor === v)?.titulo ?? v,
    },
  ];
}

/** Los pasos de cada embudo. */
export function pasosValoracion(a: Respuestas, c: ContextoValoracion): PasoSalida[] {
  if (c.modo === "agregar" || c.modo === "todavia_no") return pasosQue(a, c);
  if (c.modo === "decidir") return pasosDecidir(a, c);
  if (c.modo === "no_se_pudo") return pasosNoSePudo(c);
  if (c.modo === "contesto") {
    const pasos: PasoSalida[] = [
      {
        id: "resp",
        pregunta: `¿Qué contestó ${c.quien}?`,
        resumen: "Contestó",
        opciones: [
          {
            valor: "sin_pendientes",
            titulo: "Por su parte se puede operar",
            descripcion: "Sus recomendaciones se guardan con las de la valoración",
            icono: "cheque",
            color: "verde",
          },
          {
            valor: "pidio_y_vuelve",
            titulo: "Pidió algo y vuelve a valorar",
            descripcion: `Cuando esté, «Solicitar revaloración a ${c.quien}»`,
            icono: "deshacer",
            color: "azul",
          },
          {
            valor: "pidio_y_no_vuelve",
            titulo: "Pidió algo más y ya no vuelve",
            descripcion: "Cuando esté, la valoración regresa a su dueño",
            icono: "lista",
            color: "naranja",
          },
        ],
        formato: (v) =>
          v === "sin_pendientes"
            ? "Por su parte se puede operar"
            : v === "pidio_y_vuelve"
              ? "Pidió algo y vuelve a valorar"
              : "Pidió algo más y ya no vuelve",
      },
    ];
    if (a.resp === "sin_pendientes")
      pasos.push(
        texto(
          "recs",
          "¿Qué recomendaciones dejó?",
          "Recomendaciones",
          "Recomendaciones",
          "Escríbelas como vienen en la nota",
          "resp",
        ),
      );
    else if (a.resp) pasos.push(...pasosQue(a, c, "resp"));
    // Decisión del 3 dic (b): si ya no vuelve, sus recomendaciones no se pierden (opcional).
    if (a.resp === "pidio_y_no_vuelve" && a.que)
      pasos.push(
        texto(
          "recs",
          "¿Dejó recomendaciones?",
          "Recomendaciones",
          "Recomendaciones",
          "Escríbelas como vienen en la nota (opcional)",
          "que",
          true,
        ),
      );
    return pasos;
  }
  // «No apto».
  const pasos: PasoSalida[] = [
    {
      id: "motivo",
      pregunta: "¿Por qué no es apto?",
      ayuda: `Lo que dice la nota de ${c.dueno}.`,
      resumen: "No apto por",
      opciones: [
        ...MOTIVOS_NO_APTO.map((m) => ({ valor: m, titulo: m })),
        OTRA_OPCION("Otro motivo"),
      ],
    },
  ];
  if (a.motivo === OTRA)
    pasos.push(
      texto(
        "motivo_txt",
        "Escribe el motivo",
        "Motivo",
        "No apto por",
        "Como viene en la nota",
        "motivo",
      ),
    );
  // Decisión del 3 dic (a): la frase o «Otro», siempre con un campo opcional para el dato.
  if (a.motivo)
    pasos.push(
      texto(
        "motivo_dato",
        "¿Algún dato que lo complete?",
        "Dato",
        "Dato",
        "p. ej. 286 mg/dL (opcional)",
        a.motivo === OTRA ? "motivo_txt" : "motivo",
        true,
      ),
    );
  const siguientes: OpcionPaso[] = [
    {
      valor: "revalora",
      titulo: "Pidió algo y vuelve a valorar",
      descripcion: `Estudios, tratamiento o que mejore; después lo revalora ${c.dueno}`,
      icono: "deshacer",
      color: "azul",
    },
  ];
  if (c.tipo === "vpo")
    siguientes.push({
      valor: "pasa_a_otro_servicio",
      titulo: "Pidió valoración por otro servicio",
      descripcion:
        c.dueno === "Cardiología"
          ? "Pide sus cosas y la VPO regresa a Cardiología"
          : "Cardiología se queda con la VPO; cualquier otro, la regresa",
      icono: "estetoscopio",
      color: "morado",
    });
  siguientes.push({
    valor: "no_candidato",
    titulo: "No es candidato a cirugía",
    descripcion: "Lo decide la jefatura",
    icono: "pausa",
    color: "rojo",
  });
  pasos.push({
    id: "sigue",
    pregunta: "¿Qué sigue?",
    resumen: "Sigue",
    opciones: siguientes,
    formato: (v) => siguientes.find((o) => o.valor === v)?.titulo ?? v,
  });
  if (a.sigue === "revalora") pasos.push(...pasosQue(a, c, "sigue"));
  if (a.sigue === "pasa_a_otro_servicio") {
    const opciones: OpcionPaso[] = [
      ...(c.dueno !== "Cardiología"
        ? [
            {
              valor: "Cardiología",
              titulo: "Cardiología",
              descripcion: "La VPO pasa al cardiólogo y ya no regresa a interna",
              icono: "corazon" as const,
              color: "rojo" as const,
            },
          ]
        : []),
      ...SERVICIOS_DEL_HILO.map((s) => ({
        valor: s,
        titulo: s,
        descripcion: `Deja sus recomendaciones y la VPO regresa a ${c.dueno}`,
        icono: "estetoscopio" as const,
        color: "morado" as const,
      })),
      OTRA_OPCION("Otro servicio"),
    ];
    pasos.push({
      id: "serv",
      pregunta: "¿A qué servicio?",
      resumen: "Valoración por",
      depende: "sigue",
      opciones,
    });
    if (a.serv === OTRA)
      pasos.push(
        texto(
          "serv_txt",
          "¿Qué servicio?",
          "Servicio",
          "Valoración por",
          "p. ej. Reumatología",
          "serv",
        ),
      );
    const servicio = valor(a, "serv");
    if (servicio && !esCardiologia(servicio)) {
      pasos.push({
        id: "mas",
        pregunta: `¿${c.dueno} pidió algo más?`,
        resumen: "Algo más",
        depende: "serv",
        opciones: [
          { valor: "no", titulo: "No, solo la valoración", icono: "cheque", color: "verde" },
          { valor: "si", titulo: "Sí, también pidió algo", icono: "lista", color: "azul" },
        ],
        formato: (v) => (v === "si" ? "Sí" : "No"),
      });
      if (a.mas === "si") pasos.push(...pasosQue(a, c, "mas"));
    }
  }
  return pasos;
}

export function esCardiologia(s: string): boolean {
  return /^cardiolog/i.test(s.normalize("NFD").replace(/[̀-ͯ]/g, ""));
}

/** Lo marcado en «¿Qué pidió?», con su detalle, como lo recibe la base. */
export function pedidosDe(a: Respuestas): PedidoValoracion[] {
  const out: PedidoValoracion[] = [];
  for (const q of marcados(a)) {
    switch (q) {
      case "existente":
        for (const id of (a.ya ?? "").split(SEP).filter(Boolean))
          out.push({ que: "existente", pendiente: id });
        break;
      case "laboratorios":
        out.push({ que: q, texto: valor(a, "lab") });
        break;
      case "estudio":
        if (a.est === "eco") out.push({ que: q, estudio: "eco" });
        else if (a.est === "rx")
          out.push({ que: q, estudio: "rx", texto: a.est_rx?.trim() || undefined });
        else
          out.push({
            que: q,
            estudio: "especial",
            texto: a.est_txt?.trim(),
            formato: a.est_fmt === "referencia" ? "referencia" : "servicios",
          });
        break;
      case "interconsulta":
        out.push({ que: q, texto: valor(a, "ic") });
        break;
      case "indicaciones":
        out.push({ que: q, texto: a.ind?.trim() });
        break;
      case "otra_unidad":
        out.push({ que: q, texto: a.ou?.trim() });
        break;
      case "otro":
        out.push({ que: q, texto: a.otro?.trim() });
        break;
      case "esperar":
        out.push({ que: q });
        break;
    }
  }
  return out;
}

/** Lo que se manda a app.fn_valoracion_no_apta. */
export function planNoApto(a: Respuestas): {
  motivo: string;
  siguiente: "revalora" | "pasa_a_otro_servicio" | "no_candidato";
  pasaA?: string;
  pedidos: PedidoValoracion[];
} {
  const siguiente =
    a.sigue === "pasa_a_otro_servicio" || a.sigue === "no_candidato" ? a.sigue : "revalora";
  const dato = a.motivo_dato?.trim();
  const base = valor(a, "motivo") ?? "";
  return {
    motivo: dato ? `${base.replace(/[.,;\s]+$/, "")}, ${dato}` : base,
    siguiente,
    pasaA: siguiente === "pasa_a_otro_servicio" ? valor(a, "serv") : undefined,
    pedidos:
      siguiente === "revalora" || (siguiente === "pasa_a_otro_servicio" && a.mas === "si")
        ? pedidosDe(a)
        : [],
  };
}

/** Lo que se manda a app.fn_contestar_interconsulta. */
export function planContesto(a: Respuestas): {
  respuesta: "sin_pendientes" | "pidio_y_vuelve" | "pidio_y_no_vuelve";
  texto?: string;
  pedidos: PedidoValoracion[];
} {
  const respuesta =
    a.resp === "pidio_y_vuelve" || a.resp === "pidio_y_no_vuelve" ? a.resp : "sin_pendientes";
  return {
    respuesta,
    texto: respuesta === "pidio_y_vuelve" ? undefined : a.recs?.trim() || undefined,
    pedidos: respuesta === "sin_pendientes" ? [] : pedidosDe(a),
  };
}

/** Cómo nace cada cosa pedida: «Laboratorio especial: Glucosa central · con su solicitud». */
export function textoPedido(p: PedidoValoracion): string {
  switch (p.que) {
    case "laboratorios":
      return `Laboratorio: ${p.texto ?? "—"} · con su solicitud de laboratorio`;
    case "estudio":
      if (p.estudio === "eco") return "Ecocardiograma · 4-30-200 a electrodiagnóstico";
      if (p.estudio === "rx") return `${p.texto ?? "Radiografía"} · solicitud de rayos X`;
      return `${p.texto ?? "Estudio"} · ${p.formato === "referencia" ? "4-30-8" : "4-30-200"}`;
    case "interconsulta":
      return `Interconsulta a ${p.texto ?? "—"} · 4-30-200`;
    case "otra_unidad":
      return `Otra unidad: ${p.texto ?? "—"} · 4-30-8`;
    case "indicaciones":
      return `Actualizar indicaciones: ${p.texto ?? "—"}`;
    case "esperar":
      return "Revisar si ya está en condiciones";
    case "otro":
      return p.texto ?? "Otra cosa";
    case "existente":
      return "Lo que ya se pidió para la otra valoración · cuenta para las dos";
  }
}

/** Lo que se manda a app.fn_decidir_no_candidato. */
export function planDecidir(
  a: Respuestas,
  c: Pick<ContextoValoracion, "tipo">,
): {
  decision: "se_va_sin_operarse" | "otra_opinion" | "se_opera_con_riesgo";
  nota?: string;
  pasaA?: string;
} {
  const decision =
    a.dec === "otra_opinion" || a.dec === "se_opera_con_riesgo" ? a.dec : "se_va_sin_operarse";
  return {
    decision,
    nota: decision === "otra_opinion" ? undefined : a.nota?.trim() || undefined,
    pasaA:
      decision === "otra_opinion" ? (c.tipo === "vpa" ? "Anestesiología" : a.pasa) : undefined,
  };
}

/** «Esto va a pasar»: lo que Argus hace con lo contestado, antes de guardar. */
export function loQueVaAPasar(a: Respuestas, c: ContextoValoracion): string[] {
  const s = sig(c.tipo);
  if (c.modo === "decidir") {
    const p = planDecidir(a, c);
    if (p.decision === "se_va_sin_operarse")
      return [
        "Se cierra el protocolo: se va sin operarse (manejo conservador).",
        "El paciente queda «En evolución» y se le pregunta cada día.",
      ];
    if (p.decision === "otra_opinion")
      return [
        `La ${s} sigue viva: «Pedir ${s === "VPO" ? "valoración preoperatoria" : "valoración preanestésica"} a ${p.pasaA ?? "…"}», con su 4-30-200 redactada.`,
      ];
    return [
      `La ${s} se cierra: no apta; se opera por decisión de jefatura.`,
      "Entra como urgencia: no pide valoración ni laboratorios (solo en este caso).",
      "Queda en «Listos para programar» con la leyenda y tu nota. Quirófano no cambia.",
    ];
  }
  if (c.modo === "no_se_pudo") {
    const que = c.noSePudo?.que ?? "lo que pidió";
    if (a.nsp === "otra_forma")
      return [`Nace: Otra unidad: ${que} · 4-30-8`, `La ${s} espera eso antes de la revaloración.`];
    if (a.nsp === "revalorar_asi")
      return [
        `Sigue: «Solicitar revaloración» de la ${s}; la hoja dice que no se pudo ${que.toLowerCase()}.`,
      ];
    return ["El jefe lo ve en «Solo tú lo resuelves» y decide qué hacemos."];
  }
  if (c.modo === "todavia_no")
    return [
      ...pedidosDe(a).map((p) => `Nace: ${textoPedido(p)}`),
      `La ${s} vuelve a «en espera»; cuando esté, otra vez «Solicitar revaloración».`,
    ];
  if (c.modo === "agregar") {
    return [
      ...pedidosDe(a).map((p) => `Nace: ${textoPedido(p)}`),
      `La ${s} espera también esto antes de la revaloración.`,
    ];
  }
  if (c.modo === "contesto") {
    const p = planContesto(a);
    if (p.respuesta === "sin_pendientes")
      return [
        `${c.quien} queda contestada: por su parte se puede operar.`,
        `Sus recomendaciones se ven con las de la ${s}, al programar y en la entrega.`,
        `Cuando no quede nada pendiente: «Solicitar revaloración a ${c.dueno}».`,
      ];
    return [
      ...p.pedidos.map((x) => `Nace: ${textoPedido(x)}`),
      p.respuesta === "pidio_y_vuelve"
        ? `Cuando esté: «Solicitar revaloración a ${c.quien}», con su 4-30-200 redactada.`
        : `Cuando esté, la ${s} regresa a ${c.dueno}: «Solicitar revaloración».`,
    ];
  }
  const p = planNoApto(a);
  const fin = [`El paciente queda «En evolución · no apto (${s})» hasta que lo revaloren apto.`];
  if (p.siguiente === "no_candidato")
    return [
      `La ${s} queda: «No es candidato a cirugía · decisión de jefatura».`,
      "La jefatura lo ve en sus pendientes; nada se pide por ahora.",
      ...fin,
    ];
  if (p.siguiente === "pasa_a_otro_servicio" && p.pasaA && esCardiologia(p.pasaA))
    return [
      `La ${s} pasa a Cardiología y ya no regresa a ${c.dueno}.`,
      "Sigue: «Pedir valoración preoperatoria a Cardiología», con su 4-30-200 redactada.",
      ...fin,
    ];
  const servicio = p.siguiente === "pasa_a_otro_servicio" ? p.pasaA : null;
  return [
    `La ${s} sigue abierta, en espera de lo que pidió.`,
    ...(servicio ? [`Nace: Interconsulta a ${servicio} · 4-30-200`] : []),
    ...p.pedidos.map((x) => `Nace: ${textoPedido(x)}`),
    ...(servicio
      ? [`${servicio} pide sus cosas y deja sus recomendaciones; la ${s} regresa a ${c.dueno}.`]
      : []),
    `Con todo lo pedido: «Solicitar revaloración a ${c.dueno}», con su 4-30-200 redactada.`,
    ...fin,
  ];
}
