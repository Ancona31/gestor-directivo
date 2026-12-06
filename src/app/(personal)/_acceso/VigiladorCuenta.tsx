"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Esqueleto, Modal } from "@/componentes/ui";
import { textoConfirmacionVencida, type PinDeLaCuenta } from "@/lib/acceso/pin-jefe";
import { hayIntentosPinSinVer, pinParaConfirmar } from "@/lib/servidor/pin-jefe";
import { ConfirmarCuenta } from "@/app/(publico)/entrar/ConfirmarCuenta";
import { fallaDeAccionCallada, siFallaLaAccion } from "@/lib/navegacion/acciones";

/** Latido de la cuenta: como mucho uno cada 5 min (la base tampoco escribe más seguido). */
const LATIDO_MS = 5 * 60_000;
const REVISAR_MS = 15_000;

interface RespuestaActividad {
  estado: string;
  restanteS?: number;
  porTope?: boolean;
}

/**
 * Confirmación del jefe a media pantalla (0603). La verificación (passkey o PIN) dura 12 h desde
 * el último uso, con tope de 7 días: cada toque o tecla avisa al servidor (como mucho cada 5 min)
 * y la ventana se renueva. Si vence con la pantalla abierta (la computadora se quedó así toda la
 * noche, o se cumplieron los 7 días), en lugar de dejar que la siguiente acción falle con un
 * error de permisos, se pide confirmar AQUÍ MISMO (PIN si así confirmó la última vez en este
 * equipo, o huella o cara) sin salir de la pantalla: lo que tenga escrito se queda. Mientras
 * tanto, los toques y teclas fuera del recuadro no llegan a la pantalla (nada se envía vencido).
 * Es solo comodidad: la barrera real es app.jefe() en la base.
 */
export function VigiladorCuenta({
  restanteS,
  porTope: porTopeInicial,
  ruta,
}: {
  restanteS: number;
  porTope: boolean;
  ruta: string;
}) {
  const router = useRouter();
  const limite = useRef(0);
  const ultimoLatido = useRef(0);
  const recuadro = useRef<HTMLDivElement>(null);
  const [vencida, setVencida] = useState(restanteS <= 0);
  const [porTope, setPorTope] = useState(porTopeInicial);
  const [pin, setPin] = useState<PinDeLaCuenta | null | undefined>(undefined);

  // Cada lectura del servidor (al cambiar de pantalla) dice cuánto queda y por qué vencería.
  const [leido, setLeido] = useState({ restanteS, porTope: porTopeInicial });
  if (leido.restanteS !== restanteS || leido.porTope !== porTopeInicial) {
    setLeido({ restanteS, porTope: porTopeInicial });
    setPorTope(porTopeInicial);
    if (restanteS <= 0) setVencida(true);
  }
  useEffect(() => {
    limite.current = Date.now() + restanteS * 1000;
    ultimoLatido.current = Date.now();
  }, [restanteS]);

  useEffect(() => {
    const aplicar = (r: RespuestaActividad | null) => {
      if (r?.estado !== "cuenta" || typeof r.restanteS !== "number") return;
      limite.current = Date.now() + r.restanteS * 1000;
      setPorTope(Boolean(r.porTope));
      if (r.restanteS <= 0) setVencida(true);
    };
    const vencio = () => Date.now() >= limite.current;
    const revisar = () => {
      if (vencio()) setVencida(true);
    };
    const alTocar = (e: Event) => {
      if (vencio()) {
        // Lo de dentro del recuadro de confirmar sí pasa; lo demás no llega a la pantalla.
        if (recuadro.current?.contains(e.target as Node)) return;
        e.preventDefault();
        e.stopPropagation();
        setVencida(true);
        return;
      }
      const ahora = Date.now();
      if (ahora - ultimoLatido.current < LATIDO_MS) return;
      ultimoLatido.current = ahora;
      void fetch("/api/actividad", { method: "POST", cache: "no-store" })
        .then((r) => r.json() as Promise<RespuestaActividad>)
        .then(aplicar)
        .catch(() => undefined);
    };
    const reloj = window.setInterval(revisar, REVISAR_MS);
    const eventos = ["pointerdown", "keydown", "click", "submit"] as const;
    for (const ev of eventos) window.addEventListener(ev, alTocar, { capture: true });
    document.addEventListener("visibilitychange", revisar);
    window.addEventListener("focus", revisar);
    return () => {
      window.clearInterval(reloj);
      for (const ev of eventos) window.removeEventListener(ev, alTocar, { capture: true });
      document.removeEventListener("visibilitychange", revisar);
      window.removeEventListener("focus", revisar);
    };
  }, []);

  // Al vencer: con qué puede confirmar (PIN si lo tiene; si no o si falla, la passkey).
  useEffect(() => {
    if (!vencida || pin !== undefined) return;
    let vivo = true;
    pinParaConfirmar()
      .catch(fallaDeAccionCallada)
      .then((p) => vivo && setPin(p));
    return () => {
      vivo = false;
    };
  }, [vencida, pin]);

  async function confirmado(metodo: "pin" | "passkey") {
    const aqui = `${ruta}${window.location.search}`;
    // Con la passkey, si alguien intentó su PIN se lo decimos antes de seguir (como al entrar).
    if (
      metodo === "passkey" &&
      (await hayIntentosPinSinVer().catch(siFallaLaAccion(() => false)))
    ) {
      router.push(`/entrar/verificar?siguiente=${encodeURIComponent(aqui)}`);
      return;
    }
    const r = await fetch("/api/actividad", { cache: "no-store" })
      .then((x) => x.json() as Promise<RespuestaActividad>)
      .catch(() => null);
    limite.current = Date.now() + (r?.restanteS ?? 12 * 60 * 60) * 1000;
    ultimoLatido.current = Date.now();
    setPin(undefined);
    setVencida(false);
    // Lo que el servidor no pudo leer mientras estaba vencida, otra vez (sin perder lo escrito).
    router.refresh();
  }

  return (
    <Modal
      abierto={vencida}
      alCerrar={() => undefined}
      cerrarConVelo={false}
      tamano="chico"
      titulo="Confirma que eres tú"
      descripcion={textoConfirmacionVencida(porTope)}
    >
      <div ref={recuadro} className="pt-1 pb-3" data-confirmar-cuenta>
        {pin === undefined ? (
          <Esqueleto forma="bloque" className="h-24 w-full" />
        ) : (
          <ConfirmarCuenta
            modo="verificar"
            siguiente={ruta}
            pin={pin}
            alConfirmar={(m) => void confirmado(m)}
          />
        )}
      </div>
    </Modal>
  );
}
