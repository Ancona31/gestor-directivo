"use client";

import { useSearchParams } from "next/navigation";
import { useActionState } from "react";
import { Aviso, Boton, Campo } from "@/componentes/ui";
import { entrarComoJefe, type EstadoEntrada } from "@/lib/servidor/jefatura";
import { formularioEnPie } from "@/lib/navegacion/acciones";

const INICIAL: EstadoEntrada = { error: null };
const enPie = formularioEnPie(entrarComoJefe);

/** Correo y contraseña del jefe; Enter entra. */
export function FormularioEntrar() {
  const [estado, accion, entrando] = useActionState(enPie, INICIAL);
  const siguiente = useSearchParams().get("siguiente") ?? "";
  return (
    <form action={accion} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="siguiente" value={siguiente} />
      <Campo
        etiqueta="Correo"
        name="correo"
        type="email"
        defaultValue={estado.correo ?? ""}
        autoComplete="username"
        inputMode="email"
        autoCapitalize="none"
        required
      />
      <Campo
        etiqueta="Contraseña"
        name="contrasena"
        type="password"
        autoComplete="current-password"
        autoFocus={Boolean(estado.error)}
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
        cargando={entrando}
        textoCargando="Entrando…"
      >
        Entrar
      </Boton>
    </form>
  );
}
