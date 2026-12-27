/**
 * Qué estudios nombra un texto libre (pedido 98): «QS de 6 elementos», «BH/QS», «Azúcar en sangre», «Hb 8.5».
 * Espejo de app.lab_leer, app.estudios_parecidos y app.lab_valor_nombra: las tablas de formas de
 * supabase/tests/*_resultado_del_valorador.sql se comprueban también aquí (lectura-de-laboratorios.test.ts). Puro.
 *
 * Lo seguro va a su renglón; lo que se parece o no se reconoce se pregunta: ni se adivina ni pasa callado.
 */
import { nombreNormal } from "../historico-labs";
import type { FijoBateria } from "./bateria";

const ORDEN: readonly FijoBateria[] = [
  "hb",
  "tp",
  "plaquetas",
  "glucosa",
  "creatinina",
  "tsh",
  "inr",
  "ttpa",
  "pcr",
  "procalcitonina",
];
const enOrden = (ks: readonly FijoBateria[]) => ORDEN.filter((k) => ks.includes(k));
const entero = (...partes: string[]) => new RegExp(`^(${partes.join("|")})$`);

/** Acompañan al estudio sin cambiarlo («nueva», «completa», «para la VPO»). */
const SOBRA = entero(
  "nuev[oa]s?|nuevamente|otr[oa]s?|control|controles|tomar?|pedir|solicitar|solicito|solicita|solicitud|repetir|repeticion",
  "hoy|manana|urgentes?|urgencias?|stat|ya|en|del?|la|el|los|las|sus?|para|por|favor|ayunas?|ayuno|basal|labs?|laboratorios?",
  "estudios?|examen|examenes|analisis|pruebas?|resultados?|reporte|traer|recabar|faltan?|pendientes?|ver|revisar",
  "cada|diari[oa]s?|dia|tercer|turnos?|seriad[oa]s?|noche|tarde|[0-9]{1,2}(h|hs|hrs|am|pm)",
  "actualizar|actualizad[oa]s?|recientes?|actual|actuales|nivel|niveles|cifras?|valor|valores|determinacion|cuenta|conteo",
  "recuento|perfil|panel|paquete|bateria|rutina|complet[oa]s?|simple|basic[oa]s?|central|seric[oa]s?|venosa|plasmatica",
  "sangre|suero|muestra|paraclinicos?|antes|cirugia|qx|vpo|vpa|valoracion|revaloracion|anestesia|diferencial",
);
const ELEMENTOS = entero("elem|elementos?|parametros?|determinaciones|analitos");
const CUANTOS = entero(
  "[0-9]+|i|ii|iii|iv|v|vi|xii|xviii|xxiv|tres|cuatro|cinco|seis|siete|ocho|diez|doce|dieciocho|veinticuatro",
);
const PLAZO = entero("[0-9]{1,2}");
const HORAS = entero("h|hs|hrs?|horas?|min|minutos|dias|am|pm");
const UNE = entero("y|e|con|mas|o|u");
const FLUIDOS = "orina|urinari[oa]s?|lcr|cefalorraquideo|liquido|sinovial|pleural|peritoneal";
/** No es de sangre. Solo la glucosa, la creatinina y la PCR se piden así; una BH nunca. */
const FLUIDO = entero(FLUIDOS);
/** Es otro estudio. */
const OTRO_ESTUDIO = entero(
  "depuracion|aclaramiento|glucosilada|glicosilada|glucosidada|glicada|a1c|electroforesis|fosfato|deshidrogenasa",
);
const TAMBIEN_EN_FLUIDO: readonly FijoBateria[] = ["glucosa", "creatinina", "pcr"];
/** La muestra de sangre: junto a «capilar» o «en orina» son dos estudios, no uno («capilar y central»). */
const DE_VENA = entero("central|venosa|seric[oa]|plasmatic[oa]|suero");
const EN_SANGRE = entero("central|venosa|seric[oa]|plasmatic[oa]|suero|sangre");
const BIOMETRIA = entero(
  "bh|bhc|biometria|biometria hematica|citometria hematica|citologia hematica|cuadro hematico|formula roja|hemograma|hemoleucograma",
);
/** Solo acompaña cuando hay más de un estudio en la misma parte. */
const RUIDO = entero(
  "pre|pos|post|preop|preqx|preoperatoria|prequirurgica|posquirurgica|postquirurgica",
);

