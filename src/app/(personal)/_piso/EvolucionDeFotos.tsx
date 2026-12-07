"use client";

/**
 * Evolución de fotos (f1, 0660; maqueta aprobada docs/especificacion/origen/maquetas/evolucion-de-fotos.html;
 * origen en docs/especificacion/origen/evolucion-de-fotos.md). Ángel (6 dic): «los pendientes que
 * requieren una foto diaria, ¿cómo se mostrará el historial de varias fotos?» y «estas
 * modificaciones también deberían aplicar a los pendientes que se les agregue foto».
 *
 *  - `useEvolucionDeFotos`: las series con foto del internamiento (app.evolucion_de_fotos), con el
 *    día de guardia y la zona del servicio. Se vuelve a leer con los pendientes y con cada foto.
 *  - `GaleriaDeFotos`: tira + lo elegido (quién, hora, nota; o por qué no hay foto) + «Comparar dos»
 *    y «Ver en grande». La misma para una serie (con sus huecos) y para un pendiente suelto.
 *  - `HojaEvolucion`: la serie completa, desde la ficha («Ver evolución») o desde completados.
 *  - `FilaSerie` / `agruparSeries`: en completados la serie es UN renglón, no uno por día.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Boton, FilaLista, Icono, IconoRecuadro, Lista, Modal } from "@/componentes/ui";
import {
  CompararFotos,
  FotoGrande,
  Miniatura,
  TiraDeFotos,
  VisorFotos,
} from "@/componentes/censo/fotos/Galeria";
import type { Adjunto, RenglonHistorial } from "@/lib/dominio/censo";
import {
  cuadrosDeSerie,
  fechaDeDia,
  resumenDeSerie,
  soloFotos,
  type Cuadro,
  type EvolucionDeFotos,
  type RelojDelServicio,
  type SerieConFotos,
} from "@/lib/dominio/evolucion-fotos";
import { ETIQUETA_FRECUENCIA } from "@/lib/dominio/pendientes-recurrentes";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { leerEvolucionDeFotosAccion } from "./acciones-adjuntos";
import { usePiso } from "./contexto";
import { useVersionEnVivo } from "./EnVivo";
import { iconoDePendiente } from "./piezas";

/**
 * Las series con foto del internamiento; se vuelve a leer con `clave`, con cada foto guardada y
 * cuando alguien del servicio cambia algo de ESTE paciente (en vivo, l1).
 */
export function useEvolucionDeFotos(estanciaId: string, clave: string) {
  const piso = usePiso();
  const vivo = useVersionEnVivo(estanciaId);
  const [evolucion, setEvolucion] = useState<EvolucionDeFotos | null>(null);
  const [vuelta, setVuelta] = useState(0);
  useEffect(() => {
    let vigente = true;
    // Complemento de la ficha: si no llega, los renglones se ven uno por uno, como antes.
    void leerEvolucionDeFotosAccion(estanciaId)
      .catch(fallaDeAccionCallada)
      .then((r) => {
        if (vigente && r?.ok) setEvolucion(r.valor);
      });
    return () => {
      vigente = false;
    };
  }, [estanciaId, clave, piso.versionFotos, vuelta, vivo]);
  return { evolucion, recargar: () => setVuelta((v) => v + 1) };
}

/** La serie (con foto) de un renglón de completados. */
export function serieDeRenglon(
  ev: EvolucionDeFotos | null | undefined,
  id: string,
): SerieConFotos | null {
  return ev?.series.find((s) => s.pendientes.includes(id)) ?? null;
}

/**
 * Cada serie con foto queda en UN renglón: el de su cierre más reciente (los demás de la serie se
 * quitan). Lo que no es de una serie con foto queda igual.
 */
export function agruparSeries(
  renglones: readonly RenglonHistorial[],
  ev: EvolucionDeFotos | null | undefined,
): RenglonHistorial[] {
  if (!ev?.series.length) return [...renglones];
  const elegido = new Map<string, RenglonHistorial>();
  for (const r of renglones) {
    const s = serieDeRenglon(ev, r.id);
    if (!s) continue;
    const otro = elegido.get(s.id);
    if (!otro || (r.cerrado_en ?? "") > (otro.cerrado_en ?? "")) elegido.set(s.id, r);
  }
  return renglones.filter((r) => {
    const s = serieDeRenglon(ev, r.id);
    return !s || elegido.get(s.id) === r;
  });
}

// ── Galería: tira, lo elegido y las acciones ─────────────────────────────────────

/** La foto más reciente (o, si no hay, el último cuadro). */
function porOmision(cuadros: readonly Cuadro[]): string | null {
  const f = soloFotos(cuadros);
  return f.length ? f[f.length - 1].clave : (cuadros[cuadros.length - 1]?.clave ?? null);
}

