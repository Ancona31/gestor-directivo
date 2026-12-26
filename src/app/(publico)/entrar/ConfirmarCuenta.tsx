"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Aviso, Boton } from "@/componentes/ui";
import { CampoPin } from "@/app/(personal)/_acceso/CampoPin";
import { registrarPasskey, usarPasskey } from "@/lib/acceso/passkey-cliente";
import { mensajeBloqueoPin, type BloqueoPin, type PinDeLaCuenta } from "@/lib/acceso/pin-jefe";
import { salirDeLaCuenta } from "@/app/(personal)/_acceso/salir-de-la-cuenta";
import {
  opcionesRegistroCuenta,
  opcionesVerificacionCuenta,
  verificarCuenta,
  verificarRegistroCuenta,
} from "@/lib/servidor/passkeys";
import { entrarConPinJefe } from "@/lib/servidor/pin-jefe";
import { noHuboRespuesta, guardarAccion } from "@/lib/navegacion/acciones";

/**
 * Segundo factor del jefe: registrar (la primera vez) o confirmar con su huella o cara (passkey,
 * o el teléfono por QR en una computadora sin passkey propia) o con su PIN de 4 o 6 números (0597, 0821).
 * El PIN bloqueado nunca quita la passkey: la pantalla lo dice y el botón sigue ahí.
 *
 * `alConfirmar` (0603): confirmar a media pantalla, cuando la confirmación venció. Al confirmar
 * (con PIN o passkey) se llama en lugar de navegar, así no se pierde lo que había en pantalla.
 */
export function ConfirmarCuenta({
  modo,
  siguiente,
  pin,
  alConfirmar,
}: {
  modo: "registrar" | "verificar";
  siguiente: string;
  pin?: PinDeLaCuenta | null;
  alConfirmar?: (metodo: "pin" | "passkey") => void;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const conPinDisponible = modo === "verificar" && Boolean(pin?.tiene);
  const [conPin, setConPin] = useState(conPinDisponible && Boolean(pin?.preferido));
  const [valor, setValor] = useState("");
  // Cuántos números tiene su PIN (0821): al último se envía solo, sea de 4 o de 6.
  const largo = pin?.largo ?? 4;
  const [bloqueo, setBloqueo] = useState<BloqueoPin | null>(pin?.bloqueo ?? null);
  const [ahora, setAhora] = useState(() => new Date());

  // El aviso de bloqueo cuenta los minutos; al vencer (en este equipo) el PIN vuelve solo.
  useEffect(() => {
    if (!bloqueo || bloqueo.total) return;
    const reloj = window.setInterval(() => {
      const t = new Date();
      setAhora(t);
      if (bloqueo.hasta && Date.parse(bloqueo.hasta) <= t.getTime()) setBloqueo(null);
    }, 15_000);
    return () => window.clearInterval(reloj);
  }, [bloqueo]);

  const seguir = () => {
    if (alConfirmar) return alConfirmar("pin");
    router.replace(siguiente);
    router.refresh();
  };

  function conPasskey() {
    setError(null);
    iniciar(async () => {
      const e =
        modo === "registrar"
          ? await registrarPasskey(opcionesRegistroCuenta, verificarRegistroCuenta)
          : await usarPasskey(opcionesVerificacionCuenta, verificarCuenta);
      if (e) return setError(e);
      if (modo === "registrar") return seguir();
      if (alConfirmar) return alConfirmar("passkey");
      // Verificada con passkey: la página decide (el aviso de intentos con su PIN, o seguir).
      router.refresh();
    });
  }

  function enviarPin(pinCompleto: string) {
    setError(null);
    iniciar(async () => {
      const r = await entrarConPinJefe(pinCompleto).catch(noHuboRespuesta);
      if (r.ok) return seguir();
      setValor("");
      if (r.bloqueo) {
        setAhora(new Date());
        setBloqueo(r.bloqueo);
        return;
      }
      if (r.sinPin) setConPin(false);
      setError(r.error);
    });
  }

  const avisoError = error ? (
    <Aviso tono="error" anunciar="urgente">
      {error}
    </Aviso>
  ) : null;

  const botonPasskey = (principal: boolean) => (
    <Boton
      variante={principal ? "primario" : "gris"}
      tamano="grande"
      ancho="completo"
      icono="escudo"
      cargando={ocupado && !conPin}
      onClick={conPasskey}
    >
      {modo === "registrar"
        ? "Registrar huella o cara"
        : principal
          ? "Confirmar con huella o cara"
          : "Usar mi teléfono, huella o cara"}
    </Boton>
  );

  const salir = (
    <Boton
      variante="plano"
      ancho="completo"
      onClick={() =>
        guardarAccion(
          iniciar,
          {
            nombre: "Cerrar sesión",
            accion: salirDeLaCuenta,
            args: () => [],
            repetible: true,
            sinValor: true,
          },
          () => undefined,
        )
      }
    >
      Salir
    </Boton>
  );

  if (conPin) {
    return (
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (valor.length === largo) enviarPin(valor);
        }}
      >
        {bloqueo ? avisoError : null}
        {bloqueo ? (
          <Aviso tono="atencion" anunciar="cortes">
            {mensajeBloqueoPin(bloqueo, ahora)}
          </Aviso>
        ) : (
          <CampoPin
            etiqueta="PIN"
            valor={valor}
            alCambiar={(v) => {
              setValor(v);
              // Al último número se envía solo: en la computadora, cuatro (o seis) teclas y listo.
              if (v.length === largo && !ocupado) enviarPin(v);
            }}
            largo={largo}
            autoFocus
            error={error}
          />
        )}
        {bloqueo ? botonPasskey(true) : botonPasskey(false)}
        {salir}
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {avisoError}
      {bloqueo && conPinDisponible ? (
        <Aviso tono="atencion">{mensajeBloqueoPin(bloqueo, ahora)}</Aviso>
      ) : null}
      {botonPasskey(true)}
      {conPinDisponible && !bloqueo ? (
        <Boton
          variante="gris"
          tamano="grande"
          ancho="completo"
          icono="candado"
          onClick={() => {
            setError(null);
            setConPin(true);
          }}
        >
          Usar mi PIN
        </Boton>
      ) : null}
      {salir}
    </div>
  );
}
