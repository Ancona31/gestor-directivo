"use client";

import { useState } from "react";
import { Boton, Campo, clases, FilaLista, Interruptor, Lista, Modal } from "@/componentes/ui";
import type { CargaPorMedico, EstanciaInvalidada } from "@/lib/datos/censo";
import type { Cama } from "@/lib/datos/censo/camas";
import {
  ETIQUETA_TRATANTE_MODO,
  LARGO_MAXIMO_CAMA,
  textoUmbral,
  UMBRAL_ANTIGUEDAD_FABRICA,
  VIGENCIA_LABS_FABRICA,
  type ModoTratante,
} from "@/lib/dominio/censo";
import { fechaHoraMerida } from "@/lib/dominio/fechas";
import { useCambios } from "../_componentes/useCambios";
import {
  activarCamaAccion,
  alertaPendientesAccion,
  altaCamasAccion,
  editarCamaAccion,
  modoTratanteAccion,
  restituirAccion,
  unidadesDestinoAccion,
  vigenciaLabsAccion,
} from "./censo-acciones";
import { CorteEntrega } from "./CorteEntrega";
import { UmbralEspera } from "./UmbralEspera";
import { UmbralFuera } from "./UmbralFuera";
import { EspacioAdjuntos } from "./EspacioAdjuntos";
import { LimiteCensos } from "./LimiteCensos";
import { EstiloImpreso } from "./EstiloImpreso";
import type { EstiloImpreso as TipoEstiloImpreso } from "@/lib/dominio/censo/opciones-impreso";
import type { ClaveGrupoPiso } from "@/lib/navegacion/configuracion";

const MODOS: { modo: ModoTratante; explicacion: string }[] = [
  {
    modo: "quien_ingresa",
    explicacion: "El médico de base que hace el ingreso se queda al paciente; el rol no avanza.",
  },
  {
    modo: "rol_al_ingresar",
    explicacion: "Al ingresar se asigna al siguiente médico del rol.",
  },
  {
    modo: "rol_al_asignar_cama",
    explicacion: "Mientras espera cama lo lleva quien ingresó; el rol se asigna al darle cama.",
  },
];

/** Opciones del umbral de pendientes antiguos (un toque); el de fábrica es 72 h. */
const UMBRALES_ANTIGUEDAD = [24, 48, 72, 96, 168];

/** Opciones de vigencia de los laboratorios prequirúrgicos (un toque); la de fábrica es 30 días. */
const VIGENCIAS_LABS = [15, 21, 30, 45, 60];

/**
 * Lo del censo en Servicio: catálogo de camas del piso, cómo se asigna el médico tratante (con
 * la carga actual de cada médico), unidades de destino de los traslados e ingresos retirados por
 * error o anulados para restituir.
 */
