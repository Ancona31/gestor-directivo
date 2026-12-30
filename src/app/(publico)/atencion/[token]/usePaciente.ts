import { useCallback, useEffect, useRef, useState } from "react";
import {
  PAGINA_APAGADA,
  type DatosDelPaciente,
  type LoDelPaciente,
  type PeticionDelPaciente,
  type RespuestaAlPaciente,
} from "@/lib/dominio/atencion-paciente";
import { casilla } from "@/lib/navegacion/pestana";

type SinSobre<T> = T extends unknown ? Omit<T, "token" | "sesion"> : never;
/** Lo que se pide; la dirección y la sesión se ponen aquí. */
export type Pedido = SinSobre<PeticionDelPaciente>;
type Respondio = { lo: LoDelPaciente | null; error: string | null };
export type Pedir = (p: Pedido) => Promise<Respondio>;
export type Corregir = (datos: DatosDelPaciente) => Promise<Respondio>;

const PACIENCIA_MS = 15_000;
const SIN_RED = "No se pudo. Revise su internet y vuelva a intentar.";
/** La sesión vive en la pestaña: al cerrarla se acaba, y dos pestañas pueden ser de dos pacientes. */
const CASILLA = casilla("argus:atencion");
const EN_TURNO = "turno";
const guardada = (token: string) => {
  const [de, sesion, donde] = (CASILLA.leer() ?? "").split(" ");
  return de === token && sesion ? { sesion, enTurno: donde === EN_TURNO } : null;
};
const guardar = (token: string, sesion: string | null, enTurno: boolean) =>
  sesion
    ? CASILLA.poner([token, sesion, ...(enTurno ? [EN_TURNO] : [])].join(" "))
    : CASILLA.quitar();

/** Lo que manda lo que se escribió. Si la apagaron mientras, se dice ahí mismo y no se pierde. */
const CON_LO_ESCRITO: Pedido["que"][] = [
  "entrar",
  "contacto",
  "escribir",
  "comprobante",
  "queja",
  "cambio",
];

const selloDeLaDireccion = () => new URLSearchParams(window.location.search).get("t");
/** Recargó estando en «Su turno»: ahí se queda. Si volvió a leer el QR, empieza en el inicio. */
export const seQuedoEnSuTurno = (token: string) =>
  guardada(token)?.enTurno === true && !selloDeLaDireccion();

/** Ya leído, el sello del QR se quita de la barra: no se queda en el historial ni al compartir la página. */
function quitarSello() {
  if (selloDeLaDireccion())
    window.history.replaceState(window.history.state, "", window.location.pathname);
}

/** Lo que el servidor dice que hay. `sinRed`: ni siquiera se pudo abrir. */
export function usePaciente(token: string) {
  const [lo, setLo] = useState<LoDelPaciente | null>(null);
  const [sinRed, setSinRed] = useState(false);
  // Lo que escribió en esta página, para no pedírselo otra vez si corrige sus datos. No se guarda en el aparato.
  const [curp, setCurp] = useState("");
  const [contacto, setContacto] = useState<Extract<Pedido, { que: "contacto" }> | null>(null);
  const sesion = useRef<string | null>(null);
  const sello = useRef<string | null>(null);
  const enTurno = useRef(false);

  const pedir = useCallback<Pedir>(
    async (p) => {
      try {
        const r = await fetch("/api/atencion/paciente", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...p, token, sesion: sesion.current }),
          cache: "no-store",
          signal: AbortSignal.timeout(PACIENCIA_MS),
        });
        if (!r.ok) return { lo: null, error: SIN_RED };
        const queda = (await r.json()) as RespuestaAlPaciente;
        sesion.current = queda.sesion;
        guardar(token, queda.sesion, enTurno.current);
        if (queda.lo.estado === "apagada" && CON_LO_ESCRITO.includes(p.que))
          return { lo: queda.lo, error: `${PAGINA_APAGADA.titulo}. ${PAGINA_APAGADA.texto}` };
        setLo(queda.lo);
        if (!queda.error && p.que === "entrar") {
          setCurp(p.datos.curp);
          // Pudo entrar otra persona: su teléfono no es este. Al corregir, se queda.
          setContacto(null);
        }
        if (!queda.error && p.que === "contacto") setContacto(p);
        return { lo: queda.lo, error: queda.error ?? null };
      } catch {
        return { lo: null, error: SIN_RED };
      }
    },
    [token],
  );

  /** Vuelve a entrar con los datos corregidos y, si aquí mismo dejó su teléfono, lo deja otra vez. */
  const corregir = useCallback<Corregir>(
    async (datos) => {
      const r = await pedir({ que: "entrar", datos });
      setContacto(contacto);
      const falta = r.lo?.estado === "abierta" && r.lo.inicio && !r.lo.inicio.telefono;
      return !r.error && falta && contacto ? pedir(contacto) : r;
    },
    [pedir, contacto],
  );

  const abrir = useCallback(async () => {
    const r = await pedir({ que: "abrir", sello: sello.current });
    // Apagada, el QR sigue sirviendo: al encender, se recarga y ya.
    if (r.lo && r.lo.estado !== "apagada") {
      sello.current = null;
      quitarSello();
    }
    setSinRed(!r.lo);
  }, [pedir]);

  useEffect(() => {
    sesion.current ??= guardada(token)?.sesion ?? null;
    sello.current ??= selloDeLaDireccion();
    void abrir();
  }, [abrir, token]);

  /** Con la sesión, en la misma pestaña, y nada más que eso: el turno siempre se pregunta. */
  const recordarTurno = useCallback(
    (esta: boolean) => {
      enTurno.current = esta;
      if (sesion.current) guardar(token, sesion.current, esta);
    },
    [token],
  );

  return { lo, sinRed, pedir, abrir, curp, corregir, recordarTurno };
}
