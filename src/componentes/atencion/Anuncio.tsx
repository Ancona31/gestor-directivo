import type { ReactNode } from "react";
import type { Anuncio as Datos, Dibujo } from "@/lib/dominio/atencion";
import "./anuncio.css";

/**
 * Un anuncio de la tele de turnos, en grande allá y en chico en la pantalla del jefe: todo mide en `em`. `src`: de dónde sale
 * su imagen.
 */
export function Anuncio({ anuncio, src }: { anuncio: Datos; src?: string }) {
  if (anuncio.imagen)
    return (
      <div className="anuncio">
        {/* eslint-disable-next-line @next/next/no-img-element -- sale de la sesión o del token: no hay qué optimizar */}
        {src ? <img src={src} alt="Anuncio con imagen" /> : null}
      </div>
    );
  return (
    <div className="anuncio" data-dibujo={anuncio.dibujo}>
      <ElDibujo cual={anuncio.dibujo} />
      <h2>{anuncio.titulo}</h2>
      {anuncio.texto ? <p>{anuncio.texto}</p> : null}
    </div>
  );
}

export const ElDibujo = ({ cual }: { cual: Dibujo }) => (
  <svg viewBox="0 0 200 200" aria-hidden="true">
    {TRAZOS[cual]()}
  </svg>
);

const Reloj = () => (
  <>
    <circle cx="100" cy="104" r="76" className="fuerte" />
    <circle cx="100" cy="104" r="60" className="blanco" />
    <path d="M100 104L78 78M100 104l34-22" className="linea" />
    <circle cx="100" cy="104" r="8" className="fuerte" />
    {[0, 90, 180, 270].map((a) => (
      <rect
        key={a}
        x="97"
        y="49"
        width="6"
        height="11"
        rx="3"
        transform={`rotate(${a} 100 104)`}
        className="suave"
      />
    ))}
  </>
);

const Aviso = () => (
  <>
    <path
      d="M34 86h34l66-36v104l-66-36H34a14 14 0 0 1-14-14v-4a14 14 0 0 1 14-14z"
      className="fuerte"
    />
    <path d="M50 120l10 42h24l-10-38z" className="suave" />
    <path d="M154 78q14 24 0 48M172 62q26 40 0 80" className="linea" />
  </>
);

const Fecha = () => (
  <>
    <rect x="28" y="40" width="144" height="132" rx="20" className="blanco" />
    <path d="M28 60a20 20 0 0 1 20-20h104a20 20 0 0 1 20 20v18H28z" className="fuerte" />
    <path d="M66 28v24M134 28v24" className="linea" />
    {[44, 74, 104, 134].flatMap((x) =>
      [91, 116, 141].map((y) =>
        x === 104 && y === 116 ? null : (
          <rect key={`${x}-${y}`} x={x} y={y} width="19" height="16" rx="5" className="suave" />
        ),
      ),
    )}
    <circle cx="114" cy="124" r="22" className="fuerte" />
    <path d="M104 124l7 8 13-15" className="linea-clara" strokeWidth="6" />
  </>
);

const Piso = () => (
  <>
    <rect x="20" y="118" width="160" height="26" rx="9" className="fuerte" />
    <path d="M24 70v96M176 132v34" className="linea" />
    <path d="M78 118V98a14 14 0 0 1 14-14h58a26 26 0 0 1 26 26v8z" className="suave" />
    <circle cx="52" cy="97" r="17" className="blanco" />
    <circle cx="142" cy="50" r="28" className="blanco" />
    <path d="M129 50l9 10 17-19" className="linea" />
  </>
);

const Papeles = () => (
  <>
    <rect
      x="68"
      y="24"
      width="100"
      height="130"
      rx="14"
      transform="rotate(8 118 90)"
      className="suave"
    />
    <rect x="36" y="36" width="104" height="138" rx="14" className="blanco" />
    <path d="M58 70h60M58 94h60M58 118h34" className="linea" />
    <circle cx="134" cy="150" r="27" className="fuerte" />
    <path d="M122 150l9 10 16-18" className="linea-clara" strokeWidth="7" />
  </>
);

const TRAZOS: Record<Dibujo, () => ReactNode> = {
  fecha: Fecha,
  piso: Piso,
  reloj: Reloj,
  papeles: Papeles,
  aviso: Aviso,
};
