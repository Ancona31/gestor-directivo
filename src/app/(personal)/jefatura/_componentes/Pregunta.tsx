"use client";

import { useState, type FormEvent } from "react";
import { Boton, Campo, GrupoOpciones, Modal, type OpcionGrupo } from "@/componentes/ui";

export type DefinicionPregunta =
  | {
      tipo: "texto";
      valor: string;
      marcador?: string;
      autocompletar?: string;
      teclado?: "numeric" | "text";
    }
  | {
      tipo: "numero";
      valor: number | null;
      sufijo?: string;
      minimo?: number;
      maximo?: number;
      paso?: number;
    }
  | {
      tipo: "hora";
      valor: string;
      /** Ofrece "24:00" (hasta el fin del día): el selector de hora no llega más allá de 23:59. */
      finDelDia?: boolean;
    }
  | { tipo: "fecha"; valor: string; minimo?: string }
  | { tipo: "opcion"; valor: string | null; opciones: OpcionGrupo[] }
  | { tipo: "varias"; valor: string[]; opciones: OpcionGrupo[] };

export type RespuestaPregunta = string | number | null | string[];

/**
 * Una sola pregunta en tarjeta centrada (decisión de diseño 2C): para editar un dato de una ficha
 * o un parámetro sin salir de la pantalla. Opciones grandes; en una elección única, un toque
 * guarda.
 */
export function Pregunta({
  abierta,
  titulo,
  descripcion,
  definicion,
  alCerrar,
  alGuardar,
  guardando,
  error,
  textoGuardar = "Guardar",
  vaciable = false,
  guardarConToque = false,
}: {
  abierta: boolean;
  titulo: string;
  descripcion?: string;
  definicion: DefinicionPregunta | null;
  alCerrar: () => void;
  alGuardar: (valor: RespuestaPregunta) => void;
  guardando?: boolean;
  error?: string | null;
  textoGuardar?: string;
  /** Permite guardar vacío (borra el dato opcional). */
  vaciable?: boolean;
  /**
   * Elección única que se guarda al tocar la opción (n1: «Tipo de hospital»): sin botón «Guardar»;
   * mientras guarda lo dice, y si falla, el error queda bajo las opciones para volver a tocar.
   */
  guardarConToque?: boolean;
}) {
  return (
    <Modal
      abierto={abierta}
      alCerrar={alCerrar}
      titulo={titulo}
      descripcion={descripcion}
      tamano="chico"
      cerrarConVelo={!guardando}
    >
      {definicion ? (
        // key: cada vez que se abre parte del valor vigente.
        <Formulario
          key={`${titulo}-${JSON.stringify(definicion.valor)}`}
          titulo={titulo}
          definicion={definicion}
          alCerrar={alCerrar}
          alGuardar={alGuardar}
          guardando={guardando}
          error={error}
          textoGuardar={textoGuardar}
          vaciable={vaciable}
          guardarConToque={guardarConToque && definicion.tipo === "opcion"}
        />
      ) : null}
    </Modal>
  );
}

