import { Icono as IconoUI, type NombreIcono as NombreIconoUI } from "@/componentes/ui";

import type { NombreIcono } from "./apariencia";

/* Los íconos que ya tiene el sistema de diseño salen de `@/componentes/ui`.
   Los propios del dominio que el sistema aún no tiene (bisturí, ausencia,
   grupo del servicio, doble palomita, interrogación) se dibujan aquí con la
   misma rejilla 24×24 y trazo 2; son candidatos a subir al sistema. */

const DEL_SISTEMA: Partial<Record<NombreIcono, NombreIconoUI>> = {
  check: "cheque",
  alerta: "atencion",
  cruz: "cruz",
  persona: "persona",
};

const PROPIOS: Partial<Record<NombreIcono, React.ReactNode>> = {
  bisturi: (
    <>
      <path d="M3.5 20.5 13 11l3 3-6.5 6.5z" />
      <path d="M13 11l5.5-5.5a2 2 0 0 1 2.8 2.8L16 14" />
    </>
  ),
  ausencia: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
      <path d="M3.5 9.5h17M8 3v4M16 3v4M9.5 13l5 4.5M14.5 13l-5 4.5" />
    </>
  ),
  servicio: (
    <>
      <circle cx="8.5" cy="8.5" r="3" />
      <circle cx="16.5" cy="9" r="2.4" />
      <path d="M3 19.5c.6-3.6 2.8-5.4 5.5-5.4s4.9 1.8 5.5 5.4M14.4 14.4c.6-.3 1.3-.5 2.1-.5 2.2 0 4 1.5 4.5 4.5" />
    </>
  ),
  "doble-check": <path d="M2.5 12.5 7 17l8-9M11.5 17 20.5 7.5" />,
  interrogacion: (
    <>
      <path d="M9 9a3.2 3.2 0 1 1 4.6 2.9c-1.1.6-1.6 1.3-1.6 2.6" />
      <path d="M12 18.2v.01" />
    </>
  ),
};

export function Icono({ nombre, className }: { nombre: NombreIcono; className?: string }) {
  const clase = className ? `cal-icono ${className}` : "cal-icono";
  const delSistema = DEL_SISTEMA[nombre];
  if (delSistema) return <IconoUI nombre={delSistema} tamano={16} className={clase} />;
  return (
    <svg
      className={clase}
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PROPIOS[nombre]}
    </svg>
  );
}
