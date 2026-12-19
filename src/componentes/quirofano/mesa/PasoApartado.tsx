"use client";

import { Boton } from "@/componentes/ui";
import { ChipServicio } from "./ChipServicio";
import { useMesa } from "./contexto";
import { CabezaPanel } from "./PanelColas";
import { Equilibrio } from "./Equilibrio";
import { FilaPuesta } from "./Filas";
import { puestasDeLaSemana } from "./VistaTodos";

/**
 * Paso 2 del orden del día: lo apartado antes de la junta, por servicio, y la tabla de Equilibrio.
 * Tocar un servicio lo resalta en la mesa.
 */
export function PasoApartado({ alSeguir }: { alSeguir(): void }) {
  const m = useMesa();
  const apartadas = puestasDeLaSemana(m)
    .filter((c) => c.estado === "apartado")
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.inicioMin - b.inicioMin);
  const porServicio = m.lectura.servicios
    .map((s) => ({ s, lista: apartadas.filter((c) => c.servicioHospitalId === s.id) }))
    .filter((x) => x.lista.length > 0);
  return (
    <div className="mesa-panel">
      <CabezaPanel
        titulo="Lo apartado"
        ayuda="Antes de la junta · toca un servicio para resaltarlo"
      />
      <div className="mesa-pb mesa-scroll">
        <Equilibrio
          compacto
          plegable
          abiertoInicial
          alTocar={(sh) => m.resaltarServicio(m.resaltar === sh ? null : sh)}
        />
        {porServicio.length === 0 ? (
          <p className="mesa-calma">Nadie apartó lugar antes de la junta.</p>
        ) : null}
        {porServicio.map(({ s, lista }) => (
          <section key={s.id} aria-label={s.nombre}>
            <h3 className="mesa-sub">
              <ChipServicio servicio={s} tamano="semana" />
              <span className="mesa-sub-t">{s.nombre}</span>
              <span className="mesa-cnt">{lista.length}</span>
            </h3>
            {lista.map((c) => (
              <FilaPuesta key={c.programacionId} c={c} />
            ))}
          </section>
        ))}
      </div>
      <div className="mesa-pf">
        <Boton ancho="completo" onClick={alSeguir}>
          Pasar al acomodo
        </Boton>
      </div>
    </div>
  );
}
