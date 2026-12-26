"use client";

import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ChoqueDeGuardado } from "@/componentes/ui/ChoqueDeGuardado";
import { useVisto } from "@/componentes/ui/useVisto";
import {
  aplicarCambio,
  avisoAnotado,
  pideConfirmar,
  textoAnotado,
  type AntecedenteVisto,
  type Anotado,
  type CambioAntecedente,
  type PreguntaAntecedente,
} from "@/lib/dominio/censo";
import type { Choque, DatoCambiado, Visto } from "@/lib/dominio/guardado";
import { enSegundoPlano, enviarAccion, guardarAccion } from "@/lib/navegacion/acciones";
import { contestarPreguntaAccion, deshacerPreguntaAccion, type Resultado } from "./acciones";
import { usePiso } from "./contexto";

/**
 * Alergias, crónicas y anticoagulante en su renglón (pedido 2026-12-26-18): cada toque se guarda y suma a lo que haya;
 * quitar se confirma con la lista a la vista; cada guardado trae «Deshacer». La regla que manda es la de la base (1410).
 *
 * Lo abierto y lo que se está confirmando viven en el piso, no en el renglón: al contestarse, el renglón de Pendientes
 * cambia de lugar, y mientras esté abierto se queda donde está.
 */
export interface Confirmacion {
  cambio: CambioAntecedente;
  /** La lista que se enseña: es la que se confirma. */
  hay: string[];
  /** Si otra persona la acaba de cambiar: quién y cuándo. */
  de: DatoCambiado | null;
}

interface EstadoRenglon {
  abierta: boolean;
  confirma: Confirmacion | null;
  /** Sube al deshacer: el renglón vuelve a tomar lo que hay. */
  vuelta: number;
}

const CERRADO: EstadoRenglon = { abierta: false, confirma: null, vuelta: 0 };
const llave = (estanciaId: string, pregunta: PreguntaAntecedente) => `${estanciaId}:${pregunta}`;

interface DeQuien {
  estanciaId: string;
  pregunta: PreguntaAntecedente;
  paciente?: string;
  pendienteId: string | null;
}

export interface AntecedentesDelPiso {
  estado: (estanciaId: string, pregunta: PreguntaAntecedente) => EstadoRenglon;
  poner: (
    estanciaId: string,
    pregunta: PreguntaAntecedente,
    cambio: Partial<Omit<EstadoRenglon, "vuelta">>,
  ) => void;
  /** Se guardó: el aviso con «Deshacer» (nada propio que deshacer si otra persona ya lo había anotado). */
  guardado: (
    de: DeQuien,
    x: {
      aviso: string;
      clave: string;
      quedo: string[];
      antes: string[];
      deshacer: boolean;
    },
  ) => void;
  /** Otra persona contestó antes el anticoagulante, o el paciente egresó. */
  choco: (de: DeQuien, choque: Choque, tuyo: string[], alPoner: () => void) => void;
}

type Tarjeta = { de: DeQuien; choque: Choque; tuyo: string[] } & (
  { modo: "elegir"; alPoner: () => void } | { modo: "deshacer" }
);

interface AvisoAnotado {
  titulo: string;
  mensaje?: string;
  icono: "cheque" | "deshacer";
  tono: "verde" | "acento";
  accion?: { etiqueta: string; alElegir: () => void };
}