const SEGURO: readonly [RegExp, readonly FijoBateria[]][] = [
  [
    entero(
      "hb|hgb|hemoglobina|bh|bhc|biometria|biometria hematica|citometria|citometria hematica|citologia hematica",
      "cuadro hematico|formula roja|hemograma|hemoleucograma",
    ),
    ["hb"],
  ],
  [entero("tp|pt|protrombina|tiempo protrombina"), ["tp"]],
  [
    entero(
      "ttp|ttpa|ttp a|tpt|tpta|aptt|ptta?|tromboplastina|tiempo tromboplastina|tiempo tromboplastina parcial( activad[oa])?",
      "tiempo parcial tromboplastina( activad[oa])?",
    ),
    ["ttpa"],
  ],
  [entero("tiempos|tiempos? coagulacion|coagulacion|coagulograma"), ["tp", "ttpa"]],
  [entero("inr|rin"), ["inr"]],
  [entero("plaquetas?|plt|trombocitos"), ["plaquetas"]],
  [entero("glucosa|glucemia|glicemia"), ["glucosa"]],
  [entero("quimica|quimica sanguinea|quimica clinica|qs|bioquimic[oa]"), ["glucosa", "creatinina"]],
  [entero("creatinina|creat|crea|cr|renal|funcion renal|pfr|azoados"), ["creatinina"]],
  [
    entero("tsh|hormona estimulante tiroides|tirotropina|tiroideo|tiroides|funcion tiroidea"),
    ["tsh"],
  ],
  [entero("(pcr|proteina c reactiva)( cuantitativa)?"), ["pcr"]],
  [entero("procalcitonina|pct"), ["procalcitonina"]],
  // Los del protocolo: ninguno pasa sin su número.
  [
    entero("prequirurgicos?|preoperatorios?|preop|preqx|quirurgico|preoperatoria|prequirurgica"),
    ["hb", "tp", "plaquetas", "glucosa"],
  ],
];

const CAPILAR =
  "capilar|capilares|glucosa capilar|glucemia capilar|glucemias capilares|glicemia capilar|dxtx?|dextrostix|destrostix|dextrostick|destrostick|glucometria";
const ES_CAPILAR = entero(CAPILAR);

/** Estudios conocidos sin renglón propio: se capturan con su nombre, sin preguntar. */
const CONOCIDO = entero(
  CAPILAR,
  "probnp|pro bnp|nt probnp|nt pro bnp|ntprobnp|bnp",
  "hba1c|a1c|(hb|hemoglobina) (a1c|glucosilada|glicosilada|glucosidada|glicada)",
  "sodio|na|potasio|k|cloro|cl|calcio|ca|calcio ionico|magnesio|mg|fosforo|electrolitos|es|ionograma",
  "troponinas?|troponinas? (i|t|us|hs|ultrasensible)|ck|cpk|ck ?mb|cpk ?mb|enzimas|enzimas cardiacas|mioglobina|dimero d",
  "ferritina|hierro|transferrina|cinetica hierro|vitamina (d|c|b12)|b12|acido folico|folatos",
  "urea|bun|nitrogeno ureico|acido urico|albumina|proteinas totales|globulinas",
  "tgo|tgp|ast|alt|ggt|fa|fosfatasa alcalina|dhl|ldh|bilirrubinas?|bilirrubina total|hepatico|funcion hepatica|pfh|amilasa|lipasa|amonio",
  "lipidos|lipidico|colesterol|trigliceridos|hdl|ldl|lactato|acido lactico|gasometria|gasometria (arterial|venosa)|gases arteriales",
  "ego|general orina|urocultivo|hemocultivos?|cultivos?|coprocultivo|coprologico",
  "vsg|velocidad sedimentacion|velocidad sedimentacion globular|fibrinogeno|leucocitos|reticulocitos|hto|hematocrito|frotis",
  "t3|t4|t4 libre|t3 libre|cortisol|pth|paratohormona|hcg|fraccion beta|embarazo|prolactina|testosterona",
  "grupo|grupo sanguineo|grupo rh|grupo sanguineo rh|rh|factor rh|tipo|cruce|cruzadas|tiempo sangrado|tiempo sangria",
  "vih|hiv|vdrl|hepatitis|hepatitis (b|c)|hbsag|viral|serologia|factor reumatoide|antiestreptolisinas|complemento|c3|c4",
  "factor (ii|v|vii|viii|ix|x|xi|xii|xiii)|viii|ix|proteina s|antitrombina|toxicologico|digoxina|vancomicina|ceruloplasmina|antigeno prostatico|ape|psa",
);

