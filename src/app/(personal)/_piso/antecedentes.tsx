"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ChoqueDeGuardado } from "@/componentes/ui/ChoqueDeGuardado";
import {
  ANTECEDENTES,
  aplicarCambio,
  avisoAnotado,
  mismaLista,
  pideConfirmar,
  sigueComoLoPuse,
  textoAnotado,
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
  fallaDeAccion,
  guardarAccion,
  identidad,
} from "@/lib/navegacion/acciones";
import { useOcupacion } from "@/lib/navegacion/useOcupacion";
import { contestarPreguntaAccion, deshacerPreguntaAccion, type Resultado } from "./acciones";
import { usePiso } from "./contexto";

/**
 * Alergias, crónicas y anticoagulante en su renglón (pedido 2026-12-26-18): cada toque se guarda y suma a lo que haya;
 * quitar se confirma con la lista a la vista; cada guardado trae «Deshacer». La regla que manda es la de la base (1410).
 *
 * Todo vive en el piso, no en el renglón: al contestarse, el renglón de Pendientes cambia de lugar, y la hoja y el
 * renglón de un mismo paciente comparten lo que va en camino.
 *
 *  · Nada tocado se pierde callado. Los toques van en una cola, de uno en uno y en orden. Si uno no se guarda, la cola
 *    se detiene entera y el renglón dice qué falta; «Reintentar», «Guardar otra vez» u otro toque la siguen.
 *  · Lo que se enseña como anotado es lo que contestó la base (`base`) hasta que llega una lectura del censo hecha
 *    después: ni una pregunta recién cerrada ni una lectura vieja se leen como «no».
 */
export interface Confirmacion {
  cambio: CambioAntecedente;
  /** La lista que se enseña: es la que se confirma. */
  hay: string[];
  /** Si otra persona la acaba de cambiar: quién y cuándo. */
  de: DatoCambiado | null;
  alTerminar?: () => void;
}

interface DeQuien {
  estanciaId: string;
  pregunta: PreguntaAntecedente;
  paciente?: string;
  pendienteId: string | null;
}

/** Lo que ya se mandó: al repetirlo va idéntico, con su misma clave. */
interface Envio {
  clave: string;
  antes: string[];
  respuesta: string[];
  nombre: string;
  args: () => Parameters<typeof contestarPreguntaAccion>;
}

interface EnCola {
  de: DeQuien;
  cambio: CambioAntecedente;
  /** Lo que se veía al tocar; al guardarse lo de antes, lo que quedó. */
  visto: Anotado;
  confirmado?: string[];
  alTerminar?: () => void;
  envio?: Envio;
}

interface EstadoRenglon {
  abierta: boolean;
  confirma: Confirmacion | null;
  cola: readonly EnCola[];
  /** Un envío no se pudo guardar, o no se sabe: lo que falta espera a que la persona lo reintente. */
  detenida: boolean;
  /**
   * Lo último que contestó la base. `en`: cuándo lo leyó (sin hora, vale hasta la siguiente lectura del censo). `version`:
   * la lectura del censo que se tenía entonces.
   */
  base: { quedo: Anotado; en: string | null; version: string | undefined } | null;
}

const CERRADO: EstadoRenglon = {
  abierta: false,
  confirma: null,
  cola: [],
  detenida: false,
  base: null,
};
const llave = (estanciaId: string, pregunta: PreguntaAntecedente) => `${estanciaId}:${pregunta}`;

const terminaCon = (pregunta: PreguntaAntecedente, c: CambioAntecedente) =>
  c.tipo === "ninguna" || (c.tipo === "agregar" && pregunta === "anticoagulante");
const conLaCola = (pregunta: PreguntaAntecedente, h: Anotado, cola: readonly EnCola[]) =>
  cola.reduce<Anotado>((x, { cambio }) => aplicarCambio(pregunta, x, cambio), h);
const nombrar = (pregunta: PreguntaAntecedente, cola: readonly EnCola[]) =>
  cola.map((x) => textoCambio(pregunta, x.cambio)).join(", ");