/** Lo que `ProveedorPiso` pone en el contexto, y la tarjeta de choque que pinta. */
export function useAntecedentesDelPiso({
  avisar,
  revisar,
  ocultar,
  mostrarDeNuevo,
}: {
  avisar: (a: AvisoAnotado) => void;
  revisar: <T>(r: Resultado<T>) => r is { ok: true; valor: T };
  ocultar: (pendienteId: string) => void;
  mostrarDeNuevo: (pendienteId: string) => void;
}): { valor: AntecedentesDelPiso; tarjeta: ReactNode } {
  const router = useRouter();
  const [estados, setEstados] = useState<ReadonlyMap<string, EstadoRenglon>>(() => new Map());
  const [tarjeta, setTarjeta] = useState<Tarjeta | null>(null);

  const estado = useCallback<AntecedentesDelPiso["estado"]>(
    (e, p) => estados.get(llave(e, p)) ?? CERRADO,
    [estados],
  );
  const poner = useCallback<AntecedentesDelPiso["poner"]>((e, p, cambio) => {
    setEstados((m) => {
      const k = llave(e, p);
      return new Map(m).set(k, { ...(m.get(k) ?? CERRADO), ...cambio });
    });
  }, []);
  const guardado = useCallback<AntecedentesDelPiso["guardado"]>(
    (de, x) => {
      if (de.pendienteId) ocultar(de.pendienteId);
      const mensaje = de.paciente;
      const deshacer = () =>
        guardarAccion(
          enSegundoPlano,
          {
            nombre: "Deshacer lo anotado",
            accion: deshacerPreguntaAccion,
            args: (clave) => [
              de.estanciaId,
              de.pregunta,
              { deshace: x.clave, quedo: x.quedo, antes: x.antes, clave },
            ],
            repetible: true,
          },
          (r) => {
            if (!r.ok && r.choque) {
              setTarjeta({ modo: "deshacer", de, choque: r.choque, tuyo: x.quedo });
              router.refresh();
              return;
            }
            if (!revisar(r)) return;
            if (de.pendienteId) mostrarDeNuevo(de.pendienteId);
            setEstados((m) => {
              const k = llave(de.estanciaId, de.pregunta);
              const s = m.get(k) ?? CERRADO;
              return new Map(m).set(k, { ...s, confirma: null, vuelta: s.vuelta + 1 });
            });
            avisar({ titulo: "Se deshizo", mensaje, icono: "deshacer", tono: "acento" });
          },
        );
      avisar({
        titulo: x.aviso,
        mensaje,
        icono: "cheque",
        tono: "verde",
        accion: x.deshacer ? { etiqueta: "Deshacer", alElegir: deshacer } : undefined,
      });
    },
    [avisar, revisar, ocultar, mostrarDeNuevo, router],
  );
  const choco = useCallback<AntecedentesDelPiso["choco"]>(
    (de, choque, tuyo, alPoner) => {
      setTarjeta({ modo: "elegir", de, choque, tuyo, alPoner });
      router.refresh();
    },
    [router],
  );
  const valor = useMemo(
    () => ({ estado, poner, guardado, choco }),
    [estado, poner, guardado, choco],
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

interface EnCola {
  cambio: CambioAntecedente;
  confirmado?: string[];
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
  const { antecedentes } = piso;
  const router = useRouter();
  const { abierta, confirma, vuelta } = antecedentes.estado(estanciaId, pregunta);
  const de = { estanciaId, pregunta, paciente, pendienteId };
  // El renglón enseña lo de ahora, así que lo «visto» es lo que tiene pintado: cambia con cada lectura nueva.
  const { visto, clave, trasChoque, guardado } = useVisto<AntecedenteVisto>(
    `${llave(estanciaId, pregunta)}:${vuelta}:${JSON.stringify(anotado)}`,
    { [pregunta]: anotado && [...anotado] },
  );
  const cola = useRef<EnCola[]>([]);
  const andando = useRef(false);
  const [enCamino, setEnCamino] = useState<readonly EnCola[]>([]);
  const conLoQueVa = (h: Anotado, q: readonly EnCola[]) =>
    q.reduce<Anotado>((x, { cambio }) => aplicarCambio(pregunta, x, cambio), h);
  const hayYa: Anotado = visto[pregunta] ?? null;
  const hay = conLoQueVa(hayYa, enCamino);
  const preguntaAbierta = pendienteId !== null && !piso.oculto(pendienteId);
  const terminaCon = (c: CambioAntecedente) =>
    c.tipo === "ninguna" || (c.tipo === "agregar" && pregunta === "anticoagulante");

  /** Manda un cambio y contesta lo visto que sigue; null si lo que venía detrás ya no se manda. */
  async function mandar(
    { cambio, confirmado }: EnCola,
    v: Visto<AntecedenteVisto>,
  ): Promise<Visto<AntecedenteVisto> | null> {
    const antes = [...(v[pregunta] ?? [])];
    const respuesta = aplicarCambio(pregunta, antes, cambio);
    const k = clave({ respuesta, vuelta });
    const r = await enviarAccion(
      {
        nombre: "Anotar el antecedente",
        accion: contestarPreguntaAccion,
        args: () => [estanciaId, pregunta, respuesta, { visto: v, clave: k, confirmado }],
        repetible: true,
      },
      () => void mandar({ cambio, confirmado }, v),
    );
    if (!r) return null;
    if (r.ok) {
      antecedentes.guardado(de, {
        aviso: avisoAnotado(pregunta, r.valor.quedo, cambio),
        clave: k,
        quedo: respuesta,
        antes,
        deshacer: !r.valor.yaEstaba,
      });
      if (terminaCon(cambio)) alTerminar?.();
      return guardado({ [pregunta]: r.valor.quedo });
    }
    const { choque } = r;
    if (choque?.tipo === "confirmar") {
      const dato = choque.datos[0];
      trasChoque(choque);
      antecedentes.poner(estanciaId, pregunta, {
        abierta: true,
        confirma: {
          cambio,
          hay: Array.isArray(dato.ahora) ? dato.ahora.map(String) : [],
          de: dato,
        },
      });
      router.refresh();
    } else if (choque) {
      alTerminar?.();
      antecedentes.choco(de, choque, respuesta, () => void mandar({ cambio }, trasChoque(choque)));
    } else piso.revisar(r);
    return null;
  }

  /** De uno en uno y en orden: dos toques seguidos no se pisan ni se pierden. */
  function encolar(x: EnCola) {
    // El segundo de un doble toque: ya va en camino.
    if (cola.current.length) {
      const h = conLoQueVa(hayYa, cola.current);
      if (JSON.stringify(aplicarCambio(pregunta, h, x.cambio)) === JSON.stringify(h)) return;
    }
    cola.current.push(x);
    setEnCamino([...cola.current]);
    if (andando.current) return;
    andando.current = true;
    enSegundoPlano(async () => {
      try {
        let v: Visto<AntecedenteVisto> | null = visto;
        while (v && cola.current.length) {
          v = await mandar(cola.current[0], v);
          cola.current = v ? cola.current.slice(1) : [];
          setEnCamino(cola.current);
        }
      } finally {
        andando.current = false;
      }
    });
  }

  return {
    hay,
    abierta,
    confirma,
    preguntaAbierta,
    guardando: enCamino.length > 0,
    hacer(cambio: CambioAntecedente) {
      const igual = JSON.stringify(aplicarCambio(pregunta, hay, cambio)) === JSON.stringify(hay);
      if (igual && !preguntaAbierta) {
        if (terminaCon(cambio)) alTerminar?.();
        return;
      }
      if (pideConfirmar(pregunta, hay, cambio)) {
        antecedentes.poner(estanciaId, pregunta, {
          confirma: { cambio, hay: [...(hay ?? [])], de: null },
        });
        return;
      }
      antecedentes.poner(estanciaId, pregunta, {
        confirma: null,
        ...(terminaCon(cambio) ? { abierta: false } : {}),
      });
      encolar({ cambio });
    },
    /** «Quitar»: va con la lista que se enseñó; si ya cambió, la base la vuelve a preguntar. */
    confirmar() {
      if (!confirma) return;
      antecedentes.poner(estanciaId, pregunta, { confirma: null });
      encolar({ cambio: confirma.cambio, confirmado: confirma.hay });
    },
    dejar: () => antecedentes.poner(estanciaId, pregunta, { confirma: null }),
    /** Cerrar sin contestar. */
    soltar: () => antecedentes.poner(estanciaId, pregunta, { abierta: false, confirma: null }),
    abrir: () => antecedentes.poner(estanciaId, pregunta, { abierta: true, confirma: null }),
    /** «Listo». Si ya tenía algo anotado y su pregunta sigue abierta, se da por contestada con eso. */
    cerrar() {
      antecedentes.poner(estanciaId, pregunta, { abierta: false, confirma: null });
      if (preguntaAbierta && hay !== null && !cola.current.length)
        encolar({ cambio: { tipo: "confirmar" } });
    },
  };
}
