import { Icono } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import {
  textoGuardada,
  textoGuardadaCorto,
  type TomaDeCopia,
} from "@/lib/dominio/quirofano/copias";
import "./copia.css";

export interface EnlaceCopia {
  href: string;
  texto: string;
}

/** Lo que rodea a una copia: a dónde se vuelve y las vecinas. */
export interface CaminosDeCopia {
  volver: EnlaceCopia;
  anterior: EnlaceCopia | null;
  siguiente: EnlaceCopia | null;
}

/** Arriba de una copia guardada: volver, qué es, cuándo se guardó y las vecinas. Nada se cambia aquí. */
export function CabeceraCopia({
  titulo,
  copia,
  volver,
  anterior,
  siguiente,
}: CaminosDeCopia & { titulo: string; copia: TomaDeCopia }) {
  return (
    <header className="cop-cab" data-copia-cabecera="">
      <EnlaceTransicion href={volver.href} transicion="volver" className="cop-volver">
        <Icono nombre="chevron-derecha" tamano={18} grosor={2.4} className="rotate-180" />
        {volver.texto}
      </EnlaceTransicion>
      <h1>{titulo}</h1>
      <p className="cop-guardada" data-copia-guardada="">
        <Icono nombre="candado" tamano={16} />
        <span className="cop-largo">{textoGuardada(copia)} · Copia de solo lectura</span>
        <span className="cop-corto">{textoGuardadaCorto(copia)} · Solo lectura</span>
      </p>
      {anterior || siguiente ? (
        <nav className="cop-vecinas" aria-label="Otras copias">
          {anterior ? (
            <EnlaceTransicion
              href={anterior.href}
              transicion="volver"
              aria-label={`Anterior: ${anterior.texto}`}
              data-copia-anterior=""
            >
              ‹ {anterior.texto}
            </EnlaceTransicion>
          ) : null}
          {siguiente ? (
            <EnlaceTransicion
              href={siguiente.href}
              transicion="avanzar"
              className="cop-siguiente"
              aria-label={`Siguiente: ${siguiente.texto}`}
              data-copia-siguiente=""
            >
              {siguiente.texto} ›
            </EnlaceTransicion>
          ) : null}
        </nav>
      ) : null}
    </header>
  );
}
