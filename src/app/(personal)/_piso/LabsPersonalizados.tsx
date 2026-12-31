"use client";

import { enOrden, los, TIPOS, useGuardarEnOrden } from "./cierres-en-orden";
import { useState } from "react";
import { fechaEnZona } from "@/lib/dominio/fechas";
import { horaEnZona } from "@/lib/dominio/pendientes-de-hoy";
import { useCuidarDia, useReloj, useUltimo } from "@/componentes/RelojDelHospital";
import { Boton, Campo, clases, FilaCampos, Modal, useZona } from "@/componentes/ui";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import {
  filtrarSugerencias,
  instanteDeToma,
  problemaLaboratorio,
  textoCorto,
  type LabPersonalizado,
  type SugerenciaLaboratorio,
} from "@/lib/dominio/censo";
import { agregarLabAccion, anularLabAccion, corregirLabAccion } from "./acciones-adjuntos";
import { usePiso } from "./contexto";
import { guardarAccion } from "@/lib/navegacion/acciones";

/**
 * Corregir o anular un laboratorio agregado a mano (NT-proBNP, anticuerpos, troponina…). Los
 * nuevos se capturan en su batería (LabsPorBateria): aquí la fecha es la que ya tenía; si se
 * borra, no se guarda (la fecha de toma la pone siempre quien captura).
 */
