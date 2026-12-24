"use client";

import { useActionState } from "react";
import { Aviso, Boton, Campo } from "@/componentes/ui";
import { LARGO_MINIMO_CONTRASENA } from "@/lib/acceso/reglas-primer-arranque";
import { instalarPrimerArranque, type EstadoPrimerArranque } from "@/lib/servidor/primer-arranque";
import { formularioEnPie } from "@/lib/navegacion/acciones";

const INICIAL: EstadoPrimerArranque = { error: null };
const enPie = formularioEnPie(instalarPrimerArranque);

export function FormularioPrimerArranque() {
  const [estado, accion, guardando] = useActionState(enPie, INICIAL);
  return (
    <form action={accion} className="flex flex-col gap-4" noValidate>
      <Campo
        etiqueta="Código de instalación"
        name="codigo"
        type="password"
        autoComplete="off"
        ayuda="El que pusiste en INSTALACION_CODIGO."
        required
      />
      <Campo
        etiqueta="Hospital"
        name="unidad"
        autoComplete="off"
        placeholder="Hospital General de Prueba"
        required
      />
      <Campo
        etiqueta="Servicio"
        name="servicio"
        autoComplete="off"
        placeholder="Traumatología y Ortopedia"
        required
      />
      <Campo
        etiqueta="Tu nombre"
        name="jefe"
        autoComplete="name"
        placeholder="Dr. Nombre Apellido"
        required
      />
      <Campo
        etiqueta="Correo"
        name="correo"
        type="email"
        autoComplete="username"
        inputMode="email"
        required
      />
      <Campo
        etiqueta="Contraseña"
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
        textoCargando="Instalando…"
      >
        Instalar
      </Boton>
    </form>
  );
}