export interface AntecedentesDelPiso {
  estado: (estanciaId: string, pregunta: PreguntaAntecedente) => EstadoRenglon;
  poner: (
    estanciaId: string,
    pregunta: PreguntaAntecedente,
    cambio: Partial<Pick<EstadoRenglon, "abierta" | "confirma">>,
  ) => void;
  /** Lo anotado que se enseña: lo que contestó la base, o la lectura del censo si es posterior. */
  vigente: (s: EstadoRenglon, anotado: Anotado) => Anotado;
  /** Agrega un cambio a la cola (o ninguno) y sigue con lo que falte. */
  seguir: (estanciaId: string, pregunta: PreguntaAntecedente, x?: EnCola) => void;
  descartar: (estanciaId: string, pregunta: PreguntaAntecedente) => void;
}

type Tarjeta = { de: DeQuien; choque: Choque; tuyo: string[] } & (
  { modo: "elegir"; alPoner: () => void } | { modo: "deshacer" }
);

interface AvisoAnotado {
  titulo: string;
  mensaje?: string;
  icono: "cheque" | "deshacer" | "personas";
  tono: "verde" | "acento";
  accion?: { etiqueta: string; alElegir: () => void };
}

/** Lo que `ProveedorPiso` pone en el contexto, y la tarjeta de choque que pinta. */
export function useAntecedentesDelPiso({
  versionCenso,
  avisar,
  revisar,
  ocultar,
  mostrarDeNuevo,
}: {
  /** Cuándo se leyó el censo que se ve (`generado_en`). */
  versionCenso: string | undefined;
  avisar: (a: AvisoAnotado) => void;
  revisar: <T>(r: Resultado<T>) => r is { ok: true; valor: T };
  ocultar: (pendienteId: string) => void;
  mostrarDeNuevo: (pendienteId: string) => void;
}): { valor: AntecedentesDelPiso; tarjeta: ReactNode } {
  const router = useRouter();
  const [estados, setEstados] = useState<ReadonlyMap<string, EstadoRenglon>>(() => new Map());
  const [tarjeta, setTarjeta] = useState<Tarjeta | null>(null);
  // Lo de verdad está aquí; `estados` es su copia para pintar. Los envíos siguen aunque se cambie de pantalla.
  const actual = useRef<ReadonlyMap<string, EstadoRenglon>>(estados);
  const andando = useRef(new Set<string>());
  const version = useRef(versionCenso);
  const montado = useRef(true);
  useEffect(() => {
    version.current = versionCenso;
  }, [versionCenso]);
  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
    };
  }, []);
  useOcupacion(
    "subida",
    [...estados.values()].some((s) => s.detenida),
  );

  const leer = useCallback((k: string) => actual.current.get(k) ?? CERRADO, []);
  const cambiar = useCallback((k: string, f: (s: EstadoRenglon) => Partial<EstadoRenglon>) => {
    const s = actual.current.get(k) ?? CERRADO;
    actual.current = new Map(actual.current).set(k, { ...s, ...f(s) });
    setEstados(actual.current);
  }, []);

  const estado = useCallback<AntecedentesDelPiso["estado"]>(
    (e, p) => estados.get(llave(e, p)) ?? CERRADO,
    [estados],
  );
  const poner = useCallback<AntecedentesDelPiso["poner"]>(
    (e, p, cambio) => cambiar(llave(e, p), () => cambio),
    [cambiar],
  );
  const vigente = useCallback<AntecedentesDelPiso["vigente"]>(
    ({ base }, anotado) => {
      if (!base) return anotado;
      const yaLeido =
        versionCenso !== undefined &&
        (base.en === null
          ? versionCenso !== base.version
          : Date.parse(versionCenso) >= Date.parse(base.en));
      return yaLeido ? anotado : base.quedo;
    },
    [versionCenso],
  );

  /** La base contestó esto: es lo que se enseña y lo que ven los toques que faltan por mandar. */
  const asentar = useCallback(
    (
      { estanciaId, pregunta }: DeQuien,
      quedo: Anotado,
      en: string | null,
      cola: readonly EnCola[],
    ) =>
      cambiar(llave(estanciaId, pregunta), (s) => ({
        base: { quedo, en, version: version.current },
        cola: cola.map((x) => (x.envio ? x : { ...x, visto: quedo })),
        // Lo que se está confirmando se enseña con la lista de ahora; si ya no hay qué quitar, se va.
        confirma:
          s.confirma && pideConfirmar(pregunta, quedo, s.confirma.cambio)
            ? mismaLista(s.confirma.hay, quedo)
              ? s.confirma
              : { ...s.confirma, hay: [...(quedo ?? [])], de: null }
            : null,
      })),
    [cambiar],
  );

  const deshacer = useCallback(
    (de: DeQuien, deshace: string, quedo: string[]) =>
      guardarAccion(
        enSegundoPlano,
        {
          nombre: "Deshacer lo anotado",
          accion: deshacerPreguntaAccion,
          args: (clave) => [de.estanciaId, de.pregunta, { deshace, clave }],
          repetible: true,
        },
        (r) => {
          if (!r.ok && r.choque) {
            setTarjeta({ modo: "deshacer", de, choque: r.choque, tuyo: quedo });
            router.refresh();
            return;
          }
          if (!revisar(r)) return;
          if (de.pendienteId) mostrarDeNuevo(de.pendienteId);
          asentar(de, r.valor.quedo, r.valor.leidoEn, leer(llave(de.estanciaId, de.pregunta)).cola);
          avisar({
            titulo: "Se deshizo",
            mensaje: de.paciente,
            icono: "deshacer",
            tono: "acento",
          });
        },
      ),
    [asentar, avisar, leer, mostrarDeNuevo, revisar, router],
  );

  const seguir = useCallback<AntecedentesDelPiso["seguir"]>(
    (estanciaId, pregunta, nuevo) => {
      const k = llave(estanciaId, pregunta);
      agregar(nuevo);

      function agregar(x?: EnCola) {
        if (x) cambiar(k, (s) => ({ cola: [...s.cola, x] }));
        procesar();
      }

      /** De uno en uno y en orden: dos toques seguidos no se pisan ni se pierden. */
      function procesar() {
        if (andando.current.has(k) || !leer(k).cola.length) return;
        andando.current.add(k);
        cambiar(k, () => ({ detenida: false }));
        enSegundoPlano(async () => {
          let bien = false;
          try {
            do {
              const { cola, confirma } = leer(k);
              // Con una confirmación a la vista solo sigue lo que agrega; lo demás espera la respuesta.
              const x = cola.find((y) => !confirma || y.cambio.tipo === "agregar");
              bien = !x || (await mandar(x));
              if (!x) break;
            } while (bien);
          } finally {
            andando.current.delete(k);
            if (!bien) cambiar(k, () => ({ detenida: true }));
          }
        });
      }

      function preguntar(x: EnCola, hay: string[], dato: DatoCambiado | null) {
        cambiar(k, () => ({
          abierta: true,
          confirma: { cambio: x.cambio, hay, de: dato, alTerminar: x.alTerminar },
        }));
        // Ya no hay dónde preguntarlo: se dice que no se guardó.
        if (!montado.current) fallaDeAccion(new Error("Quedó sin confirmar un antecedente"));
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
        const r = await enviarAccion(
          {
            nombre: envio.nombre,
            detras: () => nombrar(pregunta, sinEste()) || null,
            accion: contestarPreguntaAccion,
            args: envio.args,
            repetible: true,
          },
          procesar,
        );
        if (!r) return false;
        if (r.ok) {
          const { quedo, leidoEn, cambio: algoCambio } = r.valor;
          asentar(de, quedo, leidoEn, sinEste());
          // Sin contestar otra vez (alguien lo deshizo): su pregunta sigue abierta.
          if (de.pendienteId && quedo !== null) ocultar(de.pendienteId);
          const sigue = sigueComoLoPuse(quedo, cambio);
          avisar({
            titulo: avisoAnotado(pregunta, quedo, cambio),
            mensaje: de.paciente,
            icono: sigue ? "cheque" : "personas",
            tono: sigue ? "verde" : "acento",
            // Nada propio que deshacer si ya estaba igual, o si otra persona ya lo cambió.
            accion:
              algoCambio && sigue
                ? {
                    etiqueta: "Deshacer",
                    alElegir: () => deshacer(de, envio.clave, quedo ?? []),
                  }
                : undefined,
          });
          if (terminaCon(pregunta, cambio)) x.alTerminar?.();
          return true;
        }
        const { choque } = r;
        if (!choque) {
          if (montado.current) revisar(r);
          else fallaDeAccion(new Error("No se guardó un antecedente"));
          return false;
        }
        if (choque.tipo === "egresado") {
          // Nada de lo que falta se puede guardar: se enseña todo junto para no perderlo.
          const tuyo = [...(conLaCola(pregunta, envio.antes, leer(k).cola) ?? [])];
          cambiar(k, () => ({ cola: [], confirma: null }));
          chocar(de, choque, tuyo, () => {}, x.alTerminar);
          return true;
        }
        const dato = choque.datos[0];
        const ahora = Array.isArray(dato.ahora) ? dato.ahora.map(String) : null;
        if (choque.tipo === "confirmar") {
          // Si ya se está confirmando otra cosa, esta espera su turno en la cola.
          const espera = leer(k).confirma !== null;
          asentar(de, ahora, null, espera ? [{ ...x, envio: undefined }, ...sinEste()] : sinEste());
          if (!espera) preguntar(x, ahora ?? [], dato);
          router.refresh();
          return true;
        }
        // Un solo dato: vale lo último que se tocó.
        const ultimo = leer(k).cola.at(-1) ?? x;
        asentar(de, ahora, null, []);
        chocar(
          de,
          choque,
          aplicarCambio(pregunta, ahora, ultimo.cambio),
          () =>
            agregar({
              de,
              cambio: { ...ultimo.cambio },
              visto: ahora,
              alTerminar: ultimo.alTerminar,
            }),
          x.alTerminar,
        );
        return true;
      }

      function chocar(
        de: DeQuien,
        choque: Choque,
        tuyo: string[],
        alPoner: () => void,
        alTerminar?: () => void,
      ) {
        alTerminar?.();
        setTarjeta({ modo: "elegir", de, choque, tuyo, alPoner });
        router.refresh();
        if (!montado.current) fallaDeAccion(new Error("Otra persona contestó antes"));
      }

      function preparar({ de, cambio, visto, confirmado }: EnCola): Envio {
        const antes = [...(visto ?? [])];
        const respuesta = aplicarCambio(pregunta, antes, cambio);
        const clave = crypto.randomUUID();
        const v: Visto<AntecedenteVisto> = congelar({ [pregunta]: visto && antes });
        return {
          clave,
          antes,
          respuesta,
          nombre: `${ANTECEDENTES[pregunta].titulo}, ${textoCambio(pregunta, cambio)}`,
          args: () => [de.estanciaId, pregunta, respuesta, { visto: v, clave, confirmado }],
        };
      }
    },
    [asentar, avisar, cambiar, deshacer, leer, ocultar, revisar, router],
  );

  const descartar = useCallback<AntecedentesDelPiso["descartar"]>(
    (e, p) => {
      const k = llave(e, p);
      for (const { envio } of leer(k).cola) if (envio) descartarSinRespuesta(identidad(envio));
      cambiar(k, () => ({ cola: [], detenida: false }));
      // Pudo haberse guardado: se vuelve a leer lo que hay.
      router.refresh();
    },
    [cambiar, leer, router],
  );
  const valor = useMemo(
    () => ({ estado, poner, vigente, seguir, descartar }),
    [estado, poner, vigente, seguir, descartar],
  );

  // La última se conserva mientras la tarjeta sale.
  const [ultima, setUltima] = useState(tarjeta);
  if (tarjeta && tarjeta !== ultima) setUltima(tarjeta);
  const t = tarjeta ?? ultima;
  if (!t) return { valor, tarjeta: null };
  const { pregunta, paciente } = t.de;
  const escribir = (v: unknown) =>
    textoAnotado(pregunta, Array.isArray(v) ? v.map(String) : v === null ? null : []);
  const cerrar = () => setTarjeta(null);
  const comun = {
    choque: tarjeta?.choque ?? null,
    alCerrar: cerrar,
    descripcion: paciente,
    escribir: (_: string, v: unknown) => escribir(v),
    tuyo: escribir(t.tuyo),
  };
  const ahora = escribir(t.choque.tipo === "egresado" ? null : t.choque.datos[0]?.ahora);
  return {
    valor,
    tarjeta:
      t.choque.tipo === "egresado" ? (
        <ChoqueDeGuardado {...comun} modo="egreso" />
      ) : t.modo === "deshacer" ? (
        <ChoqueDeGuardado {...comun} modo="deshacer" />
      ) : (
        <ChoqueDeGuardado
          {...comun}
          modo="elegir"
          titulo="Otra persona ya lo contestó"
          textoDejar={`Dejar «${ahora}»`}
          textoPoner={`Poner «${escribir(t.tuyo)}»`}
          alPoner={() => {
            cerrar();
            t.alPoner();
          }}
        />
      ),
  };
}

