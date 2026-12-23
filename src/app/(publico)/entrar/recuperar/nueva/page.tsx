"use client";

import { useActionState } from "react";
import { Aviso, Boton, Campo } from "@/componentes/ui";
import { guardarNuevaContrasena, type EstadoNuevaContrasena } from "@/lib/servidor/recuperacion";
import { MarcoCuenta } from "../../MarcoCuenta";
import { formularioEnPie } from "@/lib/navegacion/acciones";

const INICIAL: EstadoNuevaContrasena = { error: null };
const enPie = formularioEnPie(guardarNuevaContrasena);

/** Contraseña nueva tras el enlace del correo (solo con la recuperación encendida). */
export default function PaginaNuevaContrasena() {
  const [estado, accion, guardando] = useActionState(enPie, INICIAL);
  return (
    <MarcoCuenta titulo="Nueva contraseña" detalle="Después confirmarás con tu huella o cara.">
      <form action={accion} className="flex flex-col gap-4" noValidate>
        <Campo
          etiqueta="Contraseña"
          name="contrasena"
          type="password"
          autoComplete="new-password"
          ayuda="Al menos 10 caracteres."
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
          textoCargando="Guardando…"
        >
          Guardar contraseña
        </Boton>
      </form>
    </MarcoCuenta>
  );
}
