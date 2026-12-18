"use client";

import { useCallback, useRef, useState } from "react";
import { Boton, Icono } from "@/componentes/ui";
import { RanurasDeEstudio, type FotoTomada } from "@/componentes/fotos/RanurasDeEstudio";
import { useFotosDeEstudio } from "@/componentes/fotos/useFotosDeEstudio";
import {
  decisionDelResultado,
  resumenDeVistas,
  type EleccionResultado,
} from "@/lib/dominio/censo/estudios-de-imagen";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { decidirResultadoAccion, prepararResultadoAccion } from "@/lib/servidor/quirofano/cierre";
import { Pregunta } from "./Pregunta";

/**
 * «Resultado posquirúrgico · AP y lateral» (1129): entre «Material usado» y «¿Cómo sale?», en el
 * cierre del internado y al completar un cierre viejo. Nunca detiene «Guardar»: se toma la foto de
 * la AP o de la lateral (una basta) y, ya cerrada la cirugía, se suben y cierran su «Estudio de
 * imagen»; «Aún no hay resultado, en espera» lo deja abierto en Piso; «No aplica» (p. ej. lesión
 * tendinosa) no deja pendiente. Sin contestar, el pendiente queda abierto como antes.
 *
 * Va siempre DESPUÉS del cierre (`fn_cerrar_cirugia` no cambia): si la subida falla, la cirugía ya
 * quedó cerrada, el pendiente sigue abierto y se puede reintentar desde la pantalla final.
 */

export type DesenlaceResultado =
  | { tipo: "fotos"; texto: string }
  | { tipo: "en_espera" | "no_aplica" | "sin_contestar" }
  | { tipo: "fallo"; texto: string; reintentable: boolean };

const SIN_RESPUESTA = "No hubo respuesta del servidor.";

/** El estado del bloque y lo que hace al guardar (tras cerrar la cirugía). */
export function useResultadoPosquirurgico() {
  const [eleccion, setEleccion] = useState<EleccionResultado>(null);
  const [fotos, setFotos] = useState<FotoTomada[]>([]);
  // Sin refrescar la ruta: la cirugía ya está cerrada y el refresco cambiaría el formulario (con
  // su pantalla final) por la vista de «Cerrada».
  const subida = useFotosDeEstudio({ refrescar: false });
  const destino = useRef<{ pendienteId: string; estanciaId: string } | null>(null);

  const guardar = useCallback(
    async (cirugiaId: string): Promise<DesenlaceResultado> => {
      const decision = decisionDelResultado(eleccion, fotos.length);
      if (!decision) return { tipo: "sin_contestar" };
      try {
        if (!destino.current) {
          const p = await prepararResultadoAccion(cirugiaId).catch(fallaDeAccionCallada);
          if (!p || !p.ok)
            return { tipo: "fallo", texto: p?.mensaje ?? SIN_RESPUESTA, reintentable: true };
          destino.current = { pendienteId: p.pendienteId, estanciaId: p.estanciaId };
        }
        const pendienteId = destino.current.pendienteId;
        if (decision !== "fotos") {
          const r = await decidirResultadoAccion(pendienteId, decision).catch(fallaDeAccionCallada);
          if (!r || !r.ok)
            return { tipo: "fallo", texto: r?.mensaje ?? SIN_RESPUESTA, reintentable: true };
          return { tipo: decision };
        }
        const ok = await subida.subir(destino.current, fotos, async () => {
          const r = await decidirResultadoAccion(pendienteId, "fotos").catch(fallaDeAccionCallada);
          if (!r) return { ok: false, error: SIN_RESPUESTA };
          return r.ok ? { ok: true } : { ok: false, error: r.mensaje };
        });
        if (!ok) {
          const e = subida.ultimoError();
          return {
            tipo: "fallo",
            texto: e?.texto ?? "No se subieron las fotos.",
            reintentable: e?.reintentable ?? true,
          };
        }
        return { tipo: "fotos", texto: resumenDeVistas(fotos) };
      } catch {
        return { tipo: "fallo", texto: SIN_RESPUESTA, reintentable: true };
      }
    },
    [eleccion, fotos, subida],
  );

  return {
    eleccion,
    fotos,
    subiendo: subida.fase === "subiendo",
    progreso: subida.progreso,
    elegir: (v: EleccionResultado) => setEleccion((x) => (x === v ? null : v)),
    cambiarFotos: (f: FotoTomada[]) => {
      setFotos(f);
      if (f.length) setEleccion(null);
    },
    guardar,
  };
}

