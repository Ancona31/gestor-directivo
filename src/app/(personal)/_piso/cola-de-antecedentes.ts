import {
  ANTECEDENTES,
  aplicarCambio,
  avisoAnotado,
  mismaLista,
  pideConfirmar,
  sigueComoLoPuse,
  textoCambio,
  type AntecedenteVisto,
  type Anotado,
  type CambioAntecedente,
  type PreguntaAntecedente,
} from "@/lib/dominio/censo";
import { congelar, type Choque, type DatoCambiado, type Visto } from "@/lib/dominio/guardado";
import {
  descartarSinRespuesta,
  enSegundoPlano,
  enviarAccion,
  guardarAccion,
  identidad,
} from "@/lib/navegacion/acciones";
import { conTope } from "./cola-de-no-se-pudo";
import { guardarAntecedenteAccion, deshacerPreguntaAccion, type Resultado } from "./acciones";

/**
 * Lo tocado en alergias, crónicas y anticoagulante, fuera de la pantalla donde se tocó (como cola-de-subidas.ts): si no
 * se pudo guardar, sigue a la vista y se puede reintentar aunque se cambie de paciente o de módulo, siempre en SU paciente
 * y con la misma clave. La regla que manda es la de la base (1345).
 *
 *  · Nada tocado se pierde callado. Los toques de cada pregunta van en una cola, de uno en uno y en orden. Si uno no se
 *    guarda, la cola se detiene entera y se dice qué falta: en su renglón o, si no está a la vista, en un aviso de toda
 *    la app (AntecedentesSinGuardar.tsx). «Reintentar», «Guardar otra vez» u otro toque la siguen.
 *  · Lo que se enseña como anotado es lo que contestó la base (`base`) hasta que llega una lectura del censo hecha
 *    después: ni una pregunta recién cerrada ni una lectura vieja se leen como «no».
 *  · Si la sesión se bloquea o cambia la persona, todo se suelta: ni se enseña ni se manda a nombre de quien sigue.
 *
 * Todo vive en memoria: nada del paciente se guarda en el navegador.
 */
export interface Confirmacion {
  cambio: CambioAntecedente;
  /** La lista que se enseña: es la que se confirma. */
  hay: string[];
  /** Si otra persona la acaba de cambiar: quién y cuándo. */
  de: DatoCambiado | null;
  alTerminar?: () => void;
}

export interface DeQuien {
  estanciaId: string;
  pregunta: PreguntaAntecedente;
  paciente?: string;
  pendienteId: string | null;
}

/** Lo que ya se mandó: al repetirlo va idéntico, con su misma clave. */
interface Envio {
  clave: string;
  nombre: string;
  args: () => Parameters<typeof guardarAntecedenteAccion>;
}

export interface EnCola {
  de: DeQuien;
  cambio: CambioAntecedente;
  /** Lo que se veía al tocar; al guardarse lo de antes, lo que quedó. */
  visto: Anotado;
  confirmado?: string[];
  alTerminar?: () => void;
  envio?: Envio;
}

export interface EstadoRenglon {
  /** De quién es; null si no se ha tocado nada. */
  de: DeQuien | null;
  abierta: boolean;
  confirma: Confirmacion | null;
  cola: readonly EnCola[];
  /** Un envío no se pudo guardar, o no se sabe: lo que falta espera a que la persona lo reintente. */
  detenida: boolean;
  /** Por qué no se guardó, si el servidor lo dijo. */
  motivo: string | null;
  /**
   * Lo último que contestó la base. `en`: cuándo lo leyó (sin hora, vale hasta la siguiente lectura del censo). `version`:
   * la lectura del censo que se tenía entonces. `abierta`: si su pregunta quedó abierta (undefined: no se dijo).
   */
  base: {
    quedo: Anotado;
    abierta: boolean | undefined;
    en: string | null;
    version: string | undefined;
  } | null;
}

const CERRADO: EstadoRenglon = {
  de: null,
  abierta: false,
  confirma: null,
  cola: [],
  detenida: false,
  motivo: null,
  base: null,
};
export const llaveDe = (estanciaId: string, pregunta: PreguntaAntecedente) =>
  `${estanciaId}:${pregunta}`;

export const terminaCon = (pregunta: PreguntaAntecedente, c: CambioAntecedente) =>
  c.tipo === "ninguna" || (c.tipo === "agregar" && pregunta === "anticoagulante");
