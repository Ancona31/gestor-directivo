"use client";

import { useState } from "react";
import { Boton, Campo, FilaLista, Icono, Interruptor, Lista, Modal } from "@/componentes/ui";
import type { CargaPorMedico, EstanciaInvalidada } from "@/lib/datos/censo";
import type { Cama } from "@/lib/datos/censo/camas";
import { ETIQUETA_TRATANTE_MODO, type ModoTratante } from "@/lib/dominio/censo";
import { fechaHoraMerida } from "@/lib/dominio/fechas";
import { useCambios } from "../_componentes/useCambios";
import {
  activarCamaAccion,
  altaCamasAccion,
  editarCamaAccion,
  modoTratanteAccion,
  restituirAccion,
} from "./censo-acciones";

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
    explicacion: "En urgencias sin cama lo lleva quien ingresó; el rol se asigna al darle cama.",
  },
];

/**
 * Lo del censo en Servicio: catálogo de camas del piso, cómo se asigna el médico tratante (con
 * la carga actual de cada médico) e ingresos retirados por error o anulados para restituir.
 */
export function CensoServicio({
  camas,
  carga,
  invalidadas,
}: {
  camas: Cama[];
  carga: CargaPorMedico | null;
  invalidadas: EstanciaInvalidada[];
}) {
  const { guardar, ocupado, avisos } = useCambios();
  const [agregar, setAgregar] = useState(false);
  const [lista, setLista] = useState("");
  const [editando, setEditando] = useState<Cama | null>(null);
  const [nuevoId, setNuevoId] = useState("");
  const activas = camas.filter((c) => c.activa).length;
  const modo = (carga?.modo ?? "quien_ingresa") as ModoTratante;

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

      <Lista
        titulo={`Camas del piso · ${activas} ${activas === 1 ? "activa" : "activas"}`}
        pie="Teclea el identificador tal como se usa en el piso (p. ej. 253 o 305-B); no se valida su lógica. Una cama desactivada deja de contar para la ocupación; nunca se borra."
      >
        {camas.map((c) => (
          <FilaLista
            key={c.id}
            icono="cama"
            colorIcono={c.activa ? "azul" : "gris"}
            titulo={
              <span className={c.activa ? undefined : "text-texto-secundario"}>
                {c.identificador}
              </span>
            }
            accesorio={
              <span className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label={`Renombrar cama ${c.identificador}`}
                  onClick={() => {
                    setNuevoId(c.identificador);
                    setEditando(c);
                  }}
                  className="boton-resorte relative inline-flex size-8 items-center justify-center rounded-full text-acento after:absolute after:-inset-1.5 after:content-[''] hover:bg-relleno"
                >
                  <Icono nombre="lapiz" tamano={16} />
                </button>
                <Interruptor
                  etiquetaAccesible={`Cama ${c.identificador} activa`}
                  checked={c.activa}
                  disabled={ocupado}
                  onChange={(e) => {
                    const activa = e.target.checked;
                    guardar(
                      () => activarCamaAccion(c.id, activa),
                      () => ({
                        mensaje: `Cama ${c.identificador} ${activa ? "activada" : "desactivada"}.`,
                        deshacer: () => activarCamaAccion(c.id, !activa),
                      }),
                    );
                  }}
                />
              </span>
            }
          />
        ))}
        <FilaLista accion titulo="Agregar camas…" onClick={() => setAgregar(true)} />
      </Lista>

      <Lista
        titulo="Cómo se asigna el médico tratante"
        pie="Aplica a urgencias y a pacientes de otro servicio. Consulta externa, reingresos y posquirúrgicos conservan su regla. Reasignar a mano un paciente se hace desde su ficha."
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
        {carga && carga.medicos.length > 0 ? (
          carga.medicos.map((m) => (
            <FilaLista
              key={m.id}
              icono="persona"
              colorIcono={m.ausente ? "gris" : "verde"}
              titulo={m.nombre}
              detalle={
                [
                  m.orden_rol ? `Rol ${m.orden_rol}` : "Fuera del rol",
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
          <FilaLista titulo={<span className="text-texto-secundario">Sin médicos de base</span>} />
        )}
      </Lista>

      <Lista
        titulo="Retirados por error y anulados"
        pie="No cuentan en ninguna estadística. Restituir los devuelve al censo; si su cama ya está ocupada, vuelven en espera de cama."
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

      <Modal
        abierto={agregar}
        alCerrar={() => setAgregar(false)}
        titulo="Agregar camas"
        descripcion="Una, o varias a la vez: pega la lista (una por renglón o separadas por comas)."
        tamano="chico"
        cerrarConVelo={!lista}
        acciones={
          <>
            <Boton onClick={darDeAlta} cargando={ocupado} disabled={!lista.trim()}>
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
          autoFocus
        />
      </Modal>

      <Modal
        abierto={editando !== null}
        alCerrar={() => setEditando(null)}
        titulo={`Cama ${editando?.identificador ?? ""}`}
        descripcion="Cambia cómo se llama. Una cama ocupada no se renombra."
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
              Cancelar
            </Boton>
          </>
        }
      >
        <Campo
          etiqueta="Identificador"
          value={nuevoId}
          onChange={(e) => setNuevoId(e.target.value)}
          autoFocus
        />
      </Modal>
    </div>
  );
}
