"use client";

import { useId, useState, type ReactNode } from "react";
import { Boton, Icono, Insignia, useVisto } from "@/componentes/ui";
import type { Choque } from "@/lib/dominio/guardado";
import { limpiarTexto } from "@/lib/material/claves";
import {
  CLAVES_JUEGO_MAX,
  dejarEnJuego,
  juegoTrasRechazo,
  NOMBRE_JUEGO_MAX,
  nombreOcupado,
  type ClaveDeJuego,
  vistoDeJuego,
  vistoTrasChoqueDeJuego,
  type JuegoMaterial,
} from "@/lib/material/sistemas";
import { apartarChoque, esViejo, type ConChoque } from "@/lib/material/guardado";
import { loQueSeManda } from "@/lib/material/repetir";
import { versionDeLoVisto } from "@/lib/material/tras-rechazo";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { useCambios } from "../../../jefatura/_componentes/useCambios";
import { ConfirmarAjuste, FilaAjuste, Grupo } from "../proveedores/piezas";
import { TarjetaDeChoque } from "../proveedores/TarjetaDeChoque";
import { useDosValores } from "../proveedores/useDosValores";
import { activarJuego, guardarJuego } from "./acciones";
import { BuscadorDePiezas, CampoBusqueda, FilaPieza } from "./piezas";

const SIN_CONEXION = () => ({
  ok: false as const,
  error: "No hubo conexión. Vuelve a intentarlo.",
});

/**
 * Un juego completo de tornillería («Tornillería 3.5 completa»): su nombre y las piezas que
 * incluye, en orden. Se crea (juego null) o se edita; cambia en todos los sistemas que lo llevan.
 * Nunca queda vacío. Solo tornillería: el instrumental lo trae el proveedor.
 */
