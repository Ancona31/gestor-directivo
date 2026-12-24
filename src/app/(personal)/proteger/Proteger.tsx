"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Aviso, Boton, IconoRecuadro } from "@/componentes/ui";
import { LARGO_PIN, MENSAJE_PIN_NO_COINCIDE, problemaPinNuevo } from "@/lib/acceso/pin";
import { definirPin } from "@/lib/servidor/acceso-personal";
import { opcionesRegistroDispositivo, verificarRegistroDispositivo } from "@/lib/servidor/passkeys";
import { CampoPin } from "../_acceso/CampoPin";
import { passkeyDisponible, registrarPasskey } from "@/lib/acceso/passkey-cliente";
import { noHuboRespuesta } from "@/lib/navegacion/acciones";

type Paso = "huella" | "pin" | "pin_opcional";

/**
 * Proteger un dispositivo personal recién dado de alta: un toque para registrar su huella, cara
 * o código (passkey). Si el equipo no lo permite, PIN de 6 números. Después ofrece crear el PIN
 * para la computadora del piso (se puede dejar para luego).
 */
export function Proteger({
  destino,
  nombre,
  tienePasskey,
  tienePin,
}: {
  /** A dónde sigue al terminar (/hoy para el personal), sin pasar por /inicio. */
  destino: string;
  nombre: string;
  tienePasskey: boolean;
  tienePin: boolean;
}) {
  const router = useRouter();
  const [paso, setPaso] = useState<Paso>(
    tienePasskey ? (tienePin ? "huella" : "pin_opcional") : "huella",
  );
  const [disponible, setDisponible] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [otraVez, setOtraVez] = useState("");
  const [ocupado, iniciar] = useTransition();

  useEffect(() => {
    void passkeyDisponible().then(setDisponible);
  }, []);

  const terminar = () => router.replace(destino);

  function usarHuella() {
    setError(null);
    iniciar(async () => {
      const e = await registrarPasskey(opcionesRegistroDispositivo, verificarRegistroDispositivo);
      if (e) return setError(e);
      if (tienePin) terminar();
      else setPaso("pin_opcional");
    });
  }

  function guardarPin() {
    setError(null);
    const problema = problemaPinNuevo(pin);
    if (problema) return setError(problema);
    if (pin !== otraVez) return setError(MENSAJE_PIN_NO_COINCIDE);
    iniciar(async () => {
      const r = await definirPin(pin).catch(noHuboRespuesta);
      if (!r.ok) return setError(r.error);
      terminar();
    });
  }

  if (paso === "huella") {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <IconoRecuadro icono="escudo" color="verde" className="size-14! rounded-[14px]!" />
          <h1 className="text-titulo-1 text-texto">Protege tu teléfono</h1>
          <p className="text-subencabezado text-texto-secundario">
            {nombre ? `${nombre}, cuando` : "Cuando"} pase un rato sin usarlo, te pedirá tu huella,
            tu cara o el código de tu teléfono.
          </p>
        </div>
        {error ? (
          <Aviso tono="error" anunciar="urgente">
            {error}
          </Aviso>
        ) : null}
        {disponible === false ? (
          <Aviso tono="info" titulo="Este equipo no permite huella aquí">
            Usarás un PIN de 6 números para desbloquearlo.
          </Aviso>
        ) : null}
        <div className="flex flex-col gap-2.5">
          {disponible !== false ? (
            <Boton
              tamano="grande"
              ancho="completo"
              icono="escudo"
              cargando={ocupado}
              onClick={usarHuella}
            >
              Usar huella o cara
            </Boton>
          ) : null}
          <Boton
            variante={disponible === false ? "relleno" : "plano"}
            tamano={disponible === false ? "grande" : "normal"}
            ancho="completo"
            onClick={() => {
              setError(null);
              setPaso("pin");
            }}
          >
            {disponible === false ? "Crear mi PIN" : "Prefiero un PIN"}
          </Boton>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-titulo-1 text-texto">
          {paso === "pin" ? "Crea tu PIN" : "¿Usarás la computadora del piso?"}
        </h1>
        <p className="text-subencabezado text-texto-secundario">
          {paso === "pin"
            ? "6 números. Con él entras en un equipo nuevo y en la computadora del piso."
            : "Ahí se entra con tu nombre y un PIN de 6 números. Créalo ahora o después en “Mi acceso”."}
        </p>
      </div>
      <div className="flex flex-col gap-4">
        <CampoPin etiqueta="PIN nuevo" valor={pin} alCambiar={setPin} largo={LARGO_PIN} autoFocus />
        <CampoPin
          etiqueta="Escríbelo otra vez"
          valor={otraVez}
          alCambiar={setOtraVez}
          largo={LARGO_PIN}
          error={error}
        />
      </div>
      <div className="flex flex-col gap-2.5">
        <Boton
          tamano="grande"
          ancho="completo"
          cargando={ocupado}
          textoCargando="Guardando…"
          onClick={guardarPin}
        >
          Guardar PIN
        </Boton>
        {paso === "pin_opcional" ? (
          <Boton variante="plano" ancho="completo" onClick={terminar}>
            Ahora no
          </Boton>
        ) : null}
      </div>
    </div>
  );
}
