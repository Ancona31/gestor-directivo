/**
 * Quién relee y cuándo, con el registro de cambios: una sola pieza por pestaña para todas las partes de
 * la pantalla que lo miran (fase 3). Cada parte («mirador») dice con qué cursor se pintó y qué le importa.
 *
 * Lo que cambió se sabe por dos caminos y termina en la misma lista de la parte:
 *  1. El aviso del canal. Trae los cambios y el número de su guardado: si lo pintado ya lo incluye, o
 *     nada de lo que dice importa, no se pide nada. Si importa, se relee sin preguntar antes.
 *  2. La pregunta «¿qué cambió desde mi cursor?»: al mirar, al conectar, al volver a la pestaña y cada
 *     minuto aunque el canal parezca vivo (cada 6 s sin él). Cubre todo aviso que se pierda.
 *
 * Nada se pierde:
 *  - Lo anotado sigue en la lista hasta que se pinta una lectura que lo incluye. Una que falló o que
 *    empezó antes no lo borra.
 *  - Si lo pintado es más viejo que lo ya sabido (una página guardada, una respuesta atrasada), se
 *    pregunta otra vez desde ahí.
 *  - Una pregunta que falla se repite, cada vez más espaciada.
 *
 * Lo que guardó la misma persona llega por su propia acción: se le da un momento (`esperaPropiaMs`) tras
 * terminar el envío, y lo pintado lo cubre. Si no llegó (lo guardó en otro equipo), se relee.
 *
 * Al reconectar espera un rato al azar: cuando vuelve la red del hospital, no preguntan todas a la vez.
 *
 * Lo puro: sin DOM ni React (`vigia-de-la-pestana.ts` la conecta). Cada pantalla pasa a él con su interruptor.
 */
import { cubre, incluye, type AvisoDeCambios, type Cambio, type Desde, type Hasta } from "./cursor";
import type { Comparacion } from "./al-dia";
import { crearRafaga, type Rafaga } from "./rafaga";

/** Lo que hay que releer. */
export type LoQueCambio = readonly Cambio[] | "todo";

/**
 * Lo que una lectura de unos cuantos dice además: todo lo que cambió desde el cursor de la parte (`desde`) hasta
 * `cursor`, sin lo que ella misma leyó. Así la pregunta de cada minuto ya no lo vuelve a decir.
 */
export interface Puente {
  desde: string;
  cursor: string;
  otros: LoQueCambio;
}

export interface Mirador {
  /** Con el que se pintó, leído ANTES que los datos; null si no se pudo. */
  cursor: string | null;
  interesa: (c: Cambio) => boolean;
  /** Lo nuevo que no interesa a primera vista: si al averiguarlo sí importa, se dice con `anotar`. */
  porVer?: (c: Cambio, tx: string | null, propio: boolean) => void;
  /** Momento seguro (nadie escribe, sin hoja abierta): ver `momento-seguro.ts`. */
  seguro: () => boolean;
  /** ¿Hay un envío en curso? */
  guardando?: () => boolean;
  /** Quien mira (personal). */
  yo?: string | null;
  /**
   * Releer, al menos `hasta` ahí. Al aterrizar: `pintado` con su cursor y luego `termino`. `desde`: lo anterior a
   * él está pintado o dicho.
   */
  aplicar: (c: LoQueCambio, hasta: Hasta, desde: string | null) => void;
  /**
   * Cambió algo que le importa y lo pintado ya lo trae (lo propio, casi siempre): no se relee, pero sí lo
   * que la pantalla haya leído aparte antes de eso.
   */
  yaPintado?: (c: LoQueCambio) => void;
}

export interface Mirando {
  /**
   * Se pintó una lectura con este cursor (toda la que aterrice, también la de una acción). null: no se
   * leyó entera; se relee, sin prisa.
   */
  pintado: (cursor: string | null) => void;
  /** La lectura pedida terminó, con o sin éxito. */
  termino: () => void;
  /** Lo que se dijo al aplicar queda en manos de quien mira (reintenta él): aquí ya no se repite. */
  atendido: (puente?: Puente) => void;
  /** Un cambio de `porVer` que sí importa. */
  anotar: (c: Cambio, tx: string | null, propio: boolean) => void;
  /** Pudo volverse seguro: lo que ya esperaba se intenta en el acto. */
  yaMismo: () => void;
  /**
   * Pregunta y dice si lo que se ve está al día. «no-se-pudo» también sin canal u oculta: quien pregunta
   * no puede dar por fresco lo que ve.
   */
  comparar: () => Promise<Comparacion>;
  dejar: () => void;
}

