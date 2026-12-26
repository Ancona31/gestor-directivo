"use client";

import { useEffect, useState } from "react";
import { Aviso, Boton, IconoRecuadro } from "@/componentes/ui";
import {
  BuscarNombre,
  describirGrupo,
  type PersonaBuscada,
} from "@/app/(personal)/_acceso/BuscarNombre";
import { CasillasPin } from "@/app/(personal)/_acceso/CasillasPin";
import { SIN_COMPROBAR, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { buscarNombres, entrarConNombre } from "@/lib/servidor/entrada";

export type MotivoQr =
  | "identificarse"
  | "no_sirve"
  | "realizada"
  | "suspendida"
  | "cancelada"
  | "sin_fecha"
  | typeof SIN_COMPROBAR;

/** Cómo terminó la cirugía del QR (0966: un solo QR por cirugía; deja de servir al terminar). */
const TERMINADA: Record<
  Exclude<MotivoQr, "identificarse" | "no_sirve" | typeof SIN_COMPROBAR>,
  [string, string]
> = {
  realizada: [
    "Esta cirugía ya se cerró",
    "Ya quedó registrada. Si hay que corregir algo, pídelo a tu jefatura.",
  ],
  suspendida: ["Esta cirugía se suspendió", "Cuando se reprograme, este mismo QR vuelve a servir."],
  cancelada: ["Esta cirugía se canceló", "Ya no se opera: este QR ya no sirve."],
  sin_fecha: [
    "Esta cirugía ya no tiene fecha",
    "Cuando se programe, este mismo QR vuelve a servir.",
  ],
};

const TOKEN = /^[A-Za-z0-9_-]{16,128}$/;

/** El token del QR, del fragmento (#t=…); se quita de la barra en cuanto se lee. */
function leerToken(): string | null {
  const t = new URLSearchParams(window.location.hash.slice(1)).get("t");
  return t && TOKEN.test(t) ? t : null;
}

/**
 * El QR de la hoja en un teléfono sin la sesión del servicio (quirofano-dia.md §3: «pide nombre y
 * PIN; si el teléfono ya está registrado, no pide nada»). Usa la entrada de Acceso tal como es
 * (buscar el nombre y el PIN de 6) y vuelve al QR, que abre el cierre de esa cirugía.
 */
export function Identificarse({ motivo }: { motivo: MotivoQr }) {
  const [token, setToken] = useState<string | null>(null);
  const [leido, setLeido] = useState(false);
  const [otroNombre, setOtroNombre] = useState(false);
  const [persona, setPersona] = useState<PersonaBuscada | null>(null);
  const [pin, setPin] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = leerToken();
    if (window.location.hash)
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    // Leer el fragmento solo existe en el navegador: un único ajuste al montar.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setToken(t);
    setLeido(true);
  }, []);

  async function entrar(p: PersonaBuscada, v: string) {
    if (!token) return;
    setOcupado(true);
    setError(null);
    const r = await entrarConNombre(p.ref, v).catch(fallaDeAccionCallada);
    if (r?.resultado === "ok") {
      window.location.replace(`/q/${token}`);
      return;
    }
    setOcupado(false);
    setPin("");
    setError(
      !r
        ? "No se pudo comprobar. Vuelve a intentarlo."
        : "minutos" in r
          ? `Demasiados intentos. Espera ${r.minutos} min.`
          : r.resultado === "apagado" || r.resultado === "terminado"
            ? "Tu PIN no está activo. Pide ayuda a tu jefatura."
            : (r.mensaje ?? "No se pudo entrar. Vuelve a intentarlo."),
    );
  }

  if (!leido) return null;
  if (!token)
    return (
      <Encabezado
        titulo="Este QR no sirve"
        detalle="Vuelve a escanear el QR de la hoja quirúrgica."
      />
    );

  // Falló la lectura: el teléfono puede estar registrado. No se pide el nombre; se vuelve a abrir el mismo QR.
  if (motivo === SIN_COMPROBAR)
    return (
      <>
        <Encabezado titulo="No se pudo abrir la cirugía" detalle={TEXTO_SIN_COMPROBAR} />
        <Boton
          ancho="completo"
          cargando={ocupado}
          onClick={() => {
            setOcupado(true);
            window.location.replace(`/q/${token}`);
          }}
        >
          Reintentar
        </Boton>
      </>
    );

  if (motivo !== "identificarse" && !otroNombre)
    return (
      <>
        <Encabezado
          titulo={motivo === "no_sirve" ? "Este QR no es de tu servicio" : TERMINADA[motivo][0]}
          detalle={
            motivo === "no_sirve"
              ? "O ya no sirve. Si es de tu servicio, entra con tu nombre."
              : TERMINADA[motivo][1]
          }
        />
        {motivo === "no_sirve" ? (
          <Boton variante="gris" ancho="completo" onClick={() => setOtroNombre(true)}>
            Entrar con mi nombre
          </Boton>
        ) : null}
      </>
    );

  if (persona)
    return (
      <>
        <Encabezado titulo={persona.nombre} detalle={describirGrupo(persona)} />
        <CasillasPin
          etiqueta="Tu PIN"
          valor={pin}
          alCambiar={(v) => {
            setPin(v);
            if (v) setError(null);
          }}
          alCompletar={(v) => void entrar(persona, v)}
          ocupado={ocupado}
          error={Boolean(error)}
          mensaje={ocupado ? "Comprobando…" : error}
        />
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
      </>
    );

  return (
    <>
      <Encabezado
        titulo="¿Quién registra la cirugía?"
        detalle="Este teléfono no está registrado. Queda a nombre de quien la llena."
      />
      {error ? (
        <Aviso tono="error" anunciar="urgente">
          {error}
        </Aviso>
      ) : null}
      <BuscarNombre buscar={buscarNombres} alElegir={(p) => setPersona(p)} />
    </>
  );
}

function Encabezado({ titulo, detalle }: { titulo: string; detalle: string }) {
  return (
    <div className="flex flex-col items-center gap-3 pt-2 text-center">
      <IconoRecuadro icono="bisturi" color="azul" className="size-14! rounded-[14px]!" />
      <div className="flex flex-col gap-1">
        <h1 className="text-titulo-1 text-balance text-texto">{titulo}</h1>
        <p className="text-subencabezado text-balance text-texto-secundario">{detalle}</p>
      </div>
    </div>
  );
}
