"use client";

import { useActionState } from "react";
import { Aviso, Boton, Campo } from "@/componentes/ui";
import { LARGO_MINIMO_CONTRASENA } from "@/lib/acceso/reglas-primer-arranque";
import { recuperarAccesoJefe, type EstadoRecuperacionJefe } from "@/lib/servidor/recuperacion-jefe";
import { formularioEnPie } from "@/lib/navegacion/acciones";

const INICIAL: EstadoRecuperacionJefe = { error: null };
const enPie = formularioEnPie(recuperarAccesoJefe);

export function FormularioRecuperarJefe() {
  const [estado, accion, guardando] = useActionState(enPie, INICIAL);
  return (
    <form action={accion} className="flex flex-col gap-4" noValidate>
      <Campo
        etiqueta="Código de recuperación"
        name="codigo"
        type="password"
        autoComplete="off"
        ayuda="El que pusiste en RECUPERACION_CODIGO. Sirve una sola vez."
        required
      />
      <Campo
        etiqueta="Correo de tu cuenta"
        name="correo"
        type="email"
        autoComplete="username"
        inputMode="email"
        required
      />
      <Campo
        etiqueta="Contraseña nueva"
        name="contrasena"
        type="password"
        autoComplete="new-password"
        ayuda={`Al menos ${LARGO_MINIMO_CONTRASENA} caracteres.`}
        required
      />
      <Campo
        etiqueta="Escríbela otra vez"
        name="otra_vez"
        type="password"
        autoComplete="new-password"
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
        cargando={guardando}
        textoCargando="Recuperando…"
      >
        Recuperar acceso
      </Boton>
    </form>
  );
}