export const conLaCola = (pregunta: PreguntaAntecedente, h: Anotado, cola: readonly EnCola[]) =>
  cola.reduce<Anotado>((x, { cambio }) => aplicarCambio(pregunta, x, cambio), h);
export const nombrar = (pregunta: PreguntaAntecedente, cola: readonly EnCola[]) =>
  cola.map((x) => textoCambio(pregunta, x.cambio)).join(", ");

/** ¿Lo que contestó la base es más nuevo que esta lectura del censo? */
export function baseVale({ base }: EstadoRenglon, versionCenso: string | undefined): boolean {
  if (!base) return false;
  const desde = base.en ?? base.version;
  if (versionCenso === undefined) return true;
  if (desde === undefined) return false;
  const [leido, dicho] = [Date.parse(versionCenso), Date.parse(desde)];
  return base.en === null ? leido <= dicho : leido < dicho;
}

/** Otra persona contestó antes, o ya egresó: se enseña qué hay y lo que se había puesto. */
export interface Tarjeta {
  de: DeQuien;
  choque: Choque;
  tuyo: Anotado;
  modo: "elegir" | "deshacer";
}

export interface AvisoAnotado {
  titulo: string;
  mensaje?: string;
  icono: "cheque" | "deshacer" | "personas";
  tono: "verde" | "acento";
  accion?: { etiqueta: string; alElegir: () => void };
}

/** La pantalla del piso que está a la vista (ProveedorPiso): donde se dicen los avisos. */
export interface PantallaDelPiso {
  /** Cuándo se leyó lo que se ve de ese paciente (`generado_en`). */
  version: (estanciaId: string) => string | undefined;
  avisar: (a: AvisoAnotado) => void;
  revisar: <T>(r: Resultado<T>) => r is { ok: true; valor: T };
  ocultar: (pendienteId: string) => void;
  mostrarDeNuevo: (pendienteId: string) => void;
  refrescar: () => void;
}

export interface Entorno {
  /** Empieza o deja de haber algo tocado que no está guardado. */
  alHaberPendientes: (hay: boolean) => void;
  /** Contestar cierra la pregunta: primero termina su «No se pudo», si va en camino (cierres-en-orden.ts). */
  antesDeMandar?: (de: DeQuien) => Promise<unknown>;
}

export interface VistaDeAntecedentes {
  estados: ReadonlyMap<string, EstadoRenglon>;
  /** Los renglones y hojas que ahora mismo dicen lo suyo. */
  aLaVista: ReadonlySet<string>;
  tarjeta: Tarjeta | null;
}
export const SIN_ANTECEDENTES: VistaDeAntecedentes = {
  estados: new Map(),
  aLaVista: new Set(),
  tarjeta: null,
};

/** ¿Le falta algo que la persona tiene que atender: guardarlo otra vez, o confirmar lo que la base preguntó? */
export const porAtender = (s: EstadoRenglon) =>
  (s.detenida && s.cola.length > 0) ||
  (s.confirma !== null && (s.confirma.de !== null || s.cola.length > 0));

/** Lo que falta y ningún renglón a la vista dice: `sinRespuesta` son los envíos que ya nombra «No sabemos si se guardó». */
export function sinRenglon(
  { estados, aLaVista, tarjeta }: VistaDeAntecedentes,
  sinRespuesta: readonly string[],
): { llave: string; de: DeQuien; s: EstadoRenglon }[] {
  return [...estados].flatMap(([k, s]) => {
    if (!s.de || aLaVista.has(k) || !porAtender(s)) return [];
    // Su tarjeta de choque está abierta: ahí se decide.
    if (tarjeta && llaveDe(tarjeta.de.estanciaId, tarjeta.de.pregunta) === k) return [];
    const yaSeDice = s.cola.some((x) => x.envio && sinRespuesta.includes(identidad(x.envio)));
    return yaSeDice && !s.confirma ? [] : [{ llave: k, de: s.de, s }];
  });
}

