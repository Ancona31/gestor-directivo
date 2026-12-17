import { Suspense } from "react";
import { DESTINOS_CONFIGURACION } from "@/lib/navegacion/bloques";
import { leerAvisosAcceso, RUTA_DISPOSITIVOS } from "../datos";

/** Número de avisos de acceso junto al engrane (llega en streaming; sin avisos, nada). */
async function Numero() {
  const a = await leerAvisosAcceso().catch(() => null);
  if (!a?.total) return null;
  return (
    <span
      data-contador-avisos
      aria-label={`${a.total} ${a.total === 1 ? "aviso" : "avisos"}`}
      className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-relleno-fuerte px-[5px] text-[0.6875rem] font-bold text-texto tabular-nums"
    >
      {a.total}
    </span>
  );
}

export function ContadorEngrane() {
  return (
    <Suspense fallback={null}>
      <Numero />
    </Suspense>
  );
}

async function Cuenta({ que }: { que: "pines" | "dispositivos" }) {
  const a = await leerAvisosAcceso().catch(() => null);
  // Accesos: PIN bloqueados más las personas que esperan autorización (registro con enlace).
  const esperan = que === "pines" ? (a?.solicitudes.length ?? 0) : 0;
  const n = que === "pines" ? (a?.pinesBloqueados ?? 0) + esperan : a?.dispositivosNuevos;
  if (!n) return null;
  return (
    <span
      data-cuenta-accesos={que === "pines" ? "" : undefined}
      aria-label={
        que === "pines" ? (esperan ? `${n} por revisar` : `${n} PIN bloqueado`) : `${n} por revisar`
      }
      className="text-[0.75rem] text-texto-secundario tabular-nums"
    >
      {n}
    </span>
  );
}

/** Cifras a la derecha de Accesos y Dispositivos en la barra de Configuración. */
export function cuentasConfiguracion() {
  const accesos = DESTINOS_CONFIGURACION.find((d) => d.etiqueta === "Accesos")!.href;
  return {
    [accesos]: (
      <Suspense fallback={null}>
        <Cuenta que="pines" />
      </Suspense>
    ),
    [RUTA_DISPOSITIVOS]: (
      <Suspense fallback={null}>
        <Cuenta que="dispositivos" />
      </Suspense>
    ),
  };
}
