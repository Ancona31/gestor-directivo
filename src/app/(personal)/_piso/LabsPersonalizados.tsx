"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { Boton, Campo, Esqueleto, FilaLista, Lista, Modal } from "@/componentes/ui";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import {
  fechaMerida,
  filtrarSugerencias,
  horaMerida,
  instanteDeToma,
  problemaLaboratorio,
  textoCorto,
  type LabPersonalizado,
  type SugerenciaLaboratorio,
} from "@/lib/dominio/censo";
import {
  agregarLabAccion,
  anularLabAccion,
  corregirLabAccion,
  leerLabsAccion,
} from "./acciones-adjuntos";
import { usePiso } from "./contexto";
import { fechaCorta, hora } from "./piezas";

/** AAAA-MM-DD de hoy en Mérida. */
function hoyMerida(): string {
  return fechaMerida();
}

/**
 * Laboratorios agregados a mano (NT-proBNP, anticuerpos, troponina…): nombre, valor tal como se
 * lee, unidad y fecha. Quedan como respaldo y no entran al semáforo. Se corrigen o se anulan con
 * motivo; nunca se borran.
 */
export function LabsPersonalizados({ p }: { p: PacienteDelCenso }) {
  const [labs, setLabs] = useState<LabPersonalizado[] | null>(null);
  const [sugerencias, setSugerencias] = useState<SugerenciaLaboratorio[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editando, setEditando] = useState<LabPersonalizado | "nuevo" | null>(null);

  const cargar = useCallback(async () => {
    const r = await leerLabsAccion(p.estancia_id);
    if (r.ok) {
      setLabs(r.valor.labs);
      setSugerencias(r.valor.sugerencias);
      setError(null);
    } else setError(r.error);
  }, [p.estancia_id]);

  useEffect(() => {
    let vigente = true;
    void leerLabsAccion(p.estancia_id).then((r) => {
      if (!vigente) return;
      if (r.ok) {
        setLabs(r.valor.labs);
        setSugerencias(r.valor.sugerencias);
      } else setError(r.error);
    });
    return () => {
      vigente = false;
    };
  }, [p.estancia_id]);

  return (
    <>
      <Lista
        titulo="Otros laboratorios"
        pie="Agregados a mano como respaldo: no entran al semáforo."
      >
        {error ? (
          <FilaLista titulo={<span className="text-texto-secundario">{error}</span>} />
        ) : !labs ? (
          <li className="px-4 py-3">
            <Esqueleto forma="linea" lineas={2} etiqueta="Cargando laboratorios" />
          </li>
        ) : (
          labs.map((l) => (
            <FilaLista
              key={l.id}
              titulo={l.nombre}
              detalle={`${fechaCorta(l.tomado_en)} ${hora(l.tomado_en)}${l.corregido_en ? " · corregido" : ""}`}
              valor={
                <span className="font-semibold text-texto select-text">
                  {l.valor}
                  {l.unidad ? (
                    <span className="ml-1 font-normal text-texto-secundario">{l.unidad}</span>
                  ) : null}
                </span>
              }
              onClick={() => setEditando(l)}
              etiqueta={`${l.nombre}: ${l.valor}${l.unidad ? ` ${l.unidad}` : ""}. Corregir o anular`}
            />
          ))
        )}
        <FilaLista accion titulo="Agregar laboratorio" onClick={() => setEditando("nuevo")} />
      </Lista>
      <EditarLab
        abierto={editando !== null}
        lab={editando === "nuevo" ? null : editando}
        p={p}
        sugerencias={sugerencias}
        alCerrar={() => setEditando(null)}
        alGuardar={() => void cargar()}
      />
    </>
  );
}

