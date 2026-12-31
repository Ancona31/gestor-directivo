"use client";

import { useId, useState, type KeyboardEvent } from "react";
import {
  Boton,
  BurbujaIcono,
  ChoqueDeGuardado,
  clases,
  FilaLista,
  Icono,
  IndicadorActividad,
  Insignia,
  Lista,
  useVisto,
  useZona,
} from "@/componentes/ui";
import { congelar, vistoTrasChoque, type Choque, type Visto } from "@/lib/dominio/guardado";
import {
  agregarOtroNombre,
  CATEGORIA_PROPIA,
  quitarOtroNombre,
  validarNombreCorto,
} from "@/lib/material/claves";
import type { FichaClave as Ficha } from "@/lib/material/lectura";
import { loQueSeManda } from "@/lib/material/repetir";
import { nombreAlReleer, type NombreSinGuardar } from "@/lib/material/tras-rechazo";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { apartarChoque, esViejo, conDeshacer, type ConChoque } from "@/lib/material/guardado";
import type { Resultado } from "@/lib/datos/material/comun";
import { useCambios } from "../../../jefatura/_componentes/useCambios";
import type {
  CambioClave,
  ClaveGuardada,
  EquivalenciaGuardada,
  Veredicto,
  VistoClave,
} from "@/lib/datos/material/claves";
import { fichaDeClave, guardarClave, marcarEquivalencia } from "../acciones";
import { TarjetaDeChoque } from "../proveedores/TarjetaDeChoque";
import { useAlMomento } from "../_comun/useAlMomento";
import { BarraInferior } from "../sistemas/piezas";
import { useBusquedaClaves } from "./useBusquedaClaves";
import { soloLeer } from "@/lib/navegacion/fila";

const SIN_CONEXION = () => ({
  ok: false as const,
  error: "No hubo conexión. Vuelve a intentarlo.",
});

