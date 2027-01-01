"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ChoqueDeGuardado } from "@/componentes/ui/ChoqueDeGuardado";
import {
  aplicarCambio,
  mismaLista,
  pideConfirmar,
  textoAnotado,
  type Anotado,
  type CambioAntecedente,
  type PreguntaAntecedente,
} from "@/lib/dominio/censo";
import {
  baseVale,
  conLaCola,
  llaveDe,
  nombrar,
  terminaCon,
  type DeQuien,
  type EstadoRenglon,
  type PantallaDelPiso,
} from "./cola-de-antecedentes";
import { usePiso } from "./contexto";
import { antecedentes as cola, useVistaDeAntecedentes } from "./en-camino";

/**
 * Alergias, crónicas y anticoagulante en su renglón (pedido 2026-12-26-18): cada toque se guarda y suma a lo que haya;
 * quitar se confirma con la lista a la vista; cada guardado trae «Deshacer». Lo tocado vive fuera de la pantalla
 * (cola-de-antecedentes.ts), no en el renglón: al contestarse, el renglón de Pendientes cambia de lugar, y la hoja y el
 * renglón de un mismo paciente comparten lo que va en camino.
 */
export interface AntecedentesDelPiso {
  /** ¿Están abiertas las opciones de esa pregunta? */
  abierta: (estanciaId: string, pregunta: PreguntaAntecedente) => boolean;
  estado: (estanciaId: string, pregunta: PreguntaAntecedente) => EstadoRenglon | null;
  /** Lo anotado que se enseña: lo que contestó la base, o la lectura del censo si es posterior. */
  vigente: (estanciaId: string, pregunta: PreguntaAntecedente, anotado: Anotado) => Anotado;
}

