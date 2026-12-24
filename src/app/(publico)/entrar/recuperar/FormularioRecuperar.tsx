"use client";

import { useActionState } from "react";
import { Aviso, Boton, Campo } from "@/componentes/ui";
import { pedirRecuperacion, type EstadoRecuperacion } from "@/lib/servidor/recuperacion";
import { formularioEnPie } from "@/lib/navegacion/acciones";

const INICIAL: EstadoRecuperacion = { enviado: false, error: null };
const enPie = formularioEnPie(pedirRecuperacion);

export function FormularioRecuperar() {
  const [estado, accion, enviando] = useActionState(enPie, INICIAL);
  if (estado.enviado) {
    return (
      <Aviso tono="exito" anunciar="cortes">
        Si ese correo tiene cuenta, te llegará un enlace en unos minutos.
      </Aviso>
    );
  }
  return (
    <form action={accion} className="flex flex-col gap-4" noValidate>
      <Campo
        etiqueta="Correo"
        name="correo"
        type="email"
        autoComplete="username"
        inputMode="email"
        required
      />
      {estado.error ? (
        <Aviso tono="error" anunciar="urgente">
          {estado.error}
        </Aviso>
      ) : null}
      <Boton
        type="submit"
        tamano="grande"
        ancho="completo"
        cargando={enviando}
        textoCargando="Enviando…"
      >
        Enviar enlace
      </Boton>
    </form>
  );
}
