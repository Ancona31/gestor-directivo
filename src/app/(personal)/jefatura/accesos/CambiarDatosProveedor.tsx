"use client";

import { useId, useLayoutEffect, useRef, useState, useTransition } from "react";
import { Avatar, Aviso, Boton } from "@/componentes/ui";
import { nombreParaTitulo } from "@/lib/acceso/accesos-jefatura";
import { empresaElegida, MAXIMO_EMPRESA, type EmpresaProveedora } from "@/lib/acceso/proveedor";
import { iniciales } from "@/lib/dominio/plantilla";
import { cambiarDatosProveedor } from "@/lib/servidor/proveedores";
import { Encabezado } from "../../_acceso/PiezasEnvio";
import { CampoEmpresa } from "./CampoEmpresa";

function limpio(texto: string): string {
  return texto.replace(/\s+/g, " ").trim();
}

/**
 * «Cambiar datos» de un proveedor (maqueta acceso-telegram.html, 9A): su nombre y su empresa, sin
 * foto. Si la empresa cambia a una que ya existe en el servicio, toma su referencia de Quirófano; si
 * cambia a una nueva, se queda sin referencia (Quirófano la vuelve a ligar). Sin código nuevo ni
 * cerrar sus equipos: su próxima pantalla ya trae lo nuevo.
 */
export function CambiarDatosProveedor({
  persona,
  empresa: empresaActual,
  empresas,
  alCancelar,
  alGuardado,
  alAviso,
}: {
  persona: { id: string; nombre: string };
  empresa: string;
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
  const cambioEmpresa = elegida.nombre !== limpio(empresaActual);
  const valido = nombreNuevo.length >= 3 && Boolean(elegida.nombre);

  function guardar() {
    setError(null);
    if (!cambioNombre && !cambioEmpresa) return alGuardado();
    iniciar(async () => {
      const r = await cambiarDatosProveedor(persona.id, {
        ...(cambioNombre ? { nombre: nombreNuevo } : {}),
        ...(cambioEmpresa ? { empresa: elegida.nombre, referencia: elegida.referencia } : {}),
      });
      if (!r.ok) return setError(r.error);
      alAviso("Datos guardados.");
      alGuardado();
    });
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
          Verá las solicitudes de material de esa empresa.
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