const UNIDADES =
  /(^|[^a-z])(mg|g|ng|pg|mcg|ug|mmol|meq|ui|mui|miu|u|mil|k) *\/ *(dl|ml|l|ul|mm3)(?![a-z])/gi;
/** «B.H.» y «T.P.T.» son BH y TPT. */
const SIGLAS = /(^|[^A-Za-z])([A-Za-z])\. ?([A-Za-z])\.(?: ?([A-Za-z])\.)?/g;
/** «10:30 h», «a las 8 am»: la hora de la toma no es parte del estudio ni su resultado. */
const HORA =
  /(^|[^a-z0-9:.,])((a|de) +las? +)?([01]?[0-9]|2[0-3]):[0-5][0-9](?![0-9]|:[0-9])( *(hrs?|hs|h|horas?|am|pm)(?![a-z]))?/gi;
const A_LAS =
  /(^|[^a-z])(a|de) +las? +[0-9]{1,2}(?![0-9]|[.,:][0-9])( *(hrs?|hs|h|horas?|am|pm)(?![a-z]))?/gi;
/** «c/8 h» es «cada 8 h» y «c/ diferencial», «con diferencial»: esa diagonal no separa estudios. */
const CADA = /(^|[^a-z])c *\/ *([0-9])/gi;
const CON = /(^|[^a-z])(?<!(?:hepatitis|prote[ií]na|vitamina) )c *\/ */gi;
const sinUnidades = (t: string) =>
  t
    .replace(UNIDADES, "$1 ")
    .replace(HORA, "$1 ")
    .replace(A_LAS, "$1 ")
    .replace(CADA, "$1cada $2")
    .replace(CON, "$1con ")
    .replace(SIGLAS, "$1$2$3$4 ");
