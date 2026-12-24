"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Aviso, Boton } from "@/componentes/ui";
import { avisoIntento, type IntentoPin } from "@/lib/acceso/pin-jefe";
import { RUTA_MI_PIN } from "@/lib/acceso/rutas-acceso";
import { desbloquearPinJefe, verAvisoPinJefe } from "@/lib/servidor/pin-jefe";
import { fallaDeAccionCallada, guardarAccion } from "@/lib/navegacion/acciones";

/**
 * Tras confirmar con passkey (0597): alguien intentó el PIN de la cuenta. Desbloquearlo al
 * instante, cambiarlo o seguir. La passkey ya entró: nada de esto lo deja fuera.
 */
export function AvisoIntentosPin({
  intentos,
  siguiente,
}: {
  intentos: IntentoPin[];
  siguiente: string;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const [ahora] = useState(() => new Date());
  const bloqueado = intentos.some((i) => i.bloqueadoHasta || i.bloqueoTotal);

  const ir = (destino: string) => {
    router.replace(destino);
    router.refresh();
  };

  return (
    <div className="flex flex-col gap-4">
      <Aviso tono="atencion" titulo="Alguien intentó entrar con tu PIN" anunciar="cortes">
        <ul className="flex flex-col gap-1">
          {intentos.map((i) => (
            <li key={`${i.equipo}-${i.ultimo}`}>{avisoIntento(i, ahora)}.</li>
          ))}
        </ul>
        <p className="mt-1">Solo llega al PIN quien ya puso tu contraseña.</p>
      </Aviso>
      {error ? (
        <Aviso tono="error" anunciar="urgente">
          {error}
        </Aviso>
      ) : null}
      {bloqueado ? (
        <Boton
          tamano="grande"
          ancho="completo"
          icono="candado"
          cargando={ocupado}
          onClick={() =>
            guardarAccion(
              iniciar,
              {
                nombre: "Desbloquear mi PIN",
                accion: desbloquearPinJefe,
                args: () => [],
                repetible: false,
              },
              (r) => {
                if (!r.ok) return setError(r.error);
                ir(siguiente);
              },
            )
          }
        >
          Desbloquear mi PIN
        </Boton>
      ) : null}
      <Boton
        variante={bloqueado ? "gris" : "primario"}
        tamano="grande"
        ancho="completo"
        onClick={() => ir(RUTA_MI_PIN)}
      >
        Cambiar mi PIN
      </Boton>
      <Boton
        variante="plano"
        ancho="completo"
        onClick={() =>
          iniciar(async () => {
            await verAvisoPinJefe().catch(fallaDeAccionCallada);
            ir(siguiente);
          })
        }
      >
        Ahora no
      </Boton>
    </div>
  );
}
