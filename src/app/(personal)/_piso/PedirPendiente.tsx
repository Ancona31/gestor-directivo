"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { clases } from "@/componentes/ui";
import {
  nombreCorto,
  residenteCorto,
  residentesDeLaLista,
  type PedidoPendiente,
} from "@/lib/dominio/censo";
import {
  pedirPendienteAccion,
  prepararPedidoAccion,
  type PreparacionPedido,
  type ResidenteParaPedir,
} from "./acciones-pedir";
import { usePiso } from "./contexto";
import {
  AccionDeLista,
  ListaDeOpciones,
  RenglonElegir,
  type RenglonAbierto,
} from "./AjustesDelPendiente";

/**
 * «Agregar pendiente» del médico de base (0352; entrevista del 2 dic, punto 17). El diálogo es el
 * mismo de siempre; si quien lo abre es médico de base:
 *  - lo que agrega queda «Solicitado por Dra. Cámara» (no es prioritario ni urgente);
 *  - puede, opcionalmente y con un toque, asignarlo a un residente (lista corta: la guardia de
 *    ahora; «Otros» abre a los demás activos del servicio).
 * Para los demás, nada cambia (este gancho devuelve `medicoBase: false`).
 */
export function usePedidoMedicoBase(abierto: boolean) {
  const piso = usePiso();
  const [prep, setPrep] = useState<PreparacionPedido | null>(null);
  const [para, setPara] = useState<string | null>(null);
  const [pidiendo, iniciar] = useTransition();
  // Una clave por apertura: un doble toque o un reintento no duplican la asignación.
  const clave = useRef<string | null>(null);

  useEffect(() => {
    if (!abierto) return;
    clave.current = crypto.randomUUID();
    let vigente = true;
    void prepararPedidoAccion()
      .catch(() => null)
      .then((r) => {
        if (!vigente) return;
        // Cada apertura empieza sin residente elegido.
        setPara(null);
        setPrep(r && r.ok ? r.valor : { medicoBase: false, nombre: null, residentes: [] });
      });
    return () => {
      vigente = false;
    };
  }, [abierto]);

  const pedir = useCallback(
    (
      estanciaId: string,
      pedido: PedidoPendiente,
      alTerminar: (r: { ok: true } | { ok: false; error: string }) => void,
    ) => {
      const elegido = prep?.residentes.find((r) => r.id === para) ?? null;
      iniciar(async () => {
        const r = await pedirPendienteAccion(
          estanciaId,
          pedido,
          elegido?.id ?? null,
          clave.current ?? crypto.randomUUID(),
        );
        if (!r.ok) {
          if (r.sesionVencida) piso.revisar(r);
          alTerminar({ ok: false, error: r.error });
          return;
        }
        clave.current = crypto.randomUUID();
        piso.avisar({
          titulo: elegido ? `Pedido para ${residenteCorto(elegido)}` : "Pendiente pedido",
          mensaje: `${r.valor.texto} · queda a tu nombre`,
          icono: "mas",
          tono: "acento",
        });
        alTerminar({ ok: true });
      });
    },
    [prep, para, piso],
  );

  return {
    /** null mientras se lee (el diálogo funciona igual: se ve como el de siempre). */
    medicoBase: prep?.medicoBase ?? false,
    nombre: prep?.nombre ?? null,
    residentes: prep?.residentes ?? [],
    para,
    setPara,
    pedir,
    pidiendo,
  };
}

