"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { clases, EnlaceTransicion, Icono } from "@/componentes/ui";
import { textoSeRepite } from "@/lib/dominio/pendientes-recurrentes";
import {
  notaDelCierre,
  PREGUNTA_DE_PENDIENTE,
  antecedenteDe,
  destinoDePendiente,
  enEsperaDelHilo,
  rutaFichaPendiente,
  sePalomea,
} from "@/lib/dominio/censo";
import { accionDeRenglon } from "@/lib/dominio/pase/pase";
import {
  lugarDelPaciente,
  quienCorto,
  situacionDe,
  textoCierre,
  textoGuardia,
  textoPedido,
  textoQuienPidio,
  tiempoDelPedido,
  type PedidoDeHoy,
  type Situacion,
} from "@/lib/dominio/pendientes-de-hoy";
import { contextoPendiente, usePiso } from "../../_piso/contexto";
import { RenglonAntecedente } from "../../_piso/RenglonAntecedente";
import { LineaResultado } from "../../_piso/ResultadoDePendiente";
import { useVista } from "./contexto-vista";

/**
 * Un pendiente en la vista de piso (maqueta aprobada). El círculo lo completa con un toque cuando
 * se palomea (`sePalomea`, espejo de app.pendiente_se_cierra_haciendo, 0970) y quien mira completa
 * (el jefe y el médico de base asignan, como hoy). Lo que se cumple en su pantalla (embudos, el
 * cierre de Quirófano) dice «Abrir» y lleva ahí. Todo pasa por `piso.resolver` / `piso.asignar`,
 * así que las hojas del ciclo, el aviso con «Deshacer» y las reglas del servidor son las de
 * siempre.
 *
 * p9 (Ángel, 16 dic): el pendiente simple (lo que antes abría «¿Quedó hecho?»: ayuno, cruzar
 * paquetes, preparar para quirófano, lo escrito a mano) se completa con UN toque, con «Deshacer» en
 * el aviso. La evidencia no se pierde: el clip del renglón, en CUALQUIER pendiente abierto o hecho.
 * En el simple abierto abre «¿Quedó hecho?» (nota, cámara o galería, y «Hecho»); en lo demás,
 * «Agregar evidencia» (cámara o galería y, en lo hecho, la nota que se añade al cierre).
 */
