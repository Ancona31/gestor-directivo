import { Suspense } from "react";
import { RUTA_PARTE } from "@/lib/navegacion/configuracion";
import { leerAvisosAcceso } from "../datos";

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

/** PIN bloqueados y dispositivos nuevos, juntos: lo que espera en Personas y acceso. */
async function Cuenta() {
  const a = await leerAvisosAcceso().catch(() => null);
  // PIN bloqueados, dispositivos nuevos y las personas que esperan autorización (registro con enlace).
  const n =
    (a?.pinesBloqueados ?? 0) + (a?.dispositivosNuevos ?? 0) + (a?.solicitudes.length ?? 0);
  if (!n) return null;
  return (
    <span
      data-cuenta-accesos=""
      aria-label={`${n} por revisar`}
      className="text-[0.75rem] text-texto-secundario tabular-nums"
    >
      {n}
    </span>
  );
}

/** Cifra a la derecha de «Personas y acceso» en la barra de Configuración. */
export function cuentasConfiguracion() {
  return {
    [RUTA_PARTE.personas]: (
      <Suspense fallback={null}>
        <Cuenta />
      </Suspense>
    ),
  };
}