function EditarLab({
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
  const [nombre, setNombre] = useState("");
  const [valor, setValor] = useState("");
  const [unidad, setUnidad] = useState("");
  const [fecha, setFecha] = useState(hoyMerida);
  // Hora opcional: plegada hasta que alguien la pide; vacía = la regla de siempre.
  const [hora, setHora] = useState("");
  const [conHora, setConHora] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [anulando, setAnulando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [clave, setClave] = useState(() => crypto.randomUUID());
  const [ocupado, iniciar] = useTransition();

  // Al abrir: precarga lo que se corrige, o deja todo listo para uno nuevo (fecha de hoy).
  const [abiertoAntes, setAbiertoAntes] = useState(false);
  if (abierto !== abiertoAntes) {
    setAbiertoAntes(abierto);
    if (abierto) {
      setNombre(lab?.nombre ?? "");
      setValor(lab?.valor ?? "");
      setUnidad(lab?.unidad ?? "");
      setFecha(lab ? fechaMerida(new Date(lab.tomado_en)) : hoyMerida());
      // Al corregir se muestra la hora que ya tenía; uno nuevo empieza sin hora.
      setHora(lab ? horaMerida(new Date(lab.tomado_en)) : "");
      setConHora(!!lab);
      setError(null);
      setAnulando(false);
      setMotivo("");
      setClave(crypto.randomUUID());
    }
  }

  const coincidencias = nombre
    ? filtrarSugerencias(sugerencias, nombre).filter(
        (s) => s.nombre.toLowerCase() !== (textoCorto(nombre) ?? "").toLowerCase(),
      )
    : sugerencias;
  const unidades = [...new Set(sugerencias.map((s) => s.unidad).filter((u): u is string => !!u))];

  function guardar() {
    const datos = {
      nombre,
      valor,
      unidad: textoCorto(unidad),
      tomadoEn:
        lab &&
        fecha === fechaMerida(new Date(lab.tomado_en)) &&
        (!conHora || hora === horaMerida(new Date(lab.tomado_en)))
          ? lab.tomado_en
          : instanteDeToma(fecha, conHora ? hora : null).toISOString(),
    };
    const problema = problemaLaboratorio(
      { ...datos, tomadoEn: new Date(datos.tomadoEn) },
      new Date(p.ingreso_en),
    );
    if (problema) {
      setError(problema);
      return;
    }
    iniciar(async () => {
      const r = lab
        ? await corregirLabAccion(lab.id, datos, lab.version)
        : await agregarLabAccion(p.estancia_id, datos, clave);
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
    });
  }

  function anular() {
    if (!lab) return;
    iniciar(async () => {
      const r = await anularLabAccion(lab.id, motivo);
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
    });
  }

  return (
    <Modal
      abierto={abierto}
      alCerrar={alCerrar}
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
            <Boton onClick={guardar} cargando={ocupado} disabled={!nombre.trim() || !valor.trim()}>
              {lab ? "Guardar corrección" : "Guardar"}
            </Boton>
            {lab ? (
              <Boton variante="peligro-tintado" onClick={() => setAnulando(true)}>
                Anular…
              </Boton>
            ) : (
              <Boton variante="gris" onClick={alCerrar}>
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
          {coincidencias.length > 0 ? (
            <div
              className="-mt-1 flex flex-wrap gap-1.5"
              role="group"
              aria-label="Usados en el servicio"
            >
              {coincidencias.slice(0, 6).map((s) => (
                <button
                  key={s.nombre}
                  type="button"
                  onClick={() => {
                    setNombre(s.nombre);
                    if (s.unidad && !unidad) setUnidad(s.unidad);
                  }}
                  className="boton-resorte inline-flex h-8 items-center rounded-full bg-superficie px-3 text-pie text-texto"
                >
                  {s.nombre}
                  {s.unidad ? <span className="ml-1 text-texto-secundario">{s.unidad}</span> : null}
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
          <div className={conHora ? "grid grid-cols-[1fr_7.5rem] gap-2" : undefined}>
            <Campo
              etiqueta="Fecha de la toma"
              type="date"
              required
              value={fecha}
              max={hoyMerida()}
              onChange={(e) => setFecha(e.target.value || hoyMerida())}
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
          </div>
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
