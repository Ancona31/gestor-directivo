"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Avatar, Aviso, Boton, Campo, FilaLista, IconoRecuadro, Lista } from "@/componentes/ui";
import { esPinAnterior, LARGO_PIN } from "@/lib/acceso/pin";
import { iniciales, TIPOS_PERSONAL, type TipoPersonal } from "@/lib/dominio/plantilla";
import {
  buscarEnPiso,
  desbloquearConPin,
  desbloquearPiso,
  type CoincidenciaPiso,
  type RespuestaPin,
} from "@/lib/servidor/acceso-personal";
import { opcionesDesbloqueo, verificarDesbloqueo } from "@/lib/servidor/passkeys";
import { CampoPin } from "../_acceso/CampoPin";
import { usarPasskey } from "@/lib/acceso/passkey-cliente";
import { SESION_SIN_HUELLA } from "@/lib/acceso/mensajes-passkey";

type Modo = "passkey" | "pin" | "piso" | "sin_proteccion";

const MINIMO_LETRAS = 3;
/** Espera tras la última tecla antes de buscar: no una búsqueda por letra. */
const ESPERA_BUSQUEDA_MS = 220;

/** «Residente · R2 · Guardia A»: al elegir se sabe de quién se trata. */
function describirGrupo(p: CoincidenciaPiso): string {
  return [TIPOS_PERSONAL[p.grupo as TipoPersonal] ?? null, p.detalle].filter(Boolean).join(" · ");
}

function letrasDe(texto: string): number {
  return texto.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").length;
}

/**
 * Pantalla de desbloqueo: un toque y la huella; o el PIN de 6 (se envía solo al sexto número); o,
 * en la computadora del piso, escribir el nombre (desde 3 letras salen las coincidencias, nunca
 * la lista completa) y el PIN. Mientras dure la transición, el PIN de 4 de antes también sirve
 * en el piso y en el propio teléfono («Entrar con mi PIN de 4 números»).
 */
export function Desbloquear({
  modo,
  nombre,
  siguiente,
}: {
  modo: Modo;
  nombre: string | null;
  siguiente: string;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [persona, setPersona] = useState<CoincidenciaPiso | null>(null);
  const [ocupado, iniciar] = useTransition();
  const enviando = useRef(false);

  const seguir = () => {
    router.replace(siguiente);
    router.refresh();
  };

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

  function conPin(valor: string) {
    if (enviando.current) return;
    enviando.current = true;
    setError(null);
    iniciar(async () => {
      try {
        const r: RespuestaPin =
          modo === "piso" && persona
            ? await desbloquearPiso(persona.ref, valor)
            : await desbloquearConPin(valor);
        if (r.resultado === "ok") return seguir();
        setPin("");
        setError(r.mensaje);
      } finally {
        enviando.current = false;
      }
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
        {error ? (
          <Aviso tono="error" anunciar="urgente">
            {error}
          </Aviso>
        ) : null}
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
      <BuscarNombre
        alElegir={(p) => {
          setError(null);
          setPin("");
          setPersona(p);
        }}
      />
    );
  }

  const campoPin = (
    <div className="flex flex-col gap-2.5">
      <CampoPin
        etiqueta="Tu PIN"
        valor={pin}
        alCambiar={setPin}
        alCompletar={conPin}
        largo={LARGO_PIN}
        autoFocus
        ayuda={ocupado ? "Comprobando…" : undefined}
        error={error}
      />
      {/* Transición: el PIN de 4 de antes no llega al sexto número; se envía con este botón. */}
      {esPinAnterior(pin) ? (
        <Boton
          variante="tintado"
          ancho="completo"
          cargando={ocupado}
          textoCargando="Comprobando…"
          onClick={() => conPin(pin)}
        >
          Entrar con mi PIN de 4 números
        </Boton>
      ) : null}
    </div>
  );

  if (modo === "piso" && persona) {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <Avatar texto={iniciales(persona.nombre)} semilla={persona.ref} tamano="grande" />
          <h1 className="text-titulo-1 text-texto">{persona.nombre}</h1>
          <p className="text-subencabezado text-texto-secundario">{describirGrupo(persona)}</p>
        </div>
        {campoPin}
        <Boton
          variante="plano"
          ancho="completo"
          icono="flecha-izquierda"
          onClick={() => {
            setPersona(null);
            setPin("");
            setError(null);
          }}
        >
          No soy yo
        </Boton>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {encabezado(
        nombre ? `Hola, ${nombre}` : "Bloqueado",
        "Pasó un rato sin uso. Pon tu PIN de 6 números.",
      )}
      {campoPin}
    </div>
  );
}

/** Computadora del piso: «Escribe tu nombre» y, desde 3 letras, hasta 6 coincidencias. */
function BuscarNombre({ alElegir }: { alElegir: (p: CoincidenciaPiso) => void }) {
  const [texto, setTexto] = useState("");
  const [personas, setPersonas] = useState<CoincidenciaPiso[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const turno = useRef(0);
  const suficiente = letrasDe(texto) >= MINIMO_LETRAS;

  useEffect(() => {
    const mio = ++turno.current;
    if (!suficiente) return;
    const espera = window.setTimeout(() => {
      void buscarEnPiso(texto).then((r) => {
        // Solo la respuesta de lo último que se escribió.
        if (mio !== turno.current) return;
        if (r.ok) {
          setPersonas(r.personas);
          setError(null);
        } else {
          setPersonas(null);
          setError(r.error);
        }
      });
    }, ESPERA_BUSQUEDA_MS);
    return () => window.clearTimeout(espera);
  }, [texto, suficiente]);

  const visibles = suficiente ? personas : null;
  const pie = !suficiente
    ? "Escribe al menos 3 letras de tu nombre o apellido."
    : error
      ? error
      : visibles && visibles.length === 0
        ? "Sin coincidencias. Revisa cómo lo escribiste."
        : null;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col items-center gap-3 text-center">
        <IconoRecuadro icono="escudo" color="azul" className="size-14! rounded-[14px]!" />
        <p className="text-pie font-semibold text-texto-secundario">Computadora del piso</p>
        <h1 className="text-titulo-1 text-texto">¿Quién eres?</h1>
        <p className="text-subencabezado text-texto-secundario">
          Escribe tu nombre o apellido y pon tu PIN de 6 números.
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <Campo
          etiqueta="Escribe tu nombre"
          type="search"
          placeholder="Nombre o apellido"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
          maxLength={60}
          autoFocus
          value={texto}
          onChange={(e) => setTexto(e.currentTarget.value)}
        />
        {visibles && visibles.length > 0 ? (
          <Lista aria-label="Coincidencias">
            {visibles.map((p) => (
              <FilaLista
                key={p.ref}
                inicio={<Avatar texto={iniciales(p.nombre)} semilla={p.ref} tamano="chico" />}
                titulo={p.nombre}
                detalle={describirGrupo(p)}
                onClick={() => alElegir(p)}
              />
            ))}
          </Lista>
        ) : null}
        <p
          className="min-h-[1.25rem] px-1 text-pie text-texto-secundario"
          role={error ? "alert" : "status"}
          aria-live="polite"
        >
          {pie}
        </p>
      </div>
    </div>
  );
}