export function EditarLab({
  abierto,
  lab,
  p,
  sugerencias,
  alCerrar,
  alGuardar,
}: {
  abierto: boolean;
  lab: LabPersonalizado | null;
  p: PacienteDelCenso;
  sugerencias: readonly SugerenciaLaboratorio[];
  alCerrar: () => void;
  alGuardar: () => void;
}) {
  const piso = usePiso();
  const reloj = useReloj();
  const zona = useZona();
  const { cuidar, confirmando } = useCuidarDia();
  const [nombre, setNombre] = useState("");
  const [valor, setValor] = useState("");
  const [unidad, setUnidad] = useState("");
  const [fecha, setFecha] = useState<string>("");
  // Hora opcional: plegada hasta que alguien la pide; vacía = la regla de siempre.
  const [hora, setHora] = useState("");
  const [conHora, setConHora] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [anulando, setAnulando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [ocupado, iniciar] = useGuardarEnOrden();

  // Al abrir: precarga lo que se corrige, o deja todo listo para uno nuevo (fecha de hoy).
  const [abiertoAntes, setAbiertoAntes] = useState(false);
  if (abierto !== abiertoAntes) {
    setAbiertoAntes(abierto);
    if (abierto) {
      setNombre(lab?.nombre ?? "");
      setValor(lab?.valor ?? "");
      setUnidad(lab?.unidad ?? "");
      // La fecha de toma la pone quien captura: al corregir, la que ya tenía; nunca "hoy".
      setFecha(lab ? fechaEnZona(new Date(lab.tomado_en), zona) : "");
      // Al corregir se muestra la hora que ya tenía; uno nuevo empieza sin hora.
      setHora(lab ? horaEnZona(lab.tomado_en, zona) : "");
      setConHora(!!lab);
      setError(null);
      setAnulando(false);
      setMotivo("");
    }
  }

  const coincidencias = nombre
    ? filtrarSugerencias(sugerencias, nombre).filter(
        (s) => s.nombre.toLowerCase() !== (textoCorto(nombre) ?? "").toLowerCase(),
      )
    : sugerencias;
  const unidades = [...new Set(sugerencias.map((s) => s.unidad).filter((u): u is string => !!u))];

  function guardar() {
    if (!fecha) {
      setError("Elige la fecha de la toma");
      return;
    }
    cuidar(enviarLoDeAhora, setError);
  }

  function enviar() {
    const datos = {
      nombre,
      valor,
      unidad: textoCorto(unidad),
      tomadoEn:
        lab &&
        fecha === fechaEnZona(new Date(lab.tomado_en), zona) &&
        (!conHora || hora === horaEnZona(lab.tomado_en, zona))
          ? lab.tomado_en
          : instanteDeToma(fecha, conHora ? hora : null, reloj.ahora(), zona).toISOString(),
    };
    const problema = problemaLaboratorio(
      { ...datos, tomadoEn: new Date(datos.tomadoEn), antes: lab },
      new Date(p.ingreso_en),
      reloj.ahora(),
    );
    if (problema) {
      setError(problema);
      return;
    }
    guardarAccion(
      iniciar,
      {
        nombre: lab ? "Corregir laboratorio" : "Agregar laboratorio",
        accion: (clave: string) =>
          lab
            ? enOrden(corregirLabAccion, { de: () => los(["lab_especial"])(p.estancia_id) })(
                lab.id,
                datos,
                lab.version,
              )
            : enOrden(agregarLabAccion, { de: los(TIPOS.laboratorios) })(
                p.estancia_id,
                datos,
                clave,
              ),
        args: (clave) => [clave],
        datos: [p.estancia_id, lab?.id, lab?.version, datos],
        // Al corregir, la versión ya sería otra: repetirlo diría que lo cambió alguien más.
        repetible: !lab,
      },
      (r) => {
        if (!r.ok) {
          if (r.sesionVencida) piso.revisar(r);
          setError(r.error);
          return;
        }
        piso.avisar({
          titulo: lab ? "Laboratorio corregido" : "Laboratorio agregado",
          mensaje: [textoCorto(nombre), textoCorto(valor), textoCorto(unidad)]
            .filter(Boolean)
            .join(" "),
          icono: "matraz",
          tono: "verde",
        });
        alGuardar();
        alCerrar();
      },
    );
  }

  // Lo que se teclea mientras se confirma la hora entra en este guardado.
  const enviarLoDeAhora = useUltimo(enviar);

  function anular() {
    if (!lab) return;
    guardarAccion(
      iniciar,
      {
        nombre: "Anular laboratorio",
        accion: anularLabAccion,
        args: () => [lab.id, motivo],
        repetible: true,
      },
      (r) => {
        if (!r.ok) {
          if (r.sesionVencida) piso.revisar(r);
          setError(r.error);
          return;
        }
        piso.avisar({
          titulo: "Laboratorio anulado",
          mensaje: lab.nombre,
          icono: "deshacer",
          tono: "acento",
        });
        alGuardar();
        alCerrar();
      },
    );
  }

  return (
    <Modal
      abierto={abierto}
      alCerrar={() => {
        if (!confirmando) alCerrar();
      }}
      titulo={
        anulando ? "Anular laboratorio" : lab ? "Corregir laboratorio" : "Agregar laboratorio"
      }
      descripcion={
        anulando
          ? "No se borra: queda anulado con su motivo y fuera de la ficha."
          : `${p.paciente.nombre} · no entra al semáforo`
      }
      tamano="chico"
      cerrarConVelo={!nombre && !valor}
      acciones={
        anulando ? (
          <>
            <Boton variante="peligro" onClick={anular} cargando={ocupado} disabled={!motivo.trim()}>
              Anular
            </Boton>
            <Boton variante="gris" onClick={() => setAnulando(false)}>
              Cancelar
            </Boton>
          </>
        ) : (
          <>
            <Boton
              onClick={guardar}
              cargando={ocupado || confirmando}
              disabled={!nombre.trim() || !valor.trim()}
            >
              {lab ? "Guardar corrección" : "Guardar"}
            </Boton>
            {lab ? (
              <Boton
                variante="peligro-tintado"
                disabled={confirmando}
                onClick={() => setAnulando(true)}
              >
                Anular…
              </Boton>
            ) : (
              <Boton variante="gris" disabled={confirmando} onClick={alCerrar}>
                Cancelar
              </Boton>
            )}
          </>
        )
      }
    >
      {anulando ? (
        <Campo
          variante="area"
          etiqueta="Motivo"
          rows={2}
          placeholder="Ej. Se capturó en otro paciente"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          error={error ?? undefined}
          maxLength={300}
        />
      ) : (
        <form
          className="flex flex-col gap-3 pb-1"
          onSubmit={(e) => {
            e.preventDefault();
            guardar();
          }}
        >
          <Campo
            etiqueta="Laboratorio"
            placeholder="Ej. NT-proBNP"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            maxLength={60}
            autoFocus={!lab}
            autoComplete="off"
          />
          {/* Sugerencias como lista de renglones bajo el campo (m3): nombre y, a la derecha, su unidad. */}
          {coincidencias.length > 0 ? (
            <div
              className="esquina-continua -mt-1 flex min-w-0 flex-col divide-y divide-separador overflow-hidden rounded-grupo bg-superficie"
              role="group"
              aria-label="Usados en el servicio"
              data-sugerencias-lab=""
            >
              {coincidencias.slice(0, 6).map((s) => (
                <button
                  key={s.nombre}
                  type="button"
                  onClick={() => {
                    setNombre(s.nombre);
                    if (s.unidad && !unidad) setUnidad(s.unidad);
                  }}
                  className={clases(
                    "flex min-h-11 w-full min-w-0 items-center justify-between gap-3 px-4 py-1.5 text-left",
                    "active:bg-resaltado [@media(hover:hover)]:hover:bg-superficie-presionada/60",
                    "focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco",
                  )}
                >
                  <span className="min-w-0 truncate text-cuerpo text-texto">{s.nombre}</span>
                  {s.unidad ? (
                    <span className="shrink-0 text-subencabezado text-texto-secundario">
                      {s.unidad}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          ) : null}
          <div className="grid grid-cols-[1fr_7.5rem] gap-2">
            <Campo
              etiqueta="Valor"
              placeholder="1450, negativo, 1:160…"
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              maxLength={40}
              autoComplete="off"
            />
            <Campo
              etiqueta="Unidad"
              placeholder="pg/mL"
              value={unidad}
              onChange={(e) => setUnidad(e.target.value)}
              maxLength={20}
              autoComplete="off"
              list={`unidades-${p.estancia_id}`}
            />
            <datalist id={`unidades-${p.estancia_id}`}>
              {unidades.map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>
          </div>
          <FilaCampos>
            <Campo
              etiqueta="Fecha de la toma"
              type="date"
              required
              value={fecha}
              max={reloj.hoy}
              onChange={(e) => setFecha(e.target.value)}
              error={error ?? undefined}
            />
            {conHora ? (
              <Campo
                etiqueta="Hora"
                type="time"
                value={hora}
                onChange={(e) => setHora(e.target.value)}
                autoFocus={!lab}
              />
            ) : null}
          </FilaCampos>
          {conHora ? null : (
            <button
              type="button"
              onClick={() => setConHora(true)}
              className="boton-resorte -mt-2 min-h-8 self-start py-1 text-pie text-acento"
            >
              Agregar hora
            </button>
          )}
          {/* Enter guarda (envío implícito); el botón visible es el de abajo. */}
          <button type="submit" hidden tabIndex={-1} aria-hidden="true" />
        </form>
      )}
    </Modal>
  );
}
