"use client";

import { useId, useMemo, useState, useTransition } from "react";
import {
  Aviso,
  Avatar,
  Boton,
  ControlSegmentado,
  FilaLista,
  Hoja,
  Insignia,
  Lista,
  clasesControl,
} from "@/componentes/ui";
import {
  cuantasNuevas,
  diaCorto,
  lineasDeNombres,
  MAXIMO_PERSONAS,
  nombreSuficiente,
  resumenPrevia,
} from "@/lib/acceso/accesos-jefatura";
import { fechaMerida } from "@/lib/dominio/fechas";
import { iniciales } from "@/lib/dominio/plantilla";
import { agregarPersonas } from "@/lib/servidor/codigos-jefatura";
import type { TiraCodigo } from "../../_acceso/HojaCodigos";
import { revisarPersonasNuevas, type RenglonPrevia } from "./acciones";

type Grupo = "medico_base" | "residente";

const GRUPO: Record<Grupo, string> = { medico_base: "Médico de base", residente: "Residente" };

/**
 * «Agregar personas» (maqueta J, vistas «Agregar personas» y «Vista previa»): pegar o escribir
 * nombres (uno por renglón, hasta 200), grupo y fecha de fin para residentes rotantes → vista previa
 * (app.revisar_personas_nuevas marca a quien ya está) → alta con lo mínimo y un código de la hoja
 * por persona nueva (agregarPersonas). Los códigos vuelven a la pantalla para imprimir la hoja y no
 * se guardan en ningún otro lado.
 */
