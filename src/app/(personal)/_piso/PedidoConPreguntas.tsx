"use client";

import { useEffect, useState } from "react";
import { Icono, IconoRecuadro } from "@/componentes/ui";
import {
  AMBITO_INICIAL,
  ESTUDIOS_DEL_PENDIENTE,
  ESTUDIOS_PRIMEROS,
  botonEstudio,
  estudiosOrdenados,
  sugerirEstudios,
  textoSoloEstudios,
  type FijoBateria,
  AMBITOS,
  CATEGORIA_INICIAL,
  CATEGORIAS_ESCRITAS,
  MAX_PAQUETES,
  MAX_SERVICIO,
  PAQUETES_RAPIDOS,
  SERVICIOS_DE_FABRICA,
  TIPOS_SANGRE,
  servicioEnTexto,
  tiposDeLaLista,
  type AmbitoInterconsulta,
  type CategoriaEscrita,
  type Interconsulta,
  type PedidoPendiente,
  type SerieParaTipos,
  type TipoPendiente,
  type TipoSangreDonacion,
} from "@/lib/dominio/censo";
import { leerServiciosAccion } from "./acciones";
import {
  GrupoAjustes,
  ListaDeOpciones,
  RenglonCampo,
  RenglonElegir,
  RenglonInterruptor,
  RenglonSegmentos,
  type OpcionAjuste,
  type RenglonAbierto,
} from "./AjustesDelPendiente";
import { iconoDePendiente } from "./formato";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { soloLeer } from "@/lib/navegacion/fila";

/**
 * El «Tipo» del pendiente y lo que pregunta cada tipo (n1, un solo camino: Ángel 6-dic;
 * docs/especificacion/agregar-pendiente.md). Sirve igual en «Agregar pendiente» (ficha, pase, censo
 * del jefe, médico de base, residente) y en «Agregar pendiente prioritario».
 *  - «Tipo»: la lista completa con el icono de cada tipo; «Pendiente simple» elegido al abrir. Quien
 *    la usa la abre sola al escribir la primera letra; elegir la cierra y el renglón muestra el valor.
 *  - Valoración o interconsulta: «¿Dentro o fuera?» (dentro por omisión: 4-30-200; fuera: 4-30-8) y
 *    «Servicio» (los del catálogo y «Otro» con texto), como renglones del mismo grupo.
 *  - Donadores: «Tipo de sangre» (solo si el expediente no lo trae) y «Paquetes globulares»
 *    (1·2·3·4 o «Más», hasta 10), también en el grupo.
 *  - Laboratorio (t1, 0962; Ángel, 11 dic): los estudios con botón para marcar varios a la vez
 *    (primero Hb, TP, plaquetas, glucosa, creatinina, TSH; después INR, TTPa, PCR, procalcitonina).
 *    Lo escrito es el estudio raro; si nombra uno que ya tiene botón, se sugiere marcarlo.
 */

/** Servicios para «¿A qué servicio?»: los de fábrica de inmediato y los del catálogo al llegar. */
export function useServicios(abierto: boolean): readonly string[] {
  const [lista, setLista] = useState<readonly string[]>(SERVICIOS_DE_FABRICA);
  useEffect(() => {
    if (!abierto) return;
    let vigente = true;
    void soloLeer(leerServiciosAccion)
      .catch(fallaDeAccionCallada)
      .then((r) => {
        if (vigente && r && r.ok && r.valor.length) setLista(r.valor);
      });
    return () => {
      vigente = false;
    };
  }, [abierto]);
  return lista;
}

// ── Interconsulta ─────────────────────────────────────────────────────────────
export interface EstadoInterconsulta {
  ambito: AmbitoInterconsulta;
  servicio: string | null;
  /** «Otro»: el servicio se escribe. */
  otro: boolean;
  otroTexto: string;
}
export const INTERCONSULTA_VACIA: EstadoInterconsulta = {
  ambito: AMBITO_INICIAL,
  servicio: null,
  otro: false,
  otroTexto: "",
};

/** La interconsulta elegida, o null si falta el servicio. */
export function interconsultaElegida(e: EstadoInterconsulta): Interconsulta | null {
  const servicio = (e.otro ? e.otroTexto : (e.servicio ?? "")).trim().replace(/\s+/g, " ");
  return servicio ? { servicio: servicio.slice(0, MAX_SERVICIO), ambito: e.ambito } : null;
}

