"use client";

/**
 * «Programar sin protocolo quirúrgico» (1509; Ángel, 30 dic): «al darle clic, que diga esto no tiene
 * protocolo completo, nada más como una advertencia para que entre a la sala». Dice lo que falta y
 * un solo botón: quien programa sigue en «Mi servicio» con el paciente puesto; a un médico de base,
 * que no da día ni sala, se le dice que ya quedó en «Por programar». Sin motivo.
 */
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Aviso, Boton, EstadoVacio, FilaLista, Lista, Pantalla } from "@/componentes/ui";
import { programarDirectoAccion } from "@/app/(personal)/censo/[estancia]/acciones-salidas";
import { faltaEnRenglon } from "@/lib/dominio/censo";
import { decirDeQuien, guardarAccion } from "@/lib/navegacion/acciones";
import type { FaltaSinProtocolo } from "./ProgramarSinProtocolo";

export function ProgramarDirecto({
  estanciaId,
  nombre,
  faltan,
  daDia,
  yaPuesta,
  rutaMiServicio,
}: {
  estanciaId: string;
  nombre: string;
  /** Lo que falta, de la base; vacío si no se sabe de nada. */
  faltan: readonly FaltaSinProtocolo[];
  /** Quien mira le da día y sala (el jefe o su suplente). */
  daDia: boolean;
  /** Ya estaba puesta: solo falta su día. */
  yaPuesta: boolean;
  rutaMiServicio: string;
}) {
  const router = useRouter();
  const [quedo, setQuedo] = useState(yaPuesta && !daDia);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const ficha = `/censo?paciente=${estanciaId}`;
  useEffect(() => decirDeQuien(() => [{ ids: [estanciaId], nombre }]), [estanciaId, nombre]);

  function continuar() {
    guardarAccion(
      iniciar,
      {
        nombre: "Programar sin protocolo quirúrgico",
        accion: programarDirectoAccion,
        args: (clave) => [estanciaId, clave],
        repetible: true,
      },
      (r) => {
        if (!r.ok) setError(r.error);
        else if (daDia) router.push(rutaMiServicio);
        else setQuedo(true);
      },
    );
  }

  return (
    <Pantalla
      titulo="Programar sin protocolo"
      subtitulo={nombre}
      izquierda={
        <Boton variante="vidrio" tamano="compacto" onClick={() => router.push(ficha)}>
          Cerrar
        </Boton>
      }
    >
      {quedo ? (
        <div data-programar-directo="quedo">
          <EstadoVacio
            icono="cheque"
            titulo="Quedó en «Por programar»"
            descripcion="La jefatura le da día y sala."
            className="mt-10"
            accion={<Boton onClick={() => router.push(ficha)}>Ir a la ficha</Boton>}
          />
        </div>
      ) : (
        <div className="flex flex-col gap-5 pb-8" data-programar-directo="advertencia">
          <Aviso tono="atencion" titulo="No tiene protocolo quirúrgico completo">
            {daDia
              ? "Puedes darle día y sala así."
              : "Puede pasar a «Por programar» así. La jefatura le da día y sala."}
          </Aviso>
          {faltan.length ? (
            <Lista titulo="Le falta" aria-label="Lo que le falta">
              {faltan.map((f, i) => (
                <FilaLista
                  key={`${f.texto}-${i}`}
                  icono={f.rojo ? "error" : "atencion"}
                  colorIcono={f.rojo ? "rojo" : "naranja"}
                  titulo={faltaEnRenglon(f.texto)}
                />
              ))}
            </Lista>
          ) : null}
          <Boton
            ancho="completo"
            cargando={ocupado}
            textoCargando="Guardando…"
            onClick={yaPuesta ? () => router.push(rutaMiServicio) : continuar}
          >
            Continuar
          </Boton>
          {error ? (
            <Aviso tono="error" titulo="No se guardó" anunciar="urgente">
              {error}
            </Aviso>
          ) : null}
        </div>
      )}
    </Pantalla>
  );
}
