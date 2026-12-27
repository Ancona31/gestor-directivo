"use client";

import { useMemo } from "react";
import { createPortal } from "react-dom";
import { trazoQr } from "@/lib/acceso/qr";
import type { EnlaceDelPaciente } from "@/lib/dominio/atencion";

/**
 * La hoja con el QR de la dirección del paciente: solo sale al imprimir. Dice que con ese código no se saca turno, para que
 * nadie la confunda con el QR del día, que es el de la tele.
 */
export function HojaDelPaciente({ enlace, url }: { enlace: EnlaceDelPaciente; url: string }) {
  const { lado, d } = useMemo(() => trazoQr(url), [url]);
  if (typeof document === "undefined") return null;
  return createPortal(
    <div data-hoja-del-paciente="" className="hidden print:block">
      <style>{`@media print {
  @page { size: letter; margin: 18mm; }
  body > *:not([data-hoja-del-paciente]) { display: none !important; }
  html, body { background: #fff !important; }
}`}</style>
      <div className="mx-auto flex max-w-[150mm] flex-col items-center gap-[6mm] pt-[8mm] text-center text-black">
        <p className="text-[13pt] font-semibold">
          {[enlace.servicio, enlace.hospital].filter(Boolean).join(" · ")}
        </p>
        <h2 className="text-[30pt] leading-[1.1] font-bold tracking-[-0.02em] text-balance">
          Escriba a jefatura desde su casa
        </h2>
        <p className="text-[15pt] text-balance">
          Apunte la cámara de su teléfono a este código y ponga los datos del paciente.
        </p>
        <svg
          viewBox={`-2 -2 ${lado + 4} ${lado + 4}`}
          shapeRendering="crispEdges"
          role="img"
          aria-label="QR para escribir desde su casa"
          className="block size-[95mm]"
        >
          <path fill="#000" d={d} />
        </svg>
        <p className="text-[17pt] font-bold text-balance">Con este código no se saca turno.</p>
        <p className="text-[13pt] text-balance">
          Para hablar con el jefe, venga y saque su turno con el código de la pantalla.
        </p>
        <p className="text-[9pt] [overflow-wrap:anywhere]">{url}</p>
      </div>
    </div>,
    document.body,
  );
}
