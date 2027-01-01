/**
 * Quién lee la ficha y cuándo, sin React (LecturaDeFicha.tsx la conecta a la pantalla):
 *  - al abrir un paciente, UNA petición con todo; lo que cambia después (algo guardado, en vivo,
 *    «Reintentar») vuelve a pedir solo esas partes, juntas si coinciden;
 *  - al pasar a otro paciente se cancela lo del anterior, su estado se vacía en el acto y la lectura
 *    del nuevo espera un momento: hojear rápido no lee a los de en medio;
 *  - cada línea trae su internamiento: la que no sea del paciente a la vista se descarta. Una respuesta
 *    vieja tampoco pisa a una más nueva de la misma parte;
 *  - el aviso en vivo de lo que guardó quien mira no vuelve a leer lo que ya se leyó con ese cambio (lo
 *    dice la huella de cada parte); el de otra persona, siempre (con el registro de cambios, tampoco si
 *    ya se leyó). Una parte que falló no está al día: se
 *    vuelve a intentar aunque nada cambie.
 */
import {
  PARTES_DE_FICHA,
  type DatosDeFicha,
  type LineaDeFicha,
  type ParteDeFicha,
} from "@/lib/dominio/censo/lectura-ficha";
import { trae, type Hasta } from "@/lib/en-vivo/cursor";
import { FallaDeLectura, leerApi, SIN_RESPUESTA } from "@/lib/navegacion/leer-api";
import { SESION_CERRADA } from "@/lib/navegacion/sesion-cerrada";

/** Lo que se espera al pasar de un paciente a otro antes de leer. */
export const ESPERA_AL_CAMBIAR_MS = 200;

/** Lo que la pantalla sabe del en vivo: la versión del paciente y `EnVivo.leidoCon`. */
export interface VivoDeFicha {
  version: number;
  leidoCon: string | Hasta | null;
}

export type EstadoDeFicha = {
  /** De quién es lo que hay en `partes`. */
  estancia: string | null;
  partes: { [K in ParteDeFicha]?: { valor: DatosDeFicha[K] | null; error: string | null } };
};

/** Pide y va entregando cada línea en cuanto llega. */
export type LeerFicha = (
  estancia: string,
  /** null: la ficha completa (recién abierta). */
  partes: ParteDeFicha[] | null,
  senal: AbortSignal,
  alLlegar: (linea: LineaDeFicha) => void,
) => Promise<void>;

export const leerFichaPorRed: LeerFicha = async (estancia, partes, senal, alLlegar) => {
  const consulta = partes ? `&partes=${partes.join(",")}` : "";
  const r = await leerApi(`/api/censo/ficha?estancia=${estancia}${consulta}`, senal);
  if (!r.body) throw new FallaDeLectura(SIN_RESPUESTA);
  const lector = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let resto = "";
  for (;;) {
    const { value, done } = await lector.read();
    if (done) break;
    const lineas = (resto + value).split("\n");
    resto = lineas.pop() ?? "";
    for (const l of lineas) alLlegar(JSON.parse(l) as LineaDeFicha);
  }
};

export interface LectorDeFicha {
  leer: () => EstadoDeFicha;
  suscribir: (oyente: () => void) => () => void;
  /**
   * La pantalla muestra esta parte. `clave` cambia cuando hay que volver a leerla; si el paciente es
   * otro, empieza su ficha. Si solo se movió `vivo` y fue algo propio que ya está leído, no se relee.
   */
  seguir: (estancia: string, parte: ParteDeFicha, clave: string, vivo?: VivoDeFicha) => void;
  /** Quién recibe cada línea aceptada, antes de que se pinte. */
  entregarA: (f: (linea: LineaDeFicha) => void) => void;
  /** Volver a leer («Reintentar», tras guardar). */
  releer: (estancia: string, partes: readonly ParteDeFicha[]) => void;
  /** Vuelve a intentar las partes que fallaron, si las hay. */
  releerFallidas: () => void;
  /** La sesión se bloqueó, terminó o cambió de persona: cancela, vacía y lo dice. */
  cerrar: () => void;
  /** Se cerró la ficha: cancela y olvida. */
  soltar: () => void;
}

