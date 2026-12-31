"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Aviso, Boton, Hoja, Icono, clases, useZona } from "@/componentes/ui";
import { fechaEn } from "@/lib/dominio/fechas";
import { claveDe, type ClaveDeGuardado } from "@/lib/dominio/guardado";
import type { PersonaColegiada } from "@/lib/dominio/quirofano/colegiada-personas";
import {
  RAPIDOS_COMPROMISO,
  TEXTO_MAX_COMPROMISO,
  diasParaCompromiso,
  serviciosDeApoyo,
} from "@/lib/dominio/quirofano/mesa/junta";
import { abrevTurno, jornadaDe } from "@/lib/dominio/quirofano/mesa/horario";
import { diaCorto, lugarTexto } from "@/lib/dominio/quirofano/mesa/textos";
import type { CirugiaMesa, LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { guardarCompromisoAccion } from "@/lib/servidor/quirofano/mesa/junta";
import { leerDirectorioJuntaAccion } from "@/lib/servidor/quirofano/colegiada";
import { ChipServicio } from "../ChipServicio";
import { IconoServicio } from "../iconos/IconoServicio";
import { useCompromisosMesa } from "./contexto";
import { soloLeer } from "@/lib/navegacion/fila";

export interface PropsHojaCompromiso {
  /** null = compromiso «General» (solo desde la vista Compromisos). */
  cirugia: CirugiaMesa | null;
  lectura: LecturaMesa;
  alCerrar(): void;
}

const DIAS_LARGOS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
function diaLargo(fecha: string): string {
  const [a, m, d] = fecha.split("-").map(Number);
  const f = new Date(Date.UTC(a, m - 1, d));
  return `${DIAS_LARGOS[f.getUTCDay()]} ${f.getUTCDate()}`;
}

/**
 * Levantar un compromiso (solo el moderador; mesa-decisiones.md §9, maqueta v6): ya ligado a la
 * cirugía de la ficha (o «General», sin cirugía, a propósito). 1 · el servicio de apoyo que se
 * compromete (con su icono); persona del directorio de ese servicio (opcional); para cuándo (de
 * fábrica, el día de la cirugía); 2 · un toque en un compromiso rápido lo guarda, o se escribe.
 * Monta la hoja abierta: quien la usa la monta al tocar «Compromiso» y la desmonta al cerrar.
 */
export function HojaCompromiso({ cirugia, lectura, alCerrar }: PropsHojaCompromiso) {
  const router = useRouter();
  const compromisos = useCompromisosMesa(lectura);
  const apoyo = useMemo(() => serviciosDeApoyo(lectura.servicios), [lectura.servicios]);
  const servicioQx = cirugia
    ? lectura.servicios.find((s) => s.id === cirugia.servicioHospitalId)
    : undefined;
  const sala = cirugia ? lectura.salas.find((s) => s.id === cirugia.salaId) : undefined;
  const hoy = fechaEn(new Date(), useZona());
  const { dias, porOmision } = diasParaCompromiso(lectura.dias, cirugia?.fecha ?? null, hoy);

  const [resp, setResp] = useState<string | null>(null);
  const [persona, setPersona] = useState<string | null>(null);
  const [para, setPara] = useState(porOmision);
  const [texto, setTexto] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState<string | null>(null);
  // La misma mientras se reintente lo mismo; si cambia lo escrito, es otro compromiso.
  const clave = useRef<ClaveDeGuardado | null>(null);
  const [personas, setPersonas] = useState<PersonaColegiada[] | null>(null);

  useEffect(() => {
    let vivo = true;
    void soloLeer(leerDirectorioJuntaAccion)
      .catch(fallaDeAccionCallada)
      .then((r) => {
        if (vivo) setPersonas(r?.directorio.personas ?? []);
      });
    return () => {
      vivo = false;
    };
  }, []);

  const deResp = (personas ?? []).filter((p) => p.servicioHospitalId === resp);
  const cicloId = compromisos.cicloId ?? lectura.ciclo?.id ?? null;

  async function guardar(t: string) {
    const limpio = t.replace(/\s+/g, " ").trim();
    if (!resp) return setError("Elige el servicio que se compromete.");
    if (!limpio) return setError("Escribe a qué se compromete.");
    if (!cicloId) return setError("No hay una junta abierta.");
    setError(null);
    setGuardando(limpio);
    const datos = {
      cicloId,
      general: !cirugia,
      programacionId: cirugia?.programacionId ?? null,
      responsableServicioHospitalId: resp,
      responsablePersonalId: persona,
      texto: limpio.slice(0, TEXTO_MAX_COMPROMISO),
      paraFecha: para,
    };
    clave.current = claveDe(clave.current, datos, () => crypto.randomUUID());
    const r = await guardarCompromisoAccion({
      id: null,
      datos,
      clave: clave.current.clave,
    }).catch(fallaDeAccionCallada);
    setGuardando(null);
    if (!r) return setError("No se pudo. Vuelve a intentarlo.");
    if (!r.ok) return setError(r.mensaje);
    await compromisos.recargar();
    router.refresh();
    alCerrar();
  }

  const subtitulo = cirugia
    ? [
        servicioQx?.nombre,
        cirugia.paciente.iniciales,
        cirugia.turno && sala
          ? lugarTexto(
              sala.nombre,
              cirugia.fecha,
              cirugia.turno,
              jornadaDe(cirugia.fecha),
              cirugia.espacio,
              false,
              cirugia.turnoCompleto,
            )
          : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "General · sin cirugía";

  return (
    <Hoja
      abierto
      alCerrar={alCerrar}
      titulo="Nuevo compromiso"
      descripcion={subtitulo}
      tamano="mediano"
      cerrarConGesto={!texto}
      acciones={
        <>
          <Boton variante="gris" onClick={alCerrar} ancho="movil">
            Cancelar
          </Boton>
          <Boton
            onClick={() => void guardar(texto)}
            disabled={!resp || !texto.trim()}
            cargando={guardando === texto.replace(/\s+/g, " ").trim() && !!guardando}
            textoCargando="Guardando…"
            ancho="movil"
            data-guardar-compromiso=""
          >
            Guardar
          </Boton>
        </>
      }
    >
      <div className="flex flex-col gap-5" data-hoja-compromiso="">
        {cirugia && servicioQx ? (
          <div className="flex items-start gap-3 rounded-[14px] bg-relleno-suave p-3">
            <span className="shrink-0">
              <ChipServicio servicio={servicioQx} tamano="dia" />
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <b className="text-subencabezado font-semibold break-words">
                {cirugia.codigo ? (
                  <span className="mr-1 tabular-nums">{cirugia.codigo}</span>
                ) : null}
                {cirugia.complemento}
              </b>
              <small className="text-pie text-texto-secundario break-words">
                {[
                  cirugia.paciente.iniciales,
                  cirugia.turno
                    ? `${diaCorto(cirugia.fecha)} · ${abrevTurno(cirugia.turno, jornadaDe(cirugia.fecha))}`
                    : diaCorto(cirugia.fecha),
                  cirugia.cirujano,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
            </span>
          </div>
        ) : null}

        <section className="flex flex-col gap-2">
          <h3 className="text-pie font-semibold text-texto-secundario">1 · Quién se compromete</h3>
          {apoyo.length ? (
            <div
              className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-2"
              role="group"
              aria-label="Servicio responsable"
            >
              {apoyo.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={resp === s.id}
                  onClick={() => {
                    setResp(s.id);
                    setPersona(null);
                    setError(null);
                  }}
                  data-responsable={s.abreviatura}
                  className={clases(
                    "flex min-h-11 min-w-0 items-center gap-2 rounded-[12px] px-3 py-2 text-left text-pie font-semibold transition-transform duration-100 active:scale-[0.97]",
                    resp === s.id
                      ? "bg-texto text-fondo"
                      : "bg-relleno-suave text-texto shadow-[inset_0_0_0_0.5px_var(--color-separador)]",
                  )}
                >
                  <IconoServicio
                    icono={s.icono}
                    tamano={18}
                    etiqueta={s.nombre}
                    className="shrink-0"
                  />
                  <span className="min-w-0 break-words">{s.nombre}</span>
                </button>
              ))}
            </div>
          ) : (
            <Aviso tono="atencion" titulo="Sin servicios de apoyo">
              Marca en Configuración › Mesa qué servicios responden compromisos.
            </Aviso>
          )}
        </section>

        {resp ? (
          <section className="flex flex-col gap-2">
            <h3 className="text-pie font-semibold text-texto-secundario">
              Persona <span className="font-normal text-texto-terciario">· opcional</span>
            </h3>
            {personas === null ? (
              <p className="text-pie text-texto-terciario">Cargando el directorio…</p>
            ) : deResp.length ? (
              <div className="flex flex-wrap gap-2" role="group" aria-label="Persona">
                {deResp.map((p) => (
                  <button
                    key={p.personalId}
                    type="button"
                    aria-pressed={persona === p.personalId}
                    onClick={() => setPersona((x) => (x === p.personalId ? null : p.personalId))}
                    className={clases(
                      "min-h-9 max-w-full rounded-full px-3 py-1.5 text-left text-pie font-medium break-words",
                      persona === p.personalId
                        ? "bg-acento-solido text-sobre-acento"
                        : "bg-relleno-suave text-texto",
                    )}
                  >
                    {p.nombre}
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-pie text-texto-terciario">
                Nadie de ese servicio en el directorio: queda a nombre del servicio.
              </p>
            )}
          </section>
        ) : null}

        <label className="flex flex-col gap-2">
          <span className="text-pie font-semibold text-texto-secundario">Para cuándo</span>
          <select
            value={para}
            onChange={(e) => setPara(e.target.value)}
            className="min-h-11 rounded-[12px] bg-relleno-suave px-3 text-cuerpo text-texto"
            data-para-cuando=""
          >
            {dias.map((d) => (
              <option key={d} value={d}>
                {diaLargo(d)}
                {cirugia?.fecha === d ? " · día de la cirugía" : ""}
              </option>
            ))}
          </select>
        </label>

        <section className="flex flex-col gap-2">
          <h3 className="text-pie font-semibold text-texto-secundario">
            2 · Compromiso{" "}
            <span className="font-normal text-texto-terciario">· un toque lo guarda</span>
          </h3>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Compromiso rápido">
            {RAPIDOS_COMPROMISO.map((t) => (
              <button
                key={t}
                type="button"
                disabled={!resp || !!guardando}
                onClick={() => void guardar(t)}
                data-rapido={t}
                className="inline-flex min-h-9 items-center gap-1 rounded-full bg-acento-suave px-3 py-1.5 text-pie font-semibold text-acento transition-transform duration-100 active:scale-[0.97] disabled:opacity-40"
              >
                <Icono nombre="mas" tamano={14} grosor={2.4} />
                {guardando === t ? "Guardando…" : t}
              </button>
            ))}
          </div>
          <input
            value={texto}
            onChange={(e) => setTexto(e.target.value.slice(0, TEXTO_MAX_COMPROMISO))}
            onKeyDown={(e) => {
              if (e.key === "Enter" && resp && texto.trim()) void guardar(texto);
            }}
            placeholder="O escríbelo: dos paquetes globulares O+"
            aria-label="Compromiso"
            maxLength={TEXTO_MAX_COMPROMISO}
            className="min-h-11 rounded-[12px] bg-relleno-suave px-3 text-cuerpo text-texto placeholder:text-texto-terciario"
            data-texto-compromiso=""
          />
          {!resp ? (
            <p className="text-leyenda text-texto-terciario">Primero elige quién se compromete.</p>
          ) : null}
        </section>

        {error ? (
          <p role="alert" className="text-pie font-medium text-rojo-texto">
            {error}
          </p>
        ) : null}
      </div>
    </Hoja>
  );
}