export function crearColaDeAntecedentes(entorno: Entorno) {
  let vista = SIN_ANTECEDENTES;
  let tarjetas: readonly Tarjeta[] = [];
  let pantallas: readonly PantallaDelPiso[] = [];
  const renglones = new Map<string, number>();
  const oyentes = new Set<() => void>();
  const andando = new Set<string>();
  let habia = false;
  /** Cambia al soltar todo: lo que conteste después un envío de la sesión anterior no toca nada. */
  let sesion = 0;

  const pintar = (c: Partial<VistaDeAntecedentes>) => {
    vista = { ...vista, ...c };
    const hay = [...vista.estados.values()].some((s) => s.cola.length > 0 || porAtender(s));
    if (hay !== habia) entorno.alHaberPendientes((habia = hay));
    for (const f of oyentes) f();
  };
  const leer = (k: string) => vista.estados.get(k) ?? CERRADO;
  const cambiar = (k: string, f: (s: EstadoRenglon) => Partial<EstadoRenglon>) => {
    const s = leer(k);
    pintar({ estados: new Map(vista.estados).set(k, { ...s, ...f(s) }) });
  };
  const ponerTarjetas = (nuevas: readonly Tarjeta[]) => {
    tarjetas = nuevas;
    pintar({ tarjeta: tarjetas[0] ?? null });
  };
  const pantalla = () => pantallas.at(-1);

  /** La base contestó esto: es lo que se enseña y lo que ven los toques que faltan por mandar. */
  function asentar(
    { estanciaId, pregunta }: DeQuien,
    quedo: Anotado,
    abierta: boolean | undefined,
    en: string | null,
    cola: readonly EnCola[],
  ) {
    cambiar(llaveDe(estanciaId, pregunta), (s) => ({
      base: { quedo, abierta, en, version: pantalla()?.version(estanciaId) },
      cola: cola.map((x) => (x.envio ? x : { ...x, visto: quedo })),
      // Lo que se está confirmando se enseña con la lista de ahora; si ya no hay qué quitar, se va.
      confirma:
        s.confirma && pideConfirmar(pregunta, quedo, s.confirma.cambio)
          ? mismaLista(s.confirma.hay, quedo)
            ? s.confirma
            : { ...s.confirma, hay: [...(quedo ?? [])], de: null }
          : null,
    }));
  }

  function deshacer(de: DeQuien, deshace: string, quedo: Anotado) {
    const esta = sesion;
    guardarAccion(
      enSegundoPlano,
      {
        nombre: `Deshacer lo anotado${de.paciente ? ` (${de.paciente})` : ""}`,
        accion: deshacerPreguntaAccion,
        args: (clave) => [de.estanciaId, de.pregunta, { deshace, clave }],
        repetible: true,
      },
      (r) => {
        if (esta !== sesion) return;
        if (!r.ok && r.choque) {
          ponerTarjetas([...tarjetas, { modo: "deshacer", de, choque: r.choque, tuyo: quedo }]);
          pantalla()?.refrescar();
          return;
        }
        if (!r.ok) return void pantalla()?.revisar(r);
        const { valor } = r;
        if (de.pendienteId) pantalla()?.mostrarDeNuevo(de.pendienteId);
        const { cola } = leer(llaveDe(de.estanciaId, de.pregunta));
        asentar(de, valor.quedo, valor.abierta, valor.leidoEn, cola);
        pantalla()?.avisar({
          titulo: "Se deshizo",
          mensaje: de.paciente,
          icono: "deshacer",
          tono: "acento",
        });
      },
    );
  }

  /** Agrega un cambio a la cola (o ninguno) y sigue con lo que falte. */
  function seguir(estanciaId: string, pregunta: PreguntaAntecedente, nuevo?: EnCola) {
    const k = llaveDe(estanciaId, pregunta);
    const esta = sesion;
    agregar(nuevo);

    function agregar(x?: EnCola) {
      if (esta !== sesion) return;
      if (x) cambiar(k, (s) => ({ de: x.de, cola: [...s.cola, x] }));
      procesar();
    }

    /** De uno en uno y en orden: dos toques seguidos no se pisan ni se pierden. */
    function procesar() {
      if (esta !== sesion || andando.has(k) || !leer(k).cola.length) return;
      andando.add(k);
      cambiar(k, () => ({ detenida: false, motivo: null }));
      enSegundoPlano(async () => {
        let bien = false;
        try {
          do {
            const { cola, confirma } = leer(k);
            // Con una confirmación a la vista solo sigue lo que agrega; lo demás espera la respuesta.
            const x = cola.find((y) => !confirma || y.cambio.tipo === "agregar");
            bien = !x || (await mandar(x));
            if (!x) break;
          } while (bien && esta === sesion);
        } finally {
          if (esta === sesion) {
            andando.delete(k);
            if (!bien) cambiar(k, () => ({ detenida: true }));
          }
        }
      });
    }

    function preguntar(x: EnCola, hay: string[], dato: DatoCambiado | null) {
      cambiar(k, () => ({
        abierta: true,
        confirma: { cambio: x.cambio, hay, de: dato, alTerminar: x.alTerminar },
      }));
    }

    /** Manda un cambio. false: no se guardó o no se sabe; se queda en la cola con todo lo que venía detrás. */
    async function mandar(x: EnCola): Promise<boolean> {
      const { de, cambio } = x;
      const sinEste = () => leer(k).cola.filter((y) => y.cambio !== cambio);
      // La lista ya no es la que confirmó (se guardó otra cosa antes): se vuelve a preguntar.
      if (
        !x.envio &&
        pideConfirmar(pregunta, x.visto, cambio) &&
        !mismaLista(x.confirmado, x.visto)
      ) {
        cambiar(k, () => ({ cola: sinEste() }));
        preguntar(x, [...(x.visto ?? [])], null);
        return true;
      }
      const envio = x.envio ?? preparar(x);
      if (!x.envio)
        cambiar(k, (s) => ({
          cola: s.cola.map((y) => (y.cambio === cambio ? { ...y, envio } : y)),
        }));
      // Pase lo que pase con esa espera (falla, lanza o no contesta), lo contestado sigue su camino.
      if (entorno.antesDeMandar) await conTope((async () => entorno.antesDeMandar!(de))());
      if (esta !== sesion) return false;
      const r = await enviarAccion(
        {
          nombre: envio.nombre,
          detras: () => nombrar(pregunta, sinEste()) || null,
          accion: guardarAntecedenteAccion,
          args: envio.args,
          repetible: true,
        },
        procesar,
      );
      // Cambió la sesión a media espera: ya no es de quien mira.
      if (esta !== sesion || !r) return false;
      if (r.ok) {
        const { quedo, abierta, leidoEn, cambio: algoCambio } = r.valor;
        asentar(de, quedo, abierta, leidoEn, sinEste());
        // Sin contestar otra vez (se quitó lo último, o alguien lo deshizo): su pregunta sigue abierta.
        if (de.pendienteId && quedo !== null) pantalla()?.ocultar(de.pendienteId);
        const sigue = sigueComoLoPuse(quedo, cambio);
        pantalla()?.avisar({
          titulo: avisoAnotado(pregunta, quedo, cambio),
          mensaje: de.paciente,
          icono: sigue ? "cheque" : "personas",
          tono: sigue ? "verde" : "acento",
          // Nada propio que deshacer si ya estaba igual, o si otra persona ya lo cambió.
          accion:
            algoCambio && sigue
              ? { etiqueta: "Deshacer", alElegir: () => deshacer(de, envio.clave, quedo) }
              : undefined,
        });
        if (terminaCon(pregunta, cambio)) x.alTerminar?.();
        return true;
      }
      const { choque } = r;
      if (!choque) {
        cambiar(k, () => ({ motivo: r.error }));
        pantalla()?.revisar(r);
        return false;
      }
      if (choque.tipo === "egresado") {
        // Nada de lo que falta se puede guardar: se enseña todo junto para no perderlo.
        const tuyo = conLaCola(pregunta, x.visto, leer(k).cola);
        cambiar(k, () => ({ cola: [], confirma: null }));
        chocar(de, choque, tuyo, x.alTerminar);
        return true;
      }
      const dato = choque.datos[0];
      const ahora = Array.isArray(dato.ahora) ? dato.ahora.map(String) : null;
      if (choque.tipo === "confirmar") {
        // Si ya se está confirmando otra cosa, esta espera su turno en la cola.
        const espera = leer(k).confirma !== null;
        asentar(
          de,
          ahora,
          undefined,
          null,
          espera ? [{ ...x, envio: undefined }, ...sinEste()] : sinEste(),
        );
        if (!espera) preguntar(x, ahora ?? [], dato);
        pantalla()?.refrescar();
        return true;
      }
      // Un solo dato: vale lo último que se tocó. Se queda detenido hasta que la persona decida en la tarjeta.
      const { cambio: ultimo } = leer(k).cola.at(-1) ?? x;
      asentar(de, ahora, undefined, null, [{ de, cambio: { ...ultimo }, visto: ahora }]);
      chocar(de, choque, aplicarCambio(pregunta, ahora, ultimo), x.alTerminar);
      return false;
    }

    function chocar(de: DeQuien, choque: Choque, tuyo: Anotado, alTerminar?: () => void) {
      alTerminar?.();
      ponerTarjetas([...tarjetas, { modo: "elegir", de, choque, tuyo }]);
      pantalla()?.refrescar();
    }

    function preparar({ de, cambio, visto, confirmado }: EnCola): Envio {
      const antes = [...(visto ?? [])];
      const respuesta = aplicarCambio(pregunta, visto, cambio) ?? [];
      // Vacía porque se quitó lo último no es «Ninguna»: la base no tiene que adivinarlo.
      const ninguna = respuesta.length === 0 && cambio.tipo !== "quitar";
      const clave = crypto.randomUUID();
      const v: Visto<AntecedenteVisto> = congelar({ [pregunta]: visto && antes });
      const quien = de.paciente ? ` (${de.paciente})` : "";
      return {
        clave,
        nombre: `${ANTECEDENTES[pregunta].titulo}, ${textoCambio(pregunta, cambio)}${quien}`,
        args: () => [
          de.estanciaId,
          pregunta,
          respuesta,
          { visto: v, clave, ninguna, ...(confirmado ? { confirmado } : {}) },
        ],
      };
    }
  }

  return {
    vista: () => vista,
    alCambiar(f: () => void) {
      oyentes.add(f);
      return () => void oyentes.delete(f);
    },
    poner(de: DeQuien, cambio: Partial<Pick<EstadoRenglon, "abierta" | "confirma">>) {
      cambiar(llaveDe(de.estanciaId, de.pregunta), () => ({ de, ...cambio }));
    },
    seguir,
    /** «Quitar»: va con la lista que se enseñó; si ya cambió, se vuelve a preguntar. */
    confirmar(estanciaId: string, pregunta: PreguntaAntecedente, alTerminar?: () => void) {
      const { de, confirma } = leer(llaveDe(estanciaId, pregunta));
      if (!de || !confirma) return;
      const { cambio, hay } = confirma;
      cambiar(llaveDe(estanciaId, pregunta), () => ({ confirma: null }));
      seguir(estanciaId, pregunta, {
        de,
        cambio: { ...cambio },
        visto: hay,
        confirmado: hay,
        alTerminar: alTerminar ?? confirma.alTerminar,
      });
    },
    /** «Dejarla»: no se quita; sigue lo que esperaba detrás. */
    dejar(estanciaId: string, pregunta: PreguntaAntecedente) {
      cambiar(llaveDe(estanciaId, pregunta), () => ({ confirma: null }));
      seguir(estanciaId, pregunta);
    },
    descartar(estanciaId: string, pregunta: PreguntaAntecedente) {
      const k = llaveDe(estanciaId, pregunta);
      for (const { envio } of leer(k).cola) if (envio) descartarSinRespuesta(identidad(envio));
      cambiar(k, () => ({ cola: [], detenida: false, motivo: null }));
      // Pudo haberse guardado: se vuelve a leer lo que hay.
      pantalla()?.refrescar();
    },
    /** La X: lo que se eligió y no se guardó sigue como «Falta guardar». Quien pone o deja, además sigue o descarta. */
    cerrarTarjeta(t: Tarjeta) {
      ponerTarjetas(tarjetas.filter((x) => x !== t));
    },
    /** Una pantalla del piso a la vista. Al irse se cierran las opciones; lo que falta por atender se queda. */
    conPantalla(p: PantallaDelPiso) {
      pantallas = [...pantallas, p];
      return () => {
        pantallas = pantallas.filter((x) => x !== p);
        pintar({
          estados: new Map(
            [...vista.estados].map(([k, s]) => [
              k,
              { ...s, abierta: false, confirma: porAtender(s) ? s.confirma : null },
            ]),
          ),
        });
      };
    },
    /** El renglón o la hoja de esta pregunta está a la vista: ahí se dice lo que falta. */
    conRenglon(estanciaId: string, pregunta: PreguntaAntecedente) {
      const k = llaveDe(estanciaId, pregunta);
      const contar = (n: number) => {
        renglones.set(k, (renglones.get(k) ?? 0) + n);
        pintar({ aLaVista: new Set([...renglones].flatMap(([x, y]) => (y > 0 ? [x] : []))) });
      };
      contar(1);
      return () => contar(-1);
    },
    /** Cambió la sesión o la persona. Dice si algo quedó sin guardar. */
    soltarTodo(): boolean {
      const quedaba = habia;
      sesion += 1;
      andando.clear();
      tarjetas = [];
      pintar({ estados: SIN_ANTECEDENTES.estados, tarjeta: null });
      return quedaba;
    },
  };
}
export type ColaDeAntecedentes = ReturnType<typeof crearColaDeAntecedentes>;