const FECHA = new Intl.DateTimeFormat("es-MX", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const fechaLarga = (iso: string) => (iso ? FECHA.format(new Date(`${iso}T12:00:00Z`)) : "");

/** Lo que el servicio tiene hoy guardado (null = lo de fábrica). */
export function estadoGuardado(f: Ficha): CambioClave {
  return {
    nombreCorto: f.nombrePropio ? f.nombreCorto : null,
    otrosNombres: f.otrosPropios ? f.otrosNombres : null,
    oculta: f.oculta,
  };
}

/** Lo mismo, como lo que se vio al guardar o lo que se dejó (al deshacer). */
export const vistoDe = (c: CambioClave): Visto<VistoClave> =>
  congelar({ nombre_corto: c.nombreCorto, otros_nombres: c.otrosNombres, oculta: c.oculta });

const nombreDe = (f: Ficha): NombreSinGuardar & { texto: string } => ({
  nombre_corto: estadoGuardado(f).nombreCorto,
  version: f.version,
  texto: f.nombreCorto,
});

/** Un guardado que chocó: qué hay, qué se quería y cómo repetirlo si se elige lo propio. */
interface Pendiente {
  choque: Choque;
  mio: Record<string, unknown>;
  visto: Record<string, unknown>;
  titulo?: string;
  descripcion?: string;
  /** El nombre corto, si es lo que chocó, como estaba al escribirlo: es lo único escrito a mano. */
  nombreVisto?: NombreSinGuardar;
  poner: () => void;
}
/** El nombre corto que hay ahora, según el choque («» = el de fábrica). */
function nombreDeAhora(c: Choque): string {
  const d = c.tipo === "egresado" ? undefined : c.datos.find((x) => x.dato === "nombre_corto");
  return typeof d?.ahora === "string" ? d.ahora : "";
}
const VEREDICTO: Record<string, string> = {
  misma: "Es la misma pieza",
  distinta: "No es la misma pieza",
};

/**
 * Ficha de una clave del catálogo (maqueta material-configuracion.html, «Catálogo de claves»):
 * nombre corto editable (se guarda al salir del campo o con Enter), otros nombres como fichas que
 * se agregan y quitan, «Es la misma pieza que…» con su buscador, y el nombre oficial plegado. Cada
 * cambio se guarda al momento y se puede deshacer.
 */
export function FichaClave({
  ficha,
  alCambiar,
  alAbrir,
}: {
  ficha: Ficha;
  /** La ficha nueva que devolvió la base tras guardar. */
  alCambiar: (f: Ficha) => void;
  /** Abrir otra clave (una equivalente). */
  alAbrir: (clave: string) => void;
}) {
  const id = useId();
  const zona = useZona();
  const { guardar, ocupado, avisos } = useCambios();
  /** Lo último que se tocó fue «Es la misma pieza que»: su aviso sale ahí, no junto al nombre. */
  const [enEquivalencia, setEnEquivalencia] = useState(false);
  const [borrador, setBorrador] = useState(ficha.nombreCorto);
  const [errorNombre, setErrorNombre] = useState<string | null>(null);
  const [nuevoNombre, setNuevoNombre] = useState("");
  const [errorOtro, setErrorOtro] = useState<string | null>(null);
  const [oficialAbierto, setOficialAbierto] = useState(false);
  const [buscandoEquivalente, setBuscandoEquivalente] = useState(false);
  const [textoEquivalente, setTextoEquivalente] = useState("");
  /**
   * El nombre que chocó y se cerró con la X, o que se escribió mientras se releía la ficha: sigue en el campo, sin guardar,
   * con lo que se vio al escribirlo. Aunque la ficha se ponga al día por otro cambio, no se pierde ni pisa en silencio: al
   * guardarlo vuelve a chocar.
   */
  const [sinGuardar, setSinGuardar] = useState<NombreSinGuardar | null>(null);
  const enPantalla = useAlMomento(borrador);
  // Al llegar otra versión, el campo enseña el nombre de ahora; lo que se estaba escribiendo se queda, sin guardar.
  const [deFicha, setDeFicha] = useState(ficha);
  if (
    ficha.clave !== deFicha.clave ||
    ficha.version !== deFicha.version ||
    ficha.nombreCorto !== deFicha.nombreCorto
  ) {
    setDeFicha(ficha);
    if (!sinGuardar) {
      const visto = nombreDe(deFicha);
      const queda =
        borrador.trim() === visto.texto
          ? null
          : nombreAlReleer({ escrito: borrador, mandado: null, visto, ahora: nombreDe(ficha) });
      setSinGuardar(queda);
      if (!queda) {
        setBorrador(ficha.nombreCorto);
        setErrorNombre(null);
      }
    }
  }
  const [deClave, setDeClave] = useState(ficha.clave);
  if (ficha.clave !== deClave) {
    setDeClave(ficha.clave);
    setBorrador(ficha.nombreCorto);
    setErrorNombre(null);
    setSinGuardar(null);
    setNuevoNombre("");
    setErrorOtro(null);
    setOficialAbierto(false);
    setBuscandoEquivalente(false);
    setTextoEquivalente("");
  }

  const candidatos = useBusquedaClaves(buscandoEquivalente ? textoEquivalente : "");
  const yaEquivalentes = new Set([ficha.clave, ...ficha.equivalentes.map((e) => e.clave)]);

  const { clave: claveDe, guardado } = useVisto(ficha.clave, {});
  const [pendiente, setPendiente] = useState<Pendiente | null>(null);
  /** «Deshacer» cuando otra persona ya lo cambió: no se deshace; se enseña qué hay. */
  const [tarde, setTarde] = useState<{ choque: Choque; tuyo: string } | null>(null);
  const escribir = (dato: string, valor: unknown) =>
    dato === "veredicto"
      ? (VEREDICTO[String(valor)] ?? "Sin decidir")
      : dato === "nombre_corto"
        ? typeof valor === "string" && valor
          ? valor
          : `${ficha.nombreCortoFabrica} (de fábrica)`
        : String(valor ?? "");

  /** Una ficha más nueva: el campo enseña el nombre de ahora, salvo lo que se escribió mientras llegaba. */
  function ponerAlDia(
    f: Ficha,
    mandado: string | null,
    visto: NombreSinGuardar = sinGuardar ?? nombreDe(ficha),
    guardo = false,
  ) {
    const escrito = enPantalla.current;
    const queda = nombreAlReleer({ escrito, mandado, guardo, visto, ahora: nombreDe(f) });
    setSinGuardar(queda);
    if (!queda) {
      setBorrador(f.nombreCorto);
      setErrorNombre(null);
    }
    alCambiar(f);
  }
  /** Tras «Dejar lo de ahora», un rechazo o un deshacer tardío: la ficha como está. */
  function releer(mandado = sinGuardar ? null : borrador, visto?: NombreSinGuardar) {
    void soloLeer(fichaDeClave, ficha.clave)
      .catch(siFallaLaAccion(SIN_CONEXION))
      .then((r) => {
        if (r.ok) ponerAlDia(r.valor, mandado, visto);
      });
  }
  async function deshacerCon(
    accion: () => Promise<Resultado<{ ficha: Ficha }>>,
    tuyo: string,
  ): Promise<Resultado<unknown>> {
    const r = await accion().catch(siFallaLaAccion(SIN_CONEXION));
    if (r.ok) alCambiar(r.valor.ficha);
    else if ("choque" in r && r.choque) {
      setTarde({ choque: r.choque, tuyo });
      return { ok: false, error: "Ya no se puede deshacer: alguien lo cambió después." };
    }
    return r;
  }

  function cambiar(
    cambio: CambioClave,
    mensaje: string,
    alTerminar?: (ok: boolean) => void,
    loVisto?: Visto<VistoClave>,
    tras: Choque | null = null,
  ) {
    setEnEquivalencia(false);
    const guardada = vistoDe(estadoGuardado(ficha));
    const delNombre = cambio.nombreCorto !== guardada.nombre_corto;
    const visto =
      loVisto ??
      (delNombre && sinGuardar
        ? congelar({ ...guardada, nombre_corto: sinGuardar.nombre_corto })
        : guardada);
    const version = delNombre && sinGuardar ? sinGuardar.version : ficha.version;
    guardar<ConChoque<ClaveGuardada>>(
      () =>
        guardarClave(ficha.clave, cambio, version, {
          visto,
          clave: claveDe(loQueSeManda(cambio, visto, tras)),
        })
          .catch(siFallaLaAccion(SIN_CONEXION))
          .then((r) => {
            if (esViejo(r)) {
              // Otra persona ya lo cambió y no se sabe qué: se enseña, y volver a guardar es otro guardado.
              guardado({});
              if (delNombre) releer(borrador);
              else releer();
            }
            return apartarChoque(r);
          }),
      (r) => {
        if (r.choque) {
          const { choque } = r;
          setPendiente({
            choque,
            mio: { nombre_corto: cambio.nombreCorto },
            visto: { ...visto },
            descripcion: ficha.clave,
            nombreVisto: { nombre_corto: visto.nombre_corto, version },
            poner: () =>
              cambiar(cambio, mensaje, alTerminar, vistoTrasChoque(visto, choque), choque),
          });
          return null;
        }
        const { ficha: nueva, reemplazo } = r.valor;
        setPendiente(null);
        guardado({});
        if (delNombre) ponerAlDia(nueva, borrador, nombreDe(nueva), true);
        else ponerAlDia(nueva, null);
        // Lo visto es lo que este guardado dejó: lo que otro cambió después no se toca.
        return conDeshacer(mensaje, reemplazo, ({ antes, dejo, version }) =>
          deshacerCon(
            () =>
              guardarClave(nueva.clave, antes, version, {
                visto: congelar(dejo),
                clave: crypto.randomUUID(),
              }),
            escribir("nombre_corto", dejo.nombre_corto),
          ),
        );
      },
      (ok) => {
        if (!ok) setPendiente(null);
        alTerminar?.(ok);
      },
    );
  }

  function guardarNombre() {
    const v = validarNombreCorto(borrador);
    if (!v.ok) {
      setErrorNombre(v.error);
      return;
    }
    setErrorNombre(null);
    const nuevo = v.valor ?? ficha.nombreCortoFabrica;
    // Igual al de ahora, o al que había cuando se escribió: no cambia nada.
    const alEscribir = sinGuardar && (sinGuardar.nombre_corto ?? ficha.nombreCortoFabrica);
    if (nuevo === ficha.nombreCorto || nuevo === alEscribir) {
      setSinGuardar(null);
      setBorrador(ficha.nombreCorto);
      return;
    }
    cambiar(
      { ...estadoGuardado(ficha), nombreCorto: v.valor },
      v.valor === null || v.valor === ficha.nombreCortoFabrica
        ? `Vuelve al nombre de fábrica: «${ficha.nombreCortoFabrica}».`
        : `Nombre corto guardado: «${v.valor}».`,
    );
  }

  function teclaNombre(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      e.currentTarget.blur();
    } else if (e.key === "Escape") {
      setSinGuardar(null);
      setBorrador(ficha.nombreCorto);
      setErrorNombre(null);
    }
  }

  function agregarOtro() {
    if (!nuevoNombre.trim()) return;
    const r = agregarOtroNombre(ficha.otrosNombres, nuevoNombre);
    if (!r.ok) {
      setErrorOtro(r.error);
      return;
    }
    setErrorOtro(null);
    const texto = r.lista[r.lista.length - 1];
    cambiar(
      { ...estadoGuardado(ficha), otrosNombres: r.lista },
      `Ya la encuentran también por «${texto}».`,
      (ok) => ok && setNuevoNombre(""),
    );
  }

  function quitarOtro(nombre: string) {
    cambiar(
      { ...estadoGuardado(ficha), otrosNombres: quitarOtroNombre(ficha.otrosNombres, nombre) },
      `Se quitó «${nombre}».`,
    );
  }

  const veredictoVisto = (otra: string): Veredicto | null =>
    ficha.equivalentes.some((e) => e.clave === otra)
      ? "misma"
      : ficha.distintas.includes(otra)
        ? "distinta"
        : null;

  function equivalencia(
    otra: { clave: string; nombreCorto: string },
    veredicto: Veredicto,
    visto: Visto<{ veredicto: Veredicto | null }> = congelar({
      veredicto: veredictoVisto(otra.clave),
    }),
    tras: Choque | null = null,
  ) {
    setEnEquivalencia(true);
    guardar<ConChoque<EquivalenciaGuardada>>(
      () =>
        marcarEquivalencia(ficha.clave, otra.clave, veredicto, {
          visto,
          clave: claveDe(loQueSeManda({ otra: otra.clave, veredicto }, visto, tras)),
        })
          .catch(siFallaLaAccion(SIN_CONEXION))
          .then((r) => {
            if (esViejo(r)) {
              // Otra persona ya lo cambió y no se sabe qué: se enseña, y volver a guardar es otro guardado.
              guardado({});
              releer();
            }
            return apartarChoque(r);
          }),
      (r) => {
        if (r.choque) {
          const { choque } = r;
          setPendiente({
            choque,
            mio: { veredicto },
            visto: { ...visto },
            titulo: "Alguien ya lo decidió",
            descripcion: `${ficha.nombreCorto} y ${otra.nombreCorto}`,
            poner: () => equivalencia(otra, veredicto, vistoTrasChoque(visto, choque), choque),
          });
          return null;
        }
        const { ficha: nueva, reemplazo } = r.valor;
        setPendiente(null);
        guardado({});
        ponerAlDia(nueva, null);
        if (veredicto === "misma") {
          setBuscandoEquivalente(false);
          setTextoEquivalente("");
        }
        const mensaje =
          veredicto === "misma"
            ? `Es la misma pieza que «${otra.nombreCorto}».`
            : `Ya no se toma como la misma pieza que «${otra.nombreCorto}».`;
        return conDeshacer(mensaje, reemplazo, ({ antes }) =>
          deshacerCon(
            () =>
              marcarEquivalencia(ficha.clave, otra.clave, antes, {
                visto: congelar({ veredicto }),
                clave: crypto.randomUUID(),
              }),
            VEREDICTO[veredicto],
          ),
        );
      },
      (ok) => {
        if (!ok) setPendiente(null);
      },
    );
  }

  const idNombre = `${id}-nombre`;
  const idAyudaNombre = `${id}-ayuda-nombre`;
  const idOtros = `${id}-otros`;
  const idOficial = `${id}-oficial`;
  const resultadosEquivalente = (candidatos.resultados ?? [])
    .filter((r) => !yaEquivalentes.has(r.clave) && r.categoria !== CATEGORIA_PROPIA)
    .slice(0, 6);

  return (
    <div className="flex flex-col gap-5 pb-6">
      <TarjetaDeChoque
        choque={pendiente?.choque ?? null}
        mio={pendiente?.mio}
        visto={pendiente?.visto}
        escribir={escribir}
        textos={
          pendiente?.titulo
            ? { titulo: pendiente.titulo, textoDejar: "Dejarlo así", textoPoner: "Poner lo mío" }
            : undefined
        }
        descripcion={pendiente?.descripcion}
        guardando={ocupado}
        alCerrar={() => {
          // «Usar el de fábrica» también choca por el nombre, pero no deja nada escrito en el campo.
          if (pendiente?.nombreVisto && borrador.trim() !== ficha.nombreCorto)
            setSinGuardar(pendiente.nombreVisto);
          setPendiente(null);
        }}
        alDejar={() => {
          const suelto = pendiente?.nombreVisto ? nombreDeAhora(pendiente.choque) : null;
          setPendiente(null);
          if (suelto === null) return releer();
          const queda = suelto || ficha.nombreCortoFabrica;
          setSinGuardar(null);
          setBorrador(queda);
          releer(queda, { nombre_corto: suelto || null, version: ficha.version });
        }}
        alPoner={() => pendiente?.poner()}
      />
      <ChoqueDeGuardado
        choque={tarde?.choque ?? null}
        modo="deshacer"
        tuyo={tarde?.tuyo ?? ""}
        descripcion={ficha.nombreCorto}
        zona={zona}
        escribir={escribir}
        alCerrar={() => {
          setTarde(null);
          releer();
        }}
      />
      {/* Encabezado: clave, categoría y el nombre corto, que se cambia ahí mismo. */}
      <section
        aria-label="Nombre corto"
        className="esquina-continua flex flex-col gap-1 rounded-grupo bg-superficie px-4 pt-3.5 pb-3 shadow-tarjeta"
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-pie font-semibold text-texto-secundario tabular-nums">
            {ficha.clave} · {ficha.categoria}
          </span>
          {ficha.porRevisar ? (
            <BurbujaIcono
              titulo="Por revisar"
              texto={
                ficha.notaNombre
                  ? `El nombre corto es una propuesta: ${ficha.notaNombre}`
                  : "El nombre corto es una propuesta que conviene confirmar contra el nombre oficial."
              }
            >
              <Insignia tono="naranja" icono="atencion">
                Por revisar
              </Insignia>
            </BurbujaIcono>
          ) : null}
          {ficha.excluidaEn ? (
            <Insignia tono="rojo">Excluida por el IMSS el {fechaLarga(ficha.excluidaEn)}</Insignia>
          ) : null}
          {ficha.oculta ? <Insignia tono="gris">Oculta para médicos</Insignia> : null}
        </div>
        <label htmlFor={idNombre} className="sr-only">
          Nombre corto
        </label>
        <div className="relative flex items-center">
          <input
            id={idNombre}
            value={borrador}
            onChange={(e) => {
              setBorrador(e.currentTarget.value);
              if (errorNombre) setErrorNombre(null);
            }}
            onBlur={guardarNombre}
            onKeyDown={teclaNombre}
            maxLength={80}
            autoComplete="off"
            enterKeyHint="done"
            aria-describedby={idAyudaNombre}
            aria-invalid={errorNombre ? true : undefined}
            className="-mx-2 min-h-11 w-[calc(100%+1rem)] rounded-[10px] bg-transparent px-2 py-1 text-titulo-2 font-bold text-texto outline-none placeholder:text-texto-terciario focus-visible:bg-relleno-suave focus-visible:outline-3 focus-visible:outline-foco [@media(hover:hover)]:hover:bg-relleno-suave"
            placeholder={ficha.nombreCortoFabrica}
          />
          {ocupado ? (
            <span className="absolute right-0">
              <IndicadorActividad />
            </span>
          ) : null}
        </div>
        <p id={idAyudaNombre} className="text-pie text-texto-secundario">
          {errorNombre ? (
            <span className="font-semibold text-rojo-texto" role="alert">
              {errorNombre}
            </span>
          ) : sinGuardar ? (
            <span className="font-semibold text-naranja-texto">Nombre sin guardar</span>
          ) : ficha.nombrePropio ? (
            <>
              Nombre de este servicio. De fábrica: «{ficha.nombreCortoFabrica}».{" "}
              <button
                type="button"
                onClick={() =>
                  cambiar(
                    { ...estadoGuardado(ficha), nombreCorto: null },
                    `Vuelve al nombre de fábrica: «${ficha.nombreCortoFabrica}».`,
                  )
                }
                className="inline-flex min-h-11 items-center font-semibold text-acento focus-visible:outline-3 focus-visible:outline-foco"
              >
                Usar el de fábrica
              </button>
            </>
          ) : (
            "Así la ven y la buscan médicos y residentes. Tócalo para cambiarlo."
          )}
        </p>
      </section>

      {enEquivalencia ? null : avisos}

      {/* Otros nombres con que la buscan: fichas que se agregan y se quitan. */}
      <section aria-labelledby={idOtros} className="flex flex-col">
        <h3
          id={idOtros}
          className="px-4 pb-1.5 text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase"
        >
          Otros nombres con que la buscan
        </h3>
        <div className="esquina-continua flex flex-wrap items-center gap-2 rounded-grupo bg-superficie p-3 shadow-tarjeta">
          <ul role="list" className="contents list-none pl-0" aria-label="Otros nombres">
            {ficha.otrosNombres.map((o) => (
              <li
                key={o}
                className="inline-flex min-h-9 items-center gap-0.5 rounded-full bg-relleno py-0.5 pr-0.5 pl-3 text-subencabezado text-texto"
              >
                {o}
                <button
                  type="button"
                  onClick={() => quitarOtro(o)}
                  disabled={ocupado}
                  aria-label={`Quitar «${o}»`}
                  title={`Quitar «${o}»`}
                  className="relative inline-flex size-8 items-center justify-center rounded-full text-texto-secundario after:absolute after:-inset-1.5 after:content-[''] focus-visible:outline-3 focus-visible:outline-foco active:bg-relleno-fuerte disabled:opacity-40 [@media(hover:hover)]:hover:bg-relleno-fuerte"
                >
                  <Icono nombre="cruz" tamano={13} grosor={2.6} />
                </button>
              </li>
            ))}
          </ul>
          <label className="flex min-w-[12rem] flex-1">
            <span className="sr-only">Agregar otro nombre</span>
            <input
              value={nuevoNombre}
              onChange={(e) => {
                setNuevoNombre(e.currentTarget.value);
                if (errorOtro) setErrorOtro(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  agregarOtro();
                }
              }}
              maxLength={60}
              autoComplete="off"
              enterKeyHint="done"
              placeholder="Agregar y Enter"
              className="min-h-11 w-full rounded-[10px] bg-relleno-suave px-3 text-cuerpo text-texto outline-none placeholder:text-texto-terciario focus-visible:outline-3 focus-visible:outline-foco"
            />
          </label>
        </div>
        <p className="px-4 pt-1.5 text-pie text-texto-secundario">
          {errorOtro ? (
            <span className="font-semibold text-rojo-texto" role="alert">
              {errorOtro}
            </span>
          ) : ficha.otrosPropios ? (
            "Los de este servicio. Médicos y residentes la encuentran también por ellos."
          ) : (
            "Médicos y residentes la encuentran también por ellos."
          )}
        </p>
      </section>

      {/* Es la misma pieza que… */}
      <Lista
        titulo="Es la misma pieza que"
        pie={
          ficha.equivalentes.length
            ? "Cada clave conserva su clave y su precio."
            : "Si otra clave es la misma pieza, márcala aquí."
        }
      >
        {ficha.equivalentes.map((e) => (
          <FilaLista
            key={e.clave}
            onClick={() => alAbrir(e.clave)}
            inicio={
              <span
                aria-hidden="true"
                className="inline-flex size-[30px] shrink-0 items-center justify-center rounded-[8px] bg-relleno text-texto-secundario"
              >
                <Icono nombre="igual" tamano={16} grosor={2.4} />
              </span>
            }
            titulo={e.nombreCorto}
            detalle={e.clave}
            etiqueta={`Abrir ${e.nombreCorto}, ${e.clave}`}
            extremo={
              <button
                type="button"
                onClick={() => equivalencia(e, "distinta")}
                disabled={ocupado}
                className="min-h-11 rounded-[10px] px-3 text-subencabezado font-semibold text-rojo-texto focus-visible:outline-3 focus-visible:outline-foco active:bg-relleno disabled:opacity-40"
                aria-label={`Quitar: ${e.nombreCorto} no es la misma pieza`}
                title="Quitar"
              >
                Quitar
              </button>
            }
          />
        ))}
        {buscandoEquivalente ? (
          <li className="flex flex-col gap-2 px-3 py-3">
            <div className="flex items-center gap-2">
              <label className="relative flex min-w-0 flex-1 items-center">
                <span className="sr-only">Buscar la otra clave</span>
                <Icono
                  nombre="lupa"
                  tamano={16}
                  grosor={2.3}
                  className="pointer-events-none absolute left-3 text-texto-secundario"
                />
                <input
                  type="search"
                  // El buscador se abre para escribir: el foco va directo a él.
                  autoFocus
                  value={textoEquivalente}
                  onChange={(e) => setTextoEquivalente(e.currentTarget.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setBuscandoEquivalente(false);
                      setTextoEquivalente("");
                    }
                  }}
                  autoComplete="off"
                  enterKeyHint="search"
                  placeholder="Nombre o clave de la otra pieza"
                  className="min-h-11 w-full rounded-[10px] bg-relleno-suave pr-3 pl-9 text-cuerpo text-texto outline-none placeholder:text-texto-terciario focus-visible:outline-3 focus-visible:outline-foco [&::-webkit-search-cancel-button]:appearance-none"
                />
              </label>
              <Boton
                variante="plano"
                onClick={() => {
                  setBuscandoEquivalente(false);
                  setTextoEquivalente("");
                }}
              >
                Cancelar
              </Boton>
            </div>
            {candidatos.activa ? (
              candidatos.resultados === null ? (
                <p className="px-1 text-pie text-texto-secundario" role="status">
                  Buscando…
                </p>
              ) : candidatos.error ? (
                <p className="px-1 text-pie font-semibold text-rojo-texto" role="alert">
                  {candidatos.error}
                </p>
              ) : resultadosEquivalente.length === 0 ? (
                <p className="px-1 text-pie text-texto-secundario" role="status">
                  Nada con ese nombre en el catálogo.
                </p>
              ) : (
                <ul
                  role="list"
                  aria-label="Claves para elegir"
                  className="flex list-none flex-col pl-0"
                >
                  {resultadosEquivalente.map((r) => (
                    <li key={r.clave}>
                      <button
                        type="button"
                        onClick={() => equivalencia(r, "misma")}
                        disabled={ocupado}
                        aria-label={`${r.nombreCorto}, ${r.clave}: es la misma pieza`}
                        className="flex min-h-11 w-full items-center gap-3 rounded-[10px] px-2 py-1.5 text-left focus-visible:outline-3 focus-visible:outline-foco active:bg-relleno disabled:opacity-40 [@media(hover:hover)]:hover:bg-relleno-suave"
                      >
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-subencabezado text-texto">
                            {r.nombreCorto}
                          </span>
                          <span className="text-pie text-texto-secundario tabular-nums">
                            {r.clave}
                          </span>
                        </span>
                        <span
                          aria-hidden="true"
                          className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-acento-suave text-acento"
                        >
                          <Icono nombre="mas" tamano={16} grosor={2.6} />
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )
            ) : (
              <p className="px-1 text-pie text-texto-secundario">
                Busca en todo el catálogo de claves.
              </p>
            )}
          </li>
        ) : (
          <FilaLista
            accion
            onClick={() => setBuscandoEquivalente(true)}
            titulo={
              <span className="inline-flex items-center gap-1.5">
                <Icono nombre="mas" tamano={16} grosor={2.6} />
                Agregar una clave que es la misma pieza
              </span>
            }
          />
        )}
      </Lista>

      {enEquivalencia && avisos ? <BarraInferior arriba={avisos} /> : null}

      {/* Nombre oficial, plegado. */}
      <section className="esquina-continua overflow-hidden rounded-grupo bg-superficie shadow-tarjeta">
        <button
          type="button"
          aria-expanded={oficialAbierto}
          aria-controls={idOficial}
          onClick={() => setOficialAbierto((v) => !v)}
          className="flex min-h-12 w-full items-center gap-3 px-4 text-left text-subencabezado font-semibold text-texto focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco active:bg-resaltado"
        >
          <span className="flex-1">Nombre oficial</span>
          <Icono
            nombre="chevron-derecha"
            tamano={17}
            grosor={2.6}
            className={clases(
              "text-texto-cuaternario transition-transform duration-(--duracion-media) ease-resorte motion-reduce:transition-none",
              oficialAbierto && "rotate-90",
            )}
          />
        </button>
        <div id={idOficial} hidden={!oficialAbierto} className="flex flex-col gap-2 px-4 pb-4">
          <p className="text-subencabezado text-texto">{ficha.descripcionCompleta}</p>
          <p className="text-pie text-texto-secundario">
            {ficha.seccion}
            {ficha.unidadMedida ? ` · ${ficha.unidadMedida}` : ""} · Cuadro básico del IMSS, edición
            del {fechaLarga(ficha.edicion)}, página {ficha.pagina}
          </p>
        </div>
      </section>
    </div>
  );
}
