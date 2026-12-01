"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Aviso, Boton, GrupoOpciones, IconoRecuadro } from "@/componentes/ui";
import { TIPOS_PERSONAL, type TipoPersonal } from "@/lib/dominio/plantilla";
import {
  desbloquearConPin,
  desbloquearPiso,
  mensajePin,
  type ResultadoPin,
} from "@/lib/servidor/acceso-personal";
import { opcionesDesbloqueo, verificarDesbloqueo } from "@/lib/servidor/passkeys";
import { CampoPin } from "../_acceso/CampoPin";
import { usarPasskey } from "@/lib/acceso/passkey-cliente";
import { SESION_SIN_HUELLA } from "@/lib/acceso/mensajes-passkey";

type Modo = "passkey" | "pin" | "piso" | "sin_proteccion";

/** Pantalla de desbloqueo: un toque y la huella; o el PIN; o, en el piso, nombre y PIN. */
export function Desbloquear({
  modo,
  nombre,
  personas,
  siguiente,
}: {
  modo: Modo;
  nombre: string | null;
  personas: { id: string; nombre: string; tipo: string; detalle?: string | null }[];
  siguiente: string;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [persona, setPersona] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();

  const seguir = () => {
    router.replace(siguiente);
    router.refresh();
  };

  async function tras(r: ResultadoPin) {
    if (r === "ok") return seguir();
    setPin("");
    setError(await mensajePin(r));
  }

  function conHuella() {
    setError(null);
    iniciar(async () => {
      const e = await usarPasskey(opcionesDesbloqueo, verificarDesbloqueo);
      if (e === SESION_SIN_HUELLA) {
        // La pantalla era de una sesión ya cerrada: se vuelve a cargar completa con la de ahora
        // (su PIN, proteger el teléfono o, si no está bloqueada, a donde iba). Carga completa y
        // no router.refresh(): el proxy decide el destino y una redirección en una recarga
        // parcial deja la pantalla en "no se pudo cargar".
        setError(`${e} Abriendo lo que corresponde a esta sesión…`);
        window.location.reload();
      } else if (e) setError(e);
      else seguir();
    });
  }

  function conPin() {
    setError(null);
    if (!/^\d{4}$/.test(pin)) return setError("El PIN son 4 números.");
    iniciar(async () => {
      await tras(
        modo === "piso" && persona
          ? await desbloquearPiso(persona, pin)
          : await desbloquearConPin(pin),
      );
    });
  }

  const encabezado = (titulo: string, detalle: string) => (
    <div className="flex flex-col items-center gap-3 text-center">
      <IconoRecuadro
        icono="escudo"
        color={modo === "piso" ? "azul" : "verde"}
        className="size-14! rounded-[14px]!"
      />
      <h1 className="text-titulo-1 text-texto">{titulo}</h1>
      <p className="text-subencabezado text-texto-secundario">{detalle}</p>
    </div>
  );
  const avisoError = error ? (
    <Aviso tono="error" anunciar="urgente">
      {error}
    </Aviso>
  ) : null;

  if (modo === "sin_proteccion") {
    return (
      <div className="flex flex-col gap-6">
        {encabezado("Este teléfono está bloqueado", "No tiene huella ni PIN para desbloquearlo.")}
        <Aviso tono="info">
          Pide a tu jefe de servicio un enlace nuevo y ábrelo en este teléfono.
        </Aviso>
      </div>
    );
  }

  if (modo === "passkey") {
    return (
      <div className="flex flex-col gap-6">
        {encabezado(
          nombre ? `Hola, ${nombre}` : "Bloqueado",
          "Pasó un rato sin uso. Confirma que eres tú.",
        )}
        {avisoError}
        <Boton
          tamano="grande"
          ancho="completo"
          icono="escudo"
          cargando={ocupado}
          onClick={conHuella}
        >
          Desbloquear
        </Boton>
      </div>
    );
  }

  if (modo === "piso" && !persona) {
    return (
      <div className="flex flex-col gap-6">
        {encabezado("Computadora del piso", "Elige tu nombre y pon tu PIN para capturar.")}
        <GrupoOpciones
          etiqueta="¿Quién eres?"
          etiquetaOculta
          opciones={personas.map((p) => ({
            valor: p.id,
            etiqueta: p.nombre,
            // "Residente · R2 · Guardia A": al elegir se sabe a qué guardia pertenece.
            descripcion: [TIPOS_PERSONAL[p.tipo as TipoPersonal], p.detalle]
              .filter(Boolean)
              .join(" · "),
          }))}
          valor={persona}
          alCambiar={setPersona}
          alElegirConToque={(v) => {
            setError(null);
            setPersona(v);
          }}
        />
      </div>
    );
  }

  const elegido = personas.find((p) => p.id === persona);
  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        conPin();
      }}
    >
      {encabezado(
        elegido ? elegido.nombre : nombre ? `Hola, ${nombre}` : "Bloqueado",
        modo === "piso" ? "Tu PIN de 4 números." : "Pasó un rato sin uso. Pon tu PIN.",
      )}
      <CampoPin etiqueta="PIN" valor={pin} alCambiar={setPin} autoFocus error={error} />
      <div className="flex flex-col gap-2.5">
        <Boton
          type="submit"
          tamano="grande"
          ancho="completo"
          cargando={ocupado}
          textoCargando="Comprobando…"
        >
          Entrar
        </Boton>
        {modo === "piso" ? (
          <Boton
            variante="plano"
            ancho="completo"
            onClick={() => {
              setPersona(null);
              setPin("");
              setError(null);
            }}
          >
            No soy yo
          </Boton>
        ) : null}
      </div>
    </form>
  );
}