export function CensoServicio({
  camas,
  carga,
  invalidadas,
  unidades,
  alertaHoras = UMBRAL_ANTIGUEDAD_FABRICA,
  fueraHoras,
  esperaHoras,
  esperaDelTipo = null,
  corteEntrega,
  vigenciaDias = VIGENCIA_LABS_FABRICA,
  estiloImpreso,
  espacioArchivos,
  espacioMb,
  limiteCensosMb,
  grupo,
}: {
  camas: Cama[];
  carga: CargaPorMedico | null;
  invalidadas: EstanciaInvalidada[];
  /** Lista de unidades de destino (traslado a otra unidad y traslado), en su orden. */
  unidades: string[];
  /** Horas sin resolver a partir de las cuales un pendiente es alerta (0142). */
  alertaHoras?: number;
  /** Horas fuera de la unidad a partir de las cuales se resalta (0166). */
  fueraHoras?: number;
  /** Horas esperando cama a partir de las cuales se resalta (0193). */
  esperaHoras?: number;
  /** El que asigna el tipo de hospital (0205, 0217); null sin tipo elegido. */
  esperaDelTipo?: number | null;
  /** Hora de corte de la entrega de guardia («HH:MM», 0219). */
  corteEntrega?: string;
  /** Días de vigencia de los laboratorios prequirúrgicos desde la toma (0155). */
  vigenciaDias?: number;
  /** Estilo con que abre «Imprimir» del censo para todo el servicio (0360). */
  estiloImpreso?: TipoEstiloImpreso;
  /** Espacio de adjuntos por internamiento (f1, 0660). */
  espacioArchivos?: number;
  espacioMb?: number;
  /** Límite del archivo de censos (m1, 0691). */
  limiteCensosMb?: number;
  /**
   * Configuración › Piso (siete partes): solo lo de ese grupo. Sin él, todo, como siempre.
   */
  grupo?: ClaveGrupoPiso;
}) {
  const ver = (g: ClaveGrupoPiso) => !grupo || grupo === g;
  const { guardar, ocupado, avisos } = useCambios();
  const [agregar, setAgregar] = useState(false);
  const [lista, setLista] = useState("");
  const [editando, setEditando] = useState<Cama | null>(null);
  const [nuevoId, setNuevoId] = useState("");
  const [agregarUnidades, setAgregarUnidades] = useState(false);
  const [listaUnidades, setListaUnidades] = useState("");
  const activas = camas.filter((c) => c.activa).length;
  const modo = (carga?.modo ?? "quien_ingresa") as ModoTratante;

  // Hasta 8 caracteres por cama (0500): lo dice antes de mandar la lista.
  const camasLargas = lista
    .split(/\n+/)
    .map((x) => x.trim())
    .filter((x) => [...x].length > LARGO_MAXIMO_CAMA);

  function darDeAlta() {
    guardar(
      () => altaCamasAccion(lista),
      (n) => ({ mensaje: n === 1 ? "Se agregó 1 cama." : `Se agregaron ${n} camas.` }),
      (ok) => {
        if (ok) {
          setLista("");
          setAgregar(false);
        }
      },
    );
  }

  function guardarUnidades(nueva: string[], mensaje: string, alTerminar?: (ok: boolean) => void) {
    const anterior = unidades;
    guardar(
      () => unidadesDestinoAccion(nueva),
      () => ({ mensaje, deshacer: () => unidadesDestinoAccion(anterior) }),
      alTerminar,
    );
  }

  function agregarALista() {
    const nuevas = listaUnidades
      .split(/\n+/)
      .map((x) => x.trim())
      .filter(Boolean);
    if (!nuevas.length) return;
    guardarUnidades(
      [...unidades, ...nuevas],
      nuevas.length === 1 ? `Se agregó ${nuevas[0]}.` : `Se agregaron ${nuevas.length} unidades.`,
      (ok) => {
        if (ok) {
          setListaUnidades("");
          setAgregarUnidades(false);
        }
      },
    );
  }

  function renombrar() {
    const cama = editando;
    if (!cama) return;
    guardar(
      () => editarCamaAccion(cama.id, nuevoId),
      () => ({
        mensaje: `Cama ${cama.identificador} → ${nuevoId.trim()}.`,
        deshacer: () => editarCamaAccion(cama.id, cama.identificador),
      }),
      (ok) => ok && setEditando(null),
    );
  }

  return (
    <div className="flex flex-col gap-8">
      {avisos}

      {ver("camas") ? (
        <>
          <section className="flex flex-col" aria-labelledby="titulo-camas">
            <h3 id="titulo-camas" className="px-4 pb-1.5 text-pie text-texto-secundario uppercase">
              Camas del piso · {activas} {activas === 1 ? "activa" : "activas"}
            </h3>
            <div className="esquina-continua flex flex-col rounded-grupo bg-superficie">
              {camas.length > 0 ? (
                <ul role="list" className="flex list-none flex-wrap gap-2 p-3 pl-3">
                  {camas.map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setNuevoId(c.identificador);
                          setEditando(c);
                        }}
                        aria-label={`Cama ${c.identificador}${c.activa ? "" : " (desactivada)"}`}
                        className={clases(
                          "boton-resorte inline-flex h-9 min-w-14 items-center justify-center rounded-[0.625rem] px-3 text-subencabezado font-semibold tabular-nums",
                          c.activa
                            ? "bg-relleno text-texto"
                            : "bg-transparent text-texto-secundario line-through ring-1 ring-separador",
                        )}
                      >
                        {c.identificador}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-4 py-3 text-subencabezado text-texto-secundario">
                  Sin catálogo: la carga real y las camas propias se calculan con el número de camas
                  censables.
                </p>
              )}
              <div className="border-t border-separador">
                <button
                  type="button"
                  onClick={() => setAgregar(true)}
                  className="flex min-h-fila w-full items-center justify-center text-cuerpo text-acento"
                >
                  Agregar camas…
                </button>
              </div>
            </div>
            <p className="px-4 pt-1.5 text-pie text-texto-secundario">
              Teclea el identificador tal como se usa en el piso (p. ej. 253 o 305-B); no se valida
              su lógica. Toca una cama para renombrarla o desactivarla: deja de ser cama censable
              (quien esté en ella cuenta como en cama prestada), nunca se borra.
            </p>
          </section>
        </>
      ) : null}

      {ver("camas") ? (
        <>
          <Lista
            titulo="Cómo se asigna el médico tratante"
            pie="Aplica a urgencias y a pacientes de otro servicio, también si es reingreso. Consulta externa y posquirúrgicos conservan su regla. Reasignar a mano un paciente se hace desde su ficha."
          >
            {MODOS.map((m) => (
              <FilaLista
                key={m.modo}
                titulo={ETIQUETA_TRATANTE_MODO[m.modo]}
                detalle={m.explicacion}
                seleccionada={modo === m.modo}
                deshabilitada={ocupado}
                chevron={false}
                onClick={() =>
                  modo !== m.modo &&
                  guardar(
                    () => modoTratanteAccion(m.modo),
                    () => ({
                      mensaje: `Médico tratante: ${ETIQUETA_TRATANTE_MODO[m.modo].toLowerCase()}.`,
                      deshacer: () => modoTratanteAccion(modo),
                    }),
                  )
                }
              />
            ))}
          </Lista>
        </>
      ) : null}

      {ver("alertas") ? (
        <>
          <Lista
            titulo="Pendientes antiguos"
            pie="Un pendiente que pasa de este tiempo sin resolverse se marca en la ficha y en Resumen de piso. Cuenta desde que se pidió: deshacer o volver a pedirlo no lo reinicia."
          >
            {[...new Set([...UMBRALES_ANTIGUEDAD, alertaHoras])]
              .sort((a, b) => a - b)
              .map((h) => (
                <FilaLista
                  key={h}
                  titulo={`Más de ${textoUmbral(h)}`}
                  detalle={h === UMBRAL_ANTIGUEDAD_FABRICA ? "De fábrica" : undefined}
                  seleccionada={alertaHoras === h}
                  deshabilitada={ocupado}
                  chevron={false}
                  onClick={() =>
                    alertaHoras !== h &&
                    guardar(
                      () => alertaPendientesAccion(h),
                      () => ({
                        mensaje: `Pendientes antiguos: más de ${textoUmbral(h)}.`,
                        deshacer: () => alertaPendientesAccion(alertaHoras),
                      }),
                    )
                  }
                />
              ))}
          </Lista>

          <UmbralFuera horas={fueraHoras} />

          <UmbralEspera horas={esperaHoras} delTipo={esperaDelTipo} />
        </>
      ) : null}

      {ver("guardias") ? (
        <>
          <CorteEntrega hora={corteEntrega} />
        </>
      ) : null}

      {ver("impresos") ? (
        <>
          <EstiloImpreso estilo={estiloImpreso} />
        </>
      ) : null}

      {ver("archivo") ? (
        <>
          <EspacioAdjuntos archivos={espacioArchivos} mb={espacioMb} />

          <LimiteCensos mb={limiteCensosMb} />
        </>
      ) : null}

      {ver("laboratorios") ? (
        <>
          <Lista
            titulo="Vigencia de laboratorios prequirúrgicos"
            pie="Desde el día de la toma. Al vencer, el protocolo deja de estar completo, «Programar cirugía» pasa a «Completar protocolo» y vuelve a nacer el pendiente de laboratorios. Solo cuentan los valores capturados, no la foto de la hoja."
          >
            {[...new Set([...VIGENCIAS_LABS, vigenciaDias])]
              .sort((a, b) => a - b)
              .map((d) => (
                <FilaLista
                  key={d}
                  titulo={`${d} días`}
                  detalle={d === VIGENCIA_LABS_FABRICA ? "De fábrica" : undefined}
                  seleccionada={vigenciaDias === d}
                  deshabilitada={ocupado}
                  chevron={false}
                  onClick={() =>
                    vigenciaDias !== d &&
                    guardar(
                      () => vigenciaLabsAccion(d),
                      () => ({
                        mensaje: `Laboratorios vigentes ${d} días.`,
                        deshacer: () => vigenciaLabsAccion(vigenciaDias),
                      }),
                    )
                  }
                />
              ))}
          </Lista>
        </>
      ) : null}

      {ver("camas") ? (
        <>
          <Lista
            titulo="Carga por médico"
            pie={
              carga && (carga.sin_tratante || carga.temporales_sin_base)
                ? [
                    carga.sin_tratante ? `${carga.sin_tratante} sin médico tratante` : null,
                    carga.temporales_sin_base
                      ? `${carga.temporales_sin_base} temporales sin médico de base`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : "Pacientes internados que lleva cada médico de base hoy."
            }
          >
            {carga && carga.medicos.length + carga.ya_no_estan.length > 0 ? (
              [
                ...carga.medicos.map((m) => ({ ...m, esta: true })),
                // Aún llevan pacientes: se cuentan aquí, pero no se ofrecen al reasignar.
                ...carga.ya_no_estan.map((m) => ({
                  ...m,
                  esta: false,
                  orden_rol: null,
                  ausente: false,
                })),
              ].map((m) => (
                <FilaLista
                  key={m.id}
                  icono="persona"
                  colorIcono={m.ausente || !m.esta ? "gris" : "verde"}
                  titulo={m.nombre}
                  detalle={
                    [
                      !m.esta
                        ? "Ya no está en el servicio"
                        : m.orden_rol
                          ? `Rol ${m.orden_rol}`
                          : "Fuera del rol",
                      m.graves ? `${m.graves} ${m.graves === 1 ? "grave" : "graves"}` : null,
                      m.en_evolucion ? `${m.en_evolucion} en evolución` : null,
                      m.temporales ? `${m.temporales} temporales` : null,
                      m.ausente ? "ausente hoy" : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || undefined
                  }
                  valor={`${m.pacientes} ${m.pacientes === 1 ? "paciente" : "pacientes"}`}
                />
              ))
            ) : (
              <FilaLista
                titulo={<span className="text-texto-secundario">Sin médicos de base</span>}
              />
            )}
          </Lista>

          <Lista
            titulo={`Unidades de destino · ${unidades.length}`}
            pie="Se ofrecen al registrar un traslado a otra unidad o un egreso por traslado, siempre con «Otra» para escribirla. Quitar una no cambia los traslados ya registrados."
          >
            {unidades.map((u) => (
              <FilaLista
                key={u}
                icono="edificio"
                colorIcono="azul"
                titulo={u}
                accesorio={
                  <Boton
                    variante="gris"
                    tamano="compacto"
                    disabled={ocupado}
                    aria-label={`Quitar ${u}`}
                    onClick={() =>
                      guardarUnidades(
                        unidades.filter((x) => x !== u),
                        `Se quitó ${u}.`,
                      )
                    }
                  >
                    Quitar
                  </Boton>
                }
              />
            ))}
            {unidades.length === 0 ? (
              <FilaLista
                titulo={
                  <span className="text-texto-secundario">
                    Sin lista: al trasladar se escribe la unidad
                  </span>
                }
              />
            ) : null}
            <FilaLista accion titulo="Agregar unidades…" onClick={() => setAgregarUnidades(true)} />
          </Lista>

          <Lista
            titulo="Retirados por error y anulados"
            pie="No cuentan en ninguna estadística. Restituir los devuelve al censo; si su cama ya está ocupada, vuelven a esperar cama."
          >
            {invalidadas.length === 0 ? (
              <FilaLista titulo={<span className="text-texto-secundario">Ninguno</span>} />
            ) : (
              invalidadas.map((e) => (
                <FilaLista
                  key={e.id}
                  icono="deshacer"
                  colorIcono="gris"
                  titulo={e.nombre}
                  detalle={[
                    e.tipo === "error" ? "Retirado por error" : "Ingreso anulado",
                    e.motivo,
                    fechaHoraMerida(new Date(e.invalidadaEn)),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  accesorio={
                    <Boton
                      variante="tintado"
                      tamano="compacto"
                      disabled={ocupado}
                      onClick={() =>
                        guardar(
                          () => restituirAccion(e.id),
                          () => ({ mensaje: `${e.nombre} volvió al censo.` }),
                        )
                      }
                    >
                      Restituir
                    </Boton>
                  }
                />
              ))
            )}
          </Lista>
        </>
      ) : null}

      <Modal
        abierto={agregar}
        alCerrar={() => setAgregar(false)}
        titulo="Agregar camas"
        descripcion="Una, o varias a la vez: pega la lista (una por renglón o separadas por comas)."
        tamano="chico"
        cerrarConVelo={!lista}
        acciones={
          <>
            <Boton
              onClick={darDeAlta}
              cargando={ocupado}
              disabled={!lista.trim() || camasLargas.length > 0}
            >
              Agregar
            </Boton>
            <Boton variante="gris" onClick={() => setAgregar(false)}>
              Cancelar
            </Boton>
          </>
        }
      >
        <Campo
          variante="area"
          etiqueta="Camas"
          rows={5}
          placeholder={"301-A\n301-B\n302-A"}
          value={lista}
          onChange={(e) => setLista(e.target.value)}
          ayuda={`Cada cama, hasta ${LARGO_MAXIMO_CAMA} caracteres.`}
          error={
            camasLargas.length
              ? `${camasLargas.map((c) => `«${c}»`).join(", ")}: más de ${LARGO_MAXIMO_CAMA} caracteres.`
              : undefined
          }
          autoFocus
        />
      </Modal>

      <Modal
        abierto={agregarUnidades}
        alCerrar={() => setAgregarUnidades(false)}
        titulo="Agregar unidades de destino"
        descripcion="Una o varias: una por renglón. Se agregan al final de la lista."
        tamano="chico"
        cerrarConVelo={!listaUnidades}
        acciones={
          <>
            <Boton onClick={agregarALista} cargando={ocupado} disabled={!listaUnidades.trim()}>
              Agregar
            </Boton>
            <Boton variante="gris" onClick={() => setAgregarUnidades(false)}>
              Cancelar
            </Boton>
          </>
        }
      >
        <Campo
          variante="area"
          etiqueta="Unidades"
          rows={5}
          placeholder={"UMAE de prueba\nHospital General de prueba"}
          value={listaUnidades}
          onChange={(e) => setListaUnidades(e.target.value)}
          autoFocus
        />
      </Modal>

      <Modal
        abierto={editando !== null}
        alCerrar={() => setEditando(null)}
        titulo={`Cama ${editando?.identificador ?? ""}`}
        descripcion="Una cama ocupada no se renombra."
        tamano="chico"
        acciones={
          <>
            <Boton
              onClick={renombrar}
              cargando={ocupado}
              disabled={!nuevoId.trim() || nuevoId.trim() === editando?.identificador}
            >
              Guardar
            </Boton>
            <Boton variante="gris" onClick={() => setEditando(null)}>
              Cerrar
            </Boton>
          </>
        }
      >
        <div className="flex flex-col gap-3 pb-1">
          <Campo
            etiqueta="Identificador"
            value={nuevoId}
            maxLength={LARGO_MAXIMO_CAMA}
            ayuda={`${[...nuevoId.trim()].length} de ${LARGO_MAXIMO_CAMA} caracteres`}
            onChange={(e) => setNuevoId(e.target.value)}
            autoFocus
          />
          {editando ? (
            <Interruptor
              etiqueta="Activa"
              descripcion="Es cama censable (cuenta en la carga real y en las camas propias) y se ofrece al asignar cama."
              checked={editando.activa}
              disabled={ocupado}
              onChange={(e) => {
                const cama = editando;
                const activa = e.target.checked;
                setEditando({ ...cama, activa });
                guardar(
                  () => activarCamaAccion(cama.id, activa),
                  () => ({
                    mensaje: `Cama ${cama.identificador} ${activa ? "activada" : "desactivada"}.`,
                    deshacer: () => activarCamaAccion(cama.id, !activa),
                  }),
                );
              }}
            />
          ) : null}
        </div>
      </Modal>
    </div>
  );
}