/** Lista corta de residentes para asignar el pendiente (opcional, un toque). */
export function ParaResidente({
  residentes,
  para,
  alElegir,
  deshabilitado,
  textoNadie = "Nadie en especial",
}: {
  residentes: readonly ResidenteParaPedir[];
  para: string | null;
  alElegir: (id: string | null) => void;
  deshabilitado?: boolean;
  /** La opción sin residente («A quien lo tome» para un prioritario del jefe). */
  textoNadie?: string;
}) {
  const [todos, setTodos] = useState(false);
  if (residentes.length === 0) return null;
  // Lista corta: los de la guardia de ahora; sin guardia configurada, los primeros seis.
  const deGuardia = residentes.filter((r) => r.deGuardia);
  const corta = deGuardia.length ? deGuardia : residentes.slice(0, 6);
  const elegido = residentes.find((r) => r.id === para) ?? null;
  const visibles = todos || (elegido && !corta.includes(elegido)) ? residentes : corta;
  const hayMas = visibles.length < residentes.length;
  return (
    <div className="flex flex-col gap-2" data-para-residente="">
      <p className="px-1 text-pie text-texto-secundario">
        ¿Para un residente? <span className="text-leyenda">(opcional)</span>
      </p>
      <div role="radiogroup" aria-label="Asignar a un residente" className="flex flex-wrap gap-2">
        <Opcion
          marcada={para === null}
          alElegir={() => alElegir(null)}
          deshabilitado={deshabilitado}
        >
          {textoNadie}
        </Opcion>
        {visibles.map((r) => (
          <Opcion
            key={r.id}
            marcada={para === r.id}
            alElegir={() => alElegir(r.id)}
            deshabilitado={deshabilitado}
            titulo={[r.nombre, r.guardia ? `Guardia ${r.guardia}` : null]
              .filter(Boolean)
              .join(" · ")}
          >
            {residenteCorto(r)}
          </Opcion>
        ))}
        {hayMas ? (
          <button
            type="button"
            onClick={() => setTodos(true)}
            className="boton-resorte inline-flex h-9 items-center rounded-full px-3 text-subencabezado text-acento"
          >
            Otros residentes · {residentes.length - visibles.length}
          </button>
        ) : null}
      </div>
    </div>
  );
}

/**
 * «Para» de «Agregar pendiente» (z1, lista de ajustes): el renglón con el residente elegido a la
 * derecha; al tocarlo se abre en el sitio la lista (primero la guardia de ahora, marcada «de
 * guardia», y «Otros residentes · N»). Elegir cierra la lista. Sin residentes, no aparece.
 */
export function RenglonPara({
  residentes,
  para,
  alElegir,
  renglones,
  deshabilitado,
  textoNadie = "Nadie en especial",
}: {
  residentes: readonly ResidenteParaPedir[];
  para: string | null;
  alElegir: (id: string | null) => void;
  renglones: RenglonAbierto;
  deshabilitado?: boolean;
  textoNadie?: string;
}) {
  const [todos, setTodos] = useState(false);
  if (residentes.length === 0) return null;
  const { visibles, otros } = residentesDeLaLista(residentes, para, todos);
  const elegido = residentes.find((r) => r.id === para) ?? null;
  const NADIE = "";
  return (
    <div data-para-residente="">
      <RenglonElegir
        clave="para"
        etiqueta="Para"
        valor={elegido ? residenteCorto(elegido) : textoNadie}
        resaltado={Boolean(elegido)}
        renglones={renglones}
        deshabilitado={deshabilitado}
      >
        <ListaDeOpciones
          etiqueta="Asignar a un residente"
          elegida={para ?? NADIE}
          deshabilitado={deshabilitado}
          alElegir={(v) => {
            alElegir(v === NADIE ? null : v);
            renglones.cerrar();
          }}
          opciones={[
            { valor: NADIE, titulo: textoNadie },
            ...visibles.map((r) => ({
              valor: r.id,
              titulo: residenteCorto(r),
              marca: r.deGuardia ? "de guardia" : undefined,
              tituloNativo: [r.nombre, r.guardia ? `Guardia ${r.guardia}` : null]
                .filter(Boolean)
                .join(" · "),
            })),
          ]}
        >
          {otros > 0 ? (
            <AccionDeLista onClick={() => setTodos(true)} data-otros-residentes="">
              Otros residentes · {otros}
            </AccionDeLista>
          ) : null}
        </ListaDeOpciones>
      </RenglonElegir>
    </div>
  );
}

export function Opcion({
  marcada,
  alElegir,
  deshabilitado,
  titulo,
  children,
}: {
  marcada: boolean;
  alElegir: () => void;
  deshabilitado?: boolean;
  titulo?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={marcada}
      title={titulo}
      disabled={deshabilitado}
      onClick={alElegir}
      className={clases(
        "boton-resorte inline-flex h-9 items-center rounded-full px-3.5 text-subencabezado disabled:opacity-50",
        marcada ? "bg-acento-solido font-semibold text-sobre-acento" : "bg-superficie text-texto",
      )}
    >
      {children}
    </button>
  );
}

/** «Queda «Solicitado por Dra. Cámara»» para la descripción del diálogo. */
export function leyendaDeQuienPide(nombre: string | null): string {
  return nombre ? `queda «Solicitado por ${nombreCorto(nombre)}»` : "queda a tu nombre";
}