// ── Donadores ─────────────────────────────────────────────────────────────────
export interface EstadoDonacion {
  /** 1 a 4 de un toque; null: sin elegir (o «Más»). */
  paquetes: number | null;
  /** «Más»: los paquetes se escriben (5 a 10). */
  otro: boolean;
  otroTexto: string;
  tipoSangre: TipoSangreDonacion | null;
}
export const DONACION_VACIA: EstadoDonacion = {
  paquetes: null,
  otro: false,
  otroTexto: "",
  tipoSangre: null,
};

/** Los paquetes elegidos (1 a 10), o null si falta. */
export function paquetesElegidos(e: EstadoDonacion): number | null {
  if (!e.otro) return e.paquetes;
  const n = Number(e.otroTexto.trim());
  return e.otroTexto.trim() && Number.isInteger(n) && n >= 1 && n <= MAX_PAQUETES ? n : null;
}

// ── El pendiente con su tipo ──────────────────────────────────────────────────
export interface EstadoEscrito {
  categoria: CategoriaEscrita;
  /** Se eligió a mano (si no, «Tipo» se vuelve a abrir solo cuando reaparece). */
  elegida: boolean;
  interconsulta: EstadoInterconsulta;
  donacion: EstadoDonacion;
  /** «Laboratorio»: los estudios marcados (0962). */
  estudios: FijoBateria[];
  /** «Con foto»: no queda hecho sin ella (Ángel, 25 dic). Apagado de inicio. */
  conFoto: boolean;
}
export const ESCRITO_INICIAL: EstadoEscrito = {
  categoria: CATEGORIA_INICIAL,
  elegida: false,
  interconsulta: INTERCONSULTA_VACIA,
  donacion: DONACION_VACIA,
  estudios: [],
  conFoto: false,
};

/** ¿Ya hay algo que mostrar en «Tipo»? (Con estudios marcados, el texto puede quedar vacío.) */
export function hayPedidoEscrito(texto: string, e: EstadoEscrito): boolean {
  return Boolean(texto.trim()) || (e.categoria === "laboratorio" && e.elegida);
}

/**
 * El pedido del texto con su tipo; null si falta algo (texto, servicio o paquetes). El tipo de
 * sangre solo se manda si el expediente no lo trae (`conTipoSangre`).
 */
export function pedidoEscrito(
  texto: string,
  e: EstadoEscrito,
  conTipoSangre = true,
): PedidoPendiente | null {
  const que = pedidoDelTipo(texto, e, conTipoSangre);
  return que && e.conFoto ? { ...que, conFoto: true } : que;
}

function pedidoDelTipo(
  texto: string,
  e: EstadoEscrito,
  conTipoSangre: boolean,
): PedidoPendiente | null {
  // «Laboratorio» con estudios marcados: el texto (el raro) es opcional.
  if (e.categoria === "laboratorio" && e.estudios.length)
    return { texto, categoria: "laboratorio", estudios: estudiosOrdenados(e.estudios) };
  if (!texto.trim()) return null;
  if (e.categoria === "interconsulta") {
    const i = interconsultaElegida(e.interconsulta);
    return i ? { texto, categoria: "interconsulta", interconsulta: i } : null;
  }
  if (e.categoria === "donadores") {
    const n = paquetesElegidos(e.donacion);
    if (!n) return null;
    return {
      texto,
      categoria: "donadores",
      donacion: { paquetes: n, tipoSangre: conTipoSangre ? e.donacion.tipoSangre : null },
    };
  }
  return { texto, categoria: e.categoria };
}

/** Lo que falta para poder agregarlo, en una línea; null si nada. */
export function faltaEnEscrito(e: EstadoEscrito): string | null {
  if (e.categoria === "interconsulta" && !interconsultaElegida(e.interconsulta))
    return "Elige a qué servicio.";
  if (e.categoria === "donadores" && !paquetesElegidos(e.donacion))
    return e.donacion.otro
      ? `Escribe cuántos paquetes (hasta ${MAX_PAQUETES}).`
      : "Elige cuántos paquetes.";
  return null;
}

/**
 * «Con foto» en el grupo de opciones de «Agregar pendiente» (también el prioritario). Con «Se repite»
 * encendido la pregunta es la suya, «Foto en cada vuelta».
 */
export function RenglonConFoto({
  valor,
  alCambiar,
  deshabilitado,
}: {
  valor: EstadoEscrito;
  alCambiar: (v: EstadoEscrito) => void;
  deshabilitado?: boolean;
}) {
  return (
    <RenglonInterruptor
      etiqueta="Con foto"
      descripcion={valor.conFoto ? "No queda hecho sin su foto" : undefined}
      checked={valor.conFoto}
      disabled={deshabilitado}
      onChange={(e) => alCambiar({ ...valor, conFoto: e.currentTarget.checked })}
      data-con-foto=""
    />
  );
}

