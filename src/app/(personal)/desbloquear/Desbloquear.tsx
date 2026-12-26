"use client";

import { useLayoutEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Avatar, Aviso, Boton, IconoRecuadro } from "@/componentes/ui";
import { esPinAnterior, LARGO_PIN } from "@/lib/acceso/pin";
import { RUTA_ENTRADA } from "@/lib/acceso/rutas-acceso";
import { iniciales } from "@/lib/dominio/plantilla";
import {
  buscarEnPiso,
  desbloquearConPin,
  desbloquearPiso,
  olvideConPasskey,
  type CoincidenciaPiso,
  type RespuestaPin,
} from "@/lib/servidor/acceso-personal";
import {
  opcionesDesbloqueo,
  opcionesOlvido,
  verificarDesbloqueo,
  verificarOlvido,
} from "@/lib/servidor/passkeys";
import { BuscarNombre, describirGrupo } from "../_acceso/BuscarNombre";
import { CampoPin } from "../_acceso/CampoPin";
import { FlujoCrearPin } from "../_acceso/FlujoCrearPin";
import { usarPasskey } from "@/lib/acceso/passkey-cliente";
import { SESION_SIN_HUELLA } from "@/lib/acceso/mensajes-passkey";
import { noHuboRespuesta } from "@/lib/navegacion/acciones";
import { porEntrar } from "@/lib/navegacion/pestana";
import { soloSeVioElDesbloqueo } from "../_piso/barra-sigue";

type Modo = "passkey" | "pin" | "piso" | "sin_proteccion";
type Olvido = null | "inicio" | "nuevo" | "listo";

interface PropsDesbloquear {
  modo: Modo;
  nombre: string | null;
  siguiente: string;
  porPersona?: boolean;
  /** 30 días sin entrar en este equipo (0803): esta vez va el PIN. */
  requierePin?: boolean;
  /** La persona tiene huella o cara en este equipo (para «Olvidé mi PIN»). */
  tienePasskey?: boolean;
}

/**
 * Cada bloqueo empieza de cero. Con cacheComponents la ruta se conserva oculta con su estado; se
 * descarta al ocultarse, no al volver, para no guardar nada de lo escrito.
 */
export function Desbloquear(props: PropsDesbloquear) {
  const [vez, setVez] = useState(0);
  useLayoutEffect(() => () => setVez((v) => v + 1), []);
  return <EstaVez key={vez} {...props} />;
}

/** Entra quien puso su PIN: si no es quien estaba, lo que dejó la otra persona se borra. */
async function enElPiso(persona: CoincidenciaPiso, pin: string): Promise<RespuestaPin> {
  const entro = porEntrar(persona.pestana);
  const r = await desbloquearPiso(persona.ref, pin).catch(noHuboRespuesta);
  // Con una falla pudo haber entrado: no se dice que no.
  if (r.resultado !== "error") entro(r.pestana ?? null);
  return r;
}

/**
 * Pantalla de desbloqueo: un toque y la huella; o el PIN de 6 (se envía solo al sexto número); o,
 * en la computadora del piso, escribir el nombre (desde 3 letras salen las coincidencias, nunca
 * la lista completa) y el PIN. Mientras dure la transición, el PIN de 4 de antes también sirve
 * en el piso y en el propio teléfono («Entrar con mi PIN de 4 números»).
 *
 * En el equipo de una persona del acceso nuevo (0803): «Usar mi PIN» de respaldo junto a la
 * huella; tras 30 días sin entrar, solo el PIN; y «Olvidé mi PIN» con la huella o cara (0804).
 */
