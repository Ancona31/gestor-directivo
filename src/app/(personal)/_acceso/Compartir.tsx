"use client";

import { useRef, useState, useTransition } from "react";
import { Avatar, Aviso, Boton } from "@/componentes/ui";
import { nombreParaTitulo } from "@/lib/acceso/accesos-jefatura";
import type { TipoCodigo } from "@/lib/acceso/codigos";
import { iniciales } from "@/lib/dominio/plantilla";
import { marcarCompartido } from "@/lib/servidor/envio-codigos";
import { guardarAccion } from "@/lib/navegacion/acciones";

/**
 * Compartir un código a mano (maqueta acceso-telegram.html, sección 3): el menú de compartir del
 * teléfono con el mensaje completo ya escrito (dirección, pasos y código; lo arma el servidor), o,
 * en computadora, «copia el mensaje». La app no sabe si de verdad se envió: al volver pregunta
 * «¿Le enviaste su código a …?» y, con «Sí, ya lo envié», lo apunta en la bitácora.
 *
 * El menú de compartir solo se abre en el momento del toque: el mensaje se pide ANTES (al mostrar
 * la pantalla), nunca después del toque.
 */

export type ResultadoCompartir = "compartido" | "cancelado" | "sin_menu";

/** Abre el menú de compartir del teléfono con el texto. «sin_menu»: en computadora no hay. */
export async function compartirMensaje(texto: string): Promise<ResultadoCompartir> {
  const nav = typeof navigator === "undefined" ? null : navigator;
  if (!nav?.share || (nav.canShare && !nav.canShare({ text: texto }))) return "sin_menu";
  try {
    await nav.share({ text: texto });
    return "compartido";
  } catch (e) {
    // El usuario cerró el menú (AbortError); cualquier otro error (permiso): copiar.
    return (e as { name?: string })?.name === "AbortError" ? "cancelado" : "sin_menu";
  }
}

/** Copia al portapapeles; si el navegador no deja, con la selección de respaldo. */
export async function copiarTexto(texto: string, respaldo?: HTMLElement | null): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(texto);
      return true;
    }
  } catch {
    // Sigue con el respaldo.
  }
  try {
    const area = document.createElement("textarea");
    area.value = texto;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    if (ok) return true;
  } catch {
    // Sigue con la selección a la vista.
  }
  if (respaldo) {
    const rango = document.createRange();
    rango.selectNodeContents(respaldo);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(rango);
  }
  return false;
}

export interface PersonaACompartir {
  id: string;
  nombre: string;
  tipo: TipoCodigo;
}

export interface PasoCompartir {
  modo: "copiar" | "volver";
  persona: PersonaACompartir;
  mensaje: string;
}

/**
 * El paso de compartir de una pantalla: `compartir` abre el menú (en el toque) y deja el paso que
 * sigue («volver» tras compartir, «copiar» en computadora); `paso` es lo que hay que pintar.
 */
export function useCompartir() {
  const [paso, setPaso] = useState<PasoCompartir | null>(null);
  async function compartir(persona: PersonaACompartir, mensaje: string) {
    const r = await compartirMensaje(mensaje);
    if (r === "compartido") setPaso({ modo: "volver", persona, mensaje });
    else if (r === "sin_menu") setPaso({ modo: "copiar", persona, mensaje });
  }
  return { paso, compartir, setPaso, cerrar: () => setPaso(null) };
}

/** Pinta el paso de compartir (copiar en computadora, o la pregunta al volver). */
export function VistaCompartir({
  paso,
  alCompartir,
  alPaso,
  alTerminar,
  alAviso,
}: {
  paso: PasoCompartir;
  alCompartir: (persona: PersonaACompartir, mensaje: string) => void;
  alPaso: (paso: PasoCompartir) => void;
  alTerminar: (marcado: boolean) => void;
  alAviso: (texto: string) => void;
}) {
  if (paso.modo === "copiar")
    return (
      <VistaCopiar
        persona={paso.persona}
        mensaje={paso.mensaje}
        alAviso={alAviso}
        alListo={() => alPaso({ ...paso, modo: "volver" })}
      />
    );
  return (
    <VistaAlVolver
      persona={paso.persona}
      alCompartirOtraVez={() => alCompartir(paso.persona, paso.mensaje)}
      alTerminar={alTerminar}
      alAviso={alAviso}
    />
  );
}