function Formulario({
  titulo,
  definicion,
  alCerrar,
  alGuardar,
  guardando,
  error,
  textoGuardar,
  vaciable,
  guardarConToque = false,
}: {
  titulo: string;
  definicion: DefinicionPregunta;
  alCerrar: () => void;
  alGuardar: (valor: RespuestaPregunta) => void;
  guardando?: boolean;
  error?: string | null;
  textoGuardar: string;
  vaciable: boolean;
  guardarConToque?: boolean;
}) {
  const [texto, setTexto] = useState(() =>
    definicion.tipo === "numero"
      ? definicion.valor === null
        ? ""
        : String(definicion.valor)
      : definicion.tipo === "texto" || definicion.tipo === "fecha"
        ? definicion.valor
        : definicion.tipo === "hora"
          ? definicion.valor === "24:00"
            ? ""
            : definicion.valor
          : "",
  );
  const [opcion, setOpcion] = useState<string | null>(
    definicion.tipo === "opcion" ? definicion.valor : null,
  );
  const [varias, setVarias] = useState<string[]>(
    definicion.tipo === "varias" ? definicion.valor : [],
  );
  const [aviso, setAviso] = useState<string | null>(null);

  function enviar(e?: FormEvent) {
    e?.preventDefault();
    setAviso(null);
    switch (definicion.tipo) {
      case "numero": {
        const limpio = texto.trim().replace(",", ".");
        if (limpio === "") {
          if (vaciable) return alGuardar(null);
          return setAviso("Escribe un número.");
        }
        const n = Number(limpio);
        if (!Number.isFinite(n)) return setAviso("Escribe un número.");
        return alGuardar(n);
      }
      case "texto":
      case "hora":
      case "fecha":
        if (!texto.trim() && !vaciable) return setAviso("Este dato es obligatorio.");
        return alGuardar(texto.trim() || null);
      case "opcion":
        if (!opcion) return setAviso("Elige una opción.");
        return alGuardar(opcion);
      case "varias":
        return alGuardar(varias);
    }
  }

  const mensaje = aviso ?? error ?? null;
  return (
    <form onSubmit={enviar} noValidate className="flex flex-col gap-4 pt-1">
      {definicion.tipo === "texto" ? (
        <Campo
          etiqueta={titulo}
          etiquetaOculta
          autoFocus
          value={texto}
          placeholder={definicion.marcador}
          autoComplete={definicion.autocompletar ?? "off"}
          inputMode={definicion.teclado}
          onChange={(e) => setTexto(e.currentTarget.value)}
          error={mensaje}
        />
      ) : definicion.tipo === "fecha" ? (
        <Campo
          type="date"
          etiqueta={titulo}
          etiquetaOculta
          autoFocus
          min={definicion.minimo}
          value={texto}
          onChange={(e) => setTexto(e.currentTarget.value)}
          error={mensaje}
        />
      ) : definicion.tipo === "hora" ? (
        <Campo
          type="time"
          etiqueta={titulo}
          etiquetaOculta
          autoFocus
          value={texto}
          onChange={(e) => setTexto(e.currentTarget.value)}
          error={mensaje}
        />
      ) : null}
      {definicion.tipo === "hora" && definicion.finDelDia ? (
        <Boton
          variante={definicion.valor === "24:00" ? "tintado" : "gris"}
          ancho="completo"
          icono={definicion.valor === "24:00" ? "cheque" : undefined}
          onClick={() => alGuardar("24:00")}
        >
          Hasta el fin del día (24:00)
        </Boton>
      ) : null}
      {definicion.tipo === "texto" ||
      definicion.tipo === "fecha" ||
      definicion.tipo === "hora" ? null : definicion.tipo === "numero" ? (
        <Campo
          variante="numero"
          etiqueta={titulo}
          etiquetaOculta
          autoFocus
          sufijo={definicion.sufijo}
          min={definicion.minimo}
          max={definicion.maximo}
          step={definicion.paso ?? 1}
          inputMode={definicion.paso && definicion.paso < 1 ? "decimal" : "numeric"}
          value={texto}
          onChange={(e) => setTexto(e.currentTarget.value)}
          error={mensaje}
        />
      ) : definicion.tipo === "opcion" ? (
        <GrupoOpciones
          etiqueta={titulo}
          etiquetaOculta
          opciones={definicion.opciones}
          valor={opcion}
          alCambiar={setOpcion}
          alElegirConToque={(v) => alGuardar(v)}
          error={mensaje}
        />
      ) : (
        <GrupoOpciones
          multiple
          etiqueta={titulo}
          etiquetaOculta
          opciones={definicion.opciones}
          valor={varias}
          alCambiar={setVarias}
          error={mensaje}
        />
      )}
      {guardarConToque ? (
        <p
          role="status"
          aria-live="polite"
          className="-mt-2 min-h-5 px-1 text-pie text-texto-secundario"
          data-guardando-con-toque={guardando ? "" : undefined}
        >
          {guardando ? "Guardando…" : null}
        </p>
      ) : null}
      <div className="flex flex-col gap-2.5">
        {guardarConToque ? (
          // Sin botón a la vista: con el teclado, Intro guarda la opción marcada.
          <button type="submit" className="sr-only" tabIndex={-1} disabled={guardando}>
            {textoGuardar}
          </button>
        ) : (
          <Boton
            type="submit"
            tamano="grande"
            ancho="completo"
            cargando={guardando}
            textoCargando="Guardando…"
          >
            {textoGuardar}
          </Boton>
        )}
        <Boton
          variante="gris"
          tamano="grande"
          ancho="completo"
          onClick={alCerrar}
          disabled={guardando}
        >
          Cancelar
        </Boton>
      </div>
    </form>
  );
}
