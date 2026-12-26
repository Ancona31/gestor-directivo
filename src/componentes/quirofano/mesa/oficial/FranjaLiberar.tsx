"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Boton, Hoja, Icono, type NombreIcono } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import {
  franjaOficial,
  inicialesPaciente,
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
 * cuántas cirugías van y qué les falta, «Liberar e imprimir». Quién modera lo decide la base: a los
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
  const f = franjaOficial(l);
  const ruta = (dia: string) => `${rutaMesa}/oficial?dia=${dia}`;
  const boton = f && (corta ? f.botonCorto : f.boton);

  return (
    <>
      {f && !oculta ? (
        <div className="po-franja" data-franja-oficial={f.estado} role="status">
          <Icono nombre={ICONO[f.estado]} tamano={20} />
          <span className="po-franja-t">
            <b>{f.titulo}</b>
            <small>{f.detalle}</small>
          </span>
          {f.estado === "hecha" ? (
            <button
              type="button"
              className="po-franja-b"
              data-secundario=""
              aria-haspopup="dialog"
              aria-label={`Compartir el enlace del día. ${f.titulo}`}
              onClick={() => guardar.abrirCompartir({ dia: f.dias[0].fecha })}
              data-abrir-compartir=""
            >
              {boton}
            </button>
          ) : (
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
          alBorrador={() => {
            setAbierta(false);
            abrirPapel({
              titulo: f.dias.length > 1 ? "Jornada acumulada" : diaLargo(f.dias[0].fecha),
              dias: f.dias.map((d) => d.fecha),
            });
          }}
        />
      ) : null}
      {papel ? (
        <HojaPapel key={`papel-${papel.n}`} pedido={papel} lectura={leida} fecha={papel.dias[0]} />
      ) : null}
      {compartir ? (
        <HojaCompartir key={`enlace-${compartir.n}`} pedido={compartir} hoy={leida.hoy} />
      ) : null}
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
  alBorrador,
}: {
  abierta: boolean;
  f: FranjaOficial;
  ocupado: boolean;
  ruta: (dia: string) => string;
  alCerrar: () => void;
  alLiberar: (dias: DiaOficial[]) => void;
  alSacar: () => void;
  alBorrador: () => void;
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
      detentes={["completa"]}
      acciones={
        espera ? (
          <Boton
            icono="imprimir"
            variante="gris"
            ancho="movil"
            onClick={alBorrador}
            data-franja-borrador=""
          >
            Imprimir borrador
          </Boton>
        ) : (
          <Boton
            icono="imprimir"
            ancho="movil"
            cargando={ocupado}
            onClick={() => (cambio ? alSacar() : alLiberar(f.dias))}
            data-franja-liberar=""
          >
            {cambio ? `${f.boton} e imprimir` : "Liberar e imprimir"}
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
              <span className="text-acento">Liberar la de hoy e imprimir</span>
            </button>
          </div>
        ) : null}
        <p className="po-nota">
          {espera
            ? "Antes de esa hora solo se imprime como borrador."
            : cambio
              ? "La versión de antes no se altera. El enlace del día, si ya lo compartiste, enseña la nueva."
              : `${
                  faltan.length
                    ? "Lo que falta sale en blanco en la hoja. No impide liberar."
                    : "No falta nada."
                } Queda listo el enlace del día para compartir.`}
        </p>
      </div>
    </Hoja>
  );
}
