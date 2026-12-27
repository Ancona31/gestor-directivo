"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { Boton, Hoja, Icono, Notificacion } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import { RUTA_MI_ACCESO_COLEGIADA } from "@/lib/acceso/colegiada";
import type { EstadoColegiada } from "@/lib/dominio/quirofano/ciclo";
import {
  ORDENES_PENDIENTES,
  ordenarPendientes,
  type CirugiaEnTablero,
  type MisPendientes,
  type OrdenPendientes,
  type PendienteColegiada,
} from "@/lib/dominio/quirofano/colegiada/pendientes";
import { DIAS_SEMANA_CORTOS, diaSemana, fechaLarga, mayuscula } from "@/lib/dominio/quirofano/dia";
import { duracionLarga, horaDeMinuto } from "@/lib/dominio/quirofano/tiempo";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import {
  quitarPendienteAccion,
  regresarAPendientesAccion,
  restaurarPendienteAccion,
} from "@/lib/servidor/quirofano/colegiada-pendientes";
import { congelar } from "@/lib/dominio/guardado";
import {
  textosAlQuitarPendiente,
  vistaDePendiente,
} from "@/lib/dominio/quirofano/choque-pendiente";
import { casilla } from "@/lib/navegacion/pestana";
import { CicloVivo } from "../EncabezadoCiclo";
import { useChoque } from "../useChoque";
import { CodigoYTexto } from "../CodigoYTexto";
import { AlertaQuitarPendiente, HojaPendiente } from "./HojaPendiente";
import { estiloServicio, MarcasPendiente } from "./PiezasPendiente";
import "../quirofano.css";
import "../colegiada.css";
import "./pendientes.css";

/** La dirección del embudo «Anotar cirugía» y de la mesa de la gente de la colegiada. */
export const RUTA_ANOTAR = "/colegiada/anotar";
const RUTA_TABLERO = "/colegiada/tablero";
/** Ya se abrió la mesa sola en esta visita: al volver con «‹» se queda en su inicio. */
const YA_ENTRO = casilla("colegiada:mesa-abierta");

type Aviso = { titulo: string; tono: "verde" | "naranja"; deshacer?: () => void; n: number };

/**
 * El inicio del médico de la colegiada (E4K; maqueta aceptada por Ángel el 17-dic-2026): el ciclo,
 * «Anotar cirugía» (principal) y «Abrir la mesa», la tira de tres pasos, sus
 * «Pendientes de programar» (las de todo su servicio del hospital) con su detalle al tocar, lo de
 * su servicio «Ya en la mesa» y «Mi acceso». Va en el lugar de Quirófano de la vista de Acceso
 * (sin tocarla): «Mi acceso» lleva a sus piezas, que siguen debajo.
 *
 * En el teléfono (maqueta de celular, 22-dic) entra directo a la mesa la primera vez de cada visita
 * (`directo`: sin avisos por ver); «‹» lo regresa aquí, a sus pendientes y su acceso.
 */