/**
 * «Código para Dra. Wendy Recién» en computadora (maqueta 3, «En computadora»): el mensaje a la
 * vista, «Copiar mensaje» y «Listo» (que lleva a la pregunta de «¿Le enviaste…?»).
 */
export function VistaCopiar({
  persona,
  mensaje,
  alAviso,
  alListo,
}: {
  persona: PersonaACompartir;
  mensaje: string;
  alAviso: (texto: string) => void;
  alListo: () => void;
}) {
  const caja = useRef<HTMLDivElement>(null);
  return (
    <div className="flex flex-col gap-5 pb-4" data-vista-compartir="copiar">
      <div className="flex flex-col items-center gap-1.5 pt-2 text-center">
        <h3 className="text-titulo-3 text-balance text-texto">
          Código para {nombreParaTitulo(persona.nombre)}
        </h3>
        <p className="text-subencabezado text-balance text-texto-secundario">
          En computadora no hay menú de compartir: copia el mensaje.
        </p>
      </div>
      <div
        ref={caja}
        data-mensaje-compartir=""
        className="esquina-continua rounded-grupo bg-superficie px-4 py-3 text-subencabezado leading-snug whitespace-pre-line text-texto select-text"
      >
        {mensaje}
      </div>
      <div className="flex flex-col gap-2.5">
        <Boton
          ancho="completo"
          tamano="grande"
          icono="copiar"
          onClick={async () => {
            const ok = await copiarTexto(mensaje, caja.current);
            alAviso(ok ? "Mensaje copiado" : "Selecciona el mensaje y cópialo.");
          }}
        >
          Copiar mensaje
        </Boton>
        <Boton ancho="completo" variante="plano" onClick={alListo}>
          Listo
        </Boton>
      </div>
    </div>
  );
}

/**
 * «¿Le enviaste su código a …?» (maqueta 3, «Al volver»): «Sí, ya lo envié» lo apunta
 * (marcarCompartido), «Compartir otra vez» vuelve a abrir el menú y «Todavía no» lo deja en
 * «Faltan por entregar».
 */
export function VistaAlVolver({
  persona,
  alCompartirOtraVez,
  alTerminar,
  alAviso,
}: {
  persona: PersonaACompartir;
  alCompartirOtraVez: () => void;
  /** `true`: quedó marcado como entregado por quien lo compartió. */
  alTerminar: (marcado: boolean) => void;
  alAviso: (texto: string) => void;
}) {
  const [ocupado, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-6 pb-4" data-vista-compartir="volver">
      <div className="flex flex-col items-center gap-2 pt-6 text-center">
        <Avatar texto={iniciales(persona.nombre)} semilla={persona.id} tamano="grande" />
        <h3 className="text-titulo-3 text-balance text-texto">
          ¿Le enviaste su código a {nombreParaTitulo(persona.nombre)}?
        </h3>
        <p className="text-subencabezado text-texto-secundario">
          Solo para llevar la cuenta de quién falta.
        </p>
      </div>
      {error ? (
        <Aviso tono="error" anunciar="urgente">
          {error}
        </Aviso>
      ) : null}
      <div className="flex flex-col gap-2.5">
        <Boton
          ancho="completo"
          tamano="grande"
          cargando={ocupado}
          onClick={() =>
            guardarAccion(
              iniciar,
              {
                nombre: "Marcar como entregado",
                accion: marcarCompartido,
                args: () => [persona.id, persona.tipo],
                repetible: false,
              },
              (r) => {
                if (!r.ok) return setError(r.error);
                alAviso("Marcado como entregado por ti.");
                alTerminar(true);
              },
            )
          }
        >
          Sí, ya lo envié
        </Boton>
        <Boton ancho="completo" variante="secundario" onClick={alCompartirOtraVez}>
          Compartir otra vez
        </Boton>
        <Boton
          ancho="completo"
          variante="plano"
          onClick={() => {
            alAviso("Sigue en «Faltan por entregar».");
            alTerminar(false);
          }}
        >
          Todavía no
        </Boton>
      </div>
    </div>
  );
}
