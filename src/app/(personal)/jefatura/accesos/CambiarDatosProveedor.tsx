"use client";

import { useId, useLayoutEffect, useRef, useState, useTransition } from "react";
import { Avatar, Aviso, Boton, useVisto } from "@/componentes/ui";
import { nombreParaTitulo } from "@/lib/acceso/accesos-jefatura";
import {
  escribirEmpresa,
  escribirTexto,
  loDeAhora,
  textosDelChoque,
  type DatosDeProveedorVistos,
} from "@/lib/acceso/guardado-datos";
import {
  AVISO_SIN_LIGAR,
  empresaElegida,
  MAXIMO_EMPRESA,
  type EmpresaProveedora,
} from "@/lib/acceso/proveedor";
import { vistoTrasChoque, type Visto } from "@/lib/dominio/guardado";
import { iniciales } from "@/lib/dominio/plantilla";
import { cambiarDatosProveedor } from "@/lib/servidor/proveedores";
import { Encabezado } from "../../_acceso/PiezasEnvio";
import { useTarjetaDeChoque } from "../_componentes/useTarjetaDeChoque";
import { CampoEmpresa } from "./CampoEmpresa";
import { guardarAccion } from "@/lib/navegacion/acciones";

const NOMBRES_DE_DATOS = {
  nombre: { nombre: "Nombre", cambio: "El nombre ya cambió" },
  empresa: { nombre: "Empresa", cambio: "La empresa ya cambió" },
};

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
  ligada: ligadaAlAbrir,
  referencia,
  empresas,
  alCancelar,
  alGuardado,
  alAviso,
}: {
  persona: { id: string; nombre: string };
  empresa: string;
  /** ¿Su cuenta ya está ligada con una empresa de Material? */
  ligada: boolean;
  /** El id de esa empresa, o null sin ligar. */
  referencia: string | null;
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
  const { visto, clave, guardado } = useVisto<DatosDeProveedorVistos>(persona.id, {
    nombre: persona.nombre,
    empresa: { nombre: empresaActual, referencia },
  });
  const { abrir, tarjeta } = useTarjetaDeChoque();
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
  const ligada =
    visto.empresa.referencia === referencia ? ligadaAlAbrir : Boolean(visto.empresa.referencia);
  // Se compara lo escrito, no la elegida: si solo cambia el nombre, la liga no se mueve.
  const tocoEmpresa = limpio(empresa) !== limpio(visto.empresa.nombre);
  const sinLigar = Boolean(elegida.nombre) && !elegida.referencia && (tocoEmpresa || !ligada);
  const valido = nombreNuevo.length >= 3 && Boolean(elegida.nombre);

  function guardar(v: Visto<DatosDeProveedorVistos>, ponerEmpresa = false) {
    setError(null);
    const cambioNombre = nombreNuevo !== limpio(v.nombre);
    const cambioEmpresa = ponerEmpresa || tocoEmpresa || (!ligada && Boolean(elegida.referencia));
    if (!cambioNombre && !cambioEmpresa) return alGuardado();
    const cambios = {
      ...(cambioNombre ? { nombre: nombreNuevo } : {}),
      ...(cambioEmpresa ? { empresa: elegida } : {}),
    };
    guardarAccion(
      iniciar,
      {
        nombre: "Cambiar sus datos",
        accion: cambiarDatosProveedor,
        args: () => [persona.id, cambios, { visto: v, clave: clave([cambios, v]) }],
        repetible: false,
      },
      (r) => {
        if (r.ok) {
          alAviso("Datos guardados.");
          return alGuardado();
        }
        const choque = r.choque;
        if (!choque) return setError(r.error);
        abrir(choque, {
          modo: "elegir",
          descripcion: persona.nombre,
          ...textosDelChoque(choque, {
            nombres: NOMBRES_DE_DATOS,
            escribir: (dato, valor) =>
              dato === "empresa" ? escribirEmpresa(valor, empresas) : escribirTexto(valor),
            mio: { nombre: nombreNuevo, empresa: elegida },
            visto: v,
          }),
          alPoner: () => guardar(guardado(vistoTrasChoque(v, choque)), cambioEmpresa),
          alDejar: () => {
            const ahora = vistoTrasChoque(v, choque);
            guardado(ahora);
            const datos = loDeAhora(choque);
            if ("nombre" in datos) setNombre(ahora.nombre);
            if ("empresa" in datos) setEmpresa(ahora.empresa.nombre);
          },
        });
      },
    );
  }

  return (
    <form
      className="flex flex-col gap-5 pb-4"
      data-vista-datos=""
      onSubmit={(e) => {
        e.preventDefault();
        if (valido) guardar(visto);
      }}
    >
      {tarjeta}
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
