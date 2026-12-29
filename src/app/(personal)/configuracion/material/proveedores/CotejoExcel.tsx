"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { Boton, clases, Icono, Insignia, Modal, prefiereMenosMovimiento } from "@/componentes/ui";
import { fechaLarga, formatoPesos, plural } from "@/lib/material/contratos";
import {
  conteos,
  corta,
  claveDelCotejo,
  DECISIONES_DE,
  ETIQUETA_DECISION,
  ETIQUETA_TIPO,
  NOTA_EXCEPCION_MAX,
  resaltar,
  sinCatalogoPorDecidir,
  tituloDe,
  vecesPrecio,
  type Decision,
  type ElementoCotejo,
  terminacionesDelDueno,
  type TipoCotejo,
  type TipoDecision,
} from "@/lib/material/cotejo";
import { formatearClave } from "@/lib/material/claves";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import type { fichaDeClave } from "../acciones";
import { Grupo } from "./piezas";

type BuscarClave = typeof fichaDeClave;

/** De a cuántas se ven las tarjetas (un contrato real trae ~200 renglones). */
const DE_A = 20;

/**
 * El paso «Cotejo» (maqueta material-configuracion.html): cajas con conteo («Cuadran» y cada tipo de
 * diferencia, con cuántas faltan) y, al tocar una, sus tarjetas lado a lado «El contrato dice» /
 * «El catálogo dice» con lo que no coincide marcado. Escritorio: las cajas en una columna angosta
 * y las tarjetas a la derecha; teléfono: las cajas arriba en dos columnas. Lo que cuadra solo se
 * resume (y se ve si se pide).
 */
