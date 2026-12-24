/**
 * Quién lee la ficha y cuándo, sin React (LecturaDeFicha.tsx la conecta a la pantalla):
 *  - al abrir un paciente, UNA petición con todo; lo que cambia después (algo guardado, en vivo,
 *    «Reintentar») vuelve a pedir solo esas partes, juntas si coinciden;
 *  - al pasar a otro paciente se cancela lo del anterior, su estado se vacía en el acto y la lectura
 *    del nuevo espera un momento: hojear rápido no lee a los de en medio;
 *  - cada línea trae su internamiento: la que no sea del paciente a la vista se descarta. Una respuesta
 *    vieja tampoco pisa a una más nueva de la misma parte.
 */
import {
  PARTES_DE_FICHA,
  type DatosDeFicha,
  type LineaDeFicha,
  type ParteDeFicha,
} from "@/lib/dominio/censo/lectura-ficha";
import { FallaDeLectura, leerApi, SIN_RESPUESTA } from "@/lib/navegacion/leer-api";

/** Lo que se espera al pasar de un paciente a otro antes de leer. */
export const ESPERA_AL_CAMBIAR_MS = 200;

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
   * otro, empieza su ficha.
   */
  seguir: (estancia: string, parte: ParteDeFicha, clave: string) => void;
  /** Quién recibe cada línea aceptada, antes de que se pinte. */
  entregarA: (f: (linea: LineaDeFicha) => void) => void;
  /** Volver a leer («Reintentar», tras guardar). */
  releer: (estancia: string, partes: readonly ParteDeFicha[]) => void;
  /** Se cerró la ficha: cancela y olvida. */
  soltar: () => void;
}

export function crearLectorDeFicha(leerDeLaRed: LeerFicha): LectorDeFicha {
  let alLlegar: ((linea: LineaDeFicha) => void) | null = null;
  let estado: EstadoDeFicha = { estancia: null, partes: {} };
  let cancelar = new AbortController();
  let claves = new Map<ParteDeFicha, string>();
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
    poner({ estancia, partes: {} });
  }

  async function salir() {
    const { estancia } = estado;
    const pedidas = porPedir;
    porPedir = null;
    if (!estancia || !pedidas) return;
    const partes = pedidas === "todo" ? null : [...pedidas];
    const senal = cancelar.signal;
    const n = ++numero;
    const faltan = new Set<ParteDeFicha>(partes ?? PARTES_DE_FICHA);
    const aceptar = (parte: ParteDeFicha) => {
      faltan.delete(parte);
      if ((aceptadas.get(parte) ?? 0) > n) return false;
      aceptadas.set(parte, n);
      return true;
    };
    let error = SIN_RESPUESTA;
    try {
      await leerDeLaRed(estancia, partes, senal, (linea) => {
        if (senal.aborted || linea.estancia !== estancia || !aceptar(linea.parte)) return;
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
      });
    } catch (e) {
      if (e instanceof FallaDeLectura) error = e.message;
    }
    if (senal.aborted) return;
    // Lo que no llegó (sin red, o la respuesta se cortó a la mitad) lo dice; lo que ya se veía sigue.
    const sinLlegar = [...faltan].filter(aceptar);
    if (!sinLlegar.length) return;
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
    seguir(estancia, parte, clave) {
      if (estancia !== estado.estancia) {
        const primera = estado.estancia === null;
        olvidar(estancia);
        porPedir = "todo";
        programar(primera ? 0 : ESPERA_AL_CAMBIAR_MS);
      }
      const antes = claves.get(parte);
      claves.set(parte, clave);
      if (antes !== undefined && antes !== clave) releer(estancia, [parte]);
    },
    entregarA: (f) => void (alLlegar = f),
    releer,
    soltar: () => olvidar(null),
  };
}