export function EditorJuego({
  juego,
  juegos,
  alGuardado,
  alActivado,
  alCancelar,
  aviso,
}: {
  /** Lo que se acaba de hacer, junto a la barra de guardar. */
  aviso?: ReactNode;
  juego: JuegoMaterial | null;
  juegos: readonly JuegoMaterial[];
  alGuardado: (j: JuegoMaterial, mensaje: string) => void;
  /** Se desactivó o reactivó (la lista se vuelve a leer sola). */
  alActivado?: (mensaje: string) => void;
  alCancelar: () => void;
}) {
  const id = useId();
  const { guardar, ocupado, avisos } = useCambios();
  // El juego como estaba al abrirlo, aunque la lista se vuelva a leer mientras se cambia.
  const { visto, clave, guardado } = useVisto(juego?.id ?? "nuevo", vistoDeJuego(juego));
  const [choque, setChoque] = useState<Choque | null>(null);
  /** Lo que se mandó y se rechazó sin decir qué cambió, hasta que la lista traiga el juego de ahora. */
  const [rechazado, setRechazado] = useState<{ nombre: string; version: number } | null>(null);
  const [nombre, setNombre] = useState(juego?.nombre ?? "");
  const [claves, setClaves] = useState<ClaveDeJuego[]>(juego?.claves ?? []);
  const [texto, setTexto] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ajustar, setAjustar] = useState(false);
  if (rechazado && juego && juego.version !== rechazado.version) {
    const queda = juegoTrasRechazo({ nombre, claves }, visto, juego, rechazado.nombre);
    setRechazado(null);
    setNombre(queda.nombre);
    setClaves(queda.claves);
    guardado(queda.visto);
  }
  const activo = juego?.activo ?? true;
  const choca = nombreOcupado(nombre, juegos, juego?.id ?? null);
  const puestas = new Set(claves.map((c) => c.clave));
  const sucio =
    !juego ||
    limpiarTexto(nombre) !== visto.nombre ||
    claves.map((c) => c.clave).join() !== visto.claves.join();
  const nombreDe = (c: unknown) =>
    [...claves, ...(juego?.claves ?? [])].find((x) => x.clave === c)?.nombreCorto ?? String(c);

  /** El juego como quedó: con lo que otra persona agregó mientras tanto. */
  function ponerGuardado(j: JuegoMaterial) {
    setNombre(j.nombre);
    setClaves(j.claves);
    guardado(vistoDeJuego(j));
  }

  function guardarlo(desde = visto, tras: Choque | null = null) {
    const n = limpiarTexto(nombre);
    if (n.length < 2) return setError("Ponle nombre al juego, p. ej. «Tornillería 3.5 completa».");
    // El aviso del nombre repetido ya está a la vista, junto al nombre.
    if (choca) return;
    if (!claves.length)
      return setError("Un juego completo no puede quedar vacío: agrégale al menos una pieza.");
    setError(null);
    const lista = claves.map((c) => c.clave);
    const version = juego ? versionDeLoVisto(desde, vistoDeJuego(juego), juego.version) : 0;
    guardar<ConChoque<JuegoMaterial>>(
      () =>
        guardarJuego(juego?.id ?? null, n, lista, version, {
          visto: juego ? desde : null,
          clave: clave(loQueSeManda({ n, lista }, juego ? desde : null, tras)),
        })
          .catch(siFallaLaAccion(SIN_CONEXION))
          .then((r) => {
            if (esViejo(r)) {
              // La lista se vuelve a leer sola y al llegar se junta; guardar otra vez ya es otro guardado.
              guardado(desde);
              setRechazado({ nombre, version });
            }
            return apartarChoque(r);
          }),
      (r) => {
        setChoque(r.choque);
        if (r.choque) return null;
        const j = r.valor;
        ponerGuardado(j);
        alGuardado(j, juego ? `«${j.nombre}» quedó guardado.` : `«${j.nombre}» quedó creado.`);
        return null;
      },
      (ok) => {
        if (!ok) setChoque(null);
      },
    );
  }
  function dejarLoDeAhora() {
    if (!choque) return;
    // Solo al repetir por mala señal: no hay nada más por guardar.
    if (juego && choque.tipo !== "egresado" && choque.datos.some((d) => d.dato === "claves")) {
      setChoque(null);
      return ponerGuardado(juego);
    }
    const queda = dejarEnJuego({ nombre, claves }, choque);
    const ahora = vistoTrasChoqueDeJuego(visto, choque);
    setChoque(null);
    // Sin nada más cambiado, se ve el juego como está.
    const igual =
      queda.nombre === ahora.nombre &&
      queda.claves.map((c) => c.clave).join() === ahora.claves.join();
    if (igual && juego) return ponerGuardado(juego);
    setNombre(queda.nombre);
    setClaves(queda.claves);
    guardado(ahora);
  }
  function ponerLoMio() {
    if (!choque) return;
    guardarlo(guardado(vistoTrasChoqueDeJuego(visto, choque)), choque);
  }

  // Al chocar se vuelve a leer la lista, y con ella el juego.
  const dosValores = useDosValores("activo", { guardar, ocupado });
  function activarlo() {
    if (!juego) return;
    setAjustar(false);
    dosValores.poner(
      juego,
      !activo,
      (g) => activarJuego(juego.id, !activo, juego.version, g).catch(siFallaLaAccion(SIN_CONEXION)),
      (j) => {
        ponerGuardado(j);
        const m = j.activo
          ? `«${j.nombre}» está activo otra vez.`
          : `«${j.nombre}» quedó desactivado.`;
        alActivado?.(m);
        return alActivado ? null : { mensaje: m };
      },
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <TarjetaDeChoque
        choque={choque}
        mio={{
          nombre: limpiarTexto(nombre),
          orden: claves.map((c) => c.clave),
          claves: claves.map((c) => c.clave),
        }}
        visto={{ nombre: visto.nombre, orden: visto.claves, claves: visto.claves }}
        escribir={(_, v) => (Array.isArray(v) ? v.map(nombreDe).join(", ") : String(v ?? ""))}
        descripcion={juego?.nombre}
        guardando={ocupado}
        alCerrar={() => setChoque(null)}
        alDejar={dejarLoDeAhora}
        alPoner={ponerLoMio}
      />
      {dosValores.tarjeta}
      <section
        aria-label="Juego completo"
        className="esquina-continua flex flex-col gap-1 rounded-grupo bg-superficie px-4 pt-3.5 pb-3 shadow-tarjeta"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Insignia tono="gris" icono="capas">
            Juego completo
          </Insignia>
          {activo ? null : <Insignia tono="gris">Desactivado</Insignia>}
          {juego && juego.sistemas > 0 ? (
            <span className="text-pie text-texto-secundario">
              Lo {juego.sistemas === 1 ? "lleva 1 sistema" : `llevan ${juego.sistemas} sistemas`}:
              el cambio llega a todos.
            </span>
          ) : null}
        </div>
        <label htmlFor={`${id}-nombre`} className="sr-only">
          Nombre del juego
        </label>
        <input
          id={`${id}-nombre`}
          value={nombre}
          onChange={(e) => {
            setNombre(e.currentTarget.value);
            setError(null);
          }}
          maxLength={NOMBRE_JUEGO_MAX}
          autoComplete="off"
          placeholder="p. ej. Tornillería 3.5 completa"
          aria-invalid={choca ? true : undefined}
          className="-mx-2 min-h-11 w-[calc(100%+1rem)] rounded-[10px] bg-transparent px-2 py-1 text-titulo-2 font-bold text-texto outline-none placeholder:font-semibold placeholder:text-texto-terciario focus-visible:bg-relleno-suave focus-visible:outline-3 focus-visible:outline-foco [@media(hover:hover)]:hover:bg-relleno-suave"
        />
        <p className="text-pie text-texto-secundario" role="status">
          {choca ? (
            <span className="font-semibold text-naranja-texto">
              Ya hay un juego que se llama «{choca}». Ponle otro.
            </span>
          ) : (
            "El proveedor sabe que trae todas las medidas de estas piezas."
          )}
        </p>
      </section>

      <section aria-labelledby={`${id}-incluye`} className="flex flex-col">
        <h3
          id={`${id}-incluye`}
          className="px-4 pb-1.5 text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase"
        >
          Qué incluye · {claves.length}
        </h3>
        <div className="esquina-continua flex flex-col rounded-grupo bg-superficie px-3 py-1 shadow-tarjeta">
          {claves.length ? (
            <ul role="list" aria-label="Piezas del juego" className="flex list-none flex-col pl-0">
              {claves.map((c) => (
                <FilaPieza
                  key={c.clave}
                  nombre={c.nombreCorto}
                  detalle={c.clave}
                  accion={
                    <button
                      type="button"
                      onClick={() => setClaves((l) => l.filter((x) => x.clave !== c.clave))}
                      aria-label={`Quitar ${c.nombreCorto} del juego`}
                      title="Quitar del juego"
                      className="flex size-11 shrink-0 items-center justify-center rounded-full text-rojo-texto focus-visible:outline-3 focus-visible:outline-foco active:bg-relleno"
                    >
                      <Icono nombre="cruz" tamano={15} grosor={2.6} />
                    </button>
                  }
                />
              ))}
            </ul>
          ) : (
            <p className="py-4 text-center text-subencabezado text-texto-secundario">
              Sin piezas todavía.
            </p>
          )}
          <div className="flex flex-col gap-1 border-t border-separador py-3">
            <CampoBusqueda
              valor={texto}
              alCambiar={setTexto}
              etiqueta="Buscar una pieza para el juego"
              marcador="Agregar pieza: cortical 3.5…"
            />
            <BuscadorDePiezas
              conPropias
              texto={texto}
              puestas={puestas}
              alAlternar={(r, puesta) =>
                setClaves((l) =>
                  puesta
                    ? l.filter((x) => x.clave !== r.clave)
                    : l.length >= CLAVES_JUEGO_MAX
                      ? l
                      : [...l, { clave: r.clave, nombreCorto: r.nombreCorto, tipoClave: r.tipo }],
                )
              }
            />
          </div>
        </div>
        <p className="px-4 pt-1.5 text-pie text-texto-secundario">
          Solo tornillería y piezas que van completas. El instrumental lo trae el proveedor.
        </p>
      </section>

      {juego ? (
        <section aria-label="Desactivar o reactivar" className="flex flex-col">
          <Grupo>
            <FilaAjuste
              texto={activo ? "Desactivar juego" : "Reactivar juego"}
              destructiva={activo}
              alTocar={() => setAjustar(true)}
              deshabilitada={ocupado || sucio}
            />
          </Grupo>
          <p className="px-4 pt-1.5 text-pie text-texto-secundario">
            {activo
              ? juego.sistemas
                ? `Lo usan ${juego.sistemas === 1 ? "1 sistema" : `${juego.sistemas} sistemas`}: lo siguen llevando.`
                : "Ningún sistema lo usa."
              : "No se ofrece para sistemas nuevos."}
          </p>
          <ConfirmarAjuste
            abierto={ajustar}
            titulo={activo ? "¿Desactivar el juego?" : "¿Reactivar el juego?"}
            accion={activo ? "Desactivar" : "Reactivar"}
            destructiva={activo}
            ocupado={ocupado}
            consecuencias={
              activo
                ? [
                    {
                      icono: "capas",
                      color: "gris",
                      titulo: "Ya no se ofrece para sistemas nuevos",
                    },
                    {
                      icono: "cheque",
                      color: "verde",
                      titulo: juego.sistemas
                        ? `Lo usan ${juego.sistemas === 1 ? "1 sistema" : `${juego.sistemas} sistemas`}`
                        : "Ningún sistema lo usa",
                      detalle: juego.sistemas
                        ? "Lo siguen llevando; el médico lo sigue viendo."
                        : undefined,
                    },
                    {
                      icono: "deshacer",
                      color: "gris",
                      titulo: "Se puede reactivar",
                      detalle: "Nada se borra.",
                    },
                  ]
                : [
                    {
                      icono: "capas",
                      color: "verde",
                      titulo: "Se vuelve a ofrecer para sistemas",
                    },
                  ]
            }
            alConfirmar={activarlo}
            alCerrar={() => setAjustar(false)}
          />
        </section>
      ) : null}

      <div className="sticky bottom-[calc(-7rem-env(safe-area-inset-bottom))] z-10 lg:bottom-0 -mx-4 flex flex-col gap-2 bg-[linear-gradient(to_bottom,transparent,var(--color-fondo)_1rem)] px-4 pt-4 pb-[max(env(safe-area-inset-bottom),0.75rem)] lg:mx-0 lg:px-0">
        {error ? (
          <p className="text-pie font-semibold text-rojo-texto" role="alert">
            {error}
          </p>
        ) : null}
        {avisos ?? aviso}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Boton
            variante="gris"
            onClick={alCancelar}
            disabled={ocupado}
            className="flex-1 sm:flex-none"
          >
            {juego ? "Volver" : "Cancelar"}
          </Boton>
          <Boton
            variante="primario"
            onClick={() => guardarlo()}
            cargando={ocupado}
            textoCargando="Guardando…"
            disabled={!sucio}
            className="min-w-32 flex-1 sm:flex-none"
          >
            {juego ? "Guardar" : "Crear juego"}
          </Boton>
        </div>
      </div>
    </div>
  );
}
