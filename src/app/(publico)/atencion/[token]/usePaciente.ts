import { useCallback, useEffect, useRef, useState } from "react";
import type {
  LoDelPaciente,
  PeticionDelPaciente,
  RespuestaAlPaciente,
} from "@/lib/dominio/atencion-paciente";

type SinSobre<T> = T extends unknown ? Omit<T, "token" | "sesion"> : never;
/** Lo que se pide; la dirección y la sesión se ponen aquí. */
export type Pedido = SinSobre<PeticionDelPaciente>;
export type Pedir = (p: Pedido) => Promise<{ lo: LoDelPaciente | null; error: string | null }>;

const PACIENCIA_MS = 15_000;
const SIN_RED = "No se pudo. Revise su internet y vuelva a intentar.";
/** La sesión vive en la pestaña: al cerrarla se acaba, y dos pestañas pueden ser de dos pacientes. */
const CAJON = "argus:atencion";
const guardada = (token: string) => {
  try {
    const [de, sesion] = (sessionStorage.getItem(CAJON) ?? "").split(" ");
    return de === token && sesion ? sesion : null;
  } catch {
    return null;
  }
};
const guardar = (token: string, sesion: string | null) => {
  try {
    if (sesion) sessionStorage.setItem(CAJON, `${token} ${sesion}`);
    else sessionStorage.removeItem(CAJON);
  } catch {
    // Sin permiso para guardar: la sesión dura lo que dure la página.
  }
};

/** El sello del QR se lee una vez y se quita de la barra: no se queda en el historial ni al compartir la página. */
function tomarSello(): string | null {
  const sello = new URLSearchParams(window.location.search).get("t");
  if (sello) window.history.replaceState(window.history.state, "", window.location.pathname);
  return sello;
}

/** Lo que el servidor dice que hay. `sinRed`: ni siquiera se pudo abrir. */
export function usePaciente(token: string) {
  const [lo, setLo] = useState<LoDelPaciente | null>(null);
  const [sinRed, setSinRed] = useState(false);
  const sesion = useRef<string | null>(null);
  const sello = useRef<string | null>(null);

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
        guardar(token, queda.sesion);
        setLo(queda.lo);
        return { lo: queda.lo, error: queda.error ?? null };
      } catch {
        return { lo: null, error: SIN_RED };
      }
    },
    [token],
  );

  const abrir = useCallback(async () => {
    const r = await pedir({ que: "abrir", sello: sello.current });
    if (r.lo) sello.current = null;
    setSinRed(!r.lo);
  }, [pedir]);

  useEffect(() => {
    sesion.current ??= guardada(token);
    sello.current ??= tomarSello();
    void abrir();
  }, [abrir, token]);

  return { lo, sinRed, pedir, abrir };
}
