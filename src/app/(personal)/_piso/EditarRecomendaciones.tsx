"use client";

/**
 * «Editar recomendaciones» de la ficha (entrega 1 de docs/propuestas/flujo-valoraciones-preoperatorias.md;
 * 0450): corrige el texto escrito de una valoración «Apto con recomendaciones». La versión anterior
 * no se pisa: queda anulada con su historia y la nueva queda vigente con el mismo día.
 */
import { useState, useTransition } from "react";
import { Aviso, Boton, Campo, Modal } from "@/componentes/ui";
import type { Recomendacion } from "@/lib/dominio/censo";
import { corregirRecomendacionesAccion } from "./acciones-ciclo";
import { usePiso } from "./contexto";
import { guardarAccion } from "@/lib/navegacion/acciones";

export function EditarRecomendaciones({
  recomendacion,
  paciente,
}: {
  recomendacion: Recomendacion;
  paciente: string;
}) {
  const piso = usePiso();
  const [abierta, setAbierta] = useState(false);
  const [texto, setTexto] = useState(recomendacion.texto ?? "");
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();

  function abrir() {
    setTexto(recomendacion.texto ?? "");
    setError(null);
    setAbierta(true);
  }

  function guardar() {
    guardarAccion(
      iniciar,
      {
        nombre: "Corregir las recomendaciones",
        accion: corregirRecomendacionesAccion,
        args: (clave) => [recomendacion.valoracionId, texto, clave],
        repetible: true,
      },
      (r) => {
        if (!r.ok) return setError(r.error);
        setAbierta(false);
        piso.avisar({
          titulo: "Recomendaciones corregidas",
          mensaje: `${recomendacion.tipo.toUpperCase()} · ${paciente}`,
          icono: "cheque",
          tono: "verde",
        });
      },
    );
  }

  return (
    <>
      <Boton
        variante="gris"
        tamano="compacto"
        onClick={abrir}
        data-editar-recomendaciones={recomendacion.tipo}
      >
        {recomendacion.texto ? "Editar recomendaciones" : "Escribir recomendaciones"}
      </Boton>
      <Modal
        abierto={abierta}
        alCerrar={() => setAbierta(false)}
        titulo="Editar recomendaciones"
        descripcion={`${recomendacion.titulo} · ${recomendacion.dia} · ${paciente}`}
        tamano="chico"
        cerrarConVelo={texto === (recomendacion.texto ?? "")}
        acciones={
          <>
            <Boton onClick={guardar} cargando={guardando} disabled={!texto.trim()}>
              Guardar
            </Boton>
            <Boton variante="gris" onClick={() => setAbierta(false)}>
              Cancelar
            </Boton>
          </>
        }
      >
        <div className="flex flex-col gap-3 pb-1">
          <Campo
            variante="area"
            etiqueta="¿Qué recomendaciones dejó?"
            ayuda={`Escríbelas como vienen en la nota. La versión anterior queda en el historial. ${texto.length}/500`}
            obligatorio
            rows={5}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            maxLength={500}
          />
          {error ? (
            <Aviso tono="error" anunciar="urgente">
              {error}
            </Aviso>
          ) : null}
        </div>
      </Modal>
    </>
  );
}