export function CotejoExcel({
  elementos,
  caja,
  actualizando,
  alElegirCaja,
  alDecidir,
  alDejarFuera,
  idJuntas,
  buscarClave,
  aviso,
  pie,
}: {
  elementos: ElementoCotejo[];
  caja: TipoCotejo;
  actualizando: boolean;
  alElegirCaja: (t: TipoCotejo) => void;
  alDecidir: (id: string, d: Decision | null) => void;
  /** Deja fuera juntas las que no están en el catálogo (ya confirmado). */
  alDejarFuera: (ids: string[]) => void;
  /** El id del botón «Dejar fuera las N juntas», para regresarle el foco. */
  idJuntas?: string;
  /** La ficha de una clave del catálogo (para «Es otra clave»). */
  buscarClave: BuscarClave;
  aviso: ReactNode;
  pie: ReactNode;
}) {
  const cajas = conteos(elementos);
  const actual = cajas.some((c) => c.tipo === caja) ? caja : "cuadra";
  const de = elementos.filter((e) => e.tipo === actual);
  const idDetalle = useId();

  return (
    <>
      <div className="flex flex-col gap-0.5 px-1">
        <h3 className="text-titulo-3 font-bold text-texto">
          La app compara con el catálogo nacional
        </h3>
        <p className="text-subencabezado text-texto-secundario">
          Por clave y por descripción. Nada se aplica solo: tú decides cada diferencia.
        </p>
      </div>
      {aviso}
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(15rem,18rem)_minmax(0,1fr)] lg:items-start lg:gap-6">
        <div
          role="tablist"
          aria-label="Resultado del cotejo"
          aria-orientation="vertical"
          className="grid grid-cols-2 gap-2 lg:sticky lg:top-16 lg:grid-cols-1"
        >
          {cajas.map((c) => {
            const bien = c.tipo === "cuadra" || c.faltan === 0;
            return (
              <button
                key={c.tipo}
                type="button"
                role="tab"
                aria-selected={actual === c.tipo}
                aria-controls={idDetalle}
                onClick={() => {
                  alElegirCaja(c.tipo);
                  // En el teléfono las tarjetas quedan abajo de las cajas: se llevan a la vista.
                  if (!window.matchMedia("(min-width: 1024px)").matches)
                    requestAnimationFrame(() =>
                      document.getElementById(idDetalle)?.scrollIntoView({
                        block: "start",
                        behavior: prefiereMenosMovimiento() ? "auto" : "smooth",
                      }),
                    );
                }}
                className={clases(
                  "esquina-continua flex min-h-[4.25rem] flex-col items-start justify-center gap-0.5 rounded-[14px] px-3.5 py-2.5 text-left shadow-tarjeta focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-foco active:bg-superficie-presionada",
                  actual === c.tipo
                    ? "bg-acento-suave ring-2 ring-acento"
                    : "bg-superficie [@media(hover:hover)]:hover:bg-superficie-presionada/60",
                )}
              >
                <span
                  className={clases(
                    "inline-flex items-center gap-1.5 text-titulo-3 font-bold tabular-nums",
                    bien ? "text-verde-texto" : "text-naranja-texto",
                  )}
                >
                  <Icono nombre={bien ? "exito" : "atencion"} tamano={17} grosor={2.3} />
                  {c.total.toLocaleString("es-MX")}
                </span>
                <span className="text-pie text-texto [overflow-wrap:anywhere]">
                  {ETIQUETA_TIPO[c.tipo]}
                  {c.faltan ? (
                    <span className="font-semibold text-naranja-texto">
                      {" "}
                      · {c.faltan === 1 ? "falta 1" : `faltan ${c.faltan}`}
                    </span>
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>
        <section
          id={idDetalle}
          role="tabpanel"
          aria-label={ETIQUETA_TIPO[actual]}
          aria-busy={actualizando}
          className="flex min-w-0 scroll-mt-20 flex-col gap-2.5"
        >
          {actual === "cuadra" ? (
            <Cuadran lista={de} />
          ) : (
            <>
              {actual === "noesta" ? (
                <FueraJuntas
                  id={idJuntas}
                  lista={sinCatalogoPorDecidir(de)}
                  alDejarFuera={alDejarFuera}
                />
              ) : null}
              <Tarjetas key={actual} lista={de} alDecidir={alDecidir} buscarClave={buscarClave} />
            </>
          )}
        </section>
      </div>
      {pie}
    </>
  );
}

/**
 * «Dejar fuera juntas» las que no están en el catálogo: primero se ve cuáles son y luego se confirma.
 * Solo ellas: una clave con otra descripción se decide siempre una por una.
 */
function FueraJuntas({
  id,
  lista,
  alDejarFuera,
}: {
  id?: string;
  lista: ElementoCotejo[];
  alDejarFuera: (ids: string[]) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const parecidas = lista.filter((e) => e.sugerencia).length;
  if (lista.length < 2) return null;
  return (
    <>
      <Boton
        id={id}
        variante="tintado"
        tamano="grande"
        ancho="completo"
        aria-haspopup="dialog"
        onClick={() => setAbierto(true)}
      >
        Dejar fuera las {lista.length} juntas
      </Boton>
      <Modal
        abierto={abierto}
        alCerrar={() => setAbierto(false)}
        titulo={`Dejar fuera ${lista.length} claves`}
        descripcion="No están en el catálogo y no entrarán al contrato. Se puede deshacer."
        acciones={
          <>
            <Boton
              ancho="completo"
              onClick={() => {
                setAbierto(false);
                alDejarFuera(lista.map((e) => e.id));
              }}
            >
              Dejar fuera las {lista.length}
            </Boton>
            <Boton ancho="completo" variante="gris" onClick={() => setAbierto(false)}>
              Cancelar
            </Boton>
          </>
        }
      >
        {parecidas ? (
          <p className="pb-1 text-subencabezado text-naranja-texto">
            {parecidas === 1 ? "1 se parece" : `${parecidas} se parecen`} a otra clave. Si es un
            error, corrígela antes en su tarjeta.
          </p>
        ) : null}
        <ul role="list" className="flex list-none flex-col pl-0" data-fuera-juntas="">
          {lista.map((e) => (
            <li
              key={e.id}
              className="flex items-start gap-3 border-t border-separador py-2.5 first:border-t-0"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <b className="text-subencabezado text-texto tabular-nums [overflow-wrap:anywhere]">
                  {claveDelCotejo(e) || "Sin clave"}
                </b>
                <span className="text-pie text-texto-secundario [overflow-wrap:anywhere]">
                  {corta(e.descripcion || "Sin descripción", 90)} · renglón {e.fila}
                </span>
                {e.sugerencia ? (
                  <span className="text-pie text-naranja-texto [overflow-wrap:anywhere]">
                    Se parece a {e.sugerencia.clave} · {e.sugerencia.nombreCorto}
                  </span>
                ) : null}
              </span>
              <span className="shrink-0 text-subencabezado text-texto tabular-nums">
                {e.precio !== null ? formatoPesos(e.precio) : "Sin precio"}
              </span>
            </li>
          ))}
        </ul>
      </Modal>
    </>
  );
}

function Cuadran({ lista }: { lista: ElementoCotejo[] }) {
  const [ver, setVer] = useState(0);
  return (
    <Grupo>
      <p className="px-4 py-3.5 text-subencabezado text-texto">
        {lista.length === 1
          ? "1 clave existe en el catálogo con la misma descripción y un precio normal."
          : `${lista.length.toLocaleString("es-MX")} claves existen en el catálogo con la misma descripción y un precio normal.`}{" "}
        <span className="text-texto-secundario">No hay nada que hacer.</span>
      </p>
      {lista.length ? (
        <>
          {ver ? (
            <ul role="list" className="flex list-none flex-col border-t border-separador pl-0">
              {lista.slice(0, ver).map((e) => (
                <li
                  key={e.id}
                  className="flex items-start gap-3 px-4 py-2 [&+&]:border-t [&+&]:border-separador"
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-subencabezado text-texto [overflow-wrap:anywhere]">
                      {tituloDe(e)}
                    </span>
                    <span className="text-pie text-texto-secundario [overflow-wrap:anywhere]">
                      <span className="tabular-nums">{claveDelCotejo(e)}</span> · {e.grupo}
                    </span>
                  </span>
                  <span className="shrink-0 text-subencabezado text-texto tabular-nums">
                    {e.precio !== null ? formatoPesos(e.precio) : "Sin precio"}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          <button
            type="button"
            aria-expanded={ver > 0}
            onClick={() => setVer((v) => (v >= lista.length ? 0 : v + 50))}
            className="flex min-h-11 w-full items-center justify-center gap-1 border-t border-separador text-subencabezado font-semibold text-acento focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco active:bg-resaltado"
          >
            {ver === 0
              ? "Ver cuáles"
              : ver >= lista.length
                ? "Ocultar"
                : `Ver ${Math.min(50, lista.length - ver)} más`}
          </button>
        </>
      ) : null}
    </Grupo>
  );
}

function Tarjetas({
  lista,
  alDecidir,
  buscarClave,
}: {
  lista: ElementoCotejo[];
  buscarClave: BuscarClave;
  alDecidir: (id: string, d: Decision | null) => void;
}) {
  const [cuantas, setCuantas] = useState(DE_A);
  // Primero lo que falta decidir.
  const orden = [...lista].sort(
    (a, b) => Number(b.pendiente) - Number(a.pendiente) || a.fila - b.fila,
  );
  return (
    <>
      {orden.slice(0, cuantas).map((e) => (
        <TarjetaDiferencia
          key={e.id}
          e={e}
          decision={e.decision}
          alDecidir={(d) => alDecidir(e.id, d)}
          buscarClave={buscarClave}
        />
      ))}
      {orden.length > cuantas ? (
        <Boton variante="gris" onClick={() => setCuantas((n) => n + DE_A)} className="self-center">
          Ver {Math.min(DE_A, orden.length - cuantas)} más
        </Boton>
      ) : null}
    </>
  );
}

// ── La tarjeta de una diferencia ─────────────────────────────────────────────────────────────────
const AYUDA: Record<TipoDecision, string> = {
  homologar: "Vale la descripción del catálogo para esa clave",
  otra_clave: "Corregir a la clave que sí corresponde",
  excepcion: "Aceptar tal cual, con nota",
  fuera: "No entra al contrato",
  pasar: "Desde el inicio de este contrato lo trae este proveedor",
  dejar: "Sus renglones no entran a este contrato",
};
const TEXTO_BOTON: Record<TipoDecision, string> = {
  homologar: "Homologar con el catálogo",
  otra_clave: "Es otra clave",
  excepcion: "Excepción",
  fuera: "Dejar fuera",
  pasar: "Pasarlo a este proveedor",
  dejar: "Dejarlo donde está",
};

function TarjetaDiferencia({
  e,
  decision,
  alDecidir,
  buscarClave,
}: {
  e: ElementoCotejo;
  decision: Decision | null;
  alDecidir: (d: Decision | null) => void;
  buscarClave: BuscarClave;
}) {
  const [editando, setEditando] = useState<"otra_clave" | "excepcion" | null>(null);
  const permitidas = e.tipo === "cuadra" ? [] : DECISIONES_DE[e.tipo];

  let cuerpo: ReactNode;
  let titulo: ReactNode;
  let sub: string;
  if (e.tipo === "grupo" && e.dueno) {
    titulo = `Este grupo ya lo trae ${e.dueno.empresa}`;
    sub = `${e.grupo} · contrato ${e.dueno.anio} · ${plural(e.filas ?? 0, "renglón", "renglones")}`;
    cuerpo = (
      <p className="text-subencabezado text-texto-secundario">
        Un grupo, y cada una de sus claves con todas sus terminaciones, solo puede estar con un
        proveedor a la vez. Si lo pasas, {e.dueno.empresa} deja de traerlo completo; surte efecto
        desde el {fechaLarga(e.dueno.desdeCambio)}, inicio de este contrato.
      </p>
    );
  } else if (e.tipo === "clave" && e.dueno) {
    titulo = `Esta clave ya la trae ${e.dueno.empresa}`;
    sub = `Renglón ${e.fila} · ${e.grupo}`;
    cuerpo = (
      <p className="text-subencabezado text-texto-secundario [overflow-wrap:anywhere]">
        <span className="font-semibold text-texto tabular-nums">{e.clave}</span> ·{" "}
        {e.catalogo?.nombreCorto}. En {e.dueno.empresa} está en «{e.dueno.grupo}».{" "}
        {terminacionesDelDueno(e.dueno)}Si la pasas, surte efecto desde el{" "}
        {fechaLarga(e.dueno.desdeCambio)}, inicio de este contrato.
      </p>
    );
  } else if (e.tipo === "repetida") {
    titulo = "Esta clave viene dos veces";
    sub = `Renglón ${e.fila} · ${e.grupo}`;
    cuerpo = (
      <p className="text-subencabezado text-texto-secundario [overflow-wrap:anywhere]">
        <span className="font-semibold text-texto tabular-nums">{claveDelCotejo(e)}</span> ·{" "}
        {e.catalogo?.nombreCorto}. En el renglón {e.filas} viene a{" "}
        <b className="text-texto">
          {e.referencia?.precio !== null && e.referencia?.precio !== undefined
            ? formatoPesos(e.referencia.precio)
            : "sin precio"}
        </b>{" "}
        y aquí a{" "}
        <b className="text-texto">{e.precio !== null ? formatoPesos(e.precio) : "sin precio"}</b>.
        Una clave lleva un solo precio por contrato: se queda la del renglón {e.filas} (el precio se
        corrige después en el grupo).
      </p>
    );
  } else {
    titulo = tituloDe(e);
    sub = `Renglón ${e.fila} · ${e.grupo}`;
    cuerpo = <LadoALado e={e} />;
  }

  return (
    <Grupo className="flex flex-col gap-3 px-4 py-3.5">
      <div className="flex flex-col gap-0.5">
        <b className="text-cuerpo text-texto [overflow-wrap:anywhere]">{titulo}</b>
        <span className="text-pie text-texto-secundario [overflow-wrap:anywhere]">{sub}</span>
      </div>
      {cuerpo}
      {e.sugerencia && (e.tipo === "otra" || e.tipo === "noesta") ? (
        <p className="flex items-start gap-2 rounded-[12px] bg-acento-suave px-3 py-2 text-subencabezado text-texto">
          <Icono nombre="info" tamano={15} grosor={2.4} className="mt-0.5 shrink-0 text-acento" />
          <span className="[overflow-wrap:anywhere]">
            {e.sugerencia.empate
              ? "También puede ser la clave"
              : "Esa descripción corresponde a la clave"}{" "}
            <b className="tabular-nums">{e.sugerencia.clave}</b> · {e.sugerencia.nombreCorto}
            {e.sugerencia.precio !== null && e.sugerencia.empresa
              ? ` · ${formatoPesos(e.sugerencia.precio)} con ${e.sugerencia.empresa}`
              : ""}
          </span>
        </p>
      ) : null}
      {decision ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Insignia tono="verde" icono="cheque">
            {ETIQUETA_DECISION[decision.decision]}
            {decision.decision === "otra_clave" && decision.clave ? ` · ${decision.clave}` : ""}
          </Insignia>
          {decision.nota ? (
            <span className="min-w-0 text-pie text-texto-secundario [overflow-wrap:anywhere]">
              «{decision.nota}»
            </span>
          ) : null}
          <Boton
            variante="plano"
            tamano="compacto"
            onClick={() => alDecidir(null)}
            className="ml-auto"
          >
            Cambiar
          </Boton>
        </div>
      ) : editando === "otra_clave" ? (
        <OtraClave
          inicial={e.sugerencia?.clave ?? e.clave ?? ""}
          propia={e.clave}
          buscarClave={buscarClave}
          alUsar={(clave) => {
            setEditando(null);
            alDecidir({ decision: "otra_clave", clave });
          }}
          alCancelar={() => setEditando(null)}
        />
      ) : editando === "excepcion" ? (
        <NotaExcepcion
          alGuardar={(nota) => {
            setEditando(null);
            alDecidir({ decision: "excepcion", nota });
          }}
          alCancelar={() => setEditando(null)}
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          {permitidas.map((d, i) => (
            <Boton
              key={d}
              variante={i === 0 ? "tintado" : "gris"}
              title={AYUDA[d]}
              onClick={() =>
                d === "otra_clave" || d === "excepcion"
                  ? setEditando(d)
                  : alDecidir({ decision: d })
              }
            >
              {e.tipo === "clave" && d === "pasar"
                ? "Pasarla a este proveedor"
                : e.tipo === "clave" && d === "dejar"
                  ? "Dejarla donde está"
                  : TEXTO_BOTON[d]}
            </Boton>
          ))}
        </div>
      )}
    </Grupo>
  );
}

function Texto({ trozos, largo }: { trozos: { texto: string; marca: boolean }[]; largo: boolean }) {
  return (
    <span className={clases(!largo && "line-clamp-4")}>
      {trozos.map((t, i) =>
        t.marca ? (
          <mark key={i} className="rounded-[4px] bg-amarillo-suave px-0.5 text-texto">
            {t.texto}
          </mark>
        ) : (
          <span key={i}>{t.texto}</span>
        ),
      )}
    </span>
  );
}

/** «El contrato dice» / «El catálogo dice» (o «Antes se pagaba»), con lo que no coincide marcado. */
function LadoALado({ e }: { e: ElementoCotejo }) {
  const [largo, setLargo] = useState(false);
  const cat = e.catalogo?.descripcion ?? e.sugerencia?.descripcion ?? "";
  const comparar = e.tipo === "otra" || e.tipo === "noesta";
  const izq = comparar
    ? resaltar(e.descripcion || "Sin descripción", cat)
    : [{ texto: e.descripcion, marca: false }];
  const der = e.catalogo
    ? comparar
      ? resaltar(e.catalogo.descripcion, e.descripcion)
      : [{ texto: e.catalogo.descripcion, marca: false }]
    : [];
  const hayMas = e.descripcion.length > 220 || (e.catalogo?.descripcion.length ?? 0) > 220;
  const antes = e.referencia?.precio ?? null;
  const veces = vecesPrecio(e.precio, antes);
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-1 rounded-[12px] bg-relleno-suave px-3 py-2.5 text-subencabezado">
          <span className="text-pie font-semibold text-texto-secundario">El contrato dice</span>
          <span className="font-semibold text-texto tabular-nums">
            {e.claveExcel || "Sin clave"}
          </span>
          <span className="text-texto [overflow-wrap:anywhere]">
            <Texto trozos={izq} largo={largo} />
          </span>
          <span className="tabular-nums">
            {e.tipo === "precio" ? (
              <mark className="rounded-[4px] bg-amarillo-suave px-0.5 font-semibold text-texto">
                {e.precio !== null ? formatoPesos(e.precio) : "Sin precio"}
              </mark>
            ) : (
              <span className="text-texto-secundario">
                {e.precio !== null ? formatoPesos(e.precio) : "Sin precio"}
              </span>
            )}
          </span>
        </div>
        <div className="flex min-w-0 flex-col gap-1 rounded-[12px] bg-relleno-suave px-3 py-2.5 text-subencabezado">
          <span className="text-pie font-semibold text-texto-secundario">
            {e.tipo === "precio" ? "Antes se pagaba" : "El catálogo dice"}
          </span>
          {e.tipo === "noesta" ? (
            <>
              <span className="font-semibold tabular-nums">
                <mark className="rounded-[4px] bg-amarillo-suave px-0.5 text-texto">
                  {e.clave ?? e.claveExcel ?? "—"}
                </mark>
              </span>
              <b className="text-texto">Esa clave no existe en el catálogo nacional.</b>
              <span className="text-texto-secundario">
                {e.sugerencia?.digito
                  ? "Parece error de un dígito."
                  : "Puede ser de una versión anterior del catálogo o de otra especialidad."}
              </span>
            </>
          ) : (
            <>
              <span className="font-semibold text-texto tabular-nums">{e.catalogo?.clave}</span>
              <span className="text-texto [overflow-wrap:anywhere]">
                <Texto trozos={der} largo={largo} />
              </span>
              {e.tipo === "precio" ? (
                <span className="tabular-nums">
                  <span className="text-texto">
                    {antes !== null ? formatoPesos(antes) : "—"}
                    {e.referencia?.anio ? ` en ${e.referencia.anio}` : ""}
                    {e.referencia?.empresa ? ` · ${e.referencia.empresa}` : ""}
                  </span>
                  {veces ? (
                    <>
                      <br />
                      <b className="text-naranja-texto">{veces}</b>
                    </>
                  ) : null}
                </span>
              ) : antes !== null ? (
                <span className="text-texto-secundario tabular-nums">
                  {formatoPesos(antes)}
                  {e.referencia?.anio ? ` en ${e.referencia.anio}` : ""}
                </span>
              ) : null}
            </>
          )}
        </div>
      </div>
      {hayMas ? (
        <button
          type="button"
          aria-expanded={largo}
          onClick={() => setLargo((v) => !v)}
          className="inline-flex min-h-9 items-center gap-1 self-start rounded-[8px] px-1 text-pie font-semibold text-acento focus-visible:outline-3 focus-visible:outline-foco"
        >
          {largo ? "Ver menos" : "Ver las descripciones completas"}
        </button>
      ) : null}
    </div>
  );
}

/** «Es otra clave»: la clave correcta, con su nombre al momento (o «No está en el catálogo»). */
function OtraClave({
  inicial,
  propia,
  buscarClave,
  alUsar,
  alCancelar,
}: {
  inicial: string;
  propia: string | null;
  buscarClave: BuscarClave;
  alUsar: (clave: string) => void;
  alCancelar: () => void;
}) {
  const id = useId();
  const [texto, setTexto] = useState(inicial);
  const [nombre, setNombre] = useState<{ clave: string; nombre: string | null } | null>(null);
  const clave = formatearClave(texto);
  useEffect(() => {
    if (!clave) return;
    let vigente = true;
    const t = setTimeout(() => {
      void buscarClave(clave)
        .catch(siFallaLaAccion(() => ({ ok: false as const, error: "" })))
        .then((r) => {
          if (vigente) setNombre({ clave, nombre: r.ok ? r.valor.nombreCorto : null });
        });
    }, 150);
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [clave, buscarClave]);
  const encontrada = clave && nombre?.clave === clave ? nombre.nombre : null;
  const misma = clave !== null && clave === propia;
  const estado = !clave
    ? "Escribe los 10 dígitos"
    : misma
      ? "Es la misma clave del contrato"
      : nombre?.clave !== clave
        ? "Buscando…"
        : (encontrada ?? "No está en el catálogo");
  const lista = !!clave && !!encontrada && !misma;
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(ev) => {
        ev.preventDefault();
        if (lista) alUsar(clave);
      }}
    >
      <label htmlFor={id} className="text-pie font-semibold text-texto-secundario">
        Clave correcta
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          id={id}
          value={texto}
          onChange={(ev) => setTexto(ev.currentTarget.value)}
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          maxLength={14}
          className="min-h-11 w-40 rounded-[10px] bg-relleno-suave px-3 text-cuerpo text-texto tabular-nums outline-none focus-visible:outline-3 focus-visible:outline-foco"
        />
        <span
          role="status"
          className={clases(
            "min-w-0 flex-1 text-subencabezado [overflow-wrap:anywhere]",
            lista ? "text-texto" : "text-texto-secundario",
          )}
        >
          {estado}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        <Boton type="submit" variante="tintado" disabled={!lista}>
          Usar esta clave
        </Boton>
        <Boton variante="plano" onClick={alCancelar}>
          Cancelar
        </Boton>
      </div>
    </form>
  );
}

/** «Excepción»: aceptar tal cual, con una nota corta (queda quién y cuándo). */
function NotaExcepcion({
  alGuardar,
  alCancelar,
}: {
  alGuardar: (nota: string) => void;
  alCancelar: () => void;
}) {
  const id = useId();
  const [nota, setNota] = useState("");
  const limpia = nota.replace(/\s+/g, " ").trim();
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(ev) => {
        ev.preventDefault();
        if (limpia) alGuardar(limpia);
      }}
    >
      <label htmlFor={id} className="text-pie font-semibold text-texto-secundario">
        Nota corta de la excepción
      </label>
      <input
        id={id}
        value={nota}
        onChange={(ev) => setNota(ev.currentTarget.value)}
        maxLength={NOTA_EXCEPCION_MAX}
        autoComplete="off"
        autoFocus
        placeholder="p. ej. Así viene en el fallo; se aclara con el proveedor"
        className="min-h-11 w-full rounded-[10px] bg-relleno-suave px-3 text-cuerpo text-texto outline-none placeholder:text-texto-terciario focus-visible:outline-3 focus-visible:outline-foco"
      />
      <p className="text-pie text-texto-secundario">Queda registrado quién y cuándo.</p>
      <div className="flex flex-wrap gap-2">
        <Boton type="submit" variante="tintado" disabled={!limpia}>
          Guardar excepción
        </Boton>
        <Boton variante="plano" onClick={alCancelar}>
          Cancelar
        </Boton>
      </div>
    </form>
  );
}
