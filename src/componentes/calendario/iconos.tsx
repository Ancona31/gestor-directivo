import type { NombreIcono } from "./apariencia";

/* Íconos de trazo, 16×16, en `currentColor`. Dibujados a mano para no sumar una
   dependencia de íconos antes de que el sistema de diseño elija una. */
const TRAZOS: Record<NombreIcono, React.ReactNode> = {
  bisturi: (
    <>
      <path d="M2.5 13.5 9 7l2 2-6.5 6.5H2.5z" />
      <path d="M9 7l3.6-3.6a1.4 1.4 0 0 1 2 2L11 9" />
    </>
  ),
  ausencia: (
    <>
      <rect x="2.5" y="3.5" width="11" height="10" rx="2" />
      <path d="M2.5 6.5h11M5.5 2v3M10.5 2v3M6 9.5l4 3M10 9.5l-4 3" />
    </>
  ),
  servicio: (
    <>
      <circle cx="5.5" cy="5.5" r="2" />
      <circle cx="11" cy="6" r="1.6" />
      <path d="M1.8 13c.4-2.4 1.9-3.6 3.7-3.6s3.3 1.2 3.7 3.6M9.6 9.6c.4-.2.9-.3 1.4-.3 1.5 0 2.7 1 3 3" />
    </>
  ),
  check: <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />,
  "doble-check": <path d="M1.5 8.5 4.5 11.5 10 5M7.5 11.5 14.5 4.5" />,
  alerta: (
    <>
      <path d="M8 2.2 14.5 13.5h-13z" />
      <path d="M8 6.5v3.2M8 11.6v.1" />
    </>
  ),
  cruz: <path d="M4 4l8 8M12 4l-8 8" />,
  persona: (
    <>
      <circle cx="8" cy="5.5" r="2.5" />
      <path d="M3 14c.6-3 2.6-4.5 5-4.5s4.4 1.5 5 4.5" />
    </>
  ),
  interrogacion: (
    <>
      <path d="M5.8 5.8a2.3 2.3 0 1 1 3.4 2c-.8.5-1.2 1-1.2 1.9" />
      <path d="M8 12.2v.1" />
    </>
  ),
};

export function Icono({ nombre, className }: { nombre: NombreIcono; className?: string }) {
  return (
    <svg
      className={className ? `cal-icono ${className}` : "cal-icono"}
      viewBox="0 0 16 16"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {TRAZOS[nombre]}
    </svg>
  );
}