export function RenglonPendiente({
  p,
  conPaciente = false,
  activo = false,
  alElegir,
}: {
  p: PedidoDeHoy;
  /** Por tipo: la cama y el nombre arriba del texto. */
  conPaciente?: boolean;
  /** Escritorio: el renglón elegido con el teclado. */
  activo?: boolean;
  alElegir?: (id: string) => void;
}) {
  const piso = usePiso();
  const v = useVista();
  const compacto = v.disposicion === "escritorio";
  const grande = v.disposicion === "ipad";
  const pregunta = PREGUNTA_DE_PENDIENTE[p.tipo];
  const contestando = !!pregunta && piso.antecedentes.estado(p.estanciaId, pregunta).abierta;
  const optimista = p.estado === "abierto" && piso.oculto(p.id) && !contestando;
  const [completando, setCompletando] = useState(false);
  const temporizador = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (temporizador.current) window.clearTimeout(temporizador.current);
    },
    [],
  );
  const s: Situacion = optimista || completando ? "hecho" : situacionDe(p);
  const vigente = v.delCenso.get(p.id) ?? null;
  const paciente = v.pacienteDe(p.estanciaId);
  const texto = textoPedido(p);
  const asigna = piso.rol === "jefe" || piso.rol === "medico_base";
  const abierto = s === "pendiente";
  const accion =
    abierto && vigente ? accionDeRenglon(vigente.x, piso.rol, vigente.p.estancia_id) : null;
  const contexto = vigente ? contextoPendiente(vigente.p, vigente.x) : null;
  // Su pantalla (embudo o cierre de Quirófano): «Abrir», para todos los roles.
  const destino = abierto && !paciente?.egresado ? destinoDePendiente(p, p.estanciaId) : null;
  // La valoración en espera no se palomea (hilo.ts): su botón dice «Ver» y abre qué falta.
  const palomeable =
    abierto &&
    !asigna &&
    !!vigente &&
    accion?.como === "resolver" &&
    sePalomea(vigente.x) &&
    !enEsperaDelHilo(vigente.x.hilo);
  // Un toque y ya (sin hoja de por medio): se ve palomeado antes de irse a «hechos». También el
  // pendiente simple («otro», p9); la vuelta de una serie que pide foto sigue con su hoja.
  const directo =
    palomeable && accion?.etiqueta === "Hecho" && !contexto?.exigeFoto && !contexto?.hilo;

  const completar = () => {
    if (!palomeable || !vigente || !contexto) return;
    if (!directo) {
      piso.resolver(vigente.x.id, texto, contexto, { yaLlego: true });
      return;
    }
    setCompletando(true);
    const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    temporizador.current = window.setTimeout(
      () => {
        setCompletando(false);
        piso.resolver(vigente.x.id, texto, contexto);
      },
      quieto ? 0 : 280,
    );
  };

  // El clip (p9): evidencia en cualquier pendiente abierto (que no se cumpla en otra pantalla) o
  // hecho. En el simple abierto, «¿Quedó hecho?» con nota y fotos; en lo demás, foto (cámara o
  // galería) y, en lo hecho, la nota que se añade.
  const conHoja = abierto && palomeable && !!vigente && !!contexto && vigente.x.tipo === "otro";
  const evidencia = !paciente?.egresado && ((abierto && !!vigente && !destino) || s === "hecho");
  const agregarEvidencia = () => {
    if (conHoja) {
      piso.resolver(vigente!.x.id, texto, contexto!, { conEvidencia: true });
      return;
    }
    piso.evidencia({
      pendienteId: p.id,
      estanciaId: p.estanciaId,
      tipo: p.tipo,
      texto,
      paciente: paciente?.nombre,
      conNota: s === "hecho" && piso.completa,
    });
  };

  const ficha = rutaFichaPendiente({ estancia_id: p.estanciaId, pendiente_id: p.id });
  // El botón de texto: lo que no es la palomita simple (Imprimir, Capturar, Contestar, Corregir…).
  const boton =
    !abierto || destino || !accion || accion.como === "asignar" || accion.etiqueta === "Hecho"
      ? null
      : accion.como === "diagnostico"
        ? { etiqueta: accion.etiqueta, href: ficha }
        : accion.como === "embudo" && accion.ruta
          ? { etiqueta: accion.etiqueta, href: accion.ruta }
          : {
              etiqueta: accion.etiqueta,
              alTocar: () => piso.resolver(vigente!.x.id, texto, contexto!, { yaLlego: true }),
            };

  const guardia = textoGuardia(p.guardia, v.fecha);
  const tiempo = abierto ? tiempoDelPedido(p, v.zona, v.generadoEn) : null;
  const cierre = optimista || completando ? "Hecho · ahora" : textoCierre(p, v.zona, v.fecha);
  const nota = notaDelCierre(p.nota, p.resultado);
  const cancelado = s === "no_aplica" || s === "anulado";
  const tuyo = !!v.yo && p.asignadoA?.id === v.yo;

  const claseIcono = clases(
    "boton-resorte inline-flex shrink-0 items-center justify-center rounded-full text-acento",
    compacto
      ? "size-8 rounded-lg opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 group-data-activo:opacity-100 hover:bg-relleno pointer-coarse:opacity-100"
      : grande
        ? "size-12"
        : "size-11",
  );

  const quienEs =
    conPaciente && paciente ? (
      <p className="truncate text-pie text-texto-secundario">
        <b className="mr-1 font-[family-name:var(--font-redondeada)] font-bold text-acento tabular-nums">
          {lugarDelPaciente(paciente)}
        </b>
        {paciente.nombre}
      </p>
    ) : null;
  const marcaPrioritario =
    p.prioritario && abierto ? (
      <span
        className="mr-1.5 inline-block rounded-[5px] bg-rojo-suave px-1.5 align-[1px] text-leyenda font-semibold text-rojo-texto"
        data-prioritario=""
      >
        Prioritario
      </span>
    ) : null;
  const pidio = abierto ? (
    <p className="text-pie text-texto-secundario tabular-nums">
      {textoQuienPidio(p, v.zona)}
      {p.delJefe ? " · del jefe" : ""}
      {guardia ? ` · ${guardia}` : ""}
      {tuyo ? (
        <span className="font-semibold text-acento"> · Tuyo</span>
      ) : p.asignadoA ? (
        ` · Asignado a ${quienCorto(p.asignadoA)}`
      ) : null}
      {p.serie ? ` · ${textoSeRepite(p.serie.frecuencia)}` : ""}
    </p>
  ) : null;

  // Escritorio: tocar el renglón (no sus botones) lo elige para el teclado.
  const alTocarRenglon =
    compacto && alElegir
      ? (e: MouseEvent<HTMLLIElement>) => {
          if (!(e.target as HTMLElement).closest("a,button")) alElegir(p.id);
        }
      : undefined;
  const clip = evidencia ? (
    <button
      type="button"
      data-foto=""
      data-evidencia={conHoja ? "hoja" : s === "hecho" ? "hecho" : "abierto"}
      aria-label={`Agregar evidencia: ${texto}`}
      title="Agregar evidencia"
      onClick={agregarEvidencia}
      className={claseIcono}
    >
      <Icono nombre="clip" tamano={compacto ? 18 : 22} grosor={1.8} />
    </button>
  ) : null;
  const asignarlo =
    abierto && asigna && vigente && contexto ? (
      <button
        type="button"
        data-asignar=""
        data-accion-hoy={destino || pregunta ? undefined : "asignar"}
        aria-label={`Asignar: ${texto}`}
        onClick={() => piso.asignar(vigente.x.id, texto, contexto)}
        className={clases(claseIcono, "text-texto-secundario")}
      >
        <Icono nombre="persona-mas" tamano={compacto ? 18 : 21} grosor={1.8} />
      </button>
    ) : null;

  // Alergias, crónicas y anticoagulante se contestan aquí mismo (26-dic), también el jefe y el de base.
  const delCenso = pregunta && abierto && !paciente?.egresado ? v.censoDe(p.estanciaId) : undefined;
  if (pregunta && delCenso) {
    const { anotado } = antecedenteDe(delCenso, pregunta);
    return (
      <li
        data-pedido-hoy={p.pedidoId}
        data-vigente={p.id}
        data-situacion={s}
        data-activo={activo ? "" : undefined}
        tabIndex={compacto ? -1 : undefined}
        onClick={alTocarRenglon}
        className={clases(
          "group relative flex gap-1 outline-none",
          compacto
            ? "rounded-lg py-1.5 pr-1 pl-0.5 hover:bg-superficie-hundida data-activo:bg-acento-suave data-activo:shadow-[inset_0_0_0_1.5px_var(--color-acento)]"
            : "py-2 pr-3 pl-0.5",
        )}
      >
        <RenglonAntecedente
          estanciaId={p.estanciaId}
          pregunta={pregunta}
          paciente={paciente?.nombre ?? delCenso.paciente.nombre}
          pendienteId={p.id}
          anotado={anotado}
          otra={delCenso.comorbilidad_otra}
          compacto={compacto}
          titulo={
            <>
              {quienEs}
              {marcaPrioritario}
              {texto}
            </>
          }
          detalle={pidio}
          inicio={
            <Marca
              s={s}
              destino={false}
              palomeable={false}
              compacto={compacto}
              grande={grande}
              texto={texto}
              alTocar={() => {}}
            />
          }
          extremo={
            clip || asignarlo ? (
              <span className="flex shrink-0 items-center">
                {clip}
                {asignarlo}
              </span>
            ) : null
          }
        />
      </li>
    );
  }

  return (
    <li
      data-pedido-hoy={p.pedidoId}
      data-vigente={p.id}
      data-situacion={s}
      data-activo={activo ? "" : undefined}
      tabIndex={compacto ? -1 : undefined}
      onClick={alTocarRenglon}
      className={clases(
        "group relative flex gap-1 outline-none",
        compacto
          ? "items-center rounded-lg py-px pr-1 pl-0.5 hover:bg-superficie-hundida data-activo:bg-acento-suave data-activo:shadow-[inset_0_0_0_1.5px_var(--color-acento)]"
          : "items-start py-0.5 pr-2 pl-0.5",
      )}
    >
      <Marca
        s={s}
        destino={!!destino}
        palomeable={palomeable}
        compacto={compacto}
        grande={grande}
        texto={texto}
        alTocar={completar}
      />
      <div className={clases("min-w-0 flex-1", compacto ? "py-1.5" : "py-2.5")}>
        {quienEs}
        <p
          className={clases(
            "text-pretty",
            compacto ? "text-subencabezado" : "text-cuerpo",
            cancelado ? "text-texto-secundario line-through" : "text-texto",
            s === "hecho" && "text-texto-secundario",
          )}
        >
          {marcaPrioritario}
          {texto}
        </p>
        {pidio}
        {tiempo ? (
          <p
            className={clases(
              "text-pie tabular-nums",
              tiempo.paso === "recabar" ? "text-naranja-texto" : "text-texto-secundario",
            )}
            data-tiempo-hoy={tiempo.paso}
          >
            {tiempo.texto}
          </p>
        ) : null}
        {cierre ? (
          <p
            className={clases(
              "text-pie tabular-nums",
              s === "hecho" ? "font-semibold text-verde-texto" : "text-texto-secundario",
            )}
            data-cierre-hoy=""
          >
            {cierre}
            {nota && !optimista ? (
              <span className="font-normal text-texto-secundario"> · {nota}</span>
            ) : null}
          </p>
        ) : null}
        {s === "hecho" && !optimista && !completando ? (
          <LineaResultado
            tipo={p.tipo}
            decision={p.decision}
            nota={nota}
            resultado={p.resultado}
            notaYaVisible
          />
        ) : null}
      </div>
      <div
        className={clases(
          "flex shrink-0 items-center",
          compacto ? "flex-row-reverse gap-0.5" : "gap-0.5 pt-0.5",
        )}
      >
        {destino ? (
          <EnlaceTransicion
            href={destino.href}
            transicion="presentar"
            data-accion-hoy="embudo"
            className={clases(
              "boton-resorte inline-flex shrink-0 items-center rounded-full bg-acento-solido font-semibold text-sobre-acento",
              compacto ? "h-7 px-3 text-pie" : "min-h-toque px-4 text-subencabezado",
            )}
          >
            {destino.etiqueta}
          </EnlaceTransicion>
        ) : boton ? (
          "href" in boton ? (
            <EnlaceTransicion
              href={boton.href!}
              transicion="avanzar"
              data-accion-hoy="ficha"
              className={clases(
                "boton-resorte inline-flex shrink-0 items-center rounded-full bg-acento-suave font-semibold text-acento",
                compacto ? "h-7 px-3 text-pie" : "min-h-toque px-4 text-subencabezado",
              )}
            >
              {boton.etiqueta}
            </EnlaceTransicion>
          ) : (
            <button
              type="button"
              data-accion-hoy="resolver"
              aria-label={`${boton.etiqueta}: ${texto}`}
              onClick={boton.alTocar}
              className={clases(
                "boton-resorte inline-flex shrink-0 items-center rounded-full bg-acento-suave font-semibold text-acento",
                compacto ? "h-7 px-3 text-pie" : "min-h-toque px-4 text-subencabezado",
              )}
            >
              {boton.etiqueta}
            </button>
          )
        ) : null}
        {clip}
        {asignarlo}
      </div>
    </li>
  );
}