export function GaleriaDeFotos({
  cuadros,
  nombre,
  conFotoGrande = false,
  conDetalle = true,
  debajo,
  alAnular,
}: {
  cuadros: readonly Cuadro[];
  /** Nombre del pendiente (visor y comparar). */
  nombre: string;
  /** Muestra la foto elegida en grande dentro de la hoja (detalle de un pendiente suelto). */
  conFotoGrande?: boolean;
  /** El renglón con quién, hora y nota de lo elegido (en el detalle ya lo dice su lista). */
  conDetalle?: boolean;
  /** Lo que va debajo, con cómo abrir una foto en el visor (la lista de fotos del detalle). */
  debajo?: (abrir: (clave: string) => void) => ReactNode;
  /** Tras anular una foto (el jefe): recargar. */
  alAnular?: (a: Adjunto) => void;
}) {
  const piso = usePiso();
  const [eleccion, setEleccion] = useState<string | null>(null);
  const [visor, setVisor] = useState<string | null>(null);
  const [comparar, setComparar] = useState(false);
  const elegido =
    eleccion && cuadros.some((c) => c.clave === eleccion) ? eleccion : porOmision(cuadros);
  const actual = cuadros.find((c) => c.clave === elegido) ?? null;
  const fotos = soloFotos(cuadros);
  if (!cuadros.length) return null;
  const verEnGrande =
    actual?.clase === "foto" ? actual.clave : (fotos[fotos.length - 1]?.clave ?? null);
  return (
    <div className="flex flex-col gap-3" data-galeria-fotos="">
      {conFotoGrande && actual?.clase === "foto" ? (
        <FotoGrande adjunto={actual.adjunto} alAbrir={() => setVisor(actual.clave)} />
      ) : null}
      {/* Sin foto en grande (la evolución), la tira va siempre, aunque sea de un día. */}
      {cuadros.length > 1 || !conFotoGrande ? (
        <section aria-label="Fotos en orden" className="flex flex-col">
          {!conFotoGrande ? (
            <h3 className="px-4 pb-1.5 text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase">
              Evolución
            </h3>
          ) : null}
          <TiraDeFotos cuadros={cuadros} elegido={elegido} alElegir={(c) => setEleccion(c.clave)} />
        </section>
      ) : null}
      {conDetalle && actual ? (
        <Lista>
          <FilaLista
            titulo={<span data-elegido-titulo="">{actual.titulo}</span>}
            detalle={
              <span className="select-text" data-elegido-detalle="">
                {actual.clase === "foto"
                  ? [actual.quien, actual.nota ? `«${actual.nota}»` : null]
                      .filter(Boolean)
                      .join(" · ")
                  : actual.motivo}
              </span>
            }
            valor={
              actual.clase === "hueco" ? (
                <span className={actual.vigente ? "text-acento" : "text-naranja-texto"}>
                  {actual.etiqueta}
                </span>
              ) : undefined
            }
          />
        </Lista>
      ) : null}
      {fotos.length ? (
        <div className={fotos.length > 1 ? "grid grid-cols-2 gap-2" : "grid"}>
          {fotos.length > 1 ? (
            <Boton variante="gris" onClick={() => setComparar(true)} data-comparar-dos="">
              Comparar dos
            </Boton>
          ) : null}
          <Boton
            variante="relleno"
            onClick={() => verEnGrande && setVisor(verEnGrande)}
            data-ver-en-grande=""
          >
            Ver en grande
          </Boton>
        </div>
      ) : null}
      {debajo?.((clave) => {
        setEleccion(clave);
        setVisor(clave);
      })}
      <VisorFotos
        cuadros={cuadros}
        abierto={visor}
        alCerrar={() => setVisor(null)}
        alCambiar={(clave) => {
          setVisor(clave);
          // Al volver, la tira queda en la última que se vio.
          setEleccion(clave);
        }}
        esJefe={piso.esJefe}
        alAnular={(a) => {
          setVisor(null);
          alAnular?.(a);
        }}
        nombre={nombre}
      />
      <CompararFotos
        cuadros={cuadros}
        abierto={comparar}
        alCerrar={() => setComparar(false)}
        nombre={nombre}
      />
    </div>
  );
}

// ── La hoja de la evolución ──────────────────────────────────────────────────────

