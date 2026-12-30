"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Boton, Hoja, Icono, type NombreIcono } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import {
  franjaOficial,
  inicialesPaciente,
  nombreConIniciales,
  msHastaElCambio,
  type EstadoFranja,
  type FranjaOficial,
} from "@/lib/dominio/quirofano/mesa/franja";
import {
  contar,
  diaLargo,
  diaMes,
  faltantes,
  type DiaOficial,
  type LecturaOficial,
} from "@/lib/dominio/quirofano/mesa/oficial";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { leerOficialAccion } from "@/lib/servidor/quirofano/mesa/oficial";
import { HojaCompartir } from "./HojaCompartir";
import { HojaPapel } from "./HojaPapel";
import { useLiberar } from "./usarLiberar";
import "./oficial.css";

const ICONO: Record<EstadoFranja, NombreIcono> = {
  espera: "reloj",
  lista: "documento",
  tarde: "atencion",
  cambio: "lapiz",
  hecha: "cheque",
};

/**
 * Cómo va la programación oficial y qué toca hacer, arriba de Mi servicio y de la Colegiada y solo a
 * moderadores (maqueta aprobada por Ángel el 25-dic). Dos toques para liberar: la franja y, viendo
 * cuántas cirugías van y qué les falta (o qué cambió), «Liberar» o «Publicar versión 2». Publicar solo
 * publica: imprimir y compartir van aparte (Ángel, 30-dic). Quién modera lo decide la base: a los
 * demás no les llega `inicial` y no se pinta nada.
 */
export function FranjaLiberar({
  inicial,
  ...resto
}: {
  /** Lo que leyó el servidor con la pantalla. */
  inicial: LecturaOficial | null;
  /** La mesa desde la que se abre la programación oficial (`…/oficial`). */
  rutaMesa: string;
  /** Cambia cuando la pantalla volvió a leer lo suyo sin pasar por el servidor. */
  clave?: string | number;
  /** El botón corto, donde el entero no cabe. */
  corta?: boolean;
  /** El paciente por su primer nombre; si no, solo iniciales (la mesa). */
  conNombre?: boolean;
  /** Se está arrastrando una cirugía: nada entra, sale ni cambia de alto hasta soltarla. */
  quieto?: boolean;
  /** Se está colocando una cirugía en el teléfono: el calendario ocupa su lugar, para verlo entero. */
  oculta?: boolean;
}) {
  return inicial ? <Franja inicial={inicial} {...resto} /> : null;
}

/** Una respuesta que venía en camino no pisa a otra posterior. */
const masNueva = (a: LecturaOficial, b: LecturaOficial) =>
  Date.parse(b.ahora) >= Date.parse(a.ahora) ? b : a;

