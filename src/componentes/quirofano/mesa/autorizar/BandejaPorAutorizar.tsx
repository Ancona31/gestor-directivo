"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Aviso, Boton, Burbuja, Icono, useZona } from "@/componentes/ui";
import { paredEn } from "@/lib/dominio/fechas";
import {
  ACCION_TEXTO,
  cuandoCorto,
  MOTIVOS_NO_AUTORIZAR_TEXTO,
} from "@/lib/dominio/quirofano/mesa/extemporanea";
import type { LecturaMesa, SolicitudPorAutorizar } from "@/lib/dominio/quirofano/mesa/tipos";
import { fallaDeAccion, fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { autorizarAccion } from "@/lib/servidor/quirofano/mesa/extemporanea";
import { ChipServicio } from "../ChipServicio";
import { useLectura } from "./usar-lectura";
import "../mesa.css";
import "./extemporanea.css";
import { leerAparte } from "@/lib/navegacion/fila";

export interface PropsBandejaPorAutorizar {
  lectura: LecturaMesa;
  /** Tocar la cirugía (la mesa abre su ficha). */
  alAbrirCirugia?: (programacionId: string) => void;
}

type Motivo = (typeof MOTIVOS_NO_AUTORIZAR_TEXTO)[number]["motivo"];

/**
 * Bandeja «Por autorizar» del moderador (mesa-decisiones §12): lo que un jefe apartó, movió o
 * liberó después del cierre. Cada solicitud dice qué pide («Apartar» / «Mover de… a…» /
 * «Liberar»), de quién es, quién lo pidió y cuándo, con «Autorizar» y «No autorizar» (este con
 * motivo de un toque). Lo que hace un moderador entra solo y no llega aquí. Solo para moderadores
 * (la base no le da la lista a nadie más).
 */
export function BandejaPorAutorizar({ lectura, alAbrirCirugia }: PropsBandejaPorAutorizar) {
  const router = useRouter();
  const zona = useZona();
  const [hechas, setHechas] = useState<string[]>([]);
  const [motivoDe, setMotivoDe] = useState<string | null>(null);
  const [ocupada, setOcupada] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<{ texto: string; tono: "exito" | "error" } | null>(null);
  const moderador = lectura.rol === "moderador";
  const [leida, recargar] = useLectura(
    () =>
      leerAparte("bandejaDeLaMesa")
        .then((b) => b.porAutorizar)
        .catch(fallaDeAccionCallada),
    moderador,
    `${lectura.generadoEn}|${lectura.porAutorizar}`,
  );
  const lista = leida === undefined ? null : (leida ?? []).filter((x) => !hechas.includes(x.id));

  useEffect(() => {
    if (!mensaje) return;
    const t = setTimeout(() => setMensaje(null), 4000);
    return () => clearTimeout(t);
  }, [mensaje]);

  if (!moderador) return null;
  const servicio = (id: string) => lectura.servicios.find((s) => s.id === id);

  async function decidir(s: SolicitudPorAutorizar, autorizar: boolean, motivo?: Motivo) {
    setOcupada(s.id);
    const r = await autorizarAccion({ solicitudId: s.id, autorizar, motivo }).catch(fallaDeAccion);
    setOcupada(null);
    setMotivoDe(null);
    if (!r) return;
    if (!r.ok) {
      setMensaje({ texto: r.mensaje, tono: "error" });
      recargar();
      return;
    }
    setHechas((l) => [...l, s.id]);
    setMensaje({
      texto: autorizar ? "Autorizado: entra a la oficial." : "No autorizado: regresa como estaba.",
      tono: "exito",
    });
    router.refresh();
  }

  const pendientes = lista ?? [];
  return (
    <section className="mesa-bandeja" aria-label="Por autorizar" data-bandeja-por-autorizar="">
      <div className="mesa-bandeja-titulo">
        <h3 className="min-w-0 flex-1 text-subencabezado font-semibold text-texto-secundario">
          Por autorizar · extemporáneo
        </h3>
        <Burbuja
          cantidad={pendientes.length}
          mostrarCero
          tono={pendientes.length ? "acento" : "neutro"}
          etiqueta={`${pendientes.length} por autorizar`}
        />
      </div>
      {mensaje ? (
        <Aviso tono={mensaje.tono === "error" ? "error" : "exito"} anunciar="cortes">
          {mensaje.texto}
        </Aviso>
      ) : null}
      {lista === null ? null : pendientes.length === 0 ? (
        <p className="flex items-center justify-center gap-2 py-4 text-subencabezado text-texto-secundario">
          <Icono nombre="cheque" tamano={18} />
          Nada por autorizar.
        </p>
      ) : (
        pendientes.map((s) => {
          const sv = servicio(s.servicioHospitalId);
          const c = s.cirugia;
          const ocupado = ocupada === s.id;
          return (
            <article key={s.id} className="mesa-sol" data-solicitud={s.accion}>
              <div className="mesa-sol-fila">
                <span className="mesa-sol-tipo" data-accion={s.accion}>
                  {ACCION_TEXTO[s.accion]}
                </span>
                {sv ? <ChipServicio servicio={sv} tamano="semana" /> : null}
                {c ? (
                  alAbrirCirugia ? (
                    <button
                      type="button"
                      className="text-cuerpo font-semibold text-texto"
                      onClick={() => alAbrirCirugia(s.programacionId)}
                    >
                      {c.paciente.iniciales}
                      {c.paciente.edad != null ? ` · ${c.paciente.edad} a` : ""}
                    </button>
                  ) : (
                    <b className="text-cuerpo">
                      {c.paciente.iniciales}
                      {c.paciente.edad != null ? ` · ${c.paciente.edad} a` : ""}
                    </b>
                  )
                ) : null}
              </div>
              {c ? (
                <p className="text-subencabezado text-texto-secundario break-words">
                  {c.codigo ? <span className="tabular-nums">{c.codigo} </span> : null}
                  {c.complemento}
                </p>
              ) : null}
              {s.accion === "mover" ? (
                <p className="mesa-sol-fila mesa-sol-lugar text-subencabezado">
                  <span className="text-texto-secundario">{s.de}</span>
                  <Icono nombre="flecha-derecha" tamano={14} className="text-texto-secundario" />
                  <b>{s.a}</b>
                </p>
              ) : (
                <p className="mesa-sol-lugar text-subencabezado font-semibold">
                  {s.accion === "liberar" ? (s.de ?? s.a) : s.a}
                </p>
              )}
              <p className="text-pie text-texto-secundario">
                Lo pidió {s.quien} · {cuandoCorto(s.cuando, (d) => paredEn(d, zona))}
              </p>
              {motivoDe === s.id ? (
                <div className="flex flex-col gap-2">
                  <p className="text-pie font-semibold text-texto-secundario">¿Por qué no?</p>
                  <div className="mesa-sol-motivos">
                    {MOTIVOS_NO_AUTORIZAR_TEXTO.map((m) => (
                      <button
                        key={m.motivo}
                        type="button"
                        className="mesa-sol-motivo"
                        disabled={ocupado}
                        onClick={() => void decidir(s, false, m.motivo)}
                      >
                        {m.texto}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="mesa-sol-motivo text-acento"
                      onClick={() => setMotivoDe(null)}
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mesa-sol-acciones">
                  <Boton
                    variante="gris"
                    tamano="compacto"
                    disabled={ocupado}
                    onClick={() => setMotivoDe(s.id)}
                  >
                    No autorizar
                  </Boton>
                  <Boton
                    variante="relleno"
                    tamano="compacto"
                    cargando={ocupado}
                    onClick={() => void decidir(s, true)}
                  >
                    Autorizar
                  </Boton>
                </div>
              )}
            </article>
          );
        })
      )}
    </section>
  );
}
