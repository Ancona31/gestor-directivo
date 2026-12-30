"use client";

import { useState } from "react";
import { Alerta, Boton, clases, useVisto, useZona } from "@/componentes/ui";
import { horaDe } from "@/lib/acceso/cuando";
import { cuandoFue, type PaginaDePacientes as Pagina } from "@/lib/dominio/atencion";
import { fechaEn } from "@/lib/dominio/fechas";
import type { useCambios } from "../../jefatura/_componentes/useCambios";
import { cambiarPagina } from "./acciones";

const SIN_DATOS = {};

/** Apaga de una vez todo lo que pacientes y familiares abren sin cuenta, y lo vuelve a encender. No borra nada (1526). */
export function PaginaDePacientes({
  pagina: { encendida, cambio, por, en },
  hoy,
  cambios: { guardar: guardarCambio, ocupado },
}: {
  pagina: Pagina;
  hoy: string;
  cambios: ReturnType<typeof useCambios>;
}) {
  const [pregunta, setPregunta] = useState(false);
  const { clave, soltarClave } = useVisto("pagina", SIN_DATOS);
  const zona = useZona();
  const mover = (a: boolean) => {
    setPregunta(false);
    guardarCambio(
      async () => {
        const r = await cambiarPagina({ encendida: a, visto: cambio, clave: clave([a, cambio]) });
        soltarClave();
        return r;
      },
      () => null,
    );
  };
  return (
    <>
      <section
        aria-label="Página de pacientes"
        className="esquina-continua flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-grupo bg-superficie px-4 py-3"
      >
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-cuerpo font-semibold">
            <span
              aria-hidden
              className={clases(
                "size-2.5 shrink-0 rounded-full",
                encendida ? "bg-verde" : "bg-naranja",
              )}
            />
            {encendida ? "Página de pacientes encendida" : "Página de pacientes apagada"}
          </p>
          {encendida ? null : (
            <p className="text-subencabezado text-texto-secundario">
              {`La apagó ${por}, ${cuandoFue(fechaEn(new Date(en), zona), hoy)} a las ${horaDe(en, zona)}.`}
            </p>
          )}
        </div>
        {encendida ? (
          <Boton
            variante="peligro-tintado"
            tamano="compacto"
            cargando={ocupado}
            onClick={() => setPregunta(true)}
          >
            Apagar
          </Boton>
        ) : (
          <Boton tamano="compacto" cargando={ocupado} onClick={() => mover(true)}>
            Encender
          </Boton>
        )}
      </section>
      <Alerta
        abierto={pregunta}
        alCerrar={() => setPregunta(false)}
        titulo="¿Apagar la página de los pacientes?"
        mensaje="Nadie podrá consultar, sacar turno ni escribir. La tele deja de mostrar el QR y los comprobantes no abren. No se borra nada."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setPregunta(false) },
          { etiqueta: "Apagar", estilo: "destructiva", alElegir: () => mover(false) },
        ]}
      />
    </>
  );
}