function Franja({
  inicial,
  rutaMesa,
  clave = "",
  corta = false,
  conNombre = false,
  quieto = false,
  oculta = false,
}: Omit<Parameters<typeof FranjaLiberar>[0], "inicial"> & { inicial: LecturaOficial }) {
  const [leida, setLeida] = useState(inicial);
  const [deLaPagina, setDeLaPagina] = useState(inicial);
  const [pintada, setPintada] = useState(inicial);
  const [abierta, setAbierta] = useState(false);
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);
  if (inicial !== deLaPagina) {
    setDeLaPagina(inicial);
    setLeida((a) => masNueva(a, inicial));
  }
  if (!quieto && pintada !== leida) setPintada(leida);
  const l = quieto ? pintada : leida;

  const leer = useCallback(
    () =>
      void leerOficialAccion({})
        .catch(fallaDeAccionCallada)
        .then((r) => {
          if (r && vivo.current) setLeida((a) => masNueva(a, r));
        }),
    [],
  );

  // La pantalla se volvió a leer; si llegó con otra carga del servidor, esa ya trae la franja.
  const antes = useRef({ clave, inicial });
  useEffect(() => {
    const a = antes.current;
    antes.current = { clave, inicial };
    if (a.clave !== clave && a.inicial === inicial) leer();
  }, [clave, inicial, leer]);
  // A las 14:00 y a la medianoche cambia sola.
  useEffect(() => {
    const t = window.setTimeout(leer, msHastaElCambio(new Date(leida.ahora), leida.zona));
    return () => window.clearTimeout(t);
  }, [leida.ahora, leida.zona, leer]);

  const guardar = useLiberar(leer);
  const { papel, abrirPapel, compartir, ocupado } = guardar;
  const f = franjaOficial(l, conNombre ? nombreConIniciales : inicialesPaciente);
  const ruta = (dia: string) => `${rutaMesa}/oficial?dia=${dia}`;
  const boton = f && (corta ? f.botonCorto : f.boton);
  // Lo publicado: con cambios sale la versión que sigue en el enlace.
  const imprimir = (dias: DiaOficial[]) =>
    abrirPapel({
      titulo: dias.length > 1 ? "Jornada acumulada" : diaLargo(dias[0].fecha),
      dias: dias.map((d) => d.fecha),
    });
  // En el teléfono, con cambios no caben los tres: imprimir y compartir van en su hoja.
  const aparte = f?.estado === "hecha" || (f?.estado === "cambio" && !corta);

  return (
    <>
      {f && !oculta ? (
        <div className="po-franja" data-franja-oficial={f.estado} role="status">
          <Icono nombre={ICONO[f.estado]} tamano={20} />
          <span className="po-franja-t">
            <b>{f.titulo}</b>
            <small>{f.detalle}</small>
          </span>
          {aparte ? (
            <>
              <button
                type="button"
                className="po-franja-b"
                data-secundario=""
                data-solo-icono={corta ? "" : undefined}
                aria-haspopup="dialog"
                aria-label="Imprimir la programación"
                onClick={() => imprimir(f.dias)}
                data-franja-imprimir=""
              >
                {corta ? <Icono nombre="imprimir" tamano={20} /> : "Imprimir"}
              </button>
              <button
                type="button"
                className="po-franja-b"
                data-secundario=""
                data-solo-icono={corta ? "" : undefined}
                aria-haspopup="dialog"
                aria-label="Compartir la programación"
                onClick={guardar.abrirCompartir}
                data-abrir-compartir=""
              >
                {corta ? <Icono nombre="compartir" tamano={20} /> : "Compartir"}
              </button>
            </>
          ) : null}
          {f.estado === "hecha" ? null : (
            <button
              type="button"
              className="po-franja-b"
              data-secundario={f.estado === "espera" ? "" : undefined}
              aria-haspopup="dialog"
              aria-label={corta ? f.boton : undefined}
              onClick={() => setAbierta(true)}
              data-abrir-liberar=""
            >
              {boton}
            </button>
          )}
        </div>
      ) : null}
      {f && f.estado !== "hecha" ? (
        <HojaLiberar
          abierta={abierta}
          f={f}
          ocupado={ocupado}
          ruta={ruta}
          alCerrar={() => setAbierta(false)}
          alLiberar={(dias) =>
            void guardar.liberar(dias.map((d) => d.fecha)).then((ok) => ok && setAbierta(false))
          }
          alSacar={() => void guardar.sacarVersion(f.dias).then((ok) => ok && setAbierta(false))}
          alImprimir={() => {
            setAbierta(false);
            imprimir(f.dias);
          }}
          alCompartir={
            corta && f.estado === "cambio"
              ? () => {
                  setAbierta(false);
                  guardar.abrirCompartir();
                }
              : null
          }
        />
      ) : null}
      {papel ? (
        <HojaPapel key={`papel-${papel.n}`} pedido={papel} lectura={leida} fecha={papel.dias[0]} />
      ) : null}
      {compartir ? <HojaCompartir key={`enlace-${compartir.n}`} /> : null}
      {guardar.notificacion}
    </>
  );
}

/** Aquí solo iniciales, como la mesa: el nombre completo está en la programación oficial. */
const quien = (paciente: string | null) => (paciente ? inicialesPaciente(paciente) : "Sin nombre");
const salasDe = (d: DiaOficial) => new Set(d.filas.map((x) => x.salaId)).size;