/** Lo que `ProveedorPiso` pone en el contexto, y la tarjeta de choque que pinta. */
export function useAntecedentesDelPiso({
  versionCenso,
  ...de
}: Omit<PantallaDelPiso, "version" | "refrescar"> & {
  /** Cuándo se leyó lo que se ve de ese paciente (`generado_en`). */
  versionCenso: (estanciaId: string) => string | undefined;
}): { valor: AntecedentesDelPiso; tarjeta: ReactNode } {
  const router = useRouter();
  const { estados, tarjeta } = useVistaDeAntecedentes();
  const actual = useRef({ ...de, versionCenso, router });
  useEffect(() => {
    actual.current = { ...de, versionCenso, router };
  });
  // Mientras esta pantalla está a la vista, aquí se dicen los avisos. Una pantalla guardada (Activity) no cuenta.
  useEffect(
    () =>
      cola.conPantalla({
        version: (e) => actual.current.versionCenso(e),
        avisar: (a) => actual.current.avisar(a),
        revisar: (r) => actual.current.revisar(r),
        ocultar: (id) => actual.current.ocultar(id),
        mostrarDeNuevo: (id) => actual.current.mostrarDeNuevo(id),
        refrescar: () => actual.current.router.refresh(),
      }),
    [],
  );

  const estado = useCallback<AntecedentesDelPiso["estado"]>(
    (e, p) => estados.get(llaveDe(e, p)) ?? null,
    [estados],
  );
  const valor = useMemo<AntecedentesDelPiso>(
    () => ({
      estado,
      abierta: (e, p) => estado(e, p)?.abierta ?? false,
      vigente: (e, p, anotado) => {
        const s = estado(e, p);
        return s && baseVale(s, versionCenso(e)) ? s.base!.quedo : anotado;
      },
    }),
    [estado, versionCenso],
  );

  // La última se conserva mientras la tarjeta sale.
  const [ultima, setUltima] = useState(tarjeta);
  if (tarjeta && tarjeta !== ultima) setUltima(tarjeta);
  const t = tarjeta ?? ultima;
  if (!t) return { valor, tarjeta: null };
  const { pregunta, paciente } = t.de;
  const escribir = (v: unknown) =>
    textoAnotado(pregunta, Array.isArray(v) ? v.map(String) : v === null ? null : []);
  const { estanciaId } = t.de;
  const cerrar = () => cola.cerrarTarjeta(t);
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
            cola.seguir(estanciaId, pregunta);
          }}
          alDejar={() => {
            cerrar();
            cola.descartar(estanciaId, pregunta);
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
  aLaVista = true,
  alTerminar,
}: DeQuien & {
  anotado: Anotado;
  /** Falso si está plegado o cerrado: entonces lo que falte se dice en el aviso de toda la app. */
  aLaVista?: boolean;
  /** Se guardó una respuesta que no deja nada más que elegir, o hubo que preguntar en otra tarjeta. */
  alTerminar?: () => void;
}) {
  const piso = usePiso();
  const s = piso.antecedentes.estado(estanciaId, pregunta);
  const { abierta = false, confirma = null, cola: enCola = [], detenida = false } = s ?? {};
  useEffect(
    () => (aLaVista ? cola.conRenglon(estanciaId, pregunta) : undefined),
    [aLaVista, estanciaId, pregunta],
  );
  const de = { estanciaId, pregunta, paciente, pendienteId };
  // El renglón enseña lo de ahora, así que lo «visto» es lo que tiene pintado: cambia con cada lectura nueva.
  const hayYa = piso.antecedentes.vigente(estanciaId, pregunta, anotado);
  const conTodo = conLaCola(pregunta, hayYa, enCola);
  // Detenida, lo que falta no se enseña como anotado: va aparte, por su nombre.
  const hay = detenida ? hayYa : conTodo;
  const dichoPorLaBase =
    s && baseVale(s, piso.versionCenso(estanciaId)) ? s.base!.abierta : undefined;
  const preguntaAbierta = dichoPorLaBase ?? (pendienteId !== null && !piso.oculto(pendienteId));
  const poner = (c: Parameters<typeof cola.poner>[1]) => cola.poner(de, c);
  const encolar = (cambio: CambioAntecedente) =>
    cola.seguir(estanciaId, pregunta, { de, cambio: { ...cambio }, visto: hayYa, alTerminar });
  const seguir = () => cola.seguir(estanciaId, pregunta);

  return {
    hay,
    abierta,
    confirma,
    preguntaAbierta,
    /** Su pregunta se cerró con «No aplica»: nadie la contestó, y no se dice que no. */
    sinContestar: hayYa === null && hay === null && !preguntaAbierta,
    guardando: enCola.length > 0 && !detenida,
    /** Lo que no se ha podido guardar, por su nombre; null si no hay nada detenido. */
    sinGuardar: detenida && enCola.length ? nombrar(pregunta, enCola) : null,
    motivo: s?.motivo ?? null,
    reintentar: seguir,
    descartar: () => cola.descartar(estanciaId, pregunta),
    hacer(cambio: CambioAntecedente) {
      // El segundo de un doble toque, o lo mismo que ya espera: va en camino.
      if (enCola.length && mismaLista(aplicarCambio(pregunta, conTodo, cambio), conTodo))
        return seguir();
      if (mismaLista(aplicarCambio(pregunta, hay, cambio), hay) && !preguntaAbierta) {
        if (terminaCon(pregunta, cambio)) alTerminar?.();
        return;
      }
      if (pideConfirmar(pregunta, hay, cambio)) {
        poner({ confirma: { cambio, hay: [...(hay ?? [])], de: null, alTerminar } });
        return;
      }
      poner({
        // Agregar otra no cancela lo que se está confirmando.
        ...(cambio.tipo === "agregar" ? {} : { confirma: null }),
        ...(terminaCon(pregunta, cambio) ? { abierta: false } : {}),
      });
      encolar(cambio);
    },
    confirmar: () => cola.confirmar(estanciaId, pregunta, alTerminar),
    dejar: () => cola.dejar(estanciaId, pregunta),
    /** Cerrar sin contestar. */
    soltar() {
      poner({ abierta: false, confirma: null });
      if (!detenida) seguir();
    },
    abrir: () => poner({ abierta: true, confirma: null }),
    /** «Listo». Si ya tenía algo anotado y su pregunta sigue abierta, se da por contestada con eso. */
    cerrar() {
      poner({ abierta: false, confirma: null });
      if (preguntaAbierta && hay !== null && !enCola.length) encolar({ tipo: "confirmar" });
      else if (!detenida) seguir();
    },
  };
}