export interface OpcionesVigia {
  visible: () => boolean;
  /** «¿Qué cambió desde este cursor?»; null o un rechazo: no se pudo. */
  preguntar: (cursor: string | null) => Promise<Desde | null>;
  /** La sesión ya no entra (o está bloqueada). No se pregunta más hasta `revisar`. */
  sinAcceso?: () => void;
  /** De 0 a 1. */
  azar?: () => number;
}

export interface Vigia {
  mirar: (m: Mirador) => Mirando;
  aviso: (a: AvisoDeCambios) => void;
  /** El canal quedó suscrito (true) o no hay canal (false). */
  estado: (vivo: boolean) => void;
  /** Preguntar ya: al volver a la pestaña o al desbloquear. */
  revisar: () => void;
  cancelar: () => void;
}

export const TIEMPOS = {
  /** Lo que se espera por si llega otro aviso, antes de leer. Más corto que el del camino viejo: aquí solo se lee lo que cambió. */
  calma: 150,
  conCanal: 60_000,
  sinCanal: 6_000,
  /** Lo que se espera al canal antes de preguntar sin él. */
  gracia: 5_000,
  reconexion: 3_000,
  reintento: 1_000,
  esperaPropia: 1_500,
  lecturaMaxima: 10_000,
  /** Quien pregunta a la vez que otro (al volver a la pestaña) espera la misma respuesta. */
  aLaVez: 250,
} as const;

const MAXIMO = 200;

interface Anotado {
  /** null: todo. */
  cambio: Cambio | null;
  /** El guardado, si vino en un aviso; si vino de una pregunta, lo cubre el cursor. */
  tx: string | null;
  propio: boolean;
  llego: number;
  /** En qué orden se supo: dos cosas pueden pasar en el mismo milisegundo. */
  orden: number;
}

interface Parte {
  m: Mirador;
  /** Lo anterior a él está pintado o anotado. */
  cursor: string | null;
  anotado: Anotado[];
  rafaga: Rafaga;
  reloj: ReturnType<typeof setTimeout> | null;
  /** Ya se intentó y no era buen momento. */
  espera: boolean;
  /** Hasta qué orden pidió la lectura que va en camino. */
  leyendo: number | null;
  relojLectura: ReturnType<typeof setTimeout> | null;
  /** Había un envío la última vez que se miró. */
  enviando: boolean;
  ultimoEnvio: number;
  noAntes: number;
  /** Lecturas seguidas que no salieron enteras. */
  fallidas: number;
}

const llave = (c: Cambio | null) => (c ? `${c.clase}/${c.sujeto}/${c.dia}` : "todo");

