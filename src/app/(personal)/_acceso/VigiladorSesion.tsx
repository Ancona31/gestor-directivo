"use client";

import { usePathname } from "next/navigation";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
  type ComponentProps,
} from "react";
import { Alerta, Boton, useZona } from "@/componentes/ui";
import { fechaHoraEn } from "@/lib/dominio/fechas";
import { RUTA_DESBLOQUEAR, rutaDeAcceso } from "@/lib/acceso/rutas-acceso";
import { crearSalida } from "@/lib/acceso/salida-por-sesion";
import { crearVigilante, esUsoReal, EVENTOS_DE_USO } from "@/lib/acceso/vigilante-inactividad";
import { salirConCuidado } from "@/lib/navegacion/antes-de-salir";
import { guardarAccion } from "@/lib/navegacion/acciones";
import { esperarRed } from "@/lib/navegacion/sin-red";
import { dejarPestana, soltarPestana } from "@/lib/navegacion/pestana";
import {
  alPedirRevisarSesion,
  alVencerLaSesion,
  anunciarSesionCerrada,
} from "@/lib/navegacion/sesion-cerrada";
import {
  bloquearAhora,
  cerrarMiDispositivo,
  marcarAvisoLeido,
} from "@/lib/servidor/acceso-personal";
import { CubiertaSesion, destaparPantalla, taparPantalla } from "./CubiertaSesion";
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

const REVISAR_MS = 10_000;

/** El estado de la sesión según el servidor (GET: solo lee; POST: avisa uso), o null si falló. */
async function preguntar(method: "GET" | "POST"): Promise<Estado | null> {
  try {
    const r = await fetch("/api/actividad", { method, cache: "no-store" });
    return r.ok ? ((await r.json()) as Estado) : null;
  } catch {
    return null;
  }
}

function irADesbloquear(ruta: string) {
  // Con mala red la pantalla nueva tarda: lo que hay en memoria se suelta ya.
  anunciarSesionCerrada();
  // Navegación completa: descarta lo que el navegador guardaba de las pantallas.
  window.location.replace(`${RUTA_DESBLOQUEAR}?siguiente=${encodeURIComponent(ruta)}`);
}

/**
 * Bloqueo por inactividad del lado del cliente: avisa al servidor del uso real de la persona
 * (como mucho cada 30 s) y, pasado el tiempo sin uso, lleva a la pantalla de desbloqueo
 * (vigilante-inactividad.ts). Es solo comodidad: el bloqueo de verdad lo aplica la base (0080), que
 * deja de reconocer la sesión. En las pantallas de primer ingreso avisa el uso pero no saca de ahí.
 * En la computadora del piso muestra "Terminar" siempre a la vista. Con la cuenta del jefe (sin
 * dispositivo), vigila su confirmación de 12 h desde el último uso (VigiladorCuenta, 0603).
 */
export function VigiladorSesion() {
  return (
    <>
      <CubiertaSesion />
      <Vigilador />
    </>
  );
}