/** Lo pedido sin horas ni frecuencia: «Sodio c/8 h» → «Sodio». */
export const sinFrecuencia = (t: string) =>
  sinUnidades(t)
    .replace(/(^|\s)cada +[0-9]{1,2} *(h|hs|hrs?|horas?|dias?|días?)?(?![a-z])/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

interface Palabra {
  texto: string;
  /** Lo que la separa de la anterior, tal como se escribió. */
  antes: string;
  n: string;
}

export interface LecturaDeTexto {
  /** Los estudios con renglón que nombra sin duda. */
  seguros: FijoBateria[];
  /** Lo demás, tal como se escribió. */
  raros: string[];
  /** false: algo de lo pedido no se sabe qué es. */
  reconocido: boolean;
  /** No dice ningún estudio («laboratorios de control»). */
  vacio: boolean;
}

/** Se separa por «/», «+», «&» y por «y», «con», «más»; las unidades (mg/dL) no parten nada. */
function partesDe(texto: string): Palabra[][] {
  const todas = [
    ...sinUnidades(texto).matchAll(/([^A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ]*)([A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ]+)/g),
  ].map((m) => {
    const n = nombreNormal(m[2]);
    return { antes: m[1], texto: m[2], n: n.replace(/^(qs|bh)[0-9]+e?$/, "$1") };
  });
  const partes: Palabra[][] = [[]];
  todas.forEach((w, i) => {
    if (/[/+&]/.test(w.antes)) partes.push([]);
    // «vitamina E», «grupo O»: al final no une nada; «y», «con» y «más» sobran.
    if (UNE.test(w.n) && i > 0 && i < todas.length - 1) partes.push([]);
    else if (/^(y|con|mas)$/.test(w.n)) return;
    else if (!(w.n === "e" && CUANTOS.test(todas[i - 1]?.n ?? ""))) partes.at(-1)!.push(w);
  });
  return partes;
}

const escrito = (ws: readonly Palabra[]) =>
  ws
    .map((w, i) => (i ? w.antes : "") + w.texto)
    .join("")
    .replace(/\s+/g, " ")
    .trim();

function sinSobra(ws: readonly Palabra[]): Palabra[] {
  const quedan: Palabra[] = [];
  ws.forEach((w, i) => {
    const sigue = ws[i + 1]?.n ?? "";
    const anterior = ws[i - 1]?.n ?? "";
    if (
      SOBRA.test(w.n) ||
      ELEMENTOS.test(w.n) ||
      (CUANTOS.test(w.n) &&
        (ELEMENTOS.test(sigue) || /^(qs|quimica|sanguinea)$/.test(quedan.at(-1)?.n ?? ""))) ||
      (PLAZO.test(w.n) && HORAS.test(sigue)) ||
      (HORAS.test(w.n) && PLAZO.test(anterior))
    )
      return;
    quedan.push(w);
  });
  return quedan;
}

interface Parte {
  seguros: FijoBateria[];
  raros: string[];
  reconocido: boolean;
  parecida: boolean;
}

/** De qué estudios habla en capilar, orina u otro líquido. */
function enOtraMuestra(ws: readonly Palabra[]): FijoBateria[] {
  const ks: FijoBateria[] = ws.some((x) => ES_CAPILAR.test(x.n)) ? ["glucosa"] : [];
  if (ws.some((x) => FLUIDO.test(x.n)))
    ks.push(
      ...TAMBIEN_EN_FLUIDO.filter((k) =>
        PARECE.some(([r, ys]) => ys.includes(k) && ws.some((x) => r.test(x.n))),
      ),
    );
  return enOrden(ks);
}

/** `antes`: lo que las partes anteriores piden en capilar u orina («glucosa capilar» y «central»). */
function leerParte(ws: readonly Palabra[], antes: readonly FijoBateria[]): Parte | null {
  const w = sinSobra(ws);
  const primera = ws.findIndex((x) => !SOBRA.test(x.n));
  const alInicio = primera < 0 ? ws : ws.slice(0, primera);
  const tambien: FijoBateria[] = alInicio.some((x) => EN_SANGRE.test(x.n) || x.n === "laboratorio")
    ? [...antes]
    : [];
  if (!w.length)
    return tambien.length
      ? { seguros: tambien, raros: [], reconocido: true, parecida: false }
      : null;
  const deVena = (r: RegExp) =>
    ws.some((x, i) => r.test(x.n) && !/^(gasometria|gases)$/.test(ws[i - 1]?.n ?? ""));
  const enFluido = ws.some((x) => FLUIDO.test(x.n));
  if (enFluido ? deVena(EN_SANGRE) : deVena(DE_VENA)) tambien.push(...enOtraMuestra(ws));
  const seguros: FijoBateria[] = [];
  const raros: string[] = [];
  let conocidos = 0;
  let sueltos = 0;
  let otra = false;
  let biometria = false;
  /** Lo suelto que va seguido, junto: «alta sensibilidad». */
  let abierto = false;
  for (let i = 0; i < w.length;) {
    let largo = 0;
    for (let l = Math.min(5, w.length - i); l > 0 && !largo; l--) {
      const tramo = w.slice(i, i + l);
      const frase = tramo.map((x) => x.n).join(" ");
      const claves = SEGURO.find(([r]) => r.test(frase))?.[1];
      if (claves) {
        seguros.push(...claves);
        biometria ||= BIOMETRIA.test(frase);
      } else if (CONOCIDO.test(frase)) {
        conocidos++;
        raros.push(escrito(tramo));
        // El hematocrito viene en la biometría, con la Hb, que es la que avisa.
        if (/^(hto|hematocrito)$/.test(frase)) seguros.push("hb");
      } else continue;
      largo = l;
      abierto = false;
    }
    if (!largo) {
      otra ||= FLUIDO.test(w[i].n) || OTRO_ESTUDIO.test(w[i].n);
      if (!RUIDO.test(w[i].n)) {
        sueltos++;
        if (abierto) raros.push(`${raros.pop()} ${w[i].texto}`);
        else raros.push(w[i].texto);
        abierto = true;
      } else sueltos += 0.5;
    }
    i += largo || 1;
  }
  const distintos = enOrden([...seguros, ...tambien]);
  // «BH orina» son dos: la biometría nunca es de orina.
  if (
    !sueltos ||
    enOrden(seguros).length > 1 ||
    (seguros.length && conocidos) ||
    (biometria && otra)
  )
    return { seguros: distintos, raros, reconocido: sueltos < 1, parecida: false };
  // «Glucosa en orina y sangre»: la de sangre a su renglón, y la de orina con su nombre.
  const parte = escrito(
    tambien.length
      ? ws.filter(
          (x, i) =>
            !EN_SANGRE.test(x.n) && !(/^(en|de)$/.test(x.n) && EN_SANGRE.test(ws[i + 1]?.n ?? "")),
        )
      : ws,
  );
  const parecida = estudiosParecidos(parte).length > 0;
  return {
    seguros: enOrden(tambien),
    raros: [parte],
    reconocido: !parecida && (otra || conocidos > 0),
    parecida,
  };
}

/** Lee UNA parte de lo pedido (lo que va entre comas). */
export function leerTexto(texto: string): LecturaDeTexto {
  const palabras = partesDe(texto);
  const partes = palabras
    .map((ws, i) => leerParte(ws, enOrden(palabras.slice(0, i).flatMap(enOtraMuestra))))
    .filter((x) => x !== null);
  // «glucosa capilar, central»: «central» sola no dice de qué es; se pregunta.
  if (
    !partes.length &&
    palabras.flat().some((x) => EN_SANGRE.test(x.n)) &&
    palabras.flat().every((x) => EN_SANGRE.test(x.n) || /^(en|del?|la|el)$/.test(x.n))
  )
    return {
      seguros: [],
      raros: [texto.trim().replace(/\s+/g, " ")],
      reconocido: false,
      vacio: false,
    };
  const seguros = enOrden(partes.flatMap((x) => x.seguros));
  // Sin nada seguro ni dudoso que separar, tal como se escribió («factor V y VIII», «TGO/TGP»).
  const junto =
    partes.length > 0 &&
    !seguros.length &&
    (partes.length === 1 ||
      partes.every((x) => !x.parecida && x.reconocido === partes[0].reconocido));
  return {
    seguros,
    raros: junto ? [texto.trim().replace(/\s+/g, " ")] : partes.flatMap((x) => x.raros),
    reconocido: partes.every((x) => x.reconocido),
    vacio: partes.length === 0,
  };
}

const PARECE: readonly [RegExp, readonly FijoBateria[]][] = [
  [
    entero(
      "hb|hgb|bhc?|hemogl.*|hemat[oi].*|eritro(?!p).*|rojos?|anemia|biometr.*|citometr.*|hemogr.*",
    ),
    ["hb"],
  ],
  [entero("tp|pt|protromb.*|coagul.*|tiempos?"), ["tp"]],
  [entero("plaq.*|plt|trombocit.*"), ["plaquetas"]],
  [entero("gluc(?!ag).*|glice.*|glico.*|gloc.*|glu|azucar.*|quimic.*|bioquimic.*|qs"), ["glucosa"]],
  [entero("creatinin.*|creat?|cr|renal|renales|azoados|quimic.*|bioquimic.*|qs"), ["creatinina"]],
  [entero("tsh|tiroid.*|tirotrop.*"), ["tsh"]],
  [entero("inr|rin"), ["inr"]],
  [entero("ttpa?|tpta?|ptta?|aptt|tromboplas.*|coagul.*|tiempos"), ["ttpa"]],
  [entero("pcr"), ["pcr"]],
  [entero("procalc.*|pct"), ["procalcitonina"]],
];

/** «Hematíes en orina», «citometría de líquido»: en un líquido no son la hemoglobina. */
const NO_ES_LA_HB = entero("hemat[oi].*|eritro.*|rojos?|citometr.*|tiempos?");

/** Los estudios con renglón a los que se parece («Hb pre», «azúcar en sangre»): se pregunta cuál es. */
export function estudiosParecidos(texto: string | null | undefined): FijoBateria[] {
  const n = nombreNormal(sinUnidades(texto ?? ""));
  const w = n.split(" ");
  if (w.some((x) => OTRO_ESTUDIO.test(x))) return [];
  const fluido = w.some((x) => FLUIDO.test(x));
  const ks = w.flatMap((x) =>
    PARECE.filter(([r]) => r.test(x) && !(fluido && NO_ES_LA_HB.test(x))).flatMap(([, k]) => k),
  );
  if (/(^| )proteina c( |$)/.test(n)) ks.push("pcr");
  const fuera: FijoBateria[] = [];
  if (esCapilar(texto) && !w.some((x) => DE_VENA.test(x))) fuera.push("glucosa");
  if (fluido && !w.some((x) => EN_SANGRE.test(x))) fuera.push(...TAMBIEN_EN_FLUIDO);
  return enOrden(ks.filter((k) => !fuera.includes(k)));
}

/** «Glucosa central» → glucosa: solo si TODO el nombre es ese estudio. */
export function unicoSeguro(nombre: string | null | undefined): FijoBateria | null {
  const l = leerTexto(nombre ?? "");
  return l.seguros.length === 1 && !l.raros.length ? l.seguros[0] : null;
}

/** La glucosa capilar solo avisa: no es la de laboratorio ni ocupa su renglón (Ángel, 26 dic). */
export function esCapilar(nombre: string | null | undefined): boolean {
  const w = nombreNormal(nombre).split(" ");
  return (
    w.some((x) => /^(dxt|dextro|destro|glucometr)/.test(x)) ||
    (w.some((x) => /^capilar(es)?$/.test(x)) &&
      (ES_CAPILAR.test(w.join(" ")) || w.some((x) => /^(glu|glic|azucar)/.test(x))))
  );
}

// ── La red: un resultado escrito que trae el nombre de un estudio con renglón ──────
const EN_VALOR: readonly [FijoBateria, string][] = [
  ["hb", "hb|hgb|hemoglobina"],
  ["tp", "tp|tiempo de protrombina|protrombina"],
  ["plaquetas", "plaquetas|plaq|plt|trombocitos"],
  ["glucosa", "glucosa|glucemia|glicemia|gluc|glu|azucar"],
  ["creatinina", "creatinina|creat|crea|cr"],
  ["tsh", "tsh"],
  ["inr", "inr|rin"],
  ["ttpa", "ttpa|ttp|tpta|tpt|aptt|ptta|ptt"],
  ["pcr", "pcr|proteina c reactiva"],
  ["procalcitonina", "procalcitonina|pct"],
];
const llano = (t: string) =>
  t
    .toLowerCase()
    .replace(/[áéíóúü]/g, (c) => ({ á: "a", é: "e", í: "i", ó: "o", ú: "u", ü: "u" })[c] ?? c);

const DE_GLUCOSA = "glucosa|glucemia|glicemia|gluc|glu|azucar";
const DE_FLUIDO = `${DE_GLUCOSA}|creatinina|creat|crea|cr|pcr|proteina c reactiva`;
const EN_CAPILAR = "capilar(?:es)?|dxtx?|dextrostix|destrostix|dextrostick|destrostick|glucometria";
const LIQUIDO = `(?:${FLUIDOS})(?: +(?:${FLUIDOS}))*`;
const NUM = "[0-9]+(?:[.,][0-9]+)?";
const FIN = "(?= *(?:$|[,;·\n+&)]|y ))";
/** «…capilar 240 y central 260»: ahí sí va la de laboratorio. */
const SIN_VENA =
  "(?![^a-z]*(?:(?:y|e|con|en|de|la) +)*(?:central|venosa|seric[oa]|plasmatic[oa]|suero|sangre|laboratorio))";
/** «260 de glucosa (Dxtx 240)»: con el número antes, lo que sigue es otra cosa. */
const NO_AL_REVES =
  "(?<!(?:^|[,;·\n(+]) *[0-9]+(?:[.,][0-9]+)? *(?:mg *)?(?:de +)?)(?<![0-9] *(?:mg *)?de +)";
/** Solo el tramo de orina, LCR o capilar; lo demás del resultado se sigue leyendo. */
const TRAMOS: readonly RegExp[] = (
  [
    [DE_GLUCOSA, `(?:${EN_CAPILAR})`, "en|de|del|la|el|una|muestra|tira|por|sangre"],
    [DE_FLUIDO, LIQUIDO, "en|de|del|la|el|una|muestra|tira|por"],
  ] as const
)
  .flatMap(([n, m, une], i) => [
    // «glucosa en orina 100»
    ...(i
      ? [
          `(^|[^a-z])(?:${n}) *[:=(]* *(?:(?:${une}) +)+${m}(?![a-z])${SIN_VENA}(?:[^0-9,;a-z]*${NUM}${FIN})?`,
          `(^|[^a-z])${NO_AL_REVES}(?:${n}) *[:=(]* *${m}(?![a-z])${SIN_VENA}(?:[^0-9,;a-z]*${NUM}${FIN})?`,
        ]
      : [
          `(^|[^a-z])${NO_AL_REVES}(?:${n}) *[:=(]* *(?:(?:${une}) +)*${m}(?![a-z])${SIN_VENA}(?:[^0-9,;a-z]*${NUM}${FIN})?`,
          `(^|[^a-z])(?:${n}) *[:=(]* *(?:(?:${une}) +)*${m}(?![a-z])(?![^0-9,;a-z]*[0-9])${SIN_VENA}`,
        ]),
    // «glucosa 100 en orina», «glucosa 260 capilar»
    i
      ? `(^|[^a-z])${NO_AL_REVES}(?:${n}) *[:=]* *[<>]? *${NUM} *[(]* *(?:en|de|del) +(?:la +)?${m}(?![a-z])${SIN_VENA}`
      : `(^|[^a-z])${NO_AL_REVES}(?:${n}) *[:=]* *[<>]? *${NUM} *[(]* *(?:(?:por|con|en|de|sangre) +)*${m}(?![a-z])${SIN_VENA}${FIN}`,
    // «LCR: glucosa 60»
    `(^|[^a-z])${m}(?: *:| +con +) *(?:${n})(?![a-z])(?:[^0-9,;a-z]*${NUM}${FIN})?`,
    `(^|[,;·\n+&(]|[^a-z]y ) *(?:(?:en|de|del|la) +)*${m}(?: +de)? *(?:${n})(?![a-z])(?:[^0-9,;a-z]*${NUM}${FIN})?`,
  ])
  .map((r) => new RegExp(r, "g"));

/** El resultado sin horas, diluciones (1:80) ni lo que es de orina, LCR o capilar. */
const soloDeSangre = (valor: string) =>
  TRAMOS.reduce(
    (t, r) => t.replace(r, "$1 "),
    sinUnidades(llano(valor).replace(/(^|[^0-9.,])1 *: *[0-9]+/g, "$1 | ")).replace(
      /(hb|hemoglobina) *(a1c|glucosilada|glicosilada|glicada)( *[0-9.]+)?|hba1c( *[0-9.]+)?/g,
      " | ",
    ),
  );

/** Los estudios con renglón que nombra un resultado con números («Hb 8.5»): no se guarda como texto. */
export function estudiosEnValor(valor: string | null | undefined): FijoBateria[] {
  const t = soloDeSangre(valor ?? "");
  if (!/[0-9]/.test(t)) return [];
  return EN_VALOR.filter(([k, ns]) =>
    // «BH 8.5»: el número de una biometría es su hemoglobina.
    new RegExp(`(^|[^a-z])(${ns}${k === "hb" ? "|bhc?(?= *[:=]? *[0-9])" : ""})([^a-z]|$)`).test(t),
  ).map(([k]) => k);
}

/** Lo que puede ir entre el nombre y su número. */
const ENTRE =
  "(?:[^a-z0-9,;·\n]|(?:de|en|es|fue|hoy|la|el|central|venosa|seric[oa]|ayunas?|sangre|actual|control|total|nueva)(?![a-z]))*";
const CON_NUMERO = EN_VALOR.map(([k, ns]) => [k, k === "hb" ? `${ns}|bhc?` : ns] as const);
const conNumero = (ns: string, alReves: boolean) =>
  alReves
    ? `(${NUM})(?![0-9])(?:[^a-z0-9,;·\n]|(?:mil|mg|g|dl|de|en)(?![a-z]))*(?:${ns})(?![a-z])`
    : `(?:^|[^a-z])(?:${ns})(?![a-z])${ENTRE}(${NUM})(?![0-9])(?![.,][0-9])`;

/** El número de cada uno, si se lee sin duda: «Hb 8.5 g/dL, glucosa: 260» → 8.5 y 260. */
export function numerosEnValor(valor: string): Partial<Record<FijoBateria, string>> {
  const claves = estudiosEnValor(valor);
  const t = soloDeSangre(valor);
  const r: Partial<Record<FijoBateria, string>> = {};
  // Un número por estudio y en la unidad de siempre; si no, lo escribe la persona.
  if ((t.match(/[0-9]+(?:[.,][0-9]+)*/g) ?? []).length !== claves.length) return r;
  if (/[<>]/.test(t) || /mmol|(^|[^a-z])g *\/ *l([^a-z]|$)/i.test(valor)) return r;
  const alReves = /^\s*[0-9]/.test(t);
  for (const [k, ns] of CON_NUMERO) {
    const m = claves.includes(k) ? new RegExp(conNumero(ns, alReves)).exec(t) : null;
    if (m) r[k] = m[1];
  }
  return r;
}

/** Lo que queda del resultado al pasar sus números a su renglón: «Hb 7.9 LCR claro» → «LCR claro». */
export function restoDelValor(valor: string): string {
  return valor
    .split(/,(?![0-9])|[;·\n]/)
    .map((f) => {
      let t = llano(f);
      if (!estudiosEnValor(f).length) return f.trim();
      const alReves = /^\s*[0-9]/.test(t);
      // Se tapa lo leído sin mover lo demás, para dejarlo como se escribió.
      const tapar = (r: RegExp) => {
        // «1:40» es una dilución, no una hora: se queda.
        t = t.replace(r, (x) => (/^[^a-z0-9]*1:[0-9]+$/.test(x) ? x : " ".repeat(x.length)));
      };
      if (!estudiosEnValor(f).every((k) => numerosEnValor(f)[k])) return f.trim();
      for (const [k, ns] of CON_NUMERO)
        if (estudiosEnValor(f).includes(k)) tapar(new RegExp(conNumero(ns, alReves)));
      for (const r of [HORA, A_LAS, UNIDADES]) tapar(new RegExp(r.source, "g"));
      tapar(
        /(^|[^a-z])(?:mil|mg|g|dl|y|e|con|(?:en +)?ayun(?:o|as)|hoy|tomad[oa]|central|venosa|seric[oa])(?![a-z])/g,
      );
      const i = t.search(/[a-z0-9]/);
      return i < 0
        ? ""
        : f
            .slice(i, t.trimEnd().length)
            .replace(/[\s()]+$/, "")
            .trim();
    })
    .filter(Boolean)
    .join(", ");
}
