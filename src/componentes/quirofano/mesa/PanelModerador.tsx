"use client";

import { useMesa } from "./contexto";
import { PasoCierre } from "./junta/PasoCierre";
import { PasoCompromisos } from "./junta/PasoCompromisos";
import { PasoJuntaPasada } from "./junta/PasoJuntaPasada";
import { PasoAcomodo } from "./PasoAcomodo";
import { PasoApartado } from "./PasoApartado";

export const PASOS_JUNTA = [
  "Junta pasada",
  "Lo apartado",
  "Acomodo",
  "Compromisos",
  "Cierre y acta",
] as const;

export const enJunta = (fase: string) => fase === "en_sesion" || fase === "congelada";

/**
 * Panel izquierdo del moderador. En la junta, el paso del orden del día que se eligió en la barra
 * (1 Junta pasada y 4 Compromisos los monta P3; 5 Cierre y acta, P4); fuera de ella, las colas de
 * todos con el Equilibrio.
 */
export function PanelModerador({ paso, alPaso }: { paso: number; alPaso(n: number): void }) {
  const m = useMesa();
  if (!enJunta(m.lectura.fase)) return <PasoAcomodo junta={false} />;
  if (paso === 1)
    return (
      <div className="mesa-panel" data-paso="1">
        <div className="mesa-ph">
          <h2>Junta pasada</h2>
          <small>Compromisos de la junta anterior</small>
        </div>
        <div className="mesa-pb mesa-scroll">
          <PasoJuntaPasada lectura={m.lectura} />
        </div>
      </div>
    );
  if (paso === 2) return <PasoApartado alSeguir={() => alPaso(3)} />;
  if (paso === 4)
    return (
      <div className="mesa-panel" data-paso="4">
        <div className="mesa-ph">
          <h2>Compromisos</h2>
          <small>Los de esta junta, por servicio responsable</small>
        </div>
        <div className="mesa-pb mesa-scroll">
          <PasoCompromisos lectura={m.lectura} />
        </div>
      </div>
    );
  if (paso === 5)
    return (
      <div className="mesa-panel" data-paso="5">
        <div className="mesa-ph">
          <h2>Cierre y acta</h2>
          <small>Resumen y cierre de la junta</small>
        </div>
        <div className="mesa-pb mesa-scroll">
          <PasoCierre lectura={m.lectura} />
        </div>
      </div>
    );
  return <PasoAcomodo junta />;
}
