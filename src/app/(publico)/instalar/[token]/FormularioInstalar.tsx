"use client";

import { useActionState } from "react";
import { Aviso, Boton, Campo } from "@/componentes/ui";
import { instalarCuentaJefatura, type EstadoInstalacion } from "@/lib/servidor/jefatura";
import { formularioEnPie } from "@/lib/navegacion/acciones";

const INICIAL: EstadoInstalacion = { error: null };
const enPie = formularioEnPie(instalarCuentaJefatura);

export function FormularioInstalar({
  token,
  restablecer,
}: {
  token: string;
  restablecer: boolean;
}) {
  const [estado, accion, guardando] = useActionState(enPie, INICIAL);
  return (
    <form action={accion} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="token" value={token} />
      {restablecer ? null : (
        <Campo
          etiqueta="Correo"
          name="correo"
          type="email"
          autoComplete="username"
          inputMode="email"
          required
        />
      )}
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
        {restablecer ? "Guardar contraseña" : "Crear cuenta"}
      </Boton>
    </form>
  );
}
