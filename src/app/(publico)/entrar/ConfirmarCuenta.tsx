"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Aviso, Boton } from "@/componentes/ui";
import { registrarPasskey, usarPasskey } from "@/lib/acceso/passkey-cliente";
import { salirJefe } from "@/lib/servidor/jefatura";
import {
  opcionesRegistroCuenta,
  opcionesVerificacionCuenta,
  verificarCuenta,
  verificarRegistroCuenta,
} from "@/lib/servidor/passkeys";

/** Segundo factor del jefe: registrar (la primera vez) o confirmar su huella o cara. */
export function ConfirmarCuenta({
  modo,
  siguiente,
}: {
  modo: "registrar" | "verificar";
  siguiente: string;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();

  function confirmar() {
    setError(null);
    iniciar(async () => {
      const e =
        modo === "registrar"
          ? await registrarPasskey(opcionesRegistroCuenta, verificarRegistroCuenta)
          : await usarPasskey(opcionesVerificacionCuenta, verificarCuenta);
      if (e) return setError(e);
      router.replace(siguiente);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {error ? (
        <Aviso tono="error" anunciar="urgente">
          {error}
        </Aviso>
      ) : null}
      <Boton tamano="grande" ancho="completo" icono="escudo" cargando={ocupado} onClick={confirmar}>
        {modo === "registrar" ? "Registrar huella o cara" : "Confirmar con huella o cara"}
      </Boton>
      <Boton variante="plano" ancho="completo" onClick={() => iniciar(() => salirJefe())}>
        Salir
      </Boton>
    </div>
  );
}