export type ResultadoPosquirurgicoEstado = ReturnType<typeof useResultadoPosquirurgico>;

export function BloqueResultado({ r }: { r: ResultadoPosquirurgicoEstado }) {
  return (
    <Pregunta
      titulo="Resultado posquirúrgico · AP y lateral"
      nota="no detiene el guardado"
      id="resultado"
    >
      {r.eleccion ? null : (
        <RanurasDeEstudio
          prefijo="resultado"
          fotos={r.fotos}
          alCambiar={r.cambiarFotos}
          tipos={["rx"]}
        />
      )}
      <div className="cz-yn mt-2" role="group" aria-label="Sin fotos del resultado">
        <button
          type="button"
          id="resultado-en-espera"
          aria-pressed={r.eleccion === "en_espera"}
          onClick={() => r.elegir("en_espera")}
        >
          Aún no hay resultado, en espera
        </button>
        <button
          type="button"
          id="resultado-no-aplica"
          aria-pressed={r.eleccion === "no_aplica"}
          onClick={() => r.elegir("no_aplica")}
        >
          No aplica
        </button>
      </div>
    </Pregunta>
  );
}

/** El renglón de la pantalla final: si «Estudio de imagen» se cerró con fotos o quedó abierto. */
export function renglonResultado(d: DesenlaceResultado): {
  icono: "cheque" | "error";
  texto: string;
  detalle?: string;
} {
  switch (d.tipo) {
    case "fotos":
      return {
        icono: "cheque",
        texto: `Resultado posquirúrgico: ${d.texto}`,
        detalle: "Se cerró «Estudio de imagen» con sus fotos",
      };
    case "no_aplica":
      return {
        icono: "cheque",
        texto: "Estudio de imagen: no aplica",
        detalle: "No queda pendiente en Piso",
      };
    case "en_espera":
      return {
        icono: "cheque",
        texto: "Estudio de imagen: queda abierto en Piso",
        detalle: "Resultado posquirúrgico en espera",
      };
    case "sin_contestar":
      return {
        icono: "cheque",
        texto: "Estudio de imagen: queda abierto en Piso",
        detalle: "Sin fotos del resultado: se suben después",
      };
    case "fallo":
      return {
        icono: "error",
        texto: "No se guardaron las fotos del resultado",
        detalle: `«Estudio de imagen» queda abierto en Piso. ${d.texto}`,
      };
  }
}

/** «Reintentar las fotos» en la pantalla final, si la subida falló y se puede repetir. */
export function ReintentarResultado({
  r,
  desenlace,
  alTerminar,
  cirugiaId,
}: {
  r: ResultadoPosquirurgicoEstado;
  desenlace: DesenlaceResultado;
  alTerminar: (d: DesenlaceResultado) => void;
  cirugiaId: string;
}) {
  const [ocupado, setOcupado] = useState(false);
  if (desenlace.tipo !== "fallo" || !desenlace.reintentable) return null;
  return (
    <div className="mt-3 grid">
      <Boton
        variante="gris"
        tamano="grande"
        cargando={ocupado || r.subiendo}
        disabled={ocupado || r.subiendo}
        onClick={async () => {
          setOcupado(true);
          alTerminar(await r.guardar(cirugiaId));
          setOcupado(false);
        }}
      >
        <Icono nombre="repetir" tamano={16} />
        Reintentar las fotos
      </Boton>
    </div>
  );
}
