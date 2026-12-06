"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Alerta, Boton } from "@/componentes/ui";
import { fechaHoraMerida } from "@/lib/dominio/fechas";
import { RUTA_DESBLOQUEAR, rutaDeAcceso } from "@/lib/acceso/rutas-acceso";
import {
  bloquearAhora,
  cerrarMiDispositivo,
  marcarAvisoLeido,
} from "@/lib/servidor/acceso-personal";
import { VigiladorCuenta } from "./VigiladorCuenta";

interface Estado {
  estado: string;
  compartida?: boolean;
  nombreFijo?: boolean;
  bloqueoMin?: number | null;
  avisos?: { id: string; sesionId: string | null; creado: string }[];
  /** Cuenta del jefe (0603): segundos que le quedan a su confirmación y si vence por el tope. */
  restanteS?: number;
  porTope?: boolean;
}

const LATIDO_MS = 30_000;

/**
 * Bloqueo por inactividad del lado del cliente: avisa al servidor de la actividad (como mucho cada
 * 30 s) y, pasado el tiempo sin uso, lleva a la pantalla de desbloqueo. Es solo comodidad: el
 * bloqueo de verdad lo aplica la base (0080), que deja de reconocer la sesión. En la computadora
 * del piso muestra "Terminar" siempre a la vista. Con la cuenta del jefe (sin dispositivo), vigila
 * su confirmación de 12 h desde el último uso (VigiladorCuenta, 0603).
 */
export function VigiladorSesion() {
  const ruta = usePathname();
  const [estado, setEstado] = useState<Estado | null>(null);
  const [terminando, iniciar] = useTransition();
  const ultimoToque = useRef(0);
  const ultimoLatido = useRef(0);
  const [atendidos, setAtendidos] = useState<string[]>([]);
  const aviso = estado?.avisos?.find((a) => !atendidos.includes(a.id)) ?? null;

  useEffect(() => {
    let vivo = true;
    fetch("/api/actividad", { cache: "no-store" })
      .then((r) => r.json() as Promise<Estado>)
      .then((e) => vivo && setEstado(e))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [ruta]);

  useEffect(() => {
    if (!estado || estado.estado !== "vigente" || !estado.bloqueoMin || rutaDeAcceso(ruta)) return;
    const limite = estado.bloqueoMin * 60_000;
    ultimoToque.current = Date.now();
    const alTocar = () => {
      const ahora = Date.now();
      ultimoToque.current = ahora;
      if (ahora - ultimoLatido.current > LATIDO_MS) {
        ultimoLatido.current = ahora;
        void fetch("/api/actividad", { method: "POST", cache: "no-store" }).catch(() => undefined);
      }
    };
    const reloj = window.setInterval(() => {
      if (Date.now() - ultimoToque.current > limite) {
        // Navegación completa: descarta lo que el navegador guardaba de las pantallas.
        window.location.replace(`${RUTA_DESBLOQUEAR}?siguiente=${encodeURIComponent(ruta)}`);
      }
    }, 10_000);
    window.addEventListener("pointerdown", alTocar, { passive: true });
    window.addEventListener("keydown", alTocar);
    return () => {
      window.clearInterval(reloj);
      window.removeEventListener("pointerdown", alTocar);
      window.removeEventListener("keydown", alTocar);
    };
  }, [estado, ruta]);

  const alertaDispositivo = aviso ? (
    <Alerta
      abierto
      alCerrar={() => setAtendidos((a) => [...a, aviso.id])}
      icono="telefono"
      tonoIcono="naranja"
      titulo="Se registró un dispositivo nuevo con tu enlace"
      mensaje={`El ${fechaHoraMerida(new Date(aviso.creado))}. ¿No fuiste tú? Ciérralo y avisa a tu jefe.`}
      acciones={[
        {
          etiqueta: "Fui yo",
          estilo: "cancelar",
          alElegir: () => {
            setAtendidos((a) => [...a, aviso.id]);
            void marcarAvisoLeido(aviso.id);
          },
        },
        {
          etiqueta: "Cerrar ese dispositivo",
          estilo: "destructiva",
          alElegir: () => {
            setAtendidos((a) => [...a, aviso.id]);
            if (aviso.sesionId) void cerrarMiDispositivo(aviso.sesionId, aviso.id);
          },
        },
      ]}
    />
  ) : null;

  if (estado?.estado === "cuenta" && typeof estado.restanteS === "number")
    return (
      <VigiladorCuenta restanteS={estado.restanteS} porTope={Boolean(estado.porTope)} ruta={ruta} />
    );
  if (!estado?.compartida || estado.estado !== "vigente" || rutaDeAcceso(ruta))
    return alertaDispositivo;
  return (
    <div className="pointer-events-none fixed top-[max(0.75rem,env(safe-area-inset-top))] right-4 z-40">
      <Boton
        variante="vidrio"
        tamano="compacto"
        icono="cruz"
        className="pointer-events-auto"
        cargando={terminando}
        textoCargando="Terminando…"
        onClick={() =>
          iniciar(async () => {
            await bloquearAhora();
            // Navegación completa: quien sigue no hereda nada de la pantalla ni del nombre elegido.
            window.location.replace(RUTA_DESBLOQUEAR);
          })
        }
      >
        Terminar
      </Boton>
    </div>
  );
}
