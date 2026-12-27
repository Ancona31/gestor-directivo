/**
 * Lo que se escribió para buscar el código ya queda puesto en el complemento (Ángel, 26-dic-2026:
 * «en la parte del complemento debe aparecer lo escrito ya listo para completar el complemento o
 * agregar mas caracteres»; eligió la «Propuesta 1 con aviso»). Sustituye el «nunca se escribe solo»
 * del 18-dic. Lo usa el buscador de códigos (BuscadorCie), en diagnóstico y en operación.
 *
 *  - Una palabra a medias queda completa con la del nombre del código («apend» → «Apendicectomía»).
 *  - Lo que se escribió buscando por código no se copia.
 *  - Lo que el médico ya editó nunca se pisa: solo cambia lo que se puso solo y nadie ha tocado.
 *  - El lado se lee de lo escrito. Si el diagnóstico lo dice, se agrega a la operación, a la vista y
 *    borrable; si falta y el código lo amerita, se avisa sin bloquear.
 *
 * Puro: sin pantalla ni red.
 */
import { ladoDeTexto } from "@/lib/dominio/censo/diagnostico";
import type { LadoDiagnostico } from "@/lib/dominio/censo/tipos";
import {
  nombreDelCatalogo,
  pareceCodigoCie,
  textoComparable,
  type CatalogoCie,
  type OpcionCie,
} from "./cie";
import { ameritaLado } from "./codigos-con-lado";

/** Siglas del cirujano: se escriben con mayúsculas aunque se tecleen con minúsculas. */
const SIGLAS = new Set(
  "rafi orif atc atr ptc ptr rtc rtr pth amo lca lcp lcm lcl dhs rtup cpre".split(" "),
);

/**
 * Palabras de los catálogos que ya están completas aunque otra más larga empiece igual («hernia» y
 * «herniorrafia», «pie» y «piel»): no se cambian. Los plurales no hacen falta aquí.
 */
const PALABRAS_ENTERAS = new Set(
  `
  acceso accidental acido acidos actual ada afecta age ala alcohol alfa algun alta amplia
  anal aneurisma ano anormal anti antro aorto apendice apropiada area arena arm arma arteria
  asbesto asi asistencia asm asma aura auricula axila ayuda baja balo barr barre berilio beta
  borde bronquio cafe calcaneo callos calor cama canal canula capilar capsula cara carbon
  cardio carpo cateter causa celula celular central centro cerebelo cerebro cervical ciclo
  ciego cloro cola coledoco coli colocar color complica compromete comun con conducto
  conjuntiva conjuntivo contra control coral cornea corona corta corte coxa craneo cromo
  cualquier cutaneo del dermato desde diafragma dias disco diverticulo dolor dorsal dos drc
  droga educacion elevado embrion emocional encefalo encuentra endometrio enfisema enzima
  epididimo eritema eritrocitos escapula esfingolipidos esfinter esofago espasmo especifica
  espera espina esqui esquis esta estano este estilo estoma estres estructura estructural
  exantema excision exterior extrano extrema familia faringe feto fisura fluor forma fragil
  fuga funcion fusion ganglio ganglion ganglios garra gas general gestacion glucosa golpe
  gran granuloma grave habitual halo himen hipo hipofaringe hipomania histiocitos histologica
  historia hormona hospital hues humo iii ileo implica incision influenza inhibidor
  insuficiente intencion intencional intra involucra iso laringe las laxa lengua lesion
  leucoma linea linfocito linfoma liquen lisos lla local longitud mal mala malar malaria mama
  mandibula mania maquina marcador mas masa mastocitos meato media medias medica medicina
  medula mencion metal micro mieloma miliar mineral mixedema mola monos morgagni mortal motor
  musculo nasofaringe natural nervio nervios neural neuro neurona normal nutricion ocupa
  ocurre olfato optico orbita organo origina osteo oval oxazolidina pancreatico par para
  parasitos parkinson paro pasa pediculo pediculos pene penetra penetran penfigo pericardio
  periodo periodonto pero perone peronea persona personal pesca pica pie piel pilar piloro
  piso placenta planta plasma pleura pobre poli polimorfo polio polipo por porta postura
  potencial pre predominante previa primaria primer principal pulga pull pulmon pulpa que
  quirurgica radio recien recto region relacion reside resulta retina reumatoide sacro sal
  salud san seccion sed segun selva senil sensor ser seudo sigmoide sin sinovia sistemica
  situ sobre sola sonda sosten subaracnoide suprarrenal sus tab tapon tarso tendon teno
  tercer tibia timo timpano topica tor total tracto transito traquea trauma tubo tumor ulcera
  ultra unica unico ureter uretero uretra utero vaca vagina vago valvula varo vaso veneno
  veno ventriculo ventriculos vertebra vertebro vesico vesicula via vii vulva yeyuno
  `
    .trim()
    .split(/\s+/),
);

const primeraMayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Una palabra escrita, completa con las del nombre del código. */
function palabraLista(palabra: string, delNombre: readonly string[]): string {
  const p = textoComparable(palabra);
  // Con signos de por medio («L4-L5», «c/malla») o muy corta: como se escribió.
  if (p.length < 3 || p.includes(" ")) return palabra;
  if (SIGLAS.has(p)) return palabra.toUpperCase();
  if (palabra === palabra.toUpperCase()) return palabra;
  const comoSeEscribio = (x: string) =>
    palabra.charAt(0) === palabra.charAt(0).toUpperCase()
      ? primeraMayuscula(x.toLowerCase())
      : x.toLowerCase();
  const signo = /[^\p{L}\p{N}]+$/u.exec(palabra)?.[0] ?? "";
  const igual = delNombre.find((x) => textoComparable(x) === p);
  if (igual) return comoSeEscribio(igual) + signo;
  if (PALABRAS_ENTERAS.has(p) || "derecho".startsWith(p) || "izquierdo".startsWith(p))
    return palabra;
  const larga = delNombre.find((x) => textoComparable(x).startsWith(p));
  if (!larga || [`${p}s`, `${p}es`].includes(textoComparable(larga))) return palabra;
  return comoSeEscribio(larga) + signo;
}

/** Lo escrito en el buscador, listo para el complemento. Vacío si se buscó por código. */
export function complementoDeLoEscrito(escrito: string, opcion: OpcionCie, maximo = 300): string {
  const e = escrito.replace(/\s+/g, " ").trim();
  if (!textoComparable(e) || pareceCodigoCie(e)) return "";
  const delNombre = nombreDelCatalogo(opcion)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const listo = e
    .split(" ")
    .map((w) => palabraLista(w, delNombre))
    .join(" ");
  return primeraMayuscula(listo).slice(0, maximo).trimEnd();
}

// ── El lado ──────────────────────────────────────────────────────────────────────────────────

/** El diagnóstico que acompaña a la operación: de él se lee el lado. */
export interface DiagnosticoDeLaOperacion {
  codigo: string | null | undefined;
  texto: string | null | undefined;
  /** El lado que ya se contestó aparte (el ingreso de Piso lo pregunta). */
  lado?: LadoDiagnostico | null;
}

const ladoDelDiagnostico = (d: DiagnosticoDeLaOperacion): LadoDiagnostico | null =>
  d.lado ?? ladoDeTexto(d.texto);

const MASCULINAS =
  /^(femur|radio|humero|cubito|tobillo|codo|hombro|pie|menisco|tendon|dedo|pulgar|antebrazo|muslo|acetabulo|olecranon|perone|ojo|rinon|testiculo|ureter|oido|parpado|pulmon|hemitorax)$/;
const FEMENINAS =
  /^(cadera|rodilla|tibia|mano|muneca|pierna|clavicula|escapula|rotula|hernia|inguinal|catarata|coxartrosis|gonartrosis|atc|atr|ptc|ptr|rtc|rtr|pth)$/;
/** Si no se nombra ninguna parte: «fijador externo derecho», «catéter doble J izquierdo». */
const COSAS_MASCULINAS =
  /^(fijador|clavo|cateter|implante|injerto|calculo|lito|hidrocele|varicocele)$/;

/** «derecho» o «derecha», según la última parte del cuerpo que nombra el texto. */
export function ladoEnPalabra(lado: LadoDiagnostico, texto: string): string {
  if (lado === "bilateral") return "bilateral";
  const palabras = textoComparable(texto).split(" ").reverse();
  const parte = palabras.find((x) => MASCULINAS.test(x) || FEMENINAS.test(x));
  const masculina = parte ? MASCULINAS.test(parte) : palabras.some((x) => COSAS_MASCULINAS.test(x));
  const o = masculina ? "o" : "a";
  return `${lado === "derecho" ? "derech" : "izquierd"}${o}`;
}

/**
 * El texto con el lado al final (los botones «Derecha», «Izquierda» y «Ambos»). null si no cabe: nunca
 * corta lo escrito.
 */
export function conLadoAlFinal(texto: string, lado: LadoDiagnostico, maximo = 300): string | null {
  const t = texto.trim();
  const palabra = ladoEnPalabra(lado, t);
  if (!t) return primeraMayuscula(palabra);
  const conLado = `${t} ${palabra}`;
  return conLado.length <= maximo ? conLado : null;
}