export function InicioMedicoColegiada({
  datos,
  ciclo,
  directo = false,
}: {
  datos: MisPendientes;
  ciclo: EstadoColegiada;
  directo?: boolean;
}) {
  const router = useRouter();
  useEffect(() => {
    if (!directo || !window.matchMedia("(max-width: 699px)").matches) return;
    if (YA_ENTRO.leer()) return;
    YA_ENTRO.poner("1");
    // Sin memoria de la visita no se podría volver aquí: se queda en su inicio.
    if (!YA_ENTRO.leer()) return;
    router.push(RUTA_TABLERO);
  }, [directo, router]);
  const [, iniciar] = useTransition();
  const [orden, setOrden] = useState<OrdenPendientes>("dias");
  const [verId, setVerId] = useState<string | null>(null);
  const [verCirugia, setVerCirugia] = useState<string | null>(null);
  const [quitar, setQuitar] = useState<PendienteColegiada | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const choque = useChoque(ciclo.zona);
  const L = useMemo(() => ordenarPendientes(datos.pendientes, orden), [datos.pendientes, orden]);
  const ver = verId ? (datos.pendientes.find((p) => p.id === verId) ?? null) : null;
  const cir = verCirugia
    ? (datos.enTablero.find((c) => c.programacionId === verCirugia) ?? null)
    : null;
  const refrescar = () => iniciar(() => router.refresh());
  const avisar = (a: Omit<Aviso, "n">) => setAviso({ ...a, n: Date.now() });

  const quitarAhora = async (p: PendienteColegiada) => {
    setQuitar(null);
    setVerId(null);
    const r = await choque.guardar({
      envio: [p.id, "quitar", p.version],
      visto: congelar({ cirugia: vistaDePendiente(p) }),
      lanzar: (visto, clave) =>
        quitarPendienteAccion(p.id, p.version, { visto, clave }).catch(fallaDeAccionCallada),
      textos: (c, visto) => textosAlQuitarPendiente(c, visto, p.paciente),
    });
    // Se dejó como la corrigió la otra persona: se enseña así.
    if (r && !r.ok && r.choque) return refrescar();
    if (!r || !r.ok) {
      avisar({ titulo: r?.mensaje ?? "No se pudo. Vuelve a intentarlo.", tono: "naranja" });
      // Cambió desde que se veía: el siguiente toque va sobre lo de ahora.
      if (r?.codigo === "conflicto") refrescar();
      return;
    }
    refrescar();
    avisar({
      titulo: "Quitada de tus pendientes",
      tono: "verde",
      deshacer: () =>
        void choque
          .deshacer({
            envio: [p.id, "restaurar", r.version],
            visto: congelar({ quitada: r.version }),
            lanzar: (visto, clave) =>
              restaurarPendienteAccion(p.id, { visto, clave }).catch(fallaDeAccionCallada),
            textos: () => ({
              tuyo: "Regresarla a tus pendientes",
              ahora: "Otra persona la quitó después",
              descripcion: p.paciente,
            }),
          })
          .then((x) => {
            if (x?.ok || x?.choque) refrescar();
            else avisar({ titulo: x?.mensaje ?? "No se pudo deshacer.", tono: "naranja" });
          }),
    });
  };

  const regresar = async (c: CirugiaEnTablero) => {
    setOcupado(true);
    const r = await regresarAPendientesAccion(c.programacionId, c.version).catch(
      fallaDeAccionCallada,
    );
    setOcupado(false);
    if (!r || !r.ok) {
      avisar({ titulo: r?.mensaje ?? "No se pudo. Vuelve a intentarlo.", tono: "naranja" });
      return;
    }
    setVerCirugia(null);
    refrescar();
    avisar({ titulo: "Regresó a tus pendientes, sin fecha", tono: "verde" });
  };

  return (
    <div className="qx qp-inicio" data-inicio-colegiada="" style={estiloServicio(datos.servicio)}>
      <CicloVivo inicial={ciclo} controles={false} />
      <div className="qp-cols">
        <div className="qp-col">
          <div className="qp-acts">
            <EnlaceTransicion
              href={RUTA_ANOTAR}
              className="qp-act"
              data-principal=""
              data-anotar-cirugia=""
            >
              <span className="qp-act-ic" aria-hidden="true">
                <Icono nombre="mas" tamano={22} />
              </span>
              <span className="qp-act-t">
                <b>Anotar cirugía</b>
                <small>Sin fecha. Después le apartas un espacio en la mesa.</small>
              </span>
              <Icono nombre="chevron-derecha" tamano={17} className="qp-chev" />
            </EnlaceTransicion>
            <EnlaceTransicion href={RUTA_TABLERO} className="qp-act" data-entrada-mesa="">
              <span className="qp-act-ic" aria-hidden="true">
                <Icono nombre="columnas" tamano={22} />
              </span>
              <span className="qp-act-t">
                <b>Abrir la mesa de la colegiada</b>
                <small>Aparta un espacio «+» para tus pendientes.</small>
              </span>
              <Icono nombre="chevron-derecha" tamano={17} className="qp-chev" />
            </EnlaceTransicion>
          </div>
          {L.length ? (
            <div className="qp-pasos" aria-label="Cómo se programa" role="list">
              <div className="qp-paso" data-actual="" role="listitem">
                <span className="qp-n">1</span>
                <span>
                  <b>Anota</b>Sin fecha, las que quieras
                </span>
              </div>
              <div className="qp-paso" role="listitem">
                <span className="qp-n">2</span>
                <span>
                  <b>Aparta</b>Un «+» libre en la mesa
                </span>
              </div>
              <div className="qp-paso" role="listitem">
                <span className="qp-n">3</span>
                <span>
                  <b>La junta</b>La confirma el moderador
                </span>
              </div>
            </div>
          ) : null}
          <section className="qp-sec" aria-label="Pendientes de programar" data-pendientes="">
            <div className="qp-sec-h">
              <h2>Pendientes de programar</h2>
              <span className="qp-cuenta" data-cuenta-pendientes="">
                {L.length}
              </span>
              <span className="qp-gap" />
              {L.length ? (
                <select
                  className="qp-sel"
                  aria-label="Orden"
                  value={orden}
                  onChange={(e) => setOrden(e.target.value as OrdenPendientes)}
                >
                  {ORDENES_PENDIENTES.map((o) => (
                    <option key={o.valor} value={o.valor}>
                      {o.etiqueta}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>
            {L.length ? (
              <>
                {L.map((p) => (
                  <div key={p.id} className="qp-pend" data-pendiente={p.id}>
                    <button
                      type="button"
                      className="qp-abre"
                      aria-label={`Ver ${p.paciente}`}
                      onClick={() => setVerId(p.id)}
                    />
                    <div className="qp-cp">
                      <span className="qp-nom">
                        {p.paciente} <span>{p.edad} años</span>
                      </span>
                      <span className="qp-dx">
                        <CodigoYTexto codigo={p.diagnosticoCie10} texto={p.diagnostico} /> ·{" "}
                        <CodigoYTexto codigo={p.procedimientoCie9} texto={p.procedimiento} />
                      </span>
                      <MarcasPendiente p={p} />
                    </div>
                    <div className="qp-acc">
                      <EnlaceTransicion
                        href={`${RUTA_ANOTAR}?editar=${p.id}`}
                        className="qp-ib"
                        aria-label={`Editar ${p.paciente}`}
                        data-pista="Editar"
                        aria-disabled={p.solicitada || undefined}
                        onClick={(e) => {
                          if (p.solicitada) e.preventDefault();
                        }}
                      >
                        <Icono nombre="lapiz" tamano={18} />
                      </EnlaceTransicion>
                      <button
                        type="button"
                        className="qp-ib"
                        data-rojo=""
                        aria-label={`Quitar ${p.paciente}`}
                        data-pista="Quitar de mis pendientes"
                        disabled={p.solicitada}
                        onClick={() => setQuitar(p)}
                      >
                        <Icono nombre="basura" tamano={18} />
                      </button>
                    </div>
                  </div>
                ))}
                <div className="qp-sec-pie">
                  Las ves tú y los médicos de tu servicio. Toca una para ver todo, editarla o
                  programarla.
                </div>
              </>
            ) : (
              <div className="qp-vacio" data-vacio-pendientes="">
                <div className="qp-vacio-ic" aria-hidden="true">
                  <Icono nombre="documento" tamano={28} />
                </div>
                <h3>Aún no tienes cirugías pendientes</h3>
                <p>Así se programa en la colegiada:</p>
                <ol className="qp-vpasos">
                  <li>
                    <span className="qp-n">1</span>
                    <span>
                      <b>Anota tu cirugía aquí</b>, sin fecha. Puedes anotar varias seguidas.
                    </span>
                  </li>
                  <li>
                    <span className="qp-n">2</span>
                    <span>
                      Abre la <b>mesa de la colegiada</b> y toca un «+» libre: eliges la cirugía.
                    </span>
                  </li>
                  <li>
                    <span className="qp-n">3</span>
                    <span>La hora sale sola por su lugar; la junta la confirma.</span>
                  </li>
                </ol>
                <EnlaceTransicion
                  href={RUTA_ANOTAR}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-acento-solido px-5 text-cuerpo font-semibold text-sobre-acento"
                >
                  <Icono nombre="mas" tamano={18} />
                  Anotar cirugía
                </EnlaceTransicion>
              </div>
            )}
          </section>
        </div>

        <div className="qp-col">
          <section className="qp-sec" aria-label="Ya en la mesa" data-ya-en-tablero="">
            <div className="qp-sec-h">
              <h2>Ya en la mesa</h2>
              <span className="qp-cuenta">{datos.enTablero.length}</span>
            </div>
            {datos.enTablero.length ? (
              datos.enTablero.map((c) => (
                <button
                  key={c.programacionId}
                  type="button"
                  className="qp-prog"
                  data-en-tablero={c.programacionId}
                  onClick={() => setVerCirugia(c.programacionId)}
                >
                  <span className="qp-fch" aria-hidden="true">
                    <small>{mayuscula(DIAS_SEMANA_CORTOS[diaSemana(c.fecha)])}</small>
                    <b>{Number(c.fecha.slice(8))}</b>
                  </span>
                  <span className="qp-prog-t">
                    <b>{c.paciente}</b>
                    <span>
                      <CodigoYTexto codigo={c.procedimientoCie9} texto={c.procedimiento} />
                    </span>
                    <span>
                      {c.sala} · {horaDeMinuto(c.inicioMin)} a{" "}
                      {horaDeMinuto(c.inicioMin + c.duracionMin)}
                    </span>
                    <span className="qp-marcas">
                      <EstadoCirugia c={c} />
                    </span>
                  </span>
                </button>
              ))
            ) : (
              <div className="qp-vacio" style={{ padding: 18 }}>
                <p>Nada todavía. Lo que apartes en la mesa aparece aquí.</p>
              </div>
            )}
          </section>
          <section className="qp-sec" aria-label="Mi acceso">
            <EnlaceTransicion href={RUTA_MI_ACCESO_COLEGIADA} className="qp-fila" data-mi-acceso="">
              <span className="qp-fila-ic" aria-hidden="true">
                <Icono nombre="candado" tamano={17} />
              </span>
              <span className="qp-fila-t">
                Mi acceso
                <small>PIN, huella o cara y mis equipos</small>
              </span>
              <Icono nombre="chevron-derecha" tamano={16} className="qp-chev" />
            </EnlaceTransicion>
          </section>
        </div>
      </div>

      <HojaPendiente
        pendiente={ver}
        alCerrar={() => setVerId(null)}
        principal={
          ver
            ? {
                etiqueta: "Apartar en la mesa",
                alElegir: () => {
                  // La pantalla se conserva al volver (Next 16): la hoja se cierra antes de irse.
                  setVerId(null);
                  router.push(RUTA_TABLERO);
                },
              }
            : null
        }
        alEditar={
          ver
            ? () => {
                setVerId(null);
                router.push(`${RUTA_ANOTAR}?editar=${ver.id}`);
              }
            : null
        }
        alQuitar={ver ? () => setQuitar(ver) : null}
      />

      <Hoja
        abierto={!!cir}
        alCerrar={() => setVerCirugia(null)}
        titulo={cir?.paciente ?? ""}
        tituloLargo
        descripcion={cir?.edad != null ? `${cir.edad} años` : undefined}
        tamano="mediano"
        acciones={
          cir ? (
            <div className="qp-acciones">
              <Boton
                ancho="completo"
                variante="gris"
                onClick={() => {
                  setVerCirugia(null);
                  router.push(`${RUTA_TABLERO}?vista=dia&dia=${cir.fecha}`);
                }}
              >
                <Icono nombre="columnas" tamano={18} />
                Ver en la mesa
              </Boton>
              {cir.fecha > datos.hoy ? (
                <Boton
                  ancho="completo"
                  variante="gris"
                  cargando={ocupado}
                  onClick={() => void regresar(cir)}
                  data-regresar-pendientes=""
                >
                  Regresar a mis pendientes
                </Boton>
              ) : null}
            </div>
          ) : null
        }
      >
        {cir ? (
          <div className="qx qp-bl">
            <dl className="qp-kv">
              <dt>Lugar</dt>
              <dd>
                {mayuscula(fechaLarga(cir.fecha))} · {cir.sala}
              </dd>
              <dt>Horario</dt>
              <dd>
                {horaDeMinuto(cir.inicioMin)} a {horaDeMinuto(cir.inicioMin + cir.duracionMin)} (
                {duracionLarga(cir.duracionMin)})
              </dd>
              <dt>Diagnóstico</dt>
              <dd>
                <CodigoYTexto codigo={cir.diagnosticoCie10} texto={cir.diagnostico} />
              </dd>
              <dt>Operación</dt>
              <dd>
                <CodigoYTexto codigo={cir.procedimientoCie9} texto={cir.procedimiento} />
              </dd>
              <dt>Estado</dt>
              <dd>
                {cir.estado === "propuesta"
                  ? "Propuesta: la autoriza el cierre de la junta"
                  : "Programada"}
              </dd>
            </dl>
          </div>
        ) : null}
      </Hoja>

      {choque.tarjeta}
      <AlertaQuitarPendiente
        pendiente={quitar}
        alCancelar={() => setQuitar(null)}
        alQuitar={(p) => void quitarAhora(p)}
      />
      {aviso ? (
        <Notificacion
          key={aviso.n}
          visible
          alCerrar={() => setAviso(null)}
          titulo={aviso.titulo}
          icono={aviso.tono === "verde" ? "exito" : "atencion"}
          tono={aviso.tono}
          duracion={aviso.deshacer ? 6000 : 3800}
          accion={
            aviso.deshacer
              ? {
                  etiqueta: "Deshacer",
                  alElegir: () => {
                    aviso.deshacer?.();
                    setAviso(null);
                  },
                }
              : undefined
          }
        />
      ) : null}
    </div>
  );
}

function EstadoCirugia({ c }: { c: CirugiaEnTablero }) {
  return c.estado === "propuesta" ? (
    <span className="qp-pl" data-tono="morado" data-estado-cirugia="propuesta">
      Propuesta
    </span>
  ) : (
    <span className="qp-pl" data-tono="programada" data-estado-cirugia="programada">
      Programada
    </span>
  );
}