/** El segundo toque: qué va, qué le falta (se señala, no impide liberar) y el botón. */
function HojaLiberar({
  abierta,
  f,
  ocupado,
  ruta,
  alCerrar,
  alLiberar,
  alSacar,
  alImprimir,
  alCompartir,
}: {
  abierta: boolean;
  f: FranjaOficial;
  ocupado: boolean;
  ruta: (dia: string) => string;
  alCerrar: () => void;
  alLiberar: (dias: DiaOficial[]) => void;
  alSacar: () => void;
  alImprimir: () => void;
  /** Con cambios y donde la franja no los trae: «Imprimir» y «Compartir» van aquí. */
  alCompartir: (() => void) | null;
}) {
  const faltan = faltantes(f.dias);
  const espera = f.estado === "espera";
  const cambio = f.estado === "cambio";
  return (
    <Hoja
      abierto={abierta}
      alCerrar={alCerrar}
      titulo={f.tituloHoja}
      descripcion={espera ? f.titulo : undefined}
      estiloTitulo="grande"
      justa
      acciones={
        espera ? (
          <Boton
            icono="imprimir"
            variante="gris"
            ancho="movil"
            onClick={alImprimir}
            data-franja-borrador=""
          >
            Imprimir borrador
          </Boton>
        ) : (
          <Boton
            icono="cheque"
            ancho="movil"
            cargando={ocupado}
            onClick={() => (cambio ? alSacar() : alLiberar(f.dias))}
            data-franja-liberar=""
          >
            {cambio ? f.boton : "Liberar"}
          </Boton>
        )
      }
    >
      <div className="po-hoja" data-hoja-liberar="">
        <div className="po-op">
          {cambio
            ? f.dias.flatMap((d) =>
                d.cambios.map((c) => (
                  <div key={`${d.fecha}|${c.clave}`} className="po-camb">
                    <b>{quien(c.paciente)}</b>
                    {f.dias.length > 1 ? <small>{diaMes(d.fecha)}</small> : null}
                    {c.tipo === "cambio" ? (
                      <>
                        <small>Antes: {c.de}</small>
                        <small>Ahora: {c.a}</small>
                      </>
                    ) : (
                      <small>
                        {c.tipo === "nueva" ? `Se agregó: ${c.a}` : `Ya no va: ${c.de}`}
                      </small>
                    )}
                  </div>
                )),
              )
            : f.dias.map((d) => (
                <div key={d.fecha} className="po-camb" data-dia-por-liberar={d.fecha}>
                  <b>{diaLargo(d.fecha)}</b>
                  <small>
                    {d.filas.length
                      ? `${contar(d.filas.length, "cirugía")} · ${contar(salasDe(d), "sala")}`
                      : "Sin cirugías"}
                  </small>
                </div>
              ))}
          {cambio
            ? null
            : faltan.map((x) => (
                <div key={x.que} className="po-camb" data-tono="naranja" data-le-falta={x.que}>
                  <b>
                    {x.filas.length} sin {x.que}
                  </b>
                  <small>
                    {x.filas
                      .slice(0, 3)
                      .map(({ fecha, fila }) =>
                        [
                          f.dias.length > 1 ? diaMes(fecha) : null,
                          quien(fila.paciente),
                          fila.sala,
                          fila.inicio,
                        ]
                          .filter(Boolean)
                          .join(", "),
                      )
                      .join(" · ")}
                    {x.filas.length > 3 ? ` y ${x.filas.length - 3} más` : ""}
                  </small>
                </div>
              ))}
          <EnlaceTransicion
            href={ruta(f.dias[0].fecha)}
            transicion="avanzar"
            className="po-op-enlace"
            data-ver-oficial=""
          >
            <span>Ver la programación completa</span>
            <Icono nombre="chevron-derecha" tamano={15} />
          </EnlaceTransicion>
        </div>
        {alCompartir ? (
          <div className="po-op" data-franja-aparte="">
            <button type="button" onClick={alImprimir} data-franja-imprimir="">
              <span>
                Imprimir
                <small>La versión publicada, sin los cambios</small>
              </span>
              <Icono nombre="imprimir" tamano={18} />
            </button>
            <button type="button" onClick={alCompartir} data-abrir-compartir="">
              <span>Compartir</span>
              <Icono nombre="compartir" tamano={18} />
            </button>
          </div>
        ) : null}
        {f.hoyAparte.length ? (
          <div className="po-op" data-hoy-aparte="">
            <div className="po-camb">
              <b>La de hoy también falta</b>
              <small>
                {f.hoyAparte.map((d) => contar(d.filas.length, "cirugía")).join("")}. Se libera
                aparte.
              </small>
            </div>
            <button
              type="button"
              disabled={ocupado}
              onClick={() => alLiberar(f.hoyAparte)}
              data-liberar-hoy=""
            >
              <span className="text-acento">Liberar la de hoy</span>
            </button>
          </div>
        ) : null}
        <p className="po-nota">
          {espera
            ? "Antes de esa hora solo se imprime como borrador."
            : cambio
              ? "La versión de antes no se altera. El enlace, si ya lo compartiste, enseña la nueva."
              : `${
                  faltan.length
                    ? "Lo que falta sale en blanco en la hoja. No impide liberar."
                    : "No falta nada."
                } El enlace, si ya lo compartiste, la enseña.`}
        </p>
      </div>
    </Hoja>
  );
}