function Marca({
  s,
  destino,
  palomeable,
  compacto,
  grande,
  texto,
  alTocar,
}: {
  s: Situacion;
  destino: boolean;
  palomeable: boolean;
  compacto: boolean;
  grande: boolean;
  texto: string;
  alTocar: () => void;
}) {
  const caja = clases(
    "inline-flex shrink-0 items-center justify-center",
    compacto ? "size-9" : grande ? "size-14" : "size-11",
  );
  const anillo = clases(
    "inline-flex items-center justify-center rounded-full transition-[background-color,border-color,transform] duration-(--duracion-rapida) ease-resorte",
    compacto ? "size-5" : grande ? "size-[30px]" : "size-[26px]",
  );
  if (s === "hecho")
    return (
      <span aria-hidden="true" className={caja}>
        <span className={clases(anillo, "bg-verde text-white")}>
          <Icono nombre="cheque" tamano={compacto ? 12 : 15} grosor={3.2} />
        </span>
      </span>
    );
  if (s === "no_aplica" || s === "anulado")
    return (
      <span aria-hidden="true" className={caja}>
        <span className={clases(anillo, "bg-relleno text-texto-secundario")}>
          <Icono nombre="menos" tamano={compacto ? 12 : 14} grosor={3} />
        </span>
      </span>
    );
  if (destino)
    return (
      <span aria-hidden="true" className={clases(caja, "text-acento")}>
        <Icono nombre="flecha-derecha" tamano={compacto ? 18 : 22} grosor={2.2} />
      </span>
    );
  if (!palomeable)
    return (
      <span aria-hidden="true" className={caja}>
        <span className={clases(anillo, "border-[1.75px] border-dashed border-borde-control")} />
      </span>
    );
  return (
    <button
      type="button"
      data-completar=""
      aria-label={`Marcar hecho: ${texto}`}
      onClick={alTocar}
      className={clases(caja, "group/circ rounded-full")}
    >
      <span
        className={clases(
          anillo,
          "border-2 border-borde-control text-transparent group-hover/circ:border-verde group-active/circ:scale-90 group-active/circ:bg-verde-suave",
        )}
      >
        <Icono nombre="cheque" tamano={compacto ? 12 : 15} grosor={3.2} />
      </span>
    </button>
  );
}
