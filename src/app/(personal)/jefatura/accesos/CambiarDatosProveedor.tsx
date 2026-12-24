"use client";

import { useId, useLayoutEffect, useRef, useState, useTransition } from "react";
import { Avatar, Aviso, Boton } from "@/componentes/ui";
import { nombreParaTitulo } from "@/lib/acceso/accesos-jefatura";
import {
  AVISO_SIN_LIGAR,
  empresaElegida,
  MAXIMO_EMPRESA,
  type EmpresaProveedora,
} from "@/lib/acceso/proveedor";
import { iniciales } from "@/lib/dominio/plantilla";
import { cambiarDatosProveedor } from "@/lib/servidor/proveedores";
import { Encabezado } from "../../_acceso/PiezasEnvio";
import { CampoEmpresa } from "./CampoEmpresa";
import { guardarAccion } from "@/lib/navegacion/acciones";

function limpio(texto: string): string {
  return texto.replace(/\s+/g, " ").trim();
}

/**
 * «Cambiar datos» de un proveedor (maqueta acceso-telegram.html, 9A): su nombre y su empresa, sin
 * foto. Con una empresa de Material la cuenta queda ligada; con otra, sin ligar (y lo avisa). Si la
 * empresa no se toca, la liga que tenga no cambia; si no tenía y su empresa ya está en Material, se
 * liga al guardar. Sin código nuevo ni cerrar sus equipos: su próxima pantalla ya trae lo nuevo.
 */
export function CambiarDatosProveedor({
  persona,
  empresa: empresaActual,
  ligada,
  empresas,
  alCancelar,
  alGuardado,
  alAviso,
}: {
  persona: { id: string; nombre: string };
  empresa: string;
  /** ¿Su cuenta ya está ligada con una empresa de Material? */
  ligada: boolean;
  empresas: readonly EmpresaProveedora[];
  alCancelar: () => void;
  alGuardado: () => void;
  alAviso: (texto: string) => void;
}) {
  const id = useId();
  const [nombre, setNombre] = useState(persona.nombre);
  const [empresa, setEmpresa] = useState(empresaActual);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const caja = useRef<HTMLTextAreaElement>(null);

  // El nombre crece con lo escrito (los nombres largos dan vuelta, no se recortan).
  useLayoutEffect(() => {
    const t = caja.current;
    if (!t) return;
    t.style.height = "auto";
    t.style.height = `${t.scrollHeight}px`;
  }, [nombre]);

  const nombreNuevo = limpio(nombre);
  const elegida = empresaElegida(empresas, empresa);
  const cambioNombre = nombreNuevo !== limpio(persona.nombre);
  // Se compara lo escrito, no la elegida: si solo cambia el nombre, la liga no se mueve.
  const tocoEmpresa = limpio(empresa) !== limpio(empresaActual);
  const cambioEmpresa = tocoEmpresa || (!ligada && Boolean(elegida.referencia));
  const sinLigar = Boolean(elegida.nombre) && !elegida.referencia && (tocoEmpresa || !ligada);
  const valido = nombreNuevo.length >= 3 && Boolean(elegida.nombre);

  function guardar() {
    setError(null);
    if (!cambioNombre && !cambioEmpresa) return alGuardado();
    guardarAccion(
      iniciar,
      {
        nombre: "Cambiar sus datos",
        accion: cambiarDatosProveedor,
        args: () => [
          persona.id,
          {
            ...(cambioNombre ? { nombre: nombreNuevo } : {}),
            ...(cambioEmpresa ? { empresa: elegida } : {}),
          },
        ],
        repetible: false,
      },
      (r) => {
        if (!r.ok) return setError(r.error);
        alAviso("Datos guardados.");
        alGuardado();
      },
    );
  }

  return (
    <form
      className="flex flex-col gap-5 pb-4"
      data-vista-datos=""
      onSubmit={(e) => {
        e.preventDefault();
        if (valido) guardar();
      }}
    >
      <Encabezado
        arriba={<Avatar texto={iniciales(persona.nombre)} semilla={persona.id} tamano="grande" />}
        titulo={`Datos de ${nombreParaTitulo(persona.nombre)}`}
      />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className="px-4 text-pie text-texto-secundario uppercase">
          Nombre
        </label>
        <div className="esquina-continua flex min-h-12 items-center rounded-grupo bg-superficie px-4 focus-within:shadow-[inset_0_0_0_2px_var(--color-foco)]">
          <textarea
            id={id}
            ref={caja}
            rows={1}
            value={nombre}
            maxLength={200}
            autoComplete="off"
            autoCapitalize="words"
            spellCheck={false}
            onChange={(e) => setNombre(e.currentTarget.value.replace(/\r?\n/g, " "))}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
            className="min-w-0 flex-1 resize-none overflow-hidden bg-transparent py-3 text-cuerpo leading-snug text-texto outline-none"
          />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <CampoEmpresa valor={empresa} alCambiar={setEmpresa} empresas={empresas} etiquetaArriba />
        <p className="px-4 text-pie text-texto-secundario">
          {sinLigar
            ? AVISO_SIN_LIGAR
            : tocoEmpresa || ligada
              ? "Verá las solicitudes de material de esa empresa."
              : "Al guardar, verá las solicitudes de material de esa empresa."}
        </p>
      </div>
      {error ? (
        <Aviso tono="error" anunciar="urgente">
          {error}
        </Aviso>
      ) : null}
      <div className="flex flex-col gap-2.5">
        <Boton
          type="submit"
          ancho="completo"
          tamano="grande"
          cargando={ocupado}
          disabled={!valido || elegida.nombre.length > MAXIMO_EMPRESA}
        >
          Guardar
        </Boton>
        <Boton ancho="completo" variante="plano" onClick={alCancelar}>
          Cancelar
        </Boton>
      </div>
    </form>
  );
}