export function crearVigia(o: OpcionesVigia): Vigia {
  const azar = o.azar ?? Math.random;
  const partes = new Set<Parte>();
  let cancelado = false;
  let vivo: boolean | null = null;
  let preguntando = false;
  let empezo = 0;
  let otraVez = false;
  let fallos = 0;
  let orden = 0;
  /** Quienes esperan lo que diga la pregunta en camino: true si se pudo. */
  let esperan: ((pudo: boolean) => void)[] = [];
  const contestar = (pudo: boolean) => {
    const lista = esperan;
    esperan = [];
    for (const f of lista) f(pudo);
  };
  let reloj: ReturnType<typeof setTimeout> | null = null;

  const programar = (ms: number) => {
    if (reloj) clearTimeout(reloj);
    reloj = cancelado ? null : setTimeout(revisar, ms);
  };

  function anotar(p: Parte, cambios: LoQueCambio, tx: string | null, propio: boolean): boolean {
    const nuevos = cambios === "todo" ? [null] : cambios.filter(p.m.interesa);
    if (p.m.porVer && cambios !== "todo")
      for (const c of cambios) if (!(nuevos as Cambio[]).includes(c)) p.m.porVer(c, tx, propio);
    for (const cambio of nuevos) anotarEste(p, cambio, tx, propio);
    return nuevos.length > 0;
  }

  function anotarEste(p: Parte, cambio: Cambio | null, tx: string | null, propio: boolean): void {
    // El mismo cambio en otro guardado es otro: lo pintado puede incluir uno y no el otro.
    const ya = p.anotado.some(
      (a) => llave(a.cambio) === llave(cambio) && (tx === null || a.tx === tx),
    );
    if (!ya) p.anotado.push({ cambio, tx, propio, llego: Date.now(), orden: ++orden });
    // Una pestaña oculta toda la noche no guarda la lista: al volver lee todo.
    if (p.anotado.length > MAXIMO)
      p.anotado = [{ cambio: null, tx, propio: false, llego: Date.now(), orden: ++orden }];
  }

  const dentroDe = (p: Parte, ms: number) => {
    if (p.reloj) clearTimeout(p.reloj);
    p.reloj = setTimeout(() => intentar(p), ms);
  };

  function intentar(p: Parte): void {
    if (p.reloj) clearTimeout(p.reloj);
    p.reloj = null;
    if (!partes.has(p) || !p.anotado.length) return;
    // Con una pregunta o una lectura en camino, al terminar se vuelve aquí y sale todo junto.
    if (preguntando || p.leyendo !== null) return;
    // Oculta: nada. Al volver se pregunta y se intenta.
    if (!o.visible()) return;
    const ahora = Date.now();
    const enviando = p.m.guardando?.() ?? false;
    if (enviando || p.enviando) p.ultimoEnvio = ahora;
    p.enviando = enviando;
    if (!p.m.seguro()) {
      p.espera = true;
      return dentroDe(p, TIEMPOS.reintento);
    }
    const listo = p.anotado.every((a) => a.propio)
      ? Math.max(p.ultimoEnvio, ...p.anotado.map((a) => a.llego)) + TIEMPOS.esperaPropia
      : 0;
    const falta = Math.max(listo, p.noAntes) - ahora;
    if (falta > 0) return dentroDe(p, falta);
    p.espera = false;
    p.leyendo = orden;
    p.relojLectura = setTimeout(() => termino(p), TIEMPOS.lecturaMaxima);
    const hasta = {
      tx: [...new Set(p.anotado.flatMap((a) => a.tx ?? []))],
      cursor: p.anotado.some((a) => a.tx === null) ? p.cursor : null,
    };
    p.m.aplicar(juntos(p.anotado), hasta, p.cursor);
  }

  /** Una lectura no salió entera: la siguiente espera, cada vez más. */
  function sinPrisa(p: Parte): void {
    if (p.noAntes > Date.now()) return;
    p.noAntes = Date.now() + Math.min(TIEMPOS.conCanal, TIEMPOS.sinCanal * 2 ** p.fallidas++);
  }

  function termino(p: Parte): void {
    if (p.leyendo === null) return;
    const hasta = p.leyendo;
    p.leyendo = null;
    if (p.relojLectura) clearTimeout(p.relojLectura);
    p.relojLectura = null;
    // Lo de antes de esta lectura que sigue sin cubrirse: la lectura no salió entera.
    if (p.anotado.some((a) => a.orden <= hasta)) sinPrisa(p);
    intentar(p);
  }

  const juntos = (anotado: Anotado[]): LoQueCambio => {
    const unicos = new Map(anotado.map((a) => [llave(a.cambio), a.cambio]));
    return unicos.has("todo") ? "todo" : ([...unicos.values()] as Cambio[]);
  };

  function pintado(p: Parte, cursor: string | null): void {
    if (cursor === null) {
      sinPrisa(p);
      anotar(p, "todo", null, false);
      return intentar(p);
    }
    const antes = p.cursor;
    const alDia = cubre(cursor, antes);
    p.cursor = cursor;
    if (alDia) p.noAntes = p.fallidas = 0;
    // Lo que dijo una pregunta está en lo pintado si lo pintado llega hasta esa pregunta.
    const cubierto = p.anotado.filter((a) => (a.tx === null ? alDia : incluye(cursor, a.tx)));
    p.anotado = p.anotado.filter((a) => !cubierto.includes(a));
    // Lo que ya se entregó a `aplicar` no se dice dos veces.
    const sinPedir = cubierto.filter((a) => p.leyendo === null || a.orden > p.leyendo);
    if (sinPedir.length) p.m.yaPintado?.(juntos(sinPedir));
    if (!alDia) revisar();
    // Se había dejado de preguntar (sin acceso) y el servidor volvió a contestar.
    else if (!reloj && !preguntando) programar(vivo ? TIEMPOS.conCanal : TIEMPOS.sinCanal);
  }

  function contestada(cursor: string | null, r: Desde & { acceso: true }): void {
    for (const p of partes) {
      if (p.cursor !== cursor) continue;
      anotar(p, r.cambios, null, false);
      p.cursor = r.cursor;
    }
  }

  /**
   * Si la base se movió entre una pregunta y otra, cada parte quedaría con el suyo y seguiría preguntando
   * aparte. Todas se quedan con el más viejo: a lo más, algo de en medio se vuelve a decir.
   */
  function juntarCursores(cursores: string[]): void {
    const viejo = cursores.find((c) => cursores.every((x) => cubre(x, c)));
    if (viejo) for (const p of partes) if (cursores.includes(p.cursor!)) p.cursor = viejo;
  }

  /** Una pregunta que acaba de salir sirve también para quien llega ahora. */
  const revisarYa = () => {
    if (!preguntando || Date.now() - empezo > TIEMPOS.aLaVez) revisar();
  };

  function revisar(): void {
    if (cancelado || !partes.size || !o.visible()) return;
    if (preguntando) {
      otraVez = true;
      return;
    }
    if (reloj) clearTimeout(reloj);
    reloj = null;
    preguntando = true;
    empezo = Date.now();
    // Casi siempre es uno: tras la primera pregunta, todas las partes quedan en el mismo.
    const cursores = [...new Set([...partes].map((p) => p.cursor))];
    void Promise.all(
      cursores.map((c) =>
        o.preguntar(c).then(
          (r) => r,
          () => null,
        ),
      ),
    ).then((respuestas) => {
      preguntando = false;
      if (cancelado) return;
      let fuera = false;
      let fallo = false;
      respuestas.forEach((r, i) => {
        if (!r) fallo = true;
        else if (r.acceso) contestada(cursores[i], r);
        else fuera = true;
      });
      if (fuera) {
        otraVez = false;
        contestar(false);
        o.sinAcceso?.();
        return;
      }
      juntarCursores(respuestas.flatMap((r) => (r?.acceso ? r.cursor : [])));
      fallos = fallo ? fallos + 1 : 0;
      const normal = vivo ? TIEMPOS.conCanal * (0.8 + 0.4 * azar()) : TIEMPOS.sinCanal;
      programar(fallo ? Math.min(normal, 1_000 * 2 ** fallos) : normal);
      if (otraVez) {
        otraVez = false;
        revisar();
      }
      for (const p of partes) intentar(p);
      // Si se volvió a preguntar, vale lo que diga la más reciente.
      if (!preguntando) contestar(!fallo);
    });
  }

  async function comparar(p: Parte): Promise<Comparacion> {
    if (!vivo || !partes.has(p) || !o.visible()) return "no-se-pudo";
    if (p.leyendo !== null) return "cambio";
    const pudo = new Promise<boolean>((listo) => esperan.push(listo));
    revisarYa();
    if (!(await pudo) || !partes.has(p)) return "no-se-pudo";
    return p.leyendo !== null || p.anotado.length ? "cambio" : "igual";
  }

  return {
    mirar(m) {
      const p: Parte = {
        m,
        cursor: m.cursor,
        anotado: [],
        rafaga: crearRafaga(() => intentar(p), TIEMPOS.calma),
        reloj: null,
        espera: false,
        leyendo: null,
        relojLectura: null,
        enviando: false,
        ultimoEnvio: 0,
        noAntes: 0,
        fallidas: 0,
      };
      partes.add(p);
      // Lo que cambió entre leer y mirar. Un instante después: varias partes montan a la vez.
      if (vivo) programar(0);
      else if (!reloj && !preguntando) programar(TIEMPOS.gracia);
      return {
        pintado: (cursor) => partes.has(p) && pintado(p, cursor),
        termino: () => termino(p),
        atendido(puente) {
          p.anotado = p.anotado.filter((a) => p.leyendo === null || a.orden > p.leyendo);
          // Si mientras tanto una pregunta lo movió, ya dijo lo suyo.
          if (puente && puente.desde === p.cursor && cubre(puente.cursor, p.cursor)) {
            anotar(p, puente.otros, null, false);
            p.cursor = puente.cursor;
          }
          termino(p);
        },
        anotar(c, tx, propio) {
          if (!partes.has(p) || (tx !== null && incluye(p.cursor, tx))) return;
          anotarEste(p, c, tx, propio);
          p.rafaga.avisar();
        },
        yaMismo: () => p.espera && intentar(p),
        comparar: () => comparar(p),
        dejar() {
          partes.delete(p);
          p.rafaga.cancelar();
          if (p.reloj) clearTimeout(p.reloj);
          if (p.relojLectura) clearTimeout(p.relojLectura);
        },
      };
    },
    aviso(a) {
      if (cancelado) return;
      const { tx } = a;
      if (tx === null) return revisar();
      for (const p of partes) {
        if (incluye(p.cursor, tx)) {
          const suyos = a.cambios === "todo" ? a.cambios : a.cambios.filter(p.m.interesa);
          if (suyos.length) p.m.yaPintado?.(suyos);
          continue;
        }
        if (anotar(p, a.cambios, tx, a.por !== null && a.por === (p.m.yo ?? null)))
          p.rafaga.avisar();
      }
    },
    estado(v) {
      if (cancelado || v === vivo) return;
      const primera = vivo === null;
      vivo = v;
      // Nunca había conectado: sin canal, sigue la espera que empezó al mirar.
      if (primera) return v ? programar(0) : undefined;
      programar(azar() * TIEMPOS.reconexion);
    },
    revisar() {
      revisarYa();
      for (const p of partes) intentar(p);
    },
    cancelar() {
      cancelado = true;
      contestar(false);
      if (reloj) clearTimeout(reloj);
      for (const p of [...partes]) {
        p.rafaga.cancelar();
        if (p.reloj) clearTimeout(p.reloj);
        if (p.relojLectura) clearTimeout(p.relojLectura);
      }
      partes.clear();
    },
  };
}
