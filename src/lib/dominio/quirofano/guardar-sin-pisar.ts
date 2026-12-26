/**
 * Guardar, preguntar si otra persona ya cambió ese dato y seguir según lo que se elija. Sin pantalla: la pregunta y el
 * guardado los pone quien llama (`componentes/quirofano/useChoque`).
 */
import {
  claveDe,
  congelar,
  vistoTrasChoque,
  type Choque,
  type ClaveDeGuardado,
  type DatoCambiado,
  type Visto,
} from "@/lib/dominio/guardado";

export type Resultado = {
  ok: boolean;
  /** «conflicto»: otra persona ya lo cambió y la base no dice qué (protección apagada). */
  codigo?: string | null;
  choque?: Choque | null;
  /** Lo que solo sirve para enseñar el choque: los nombres del catálogo, por código. */
  nombres?: Record<string, string>;
} | null;

/** `dejo`: el último choque se contestó con «Dejar…». Sin él, solo se cerró la tarjeta (la X). */
export type ConDejo<R> = R extends object ? R & { dejo?: boolean } : R;
export type Respuesta = "poner" | "dejar" | "cerrar";

/** Lo que se guarda en una vuelta. */
export interface Paso<T extends object, R, X> {
  envio: unknown;
  lanzar: (visto: Visto<T>, clave: string) => Promise<R>;
  textos: (dato: DatoCambiado, visto: Visto<T>, nombres?: Record<string, string>) => X;
}

function sinElDato<T extends object>(visto: Visto<T>, dato: string): Visto<T> {
  const { [dato]: _dejado, ...resto } = visto as Record<string, unknown>;
  void _dejado;
  return congelar(resto as T);
}

export async function guardarSinPisar<T extends object, R extends Resultado, X>({
  clave,
  preguntar,
  visto: alAbrir,
  alDejar,
  ...primero
}: Paso<T, R, X> & {
  visto: Visto<T>;
  /** La clave del intento anterior: solo se repite con el mismo envío y lo mismo visto. */
  clave: { current: ClaveDeGuardado | null };
  preguntar: (choque: Choque, textos: X) => Promise<Respuesta>;
  /** Se dejó ese dato: lo que falta por guardar, sin él; null si ya no falta nada. */
  alDejar?: (dato: DatoCambiado, nombres?: Record<string, string>) => Paso<T, R, X> | null;
}): Promise<ConDejo<R>> {
  let paso: Paso<T, R, X> = primero;
  let visto = alAbrir;
  for (;;) {
    // Con otro visto es otro guardado: con la clave de antes, la base volvería a comparar con lo que dejó aquel.
    clave.current = claveDe(clave.current, [paso.envio, visto], () => crypto.randomUUID());
    const r = await paso.lanzar(visto, clave.current.clave);
    // Tras un «conflicto» la base rechaza siempre esa clave: volver a tocar es otro guardado, sobre lo de ahora.
    if (r?.ok || r?.codigo === "conflicto") clave.current = null;
    const c = r && !r.ok ? r.choque : null;
    if (!c || c.tipo === "egresado") return r as ConDejo<R>;
    // Un dato a la vez; si hay otro, la base lo dice al volver a guardar.
    const choque: Choque = { ...c, datos: c.datos.slice(0, 1) };
    const [dato] = choque.datos;
    const eligio = await preguntar(choque, paso.textos(dato, visto, r?.nombres));
    // Ya se contestó: lo que sigue es otro guardado, aunque lo de ahora sea justo lo que se veía al abrir.
    if (eligio !== "cerrar") clave.current = null;
    if (eligio === "poner") {
      visto = vistoTrasChoque(visto, choque);
      continue;
    }
    const sigue = eligio === "dejar" ? alDejar?.(dato, r?.nombres) : null;
    if (!sigue) return { ...r, choque, dejo: eligio === "dejar" } as ConDejo<R>;
    paso = sigue;
    visto = sinElDato(visto, dato.dato);
  }
}