export function crearLectorDeFicha(leerDeLaRed: LeerFicha): LectorDeFicha {
  let alLlegar: ((linea: LineaDeFicha) => void) | null = null;
  let estado: EstadoDeFicha = { estancia: null, partes: {} };
  let cancelar = new AbortController();
  let claves = new Map<ParteDeFicha, { clave: string; version: number }>();
  /** Con qué huella se leyó cada parte; sin ella, no está al día. */
  let huellas = new Map<ParteDeFicha, string | null>();
  /** Partes en camino cuando llegó un aviso propio: al llegar, se comprueba que ya lo traigan. */
  let porComprobar = new Map<ParteDeFicha, string | Hasta>();
  /** La última petición que salió con cada parte. */
  let pedidas = new Map<ParteDeFicha, number>();
  let cerrada = false;
  /** De qué petición es lo último que se aceptó de cada parte. */
  let aceptadas = new Map<ParteDeFicha, number>();
  let numero = 0;
  let reloj: ReturnType<typeof setTimeout> | undefined;
  /** Lo que lleva la petición por salir. */
  let porPedir: Set<ParteDeFicha> | "todo" | null = null;
  const oyentes = new Set<() => void>();

  function poner(nuevo: EstadoDeFicha) {
    estado = nuevo;
    for (const o of oyentes) o();
  }

  function olvidar(estancia: string | null) {
    cancelar.abort();
    cancelar = new AbortController();
    clearTimeout(reloj);
    porPedir = null;
    claves = new Map();
    aceptadas = new Map();
    huellas = new Map();
    porComprobar = new Map();
    pedidas = new Map();
    cerrada = false;
    poner({ estancia, partes: {} });
  }

  async function salir() {
    const { estancia } = estado;
    const estas = porPedir;
    porPedir = null;
    if (!estancia || !estas) return;
    const partes = estas === "todo" ? null : [...estas];
    const senal = cancelar.signal;
    const n = ++numero;
    const faltan = new Set<ParteDeFicha>(partes ?? PARTES_DE_FICHA);
    for (const p of faltan) pedidas.set(p, n);
    const aceptar = (parte: ParteDeFicha) => {
      faltan.delete(parte);
      if ((aceptadas.get(parte) ?? 0) > n) return false;
      aceptadas.set(parte, n);
      return true;
    };
    /** Ya llegó (o falló) `parte`: ¿trae lo propio que se avisó mientras venía? */
    const comprobar = (parte: ParteDeFicha, huella: string | null) => {
      huellas.set(parte, huella);
      const esperada = porComprobar.get(parte);
      if (esperada === undefined || pedidas.get(parte) !== n) return;
      porComprobar.delete(parte);
      // Lo de otra persona se pide otra vez aunque esta lectura fallara; lo propio, ya lo enseña su acción.
      const deOtra = typeof esperada !== "string";
      if ((huella !== null || deOtra) && !trae(huella, esperada)) releer(estancia, [parte]);
    };
    let error = SIN_RESPUESTA;
    try {
      await leerDeLaRed(estancia, partes, senal, (linea) => {
        if (senal.aborted || linea.estancia !== estancia || !aceptar(linea.parte)) return;
        cerrada = false;
        alLlegar?.(linea);
        poner({
          estancia,
          partes: {
            ...estado.partes,
            [linea.parte]: linea.ok
              ? { valor: linea.valor, error: null }
              : { valor: estado.partes[linea.parte]?.valor ?? null, error: linea.error },
          },
        });
        comprobar(linea.parte, linea.ok ? linea.huella : null);
      });
    } catch (e) {
      if (e instanceof FallaDeLectura) error = e.message;
    }
    if (senal.aborted) return;
    // Lo que no llegó (sin red, o la respuesta se cortó a la mitad) lo dice; lo que ya se veía sigue.
    const sinLlegar = [...faltan].filter(aceptar);
    if (!sinLlegar.length) return;
    for (const p of sinLlegar) comprobar(p, null);
    poner({
      estancia,
      partes: {
        ...estado.partes,
        ...Object.fromEntries(
          sinLlegar.map((p) => [p, { valor: estado.partes[p]?.valor ?? null, error }]),
        ),
      },
    });
  }

  function programar(esperaMs: number) {
    clearTimeout(reloj);
    reloj = setTimeout(() => void salir(), esperaMs);
  }

  function releer(estancia: string, partes: readonly ParteDeFicha[]) {
    // La completa que está por salir ya las trae.
    if (estancia !== estado.estancia || porPedir === "todo") return;
    porPedir = new Set([...(porPedir ?? []), ...partes]);
    programar(0);
  }

  return {
    leer: () => estado,
    suscribir(oyente) {
      oyentes.add(oyente);
      return () => oyentes.delete(oyente);
    },
    seguir(estancia, parte, clave, { version, leidoCon } = { version: 0, leidoCon: null }) {
      if (estancia !== estado.estancia) {
        const primera = estado.estancia === null;
        olvidar(estancia);
        porPedir = "todo";
        programar(primera ? 0 : ESPERA_AL_CAMBIAR_MS);
      }
      const antes = claves.get(parte);
      claves.set(parte, { clave, version });
      if (!antes || (antes.clave === clave && antes.version === version)) return;
      if (antes.clave === clave && leidoCon !== null) {
        // Lo último lo guardó quien mira y la pantalla ya lo leyó.
        const enCamino =
          porPedir === "todo" ||
          porPedir?.has(parte) ||
          (pedidas.get(parte) ?? 0) > (aceptadas.get(parte) ?? 0);
        if (enCamino) porComprobar.set(parte, leidoCon);
        else if (!trae(huellas.get(parte), leidoCon)) releer(estancia, [parte]);
        return;
      }
      releer(estancia, [parte]);
    },
    entregarA: (f) => void (alLlegar = f),
    releer,
    releerFallidas() {
      const { estancia, partes } = estado;
      const fallidas = PARTES_DE_FICHA.filter((p) => partes[p]?.error);
      if (estancia && !cerrada && fallidas.length) releer(estancia, fallidas);
    },
    cerrar() {
      const { estancia } = estado;
      if (estancia === null) return;
      const seguidas = claves;
      olvidar(estancia);
      claves = seguidas;
      cerrada = true;
      poner({
        estancia,
        partes: Object.fromEntries(
          PARTES_DE_FICHA.map((p) => [p, { valor: null, error: SESION_CERRADA }]),
        ),
      });
    },
    soltar: () => olvidar(null),
  };
}
