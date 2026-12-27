"use client";

import { useState } from "react";
import { Boton, Campo, Hoja, Selector, useVisto } from "@/componentes/ui";
import { MOTIVOS, MOTIVOS_AL_AGREGAR, type MotivoTurno } from "@/lib/dominio/atencion";
import { limpiarNombre } from "@/lib/dominio/plantilla";
import type { useCambios } from "../../jefatura/_componentes/useCambios";
import { darTurnoFueraDeCupo } from "../../jefatura/acciones";

const SIN_DATOS = {};
const FORMULARIO = "agregar-turno";

/** Un turno que da el jefe: entra aunque ya no haya. Así entra también quien no trae teléfono. */
export function AgregarTurno({
  abierto,
  alCerrar,
  cambios: { guardar: guardarCambio, ocupado, error, limpiar },
}: {
  abierto: boolean;
  alCerrar: () => void;
  cambios: ReturnType<typeof useCambios>;
}) {
  const [nombre, setNombre] = useState("");
  const [motivo, setMotivo] = useState<MotivoTurno>("otro");
  // Mientras se reintente el mismo turno, la clave es la misma y sale el mismo número.
  const { clave, soltarClave } = useVisto("turno", SIN_DATOS);

  function cerrar() {
    limpiar();
    alCerrar();
  }

  function agregar() {
    const limpio = limpiarNombre(nombre);
    guardarCambio(
      () => darTurnoFueraDeCupo(limpio, motivo, clave([limpio, motivo])),
      (r) => ({
        mensaje: `Turno ${r.numero} para ${limpio}${r.fueraDeCupo ? ", fuera de cupo" : ""}.`,
      }),
      (ok) => {
        if (!ok) return;
        soltarClave();
        setNombre("");
        setMotivo("otro");
        alCerrar();
      },
    );
  }

  return (
    <Hoja
      abierto={abierto}
      alCerrar={cerrar}
      titulo="Agregar turno"
      tamano="chico"
      justa
      cerrarConGesto={!ocupado}
      acciones={
        <Boton
          type="submit"
          form={FORMULARIO}
          tamano="grande"
          ancho="completo"
          cargando={ocupado}
          disabled={limpiarNombre(nombre).length < 3}
        >
          Agregar
        </Boton>
      }
    >
      <form
        id={FORMULARIO}
        className="flex flex-col gap-4 pt-1"
        onSubmit={(e) => {
          e.preventDefault();
          agregar();
        }}
      >
        <Campo
          etiqueta="Nombre del paciente"
          placeholder="Nombre y apellidos"
          value={nombre}
          onChange={(e) => setNombre(e.currentTarget.value)}
          autoComplete="off"
          maxLength={120}
          error={error}
        />
        <Selector
          etiqueta="A qué viene"
          opciones={MOTIVOS_AL_AGREGAR.map((m) => ({ valor: m, etiqueta: MOTIVOS[m] }))}
          value={motivo}
          onChange={(e) => setMotivo(e.currentTarget.value as MotivoTurno)}
          ayuda="Entra aunque ya no haya turnos, y entonces queda marcado como fuera de cupo."
        />
      </form>
    </Hoja>
  );
}