/** Un renglón: lo que se ve (con lo que va en camino), si está abierto, y qué hacer con cada toque. */
export function useAntecedente({
  estanciaId,
  pregunta,
  paciente,
  pendienteId,
  anotado,
  alTerminar,
}: DeQuien & {
  anotado: Anotado;
  /** Se guardó una respuesta que no deja nada más que elegir, o hubo que preguntar en otra tarjeta. */
  alTerminar?: () => void;
}) {
  const piso = usePiso();
  const { poner, seguir, estado, vigente, descartar } = piso.antecedentes;
  const s = estado(estanciaId, pregunta);
  const { abierta, confirma, cola, detenida } = s;
  const de = { estanciaId, pregunta, paciente, pendienteId };
  // El renglón enseña lo de ahora, así que lo «visto» es lo que tiene pintado: cambia con cada lectura nueva.
  const hayYa = vigente(s, anotado);
  const conTodo = conLaCola(pregunta, hayYa, cola);
  // Detenida, lo que falta no se enseña como anotado: va aparte, por su nombre.
  const hay = detenida ? hayYa : conTodo;
  const preguntaAbierta = pendienteId !== null && !piso.oculto(pendienteId);
  const encolar = (cambio: CambioAntecedente, visto: Anotado, confirmado?: string[]) =>
    seguir(estanciaId, pregunta, { de, cambio: { ...cambio }, visto, confirmado, alTerminar });

  return {
    hay,
    abierta,
    confirma,
    preguntaAbierta,
    guardando: cola.length > 0 && !detenida,
    /** Lo que no se ha podido guardar, por su nombre; null si no hay nada detenido. */
    sinGuardar: detenida && cola.length ? nombrar(pregunta, cola) : null,
    reintentar: () => seguir(estanciaId, pregunta),
    descartar: () => descartar(estanciaId, pregunta),
    hacer(cambio: CambioAntecedente) {
      // El segundo de un doble toque, o lo mismo que ya espera: va en camino.
      if (cola.length && mismaLista(aplicarCambio(pregunta, conTodo, cambio), conTodo))
        return seguir(estanciaId, pregunta);
      if (mismaLista(aplicarCambio(pregunta, hay, cambio), hay) && !preguntaAbierta) {
        if (terminaCon(pregunta, cambio)) alTerminar?.();
        return;
      }
      if (pideConfirmar(pregunta, hay, cambio)) {
        poner(estanciaId, pregunta, {
          confirma: { cambio, hay: [...(hay ?? [])], de: null, alTerminar },
        });
        return;
      }
      poner(estanciaId, pregunta, {
        // Agregar otra no cancela lo que se está confirmando.
        ...(cambio.tipo === "agregar" ? {} : { confirma: null }),
        ...(terminaCon(pregunta, cambio) ? { abierta: false } : {}),
      });
      encolar(cambio, hayYa);
    },
    /** «Quitar»: va con la lista que se enseñó; si ya cambió, se vuelve a preguntar. */
    confirmar() {
      if (!confirma) return;
      poner(estanciaId, pregunta, { confirma: null });
      encolar(confirma.cambio, confirma.hay, confirma.hay);
    },
    dejar() {
      poner(estanciaId, pregunta, { confirma: null });
      seguir(estanciaId, pregunta);
    },
    /** Cerrar sin contestar. */
    soltar() {
      poner(estanciaId, pregunta, { abierta: false, confirma: null });
      if (!detenida) seguir(estanciaId, pregunta);
    },
    abrir: () => poner(estanciaId, pregunta, { abierta: true, confirma: null }),
    /** «Listo». Si ya tenía algo anotado y su pregunta sigue abierta, se da por contestada con eso. */
    cerrar() {
      poner(estanciaId, pregunta, { abierta: false, confirma: null });
      if (preguntaAbierta && hay !== null && !cola.length) encolar({ tipo: "confirmar" }, hayYa);
      else if (!detenida) seguir(estanciaId, pregunta);
    },
  };
}