function Vigilador() {
  const ruta = usePathname();
  const [estado, setEstado] = useState<Estado | null>(null);
  const [terminando, iniciar] = useTransition();
  const rutaActual = useRef(ruta);
  const [atendidos, setAtendidos] = useState<string[]>([]);
  const aviso = estado?.avisos?.find((a) => !atendidos.includes(a.id)) ?? null;

  // Lo último que se supo, para quien contesta fuera de un pintado.
  const estadoActual = useRef(estado);
  useEffect(() => {
    estadoActual.current = estado;
  }, [estado]);
  // Una lectura contestó que la sesión se bloqueó o terminó, o hay que revisarlo: sale (salida-por-sesion.ts).
  const salidaRef = useRef<ReturnType<typeof crearSalida<Estado>> | null>(null);
  useLayoutEffect(() => {
    const salida = crearSalida<Estado>({
      // Sin red no se sale (se perdería lo escrito): sigue tapada y se pregunta en cuanto vuelva.
      preguntar: async () =>
        (await preguntar("GET")) ?? (await esperarRed().then(() => preguntar("GET"))),
      conCuenta: () => estadoActual.current?.estado === "cuenta",
      enAcceso: () => rutaDeAcceso(rutaActual.current),
      eraDispositivo: () => estadoActual.current?.estado === "vigente",
      tapar: taparPantalla,
      destapar: destaparPantalla,
      desbloquear: () => irADesbloquear(rutaActual.current),
      // La misma dirección, con carga completa: el servidor manda a la entrada que le toca.
      entrar: () => {
        soltarPestana(window.location.pathname + window.location.search);
      },
      alSaberDeLaCuenta: setEstado,
    });
    salidaRef.current = salida;
    const alVolver = () => {
      if (document.visibilityState === "visible") salida.revisar();
    };
    const dejar = [alVencerLaSesion(salida.cerrada), alPedirRevisarSesion(salida.revisar)];
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      for (const d of dejar) d();
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, []);
  useLayoutEffect(() => {
    rutaActual.current = ruta;
    salidaRef.current?.otraPantalla();
  }, [ruta]);

  // Lee el estado al cambiar de pantalla (no es uso); si falla, lo vuelve a intentar.
  useEffect(() => {
    let vivo = true;
    let reintento: number | undefined;
    const leer = async () => {
      const e = await preguntar("GET");
      if (!vivo) return;
      if (!e) {
        reintento = window.setTimeout(() => void leer(), REVISAR_MS);
        return;
      }
      setEstado(e);
      if (e.estado === "bloqueada" || e.estado === "requiere_pin") salidaRef.current?.saber(e);
    };
    void leer();
    return () => {
      vivo = false;
      window.clearTimeout(reintento);
    };
  }, [ruta]);

  const vigilar = estado?.estado === "vigente" && ruta !== RUTA_DESBLOQUEAR;
  const minutos = rutaDeAcceso(ruta) ? null : (estado?.bloqueoMin ?? null);
  useEffect(() => {
    if (!vigilar) return;
    const vigilante = crearVigilante({
      limiteMs: minutos ? minutos * 60_000 : null,
      latir: async () => (await preguntar("POST"))?.estado ?? null,
      leer: async () => (await preguntar("GET"))?.estado ?? null,
      alBloquear: () => irADesbloquear(rutaActual.current),
      alNoSaber: () => salidaRef.current?.cerrada(),
    });
    const alUsar = (e: Event) => {
      if (esUsoReal(e as KeyboardEvent)) vigilante.usar();
    };
    const alVolver = () => {
      if (document.visibilityState === "visible") vigilante.revisar();
    };
    const reloj = window.setInterval(vigilante.revisar, REVISAR_MS);
    // En captura: cuenta aunque un componente detenga el evento. Pasivos: no frenan el desplazarse.
    const opciones = { capture: true, passive: true } as const;
    for (const ev of EVENTOS_DE_USO) window.addEventListener(ev, alUsar, opciones);
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("focus", alVolver);
    window.addEventListener("pageshow", alVolver);
    return () => {
      vigilante.detener();
      window.clearInterval(reloj);
      for (const ev of EVENTOS_DE_USO) window.removeEventListener(ev, alUsar, opciones);
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("focus", alVolver);
      window.removeEventListener("pageshow", alVolver);
    };
  }, [vigilar, minutos]);

  const alertaDispositivo = aviso ? (
    <AlertaDispositivoNuevo
      creado={aviso.creado}
      alCerrar={() => setAtendidos((a) => [...a, aviso.id])}
      acciones={[
        {
          etiqueta: "Fui yo",
          estilo: "cancelar",
          alElegir: () => {
            setAtendidos((a) => [...a, aviso.id]);
            guardarAccion(
              iniciar,
              {
                nombre: "Aviso leído",
                accion: marcarAvisoLeido,
                args: () => [aviso.id],
                repetible: true,
                sinValor: true,
              },
              () => undefined,
            );
          },
        },
        {
          etiqueta: "Cerrar ese dispositivo",
          estilo: "destructiva",
          alElegir: () => {
            setAtendidos((a) => [...a, aviso.id]);
            const { id, sesionId } = aviso;
            if (!sesionId) return;
            guardarAccion(
              iniciar,
              {
                nombre: "Cerrar ese dispositivo",
                accion: cerrarMiDispositivo,
                args: () => [sesionId, id],
                repetible: true,
                sinValor: true,
              },
              () => undefined,
            );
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
    <div className="pointer-events-none fixed top-[max(0.75rem,var(--zona-superior))] right-4 z-40">
      <Boton
        variante="vidrio"
        tamano="compacto"
        icono="cruz"
        className="pointer-events-auto"
        cargando={terminando}
        textoCargando="Terminando…"
        onClick={() =>
          // Sin respuesta, se avisa y se queda aquí: irse haría creer que ya terminó.
          salirConCuidado(() =>
            guardarAccion(
              iniciar,
              {
                nombre: "Terminar",
                accion: bloquearAhora,
                args: () => [],
                repetible: true,
                sinValor: true,
              },
              // Quien sigue no hereda nada de la pantalla ni del nombre elegido.
              () => dejarPestana(RUTA_DESBLOQUEAR),
            ),
          )
        }
      >
        Terminar
      </Boton>
    </div>
  );
}

/** Aparte, para que la zona se pida solo al enseñarla: el vigilante no espera por ella. */
function AlertaDispositivoNuevo({
  creado,
  ...resto
}: { creado: string } & Pick<ComponentProps<typeof Alerta>, "alCerrar" | "acciones">) {
  const zona = useZona();
  return (
    <Alerta
      abierto
      icono="telefono"
      tonoIcono="naranja"
      titulo="Se registró un dispositivo nuevo con tu enlace"
      mensaje={`El ${fechaHoraEn(new Date(creado), zona)}. ¿No fuiste tú? Ciérralo y avisa a tu jefe.`}
      {...resto}
    />
  );
}