function Mosaico({ tipo }: { tipo: TipoPendiente }) {
  const g = iconoDePendiente(tipo);
  return (
    <IconoRecuadro
      icono={g.icono}
      color={g.color}
      className="size-[26px]! rounded-[7px]! [&_svg]:size-[15px]"
    />
  );
}

const SIN_TIPO_SANGRE = "no_se";
const MAS_PAQUETES = "mas";

/**
 * «Tipo» del pendiente y, debajo en el mismo grupo, lo que pregunta el elegido. El renglón «Tipo»
 * lo abre quien lo usa (al escribir la primera letra); los tipos que no se pueden pedir ahora se
 * ven apagados con su porqué.
 */
export function TipoDelPendiente({
  texto,
  valor,
  alCambiar,
  sinElegir = false,
  servicios,
  renglones,
  serie,
  paciente,
  tipoSangreExpediente,
  deshabilitado,
  alUsarSugerencia,
}: {
  texto: string;
  valor: EstadoEscrito;
  alCambiar: (v: EstadoEscrito) => void;
  /** Todavía no se elige y hace falta: «Elige el tipo», sin ninguno marcado. */
  sinElegir?: boolean;
  servicios: readonly string[];
  renglones: RenglonAbierto;
  serie: SerieParaTipos;
  /** El paciente (0640): sin operar, la Hb posquirúrgica se ve apagada con «No está operado». */
  paciente?: { operado?: boolean } | null;
  /** El del expediente: si lo hay, no se pregunta. */
  tipoSangreExpediente?: string | null;
  deshabilitado?: boolean;
  /**
   * Se marcó lo sugerido y lo escrito era solo eso («nueva hemoglobina»): quien tiene el texto lo
   * vacía para que no quede como estudio raro.
   */
  alUsarSugerencia?: () => void;
}) {
  const lista = tiposDeLaLista(serie, paciente);
  const elegida = CATEGORIAS_ESCRITAS.find((c) => c.valor === valor.categoria)!;
  const noVa = lista.find((t) => t.valor === valor.categoria)?.noVa ?? null;
  const opciones: OpcionAjuste[] = lista.map((t) => ({
    valor: t.valor,
    titulo: t.titulo,
    icono: <Mosaico tipo={t.tipo} />,
    // La elegida se puede ver aunque ya no vaya (p. ej. al encender «Se repite»); las demás no.
    apagada: t.noVa !== null && t.valor !== valor.categoria,
    marca: t.noVa ?? undefined,
    datos: { "data-categoria": t.valor },
  }));

  function elegir(v: string) {
    const nueva: EstadoEscrito = { ...valor, categoria: v as CategoriaEscrita, elegida: true };
    // El servicio que ya viene en el texto («… a Hematología») queda elegido; si no, «Servicio» se
    // abre para elegirlo de un toque.
    if (v === "interconsulta" && !nueva.interconsulta.servicio && !nueva.interconsulta.otro) {
      const s = servicioEnTexto(texto, servicios);
      if (s) nueva.interconsulta = { ...nueva.interconsulta, servicio: s };
    }
    alCambiar(nueva);
    if (v === "interconsulta" && !interconsultaElegida(nueva.interconsulta))
      renglones.abrir("servicio");
    else renglones.cerrar();
  }

  const inter = valor.interconsulta;
  const cambiarInter = (i: EstadoInterconsulta) => alCambiar({ ...valor, interconsulta: i });
  const don = valor.donacion;
  const cambiarDon = (d: EstadoDonacion) => alCambiar({ ...valor, donacion: d });
  const servicioElegido = inter.otro ? inter.otroTexto.trim() || "Otro" : inter.servicio;

  return (
    <div className="flex flex-col gap-2" data-tipo-pendiente="">
      <GrupoAjustes>
        <RenglonElegir
          clave="tipo"
          etiqueta="Tipo"
          valor={
            sinElegir ? (
              "Elige el tipo"
            ) : (
              <span
                className="inline-flex min-w-0 items-center gap-2"
                data-tipo-elegido={elegida.valor}
              >
                <Mosaico tipo={elegida.tipo} />
                <span className="truncate">{elegida.titulo}</span>
              </span>
            )
          }
          resaltado={valor.categoria !== CATEGORIA_INICIAL}
          renglones={renglones}
          deshabilitado={deshabilitado}
        >
          <ListaDeOpciones
            etiqueta="Tipo del pendiente"
            opciones={opciones}
            elegida={sinElegir ? null : valor.categoria}
            alElegir={elegir}
            deshabilitado={deshabilitado}
          />
        </RenglonElegir>

        {valor.categoria === "interconsulta" ? (
          <>
            <RenglonSegmentos
              etiqueta="¿Dentro o fuera de la unidad?"
              opciones={AMBITOS.map((a) => ({
                valor: a.valor,
                titulo: (
                  <span data-ambito={a.valor}>
                    {a.valor === "dentro" ? "Dentro" : "Fuera"} · {a.formato}
                  </span>
                ),
              }))}
              elegida={inter.ambito}
              // Siempre hay uno: otro toque en el elegido no lo suelta.
              alElegir={(a) =>
                a && cambiarInter({ ...inter, ambito: a === "fuera" ? "fuera" : "dentro" })
              }
              deshabilitado={deshabilitado}
            />
            <RenglonElegir
              clave="servicio"
              etiqueta="Servicio"
              valor={servicioElegido ?? "Elegir"}
              resaltado
              renglones={renglones}
              deshabilitado={deshabilitado}
            >
              <ListaDeOpciones
                etiqueta="¿A qué servicio?"
                opciones={[
                  ...servicios.map((s) => ({
                    valor: s,
                    titulo: s,
                    datos: { "data-servicio": s } as Record<`data-${string}`, string>,
                  })),
                  { valor: "__otro", titulo: "Otro", datos: { "data-servicio-otro": "" } },
                ]}
                elegida={inter.otro ? "__otro" : inter.servicio}
                alElegir={(s) => {
                  if (s === "__otro") cambiarInter({ ...inter, otro: true, servicio: null });
                  else cambiarInter({ ...inter, servicio: s, otro: false });
                  renglones.cerrar();
                }}
                deshabilitado={deshabilitado}
              />
            </RenglonElegir>
            {inter.otro ? (
              <RenglonCampo
                etiqueta="¿Qué servicio?"
                placeholder="Ej. Hematología"
                value={inter.otroTexto}
                onChange={(e) => cambiarInter({ ...inter, otroTexto: e.target.value })}
                maxLength={MAX_SERVICIO}
                autoFocus
                enterKeyHint="done"
                disabled={deshabilitado}
                data-servicio-escrito=""
              />
            ) : null}
          </>
        ) : null}

        {valor.categoria === "donadores" ? (
          <>
            {tipoSangreExpediente ? null : (
              <RenglonElegir
                clave="sangre"
                etiqueta="Tipo de sangre"
                valor={don.tipoSangre ?? "No lo sé"}
                resaltado={don.tipoSangre !== null}
                renglones={renglones}
                deshabilitado={deshabilitado}
              >
                <ListaDeOpciones
                  etiqueta="Tipo de sangre"
                  opciones={[
                    { valor: SIN_TIPO_SANGRE, titulo: "No lo sé" },
                    ...TIPOS_SANGRE.map((t) => ({
                      valor: t,
                      titulo: t,
                      datos: { "data-tipo-sangre": t } as Record<`data-${string}`, string>,
                    })),
                  ]}
                  elegida={don.tipoSangre ?? SIN_TIPO_SANGRE}
                  alElegir={(t) => {
                    cambiarDon({
                      ...don,
                      tipoSangre: t === SIN_TIPO_SANGRE ? null : (t as TipoSangreDonacion),
                    });
                    renglones.cerrar();
                  }}
                  deshabilitado={deshabilitado}
                />
              </RenglonElegir>
            )}
            <RenglonSegmentos
              etiqueta="¿Cuántos paquetes globulares?"
              opciones={[
                ...PAQUETES_RAPIDOS.map((n) => ({
                  valor: String(n),
                  titulo: <span data-paquetes={n}>{n}</span>,
                })),
                { valor: MAS_PAQUETES, titulo: <span data-paquetes-otro="">Más</span> },
              ]}
              elegida={don.otro ? MAS_PAQUETES : don.paquetes ? String(don.paquetes) : null}
              alElegir={(v) =>
                cambiarDon(
                  v === MAS_PAQUETES
                    ? { ...don, otro: true, paquetes: null }
                    : { ...don, otro: false, paquetes: v ? Number(v) : null },
                )
              }
              deshabilitado={deshabilitado}
            />
            {don.otro ? (
              <RenglonCampo
                etiqueta={`¿Cuántos? (hasta ${MAX_PAQUETES})`}
                inputMode="numeric"
                placeholder="Ej. 6"
                value={don.otroTexto}
                onChange={(e) =>
                  cambiarDon({ ...don, otroTexto: e.target.value.replace(/\D/g, "") })
                }
                maxLength={2}
                autoFocus
                enterKeyHint="done"
                disabled={deshabilitado}
                data-paquetes-escritos=""
              />
            ) : null}
          </>
        ) : null}
        {valor.categoria === "laboratorio" ? (
          <EstudiosDelLaboratorio
            texto={texto}
            marcados={valor.estudios}
            alCambiar={(estudios) => alCambiar({ ...valor, estudios })}
            alUsarSugerencia={alUsarSugerencia}
            deshabilitado={deshabilitado}
          />
        ) : null}
      </GrupoAjustes>
      {noVa ? (
        <p role="alert" className="px-4 text-pie text-rojo-texto" data-tipo-no-va="">
          {`«${elegida.titulo}» ${noVa === "No se repite" ? "no se repite" : "no pide foto en cada vuelta"}: elige otro tipo o apaga «Se repite».`}
        </p>
      ) : renglones.abierto !== "tipo" ? (
        <p className="px-4 text-pie text-texto-secundario" data-ayuda-tipo="">
          {tipoSangreExpediente && valor.categoria === "donadores"
            ? `${elegida.ayuda} Tipo de sangre del expediente: ${tipoSangreExpediente}.`
            : elegida.ayuda}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Los estudios del «Laboratorio» (0962): botones para marcar varios a la vez y, si lo escrito nombra
 * uno con botón, «¿Es Hb? Marcarlo». Un toque marca o desmarca; nada más que elegir.
 */
function EstudiosDelLaboratorio({
  texto,
  marcados,
  alCambiar,
  alUsarSugerencia,
  deshabilitado,
}: {
  texto: string;
  marcados: readonly FijoBateria[];
  alCambiar: (estudios: FijoBateria[]) => void;
  alUsarSugerencia?: () => void;
  deshabilitado?: boolean;
}) {
  const sugeridos = sugerirEstudios(texto, marcados);
  const marcar = (k: FijoBateria) =>
    alCambiar(
      estudiosOrdenados(marcados.includes(k) ? marcados.filter((x) => x !== k) : [...marcados, k]),
    );
  const boton = (k: FijoBateria) => {
    const si = marcados.includes(k);
    return (
      <button
        key={k}
        type="button"
        aria-pressed={si}
        disabled={deshabilitado}
        onClick={() => marcar(k)}
        data-estudio={k}
        data-marcado={si ? "" : undefined}
        className={`boton-resorte inline-flex min-h-[36px] items-center gap-1 rounded-full px-3.5 text-subencabezado font-semibold ${
          si ? "bg-acento-solido text-sobre-acento" : "bg-relleno text-texto"
        }`}
      >
        {si ? <Icono nombre="cheque" tamano={13} grosor={2.6} /> : null}
        {botonEstudio(k)}
      </button>
    );
  };
  return (
    <div className="flex flex-col gap-2.5 px-4 py-3" data-estudios-laboratorio="">
      <p className="text-pie text-texto-secundario">Estudios (marca los que quieras)</p>
      <div className="flex flex-wrap gap-2">{ESTUDIOS_PRIMEROS.map(boton)}</div>
      <div className="flex flex-wrap gap-2">
        {ESTUDIOS_DEL_PENDIENTE.filter((k) => !ESTUDIOS_PRIMEROS.includes(k)).map(boton)}
      </div>
      {sugeridos.length ? (
        <button
          type="button"
          disabled={deshabilitado}
          data-sugerir-estudio={sugeridos.join(",")}
          onClick={() => {
            const solo = textoSoloEstudios(texto);
            alCambiar(estudiosOrdenados([...marcados, ...sugeridos]));
            if (solo) alUsarSugerencia?.();
          }}
          className="boton-resorte flex items-center gap-2 self-start rounded-[10px] bg-acento-suave px-3 py-2 text-left text-pie font-semibold text-acento"
        >
          <Icono nombre="atencion" tamano={14} grosor={2.4} />
          <span>
            «{texto.trim()}» ya tiene botón: marcar {sugeridos.map(botonEstudio).join(", ")}
          </span>
        </button>
      ) : marcados.length && texto.trim() ? (
        <p className="text-pie text-texto-secundario" data-estudio-raro="">
          «{texto.trim()}» va aparte: se recaba con su resultado o foto.
        </p>
      ) : null}
    </div>
  );
}