/** «Diario · desde 4 dic · 6 de 7 días con foto». */
export function descripcionDeSerie(s: SerieConFotos, reloj: RelojDelServicio): string {
  const r = resumenDeSerie(s, reloj);
  const desde = s.vueltas[0]?.dia ?? null;
  return [
    ETIQUETA_FRECUENCIA[s.frecuencia],
    desde ? `desde ${fechaDeDia(desde)}` : null,
    r.dias ? r.detalle.split(" · ")[0] : null,
    s.estado === "terminada" ? "terminó" : s.estado === "pausada" ? "en pausa" : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function HojaEvolucion({
  serie,
  reloj,
  alCerrar,
  alAnular,
}: {
  /** La serie abierta; null = cerrada. */
  serie: SerieConFotos | null;
  reloj: RelojDelServicio | null;
  alCerrar: () => void;
  alAnular?: () => void;
}) {
  // Lo último abierto se conserva mientras la hoja se va (sin brinco de contenido al cerrar).
  const [ultima, setUltima] = useState<{ s: SerieConFotos; r: RelojDelServicio } | null>(null);
  if (serie && reloj && (ultima?.s !== serie || ultima.r !== reloj))
    setUltima({ s: serie, r: reloj });
  const vista = serie && reloj ? { s: serie, r: reloj } : ultima;
  const vs = vista?.s ?? null;
  const vr = vista?.r ?? null;
  const cuadros = useMemo(() => (vs && vr ? cuadrosDeSerie(vs, vr) : []), [vs, vr]);
  return (
    <Modal
      abierto={serie !== null}
      alCerrar={alCerrar}
      titulo={vista?.s.nombre ?? ""}
      descripcion={vista ? descripcionDeSerie(vista.s, vista.r) : undefined}
      tamano="mediano"
    >
      {vista ? (
        <div className="flex flex-col gap-3 pb-2" data-evolucion={vista.s.id}>
          {cuadros.length ? (
            <GaleriaDeFotos
              key={vista.s.id}
              cuadros={cuadros}
              nombre={vista.s.nombre}
              alAnular={alAnular}
            />
          ) : (
            <Lista>
              <FilaLista
                titulo={<span className="text-texto-secundario">Sin fotos todavía</span>}
                detalle="Cada vuelta con su foto aparece aquí en orden."
              />
            </Lista>
          )}
        </div>
      ) : null}
    </Modal>
  );
}

// ── Completados: la serie en un solo renglón ─────────────────────────────────────

export function FilaSerie({
  serie,
  reloj,
  tipo,
  alAbrir,
}: {
  serie: SerieConFotos;
  reloj: RelojDelServicio;
  /** El tipo del pendiente (para el ícono). */
  tipo: RenglonHistorial["tipo"];
  alAbrir: () => void;
}) {
  const r = resumenDeSerie(serie, reloj);
  const g = iconoDePendiente(tipo);
  // Las últimas tres, la más reciente a la derecha; «+N» las demás.
  const ultimas = r.fotos.slice(-3);
  const resto = r.fotos.length - ultimas.length;
  return (
    <FilaLista
      etiqueta={`Ver la evolución: ${r.titulo}`}
      onClick={alAbrir}
      inicio={
        <span className="flex items-center gap-3" data-fila-serie={serie.id}>
          <span aria-hidden="true" className="size-6 shrink-0" />
          <IconoRecuadro icono={g.icono} color={g.color} className="size-7! opacity-45" />
        </span>
      }
      titulo={<span className="text-texto-secundario">{r.titulo}</span>}
      detalle={
        <>
          <span className="block" data-resumen-serie="">
            {r.detalle}
          </span>
          {ultimas.length ? (
            <span className="mt-1 flex items-center gap-1.5" data-miniaturas-serie="">
              {ultimas.map((a) => (
                <Miniatura key={a.id} adjunto={a} className="size-10 rounded-[9px]" />
              ))}
              {resto > 0 ? (
                <span className="ml-0.5 text-pie font-semibold text-texto-secundario tabular-nums">
                  +{resto}
                </span>
              ) : null}
            </span>
          ) : null}
        </>
      }
    />
  );
}

// ── Ficha: la línea bajo la vuelta abierta ───────────────────────────────────────

/**
 * Bajo el renglón de la vuelta abierta de una serie con foto: «6 fotos · falta la de hoy ·
 * Ver evolución» (un toque abre la evolución). Sin miniaturas: la ficha no abre fotos al abrirse.
 */
export function LineaDeSerie({
  serie,
  reloj,
  alAbrir,
}: {
  serie: SerieConFotos;
  reloj: RelojDelServicio;
  alAbrir: () => void;
}) {
  const r = resumenDeSerie(serie, reloj);
  const [fotos, ...resto] = r.lineaFicha.split(" · ");
  return (
    <li
      data-linea-serie={serie.id}
      className="relative -mt-2 flex flex-wrap items-center gap-x-1.5 pr-4 pb-2.5 pl-[5.75rem] text-subencabezado text-texto-secundario after:absolute after:right-0 after:bottom-0 after:left-[3.6rem] after:h-(--grosor-linea) after:bg-separador after:content-[''] last:after:hidden escritorio:pl-[5.5rem] escritorio:text-pie escritorio:after:left-14"
    >
      <Icono nombre="camara" tamano={14} grosor={2.2} className="shrink-0" />
      <span className="tabular-nums">{fotos}</span>
      {resto.length ? (
        <span className="font-medium text-naranja-texto" data-falta-foto="">
          · {resto.join(" · ")}
        </span>
      ) : null}
      <span aria-hidden="true">·</span>
      <button
        type="button"
        onClick={alAbrir}
        className="relative font-medium text-acento after:absolute after:-inset-x-2 after:-inset-y-3 after:content-['']"
        data-ver-evolucion=""
      >
        Ver evolución
      </button>
    </li>
  );
}