/** Lo que se puso solo en el complemento. Mientras el texto siga igual, nadie lo ha tocado. */
export interface PuestoSolo {
  /** Lo escrito, sin el lado agregado. */
  base: string;
  /** El lado que se agregó («derecha»), o null. */
  lado: string | null;
  texto: string;
}

/**
 * Lo escrito con el lado que ya se sabe: en el diagnóstico, «bilateral» si lo dice el nombre del
 * código; en la operación, el del diagnóstico cuando el código lo amerita (ambos lados no se copia:
 * puede operarse uno). Si lo escrito ya dice un lado, o se buscó por código, no se agrega nada.
 */
export function ponerSolo(
  catalogo: CatalogoCie,
  opcion: OpcionCie,
  base: string,
  diagnostico?: DiagnosticoDeLaOperacion,
  maximo = 300,
): PuestoSolo {
  let lado: LadoDiagnostico | null = null;
  if (base && !ladoDeTexto(base)) {
    if (catalogo === "cie10") {
      if (/\bbilateral/i.test(nombreDelCatalogo(opcion))) lado = "bilateral";
    } else if (diagnostico && ameritaLado(diagnostico.codigo)) {
      const l = ladoDelDiagnostico(diagnostico);
      if (l === "derecho" || l === "izquierdo") lado = l;
    }
  }
  const conLado = lado && conLadoAlFinal(base, lado, maximo);
  return lado && conLado
    ? { base, lado: ladoEnPalabra(lado, base), texto: conLado }
    : { base, lado: null, texto: base };
}

/** ¿El complemento sigue como se puso solo (o está vacío)? Entonces se puede cambiar solo. */
const intacto = (texto: string, solo: PuestoSolo | null) =>
  !texto.trim() || (solo !== null && texto === solo.texto);

/**
 * El complemento tras elegir (o cambiar) el código. Si nadie lo ha tocado, queda con lo que se
 * escribió en la búsqueda; si el médico ya lo editó, se queda igual y se avisa que cambió solo el
 * código.
 */
export function complementoAlElegir(x: {
  catalogo: CatalogoCie;
  opcion: OpcionCie;
  /** Lo tecleado en el buscador. */
  escrito: string;
  /** El código que había. */
  anterior: OpcionCie | null;
  texto: string;
  solo: PuestoSolo | null;
  diagnostico?: DiagnosticoDeLaOperacion;
  maximo?: number;
}): { texto: string; solo: PuestoSolo | null; cambioSoloCodigo: boolean } {
  if (!intacto(x.texto, x.solo))
    return {
      texto: x.texto,
      solo: null,
      cambioSoloCodigo: x.anterior?.codigo !== x.opcion.codigo,
    };
  const base = complementoDeLoEscrito(x.escrito, x.opcion, x.maximo);
  const solo = ponerSolo(x.catalogo, x.opcion, base, x.diagnostico, x.maximo);
  return { texto: solo.texto, solo, cambioSoloCodigo: false };
}

/**
 * El diagnóstico cambió: lo que se puso solo en la operación lo sigue. null = no hay nada que cambiar
 * (el médico ya lo tocó o queda igual).
 */
export function seguirAlDiagnostico(
  opcion: OpcionCie | null,
  texto: string,
  solo: PuestoSolo | null,
  diagnostico: DiagnosticoDeLaOperacion | undefined,
  maximo?: number,
): PuestoSolo | null {
  if (!opcion || !solo || texto !== solo.texto) return null;
  const nuevo = ponerSolo("cie9", opcion, solo.base, diagnostico, maximo);
  return nuevo.texto === solo.texto ? null : nuevo;
}

/**
 * Lo que se avisa del lado, sin bloquear: «falta» si el código lo amerita y ni el diagnóstico ni la
 * operación lo dicen; «distintos» si uno dice derecho y el otro izquierdo.
 */
export function avisoDeLado(
  diagnostico: DiagnosticoDeLaOperacion | undefined,
  operacion: string | null | undefined,
): "falta" | "distintos" | null {
  if (!diagnostico?.texto?.trim() || !operacion?.trim()) return null;
  const dx = ladoDelDiagnostico(diagnostico);
  const op = ladoDeTexto(operacion);
  if (!dx && !op) return ameritaLado(diagnostico.codigo) ? "falta" : null;
  const uno = (l: LadoDiagnostico | null) => l === "derecho" || l === "izquierdo";
  return uno(dx) && uno(op) && dx !== op ? "distintos" : null;
}