export function AgregarPersonas({
  abierta,
  alCerrar,
  existentes,
  alAgregar,
}: {
  abierta: boolean;
  alCerrar: () => void;
  /** Nombres que ya se ven en la lista (para el número del botón antes de preguntar). */
  existentes: string[];
  alAgregar: (tiras: TiraCodigo[], cuantas: number) => void;
}) {
  const id = useId();
  const [vista, setVista] = useState<"agregar" | "previa">("agregar");
  const [texto, setTexto] = useState("");
  const [grupo, setGrupo] = useState<Grupo>("residente");
  const [fin, setFin] = useState("");
  const [previa, setPrevia] = useState<RenglonPrevia[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();

  const lineas = useMemo(() => lineasDeNombres(texto), [texto]);
  const nuevasLocal = useMemo(() => cuantasNuevas(lineas, existentes), [lineas, existentes]);
  const hoy = fechaMerida(new Date());
  const ahora = new Date();
  const finDeGrupo = grupo === "residente" && fin ? fin : null;
  const nuevas = (previa ?? []).filter((r) => !r.persona && nombreSuficiente(r.nombre));
  const hasta = diaCorto(new Date(ahora.getTime() + 7 * 86_400_000).toISOString(), ahora);

  function cerrar() {
    alCerrar();
    setVista("agregar");
    setError(null);
  }

  function verPrevia() {
    setError(null);
    if (lineas.length === 0) return setError("Pega la lista de nombres, uno por renglón.");
    if (lineas.length > MAXIMO_PERSONAS)
      return setError("Pega de 1 a 200 nombres, uno por renglón.");
    iniciar(async () => {
      const r = await revisarPersonasNuevas(lineas);
      if (!r.ok) return setError(r.error);
      setPrevia(r.renglones);
      setVista("previa");
    });
  }

  function agregar() {
    setError(null);
    const nombres = nuevas.map((r) => r.nombre);
    iniciar(async () => {
      const r = await agregarPersonas(nombres, grupo, finDeGrupo);
      if (!r.ok) return setError(r.error);
      const tiras = r.personas
        .filter((p) => !p.yaEstaba && p.codigo && p.venceEn)
        .map((p): TiraCodigo => ({
          persona: p.persona,
          nombre: p.nombre,
          grupo: GRUPO[grupo],
          codigo: p.codigo!,
          venceEn: p.venceEn!,
          fin: finDeGrupo,
        }));
      setTexto("");
      setFin("");
      setPrevia(null);
      setVista("agregar");
      alAgregar(tiras, tiras.length);
    });
  }

  const finCorto = finDeGrupo ? diaCorto(`${finDeGrupo}T12:00:00Z`, ahora) : null;

  return (
    <Hoja
      abierto={abierta}
      alCerrar={cerrar}
      titulo={vista === "agregar" ? "Agregar personas" : "Vista previa"}
      tamano="mediano"
      cerrarConGesto={!texto}
      accionIzquierda={
        vista === "agregar" ? (
          <Boton variante="plano" onClick={cerrar}>
            Cancelar
          </Boton>
        ) : (
          <Boton variante="plano" onClick={() => setVista("agregar")}>
            Atrás
          </Boton>
        )
      }
      acciones={
        vista === "agregar" ? (
          <Boton ancho="completo" cargando={ocupado} onClick={verPrevia}>
            {`Vista previa (${nuevasLocal})`}
          </Boton>
        ) : nuevas.length ? (
          <Boton ancho="completo" icono="imprimir" cargando={ocupado} onClick={agregar}>
            Agregar e imprimir hoja de códigos
          </Boton>
        ) : null
      }
    >
      <div className="flex flex-col gap-6 pb-4">
        {error ? (
          <Aviso tono="error" anunciar="urgente">
            {error}
          </Aviso>
        ) : null}
        {vista === "agregar" ? (
          <>
            <div className="flex flex-col gap-2">
              <label htmlFor={`${id}-nombres`} className="px-4 text-pie text-texto-secundario">
                Nombres, uno por renglón
              </label>
              <textarea
                id={`${id}-nombres`}
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                spellCheck={false}
                rows={7}
                className={`${clasesControl} min-h-[168px] resize-y rounded-grupo bg-superficie leading-snug`}
              />
              <p className="px-4 text-pie text-texto-secundario">
                Puedes copiarlos de Excel, de un correo o de WhatsApp.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <div className="esquina-continua flex flex-col divide-y divide-separador overflow-hidden rounded-grupo bg-superficie">
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
                  <span className="text-cuerpo text-texto">Grupo</span>
                  <ControlSegmentado
                    etiqueta="Grupo"
                    opciones={[
                      { valor: "medico_base", etiqueta: "Médico de base" },
                      { valor: "residente", etiqueta: "Residente" },
                    ]}
                    valor={grupo}
                    alCambiar={(v) => setGrupo(v as Grupo)}
                  />
                </div>
                {grupo === "residente" ? (
                  <label className="flex min-h-fila items-center justify-between gap-3 px-4 py-2">
                    <span className="flex flex-col">
                      <span className="text-cuerpo text-texto">Termina el</span>
                      <small className="text-pie text-texto-secundario">
                        Opcional, para rotantes
                      </small>
                    </span>
                    <input
                      type="date"
                      value={fin}
                      min={hoy}
                      onChange={(e) => setFin(e.target.value)}
                      aria-label="Termina el"
                      className="min-h-toque rounded-md bg-relleno px-3 text-cuerpo text-texto tabular-nums"
                    />
                  </label>
                ) : null}
              </div>
              <p className="px-4 text-pie text-texto-secundario">
                Ese día su acceso se apaga solo. Matrícula, guardia y lo demás se completan después
                en Plantilla.
              </p>
            </div>
          </>
        ) : (
          <>
            <Lista aria-label="Vista previa">
              {(previa ?? []).length === 0 ? (
                <FilaLista titulo="No hay nombres. Vuelve y pega la lista." />
              ) : (
                (previa ?? []).map((r) => {
                  const corto = !nombreSuficiente(r.nombre);
                  const ya = Boolean(r.persona);
                  return (
                    <FilaLista
                      key={r.orden}
                      inicio={
                        <Avatar texto={iniciales(r.nombre)} semilla={r.nombre} tamano="chico" />
                      }
                      titulo={r.nombre}
                      detalle={
                        ya
                          ? "Ya está en la plantilla; no se agrega"
                          : corto
                            ? "Escribe el nombre completo; no se agrega"
                            : `${GRUPO[grupo]}${finCorto ? ` · termina el ${finCorto}` : ""}`
                      }
                      accesorio={
                        <Insignia tono={ya || corto ? "amarillo" : "verde"}>
                          {ya ? "Ya está" : corto ? "Revisa" : "Nuevo"}
                        </Insignia>
                      }
                    />
                  );
                })
              )}
            </Lista>
            <p className="px-4 text-pie text-texto-secundario">
              {resumenPrevia(nuevas.length, hasta)}
            </p>
          </>
        )}
      </div>
    </Hoja>
  );
}
