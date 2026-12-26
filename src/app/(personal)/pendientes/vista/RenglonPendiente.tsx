"use client";

import { useEffect, useId, useRef, useState, type MouseEvent } from "react";
import { clases, EnlaceTransicion, Icono, type NombreIcono } from "@/componentes/ui";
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
import { PanelDePendiente, type PasoDePendiente } from "./PanelDePendiente";

/** El ícono del círculo cuando lo que sigue no es palomear. Lo demás lleva la flecha. */
const ICONO_DEL_PASO: Record<string, NombreIcono> = {
  Imprimir: "imprimir",
  Capturar: "matraz",
  Recabar: "cheque",
  "Ya llegó": "cheque",
  Contestar: "pregunta",
};

/**
 * Un pendiente en la vista de piso (maqueta aprobada por Ángel, 26 dic: «Opción A con círculo»), igual
 * para el jefe, el médico de base y el residente:
 *  - El círculo hace lo que sigue, en un toque: completa (si pide foto, abre la cámara y al guardarla
 *    queda hecho), imprime la solicitud, captura el resultado o lleva a su pantalla.
 *  - Tocar la tarjeta la abre ahí mismo (`PanelDePendiente`): sus fotos y Completar · Foto · Asignar.
 *
 * Todo pasa por `piso.resolver` / `piso.asignar`: las hojas del ciclo, el aviso con «Deshacer» y las
 * reglas del servidor son las de siempre. Qué se palomea: `sePalomea`, espejo de
 * app.pendiente_se_cierra_haciendo (0970). La galería y la nota (p9) siguen, discretas, bajo los botones.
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
  const idPanel = useId();
  const idBoton = useId();
  const v = useVista();
  const compacto = v.disposicion === "escritorio";
  const grande = v.disposicion === "ipad";
  const pregunta = PREGUNTA_DE_PENDIENTE[p.tipo];
  const contestando = !!pregunta && piso.antecedentes.estado(p.estanciaId, pregunta).abierta;
  const optimista = p.estado === "abierto" && piso.oculto(p.id) && !contestando;
  const [completando, setCompletando] = useState(false);
  // El toque ya dado que espera su palomita: si el renglón se va antes (otra persona lo cerró, cambió el
  // filtro), se manda en ese momento; nunca se pierde.
  const porMandar = useRef<{ reloj: number; mandar: () => void } | null>(null);
  useEffect(
    () => () => {
      if (!porMandar.current) return;
      window.clearTimeout(porMandar.current.reloj);
      porMandar.current.mandar();
    },
    [],
  );
  const s: Situacion = optimista || completando ? "hecho" : situacionDe(p);
  const vigente = v.delCenso.get(p.id) ?? null;
  const paciente = v.pacienteDe(p.estanciaId);
  const texto = textoPedido(p);
  const asigna = piso.rol === "jefe" || piso.rol === "medico_base";
  const abierto = s === "pendiente";
  const accion = abierto && vigente ? accionDeRenglon(vigente.x, vigente.p.estancia_id) : null;
  const contexto = vigente ? contextoPendiente(vigente.p, vigente.x) : null;
  // Su pantalla (embudo o cierre de Quirófano): «Abrir», para todos los roles.
  const destino = abierto && !paciente?.egresado ? destinoDePendiente(p, p.estanciaId) : null;
  // La valoración en espera no se palomea (hilo.ts): su paso dice «Ver» y abre qué falta.
  const palomeable =
    abierto &&
    !!vigente &&
    accion?.como === "resolver" &&
    sePalomea(vigente.x) &&
    !enEsperaDelHilo(vigente.x.hilo);
  const simple = palomeable && accion?.etiqueta === "Hecho";
  const fotos = p.fotos ?? 0;
  // Un toque y ya: se ve palomeado antes de irse a «hechos». Si pide foto y no la tiene, la cámara.
  const directo = simple && !contexto?.hilo && (!contexto?.exigeFoto || fotos > 0);

  /** Se cierra al actuar; si el foco estaba adentro, se queda en su renglón y no se pierde. */
  const cerrarTarjeta = () => {
    const panel = document.getElementById(idPanel);
    if (panel?.contains(document.activeElement))
      document.getElementById(idBoton)?.focus({ preventScroll: true });
    v.abrir(null);
  };
  const resolver = (o: Parameters<typeof piso.resolver>[3] = {}) => {
    cerrarTarjeta();
    piso.resolver(vigente!.x.id, texto, contexto!, { comoResidente: true, ...o });
  };
  const completar = () => {
    if (!directo) return resolver({ conCamara: { yaTiene: false } });
    cerrarTarjeta();
    setCompletando(true);
    const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mandar = () => {
      porMandar.current = null;
      setCompletando(false);
      piso.resolver(vigente!.x.id, texto, contexto!, {
        comoResidente: true,
        conCamara: { yaTiene: true },
      });
    };
    porMandar.current = { mandar, reloj: window.setTimeout(mandar, quieto ? 0 : 280) };
  };
  const deFoto = {
    pendienteId: p.id,
    estanciaId: p.estanciaId,
    tipo: p.tipo,
    texto,
    paciente: paciente?.nombre,
  };
  // Evidencia (p9): en cualquier pendiente abierto que no se cumpla en otra pantalla, y en lo hecho. En
  // el simple abierto, «¿Quedó hecho?» con nota, cámara o galería; en lo demás, cámara o galería y, en
  // lo hecho, la nota que se añade al cierre.
  const conHoja = simple && (vigente!.x.tipo === "otro" || !!contexto?.exigeFoto);
  const conFoto = !paciente?.egresado && ((abierto && !!vigente && !destino) || s === "hecho");
  const agregarEvidencia = () => {
    if (conHoja) resolver({ conEvidencia: true });
    else piso.evidencia({ ...deFoto, conNota: s === "hecho" && piso.completa });
  };

  // Lo que sigue: lo hace el círculo y lo repite, con su nombre, el primer botón de la tarjeta.
  const ficha = rutaFichaPendiente({ estancia_id: p.estanciaId, pendiente_id: p.id });
  const paso: PasoDePendiente | null = destino
    ? {
        verbo: destino.etiqueta,
        icono: "flecha-derecha",
        href: destino.href,
        transicion: "presentar",
        marca: "embudo",
      }
    : !accion || !contexto
      ? null
      : simple
        ? { verbo: "Completar", marca: "completar", alTocar: completar }
        : {
            verbo: accion.etiqueta,
            icono: ICONO_DEL_PASO[accion.etiqueta] ?? "flecha-derecha",
            ...(accion.como === "diagnostico"
              ? { href: ficha, transicion: "avanzar", marca: "ficha" }
              : { marca: "resolver", alTocar: () => resolver({ yaLlego: true }) }),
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
  const alAsignar =
    abierto && asigna && vigente && contexto
      ? () => piso.asignar(vigente.x.id, texto, contexto, { alElegir: true })
      : undefined;

  // Alergias, crónicas y anticoagulante se contestan aquí mismo (26-dic), también el jefe y el de base.
  const delCenso = pregunta && abierto && !paciente?.egresado ? v.censoDe(p.estanciaId) : undefined;
  if (pregunta && delCenso) {
    const { anotado } = antecedenteDe(delCenso, pregunta);
    const clip = conFoto ? (
      <button
        type="button"
        data-foto=""
        data-evidencia="abierto"
        aria-label={`Agregar evidencia: ${texto}`}
        title="Agregar evidencia"
        onClick={agregarEvidencia}
        className={claseIcono}
      >
        <Icono nombre="clip" tamano={compacto ? 18 : 22} grosor={1.8} />
      </button>
    ) : null;
    const asignarlo = alAsignar ? (
      <button
        type="button"
        data-asignar=""
        aria-label={`Asignar: ${texto}`}
        onClick={alAsignar}
        className={clases(claseIcono, "text-texto-secundario")}
      >
        <Icono nombre="persona-mas" tamano={compacto ? 18 : 21} grosor={1.8} />
      </button>
    ) : null;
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
          inicio={<Marca s={s} paso={null} compacto={compacto} grande={grande} texto={texto} />}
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

  const puedeAbrirse = !!paso || conFoto || !!alAsignar || fotos > 0;
  const desplegada = puedeAbrirse && v.abierta === p.id;
  return (
    <li
      data-pedido-hoy={p.pedidoId}
      data-vigente={p.id}
      data-situacion={s}
      data-activo={activo ? "" : undefined}
      tabIndex={compacto ? -1 : undefined}
      onClick={alTocarRenglon}
      className={clases(
        "group relative flex items-start gap-1 outline-none",
        compacto
          ? "rounded-lg py-px pr-1 pl-0.5 hover:bg-superficie-hundida data-activo:bg-acento-suave data-activo:shadow-[inset_0_0_0_1.5px_var(--color-acento)]"
          : "py-0.5 pr-3 pl-0.5",
      )}
    >
      <Marca s={s} paso={paso} compacto={compacto} grande={grande} texto={texto} />
      <div className="min-w-0 flex-1">
        <div className={clases("relative flex gap-2", compacto ? "py-1.5" : "py-2.5")}>
          <div className="min-w-0 flex-1">
            {quienEs}
            <div
              className={clases(
                "text-pretty wrap-anywhere",
                compacto ? "text-subencabezado" : "text-cuerpo",
                cancelado ? "text-texto-secundario line-through" : "text-texto",
                s === "hecho" && "text-texto-secundario",
              )}
            >
              {marcaPrioritario}
              {puedeAbrirse ? (
                // El toque vale en toda la tarjeta, menos el círculo.
                <button
                  type="button"
                  id={idBoton}
                  data-abrir-pendiente=""
                  aria-expanded={desplegada}
                  aria-controls={desplegada ? idPanel : undefined}
                  onClick={() => {
                    alElegir?.(p.id);
                    v.abrir(desplegada ? null : p.id);
                  }}
                  className="rounded-md text-left after:absolute after:inset-0 after:rounded-lg after:content-['']"
                >
                  {texto}
                </button>
              ) : (
                texto
              )}
            </div>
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
            {simple && contexto?.exigeFoto && !fotos ? (
              <p className="text-pie text-naranja-texto" data-pide-foto="">
                Pide foto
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
          {fotos ? (
            <span
              data-cuantas-fotos={fotos}
              className="flex shrink-0 items-center gap-1 self-start pt-0.5 text-pie font-semibold text-texto-secundario tabular-nums"
            >
              <Icono nombre="camara" tamano={17} grosor={2} />
              <span aria-hidden="true">{fotos}</span>
              <span className="sr-only">{fotos === 1 ? "1 foto" : `${fotos} fotos`}</span>
            </span>
          ) : null}
        </div>
        {desplegada ? (
          <PanelDePendiente
            id={idPanel}
            pendienteId={p.id}
            texto={texto}
            fotos={fotos}
            paso={paso}
            alFoto={conFoto ? () => piso.abrirCamaraDe(deFoto) : undefined}
            alAsignar={alAsignar}
            mas={
              conFoto
                ? {
                    etiqueta: conHoja
                      ? "Con nota o de la galería"
                      : s === "hecho"
                        ? "Nota o foto de la galería"
                        : "Foto de la galería",
                    marca: conHoja ? "hoja" : s === "hecho" ? "hecho" : "abierto",
                    alTocar: agregarEvidencia,
                  }
                : undefined
            }
          />
        ) : null}
      </div>
    </li>
  );
}

function Marca({
  s,
  paso,
  compacto,
  grande,
  texto,
}: {
  s: Situacion;
  /** Lo que hace el círculo al tocarlo; sin él, solo se ve. */
  paso: PasoDePendiente | null;
  compacto: boolean;
  grande: boolean;
  texto: string;
}) {
  const caja = clases(
    "inline-flex shrink-0 items-center justify-center",
    compacto ? "size-9 pointer-coarse:size-11" : grande ? "size-14" : "size-12",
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
  if (!paso)
    return (
      <span aria-hidden="true" className={caja}>
        <span className={clases(anillo, "border-[1.75px] border-dashed border-borde-control")} />
      </span>
    );
  const comunes = {
    "data-circulo": "",
    "aria-label": `${paso.verbo}: ${texto}`,
    className: clases(caja, "group/circ rounded-full"),
    ...(paso.marca === "completar" ? { "data-completar": "" } : { "data-accion-hoy": paso.marca }),
  };
  const dentro = (
    <span
      className={clases(
        anillo,
        "group-active/circ:scale-90",
        paso.icono
          ? "bg-acento-suave text-acento"
          : "border-2 border-borde-control text-transparent group-hover/circ:border-verde group-active/circ:bg-verde-suave",
      )}
    >
      <Icono
        nombre={paso.icono ?? "cheque"}
        tamano={compacto ? 12 : 15}
        grosor={paso.icono ? 2.4 : 3.2}
      />
    </span>
  );
  return paso.href ? (
    <EnlaceTransicion {...comunes} href={paso.href} transicion={paso.transicion}>
      {dentro}
    </EnlaceTransicion>
  ) : (
    <button type="button" {...comunes} onClick={paso.alTocar}>
      {dentro}
    </button>
  );
}