function EstaVez({
  modo: modoInicial,
  nombre,
  siguiente,
  porPersona = false,
  requierePin = false,
  tienePasskey = false,
}: PropsDesbloquear) {
  const router = useRouter();
  const [modo, setModo] = useState<Modo>(modoInicial);
  const [olvido, setOlvido] = useState<Olvido>(null);
  const [error, setError] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [persona, setPersona] = useState<CoincidenciaPiso | null>(null);
  const [ocupado, iniciar] = useTransition();
  const enviando = useRef(false);

  const seguir = () => {
    // Con el documento recién cargado, la pantalla siguiente llega fresca y se arma una vez.
    if (soloSeVioElDesbloqueo()) return router.replace(siguiente);
    // Si enseñó otras antes de bloquearse (sin recargar), carga completa: en memoria quedan pantallas
    // que en la computadora compartida podrían ser de otra persona, y Next recuerda que a donde se iba
    // redirigía aquí (volvía a esta ruta y la dejaba en blanco).
    window.location.replace(siguiente);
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
        const r =
          modo === "piso" && persona
            ? await enElPiso(persona, valor)
            : await desbloquearConPin(valor).catch(noHuboRespuesta);
        if (r.resultado === "ok") return seguir();
        setPin("");
        setError(r.mensaje);
      } finally {
        enviando.current = false;
      }
    });
  }

  function confirmarOlvido() {
    setError(null);
    iniciar(async () => {
      const e = await usarPasskey(opcionesOlvido, verificarOlvido);
      if (e) setError(e);
      else setOlvido("nuevo");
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

  const errorVisible = error ? (
    <Aviso tono="error" anunciar="urgente">
      {error}
    </Aviso>
  ) : null;

  // «Olvidé mi PIN» con la huella o cara de este teléfono (maqueta E1).
  if (olvido === "inicio") {
    return (
      <div className="flex flex-col gap-6">
        {encabezado("Olvidé mi PIN", "Confirma con tu huella o cara y crea uno nuevo.")}
        {errorVisible}
        <Boton tamano="grande" ancho="completo" cargando={ocupado} onClick={confirmarOlvido}>
          Continuar con huella o cara
        </Boton>
        <Boton variante="plano" ancho="completo" onClick={() => setOlvido(null)}>
          Atrás
        </Boton>
      </div>
    );
  }
  if (olvido === "nuevo") {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-1.5 text-center">
          <h1 className="text-titulo-1 text-texto">Crea tu PIN nuevo</h1>
          <p className="text-subencabezado text-texto-secundario">
            6 números. El anterior deja de servir.
          </p>
        </div>
        <FlujoCrearPin
          alGuardar={async (v) => {
            const r = await olvideConPasskey(v).catch(noHuboRespuesta);
            if (!r.ok) return r.error;
            setOlvido("listo");
            return null;
          }}
        />
      </div>
    );
  }
  if (olvido === "listo") {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <IconoRecuadro icono="cheque" color="verde" className="size-14! rounded-[14px]!" />
          <h1 className="text-titulo-1 text-texto">PIN cambiado</h1>
          <p className="text-subencabezado text-texto-secundario">
            Tu PIN nuevo ya sirve aquí y en la computadora del piso.
          </p>
        </div>
        <Aviso tono="info">Avisamos a tu otro equipo que cambiaste tu PIN.</Aviso>
        <Boton tamano="grande" ancho="completo" onClick={seguir}>
          Listo
        </Boton>
      </div>
    );
  }

  const olvidePin = porPersona ? (
    tienePasskey && !requierePin ? (
      <Boton
        variante="plano"
        ancho="completo"
        onClick={() => {
          setError(null);
          setOlvido("inicio");
        }}
      >
        Olvidé mi PIN
      </Boton>
    ) : (
      <Boton
        variante="plano"
        ancho="completo"
        onClick={() => router.push(`${RUTA_ENTRADA}?paso=olvide&otra=1`)}
      >
        Olvidé mi PIN
      </Boton>
    )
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
        {errorVisible}
        <div className="flex flex-col gap-2.5">
          <Boton
            tamano="grande"
            ancho="completo"
            icono="escudo"
            cargando={ocupado}
            onClick={conHuella}
          >
            {porPersona ? "Entrar con huella o cara" : "Desbloquear"}
          </Boton>
          {porPersona ? (
            <Boton
              variante="plano"
              ancho="completo"
              onClick={() => {
                setError(null);
                setModo("pin");
              }}
            >
              Usar mi PIN
            </Boton>
          ) : null}
          {porPersona ? (
            <Boton
              variante="plano"
              ancho="completo"
              onClick={() => router.push(`${RUTA_ENTRADA}?otra=1`)}
            >
              No soy yo
            </Boton>
          ) : null}
        </div>
      </div>
    );
  }

  if (modo === "piso" && !persona) {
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
        <BuscarNombre
          buscar={buscarEnPiso}
          alElegir={(p) => {
            setError(null);
            setPin("");
            setPersona(p);
          }}
        />
      </div>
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
      {requierePin
        ? encabezado(
            "Pon tu PIN",
            "Hace más de 30 días que no entras en este teléfono. Por seguridad, esta vez va el PIN; después vuelve la huella.",
          )
        : encabezado(
            nombre ? `Hola, ${nombre}` : "Bloqueado",
            "Pasó un rato sin uso. Pon tu PIN de 6 números.",
          )}
      {campoPin}
      <div className="flex flex-col gap-2.5">
        {modoInicial === "passkey" && !requierePin ? (
          <Boton
            variante="plano"
            ancho="completo"
            onClick={() => {
              setError(null);
              setPin("");
              setModo("passkey");
            }}
          >
            Atrás
          </Boton>
        ) : null}
        {olvidePin}
      </div>
    </div>
  );
}
