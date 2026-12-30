"use client";

import Link from "next/link";
import { Icono } from "@/componentes/ui";
import { ordenarCola } from "@/lib/dominio/quirofano/mesa/cola";
import { espaciosDeServicio } from "@/lib/dominio/quirofano/mesa/contadores";
import { permisosDeLaSemana } from "@/lib/dominio/quirofano/mesa/permisos";
import { ChipServicio } from "./ChipServicio";
import { useMesa } from "./contexto";
import { CabezaPanel } from "./PanelColas";
import { FilaCola, FilaPuesta } from "./Filas";
import { plural } from "./util";
import { puestasDeLaSemana } from "./VistaTodos";

/**
 * Panel izquierdo del jefe en PC: «Mi cola» (lo que aún no tiene lugar; tocar una y luego un «+»),
 * el contador de su servicio (sin tope) y lo que ya tiene espacio esta semana.
 */
export function PanelJefe({ enlaceSubir }: { enlaceSubir?: string | null }) {
  const m = useMesa();
  const mi = m.lectura.miServicioHospitalId;
  const s = mi ? m.servicios.get(mi) : undefined;
  if (!mi || !s)
    return (
      <div className="mesa-panel">
        <CabezaPanel titulo="Mi cola" />
        <p className="mesa-calma">Tu servicio no aparta lugares en la colegiada.</p>
      </div>
    );
  const cola = ordenarCola(m.cola.filter((i) => i.servicioHospitalId === mi));
  const puestas = puestasDeLaSemana(m)
    .filter((c) => c.servicioHospitalId === mi)
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.inicioMin - b.inicioMin);
  const espacios = espaciosDeServicio(m.lectura, mi);
  const p = permisosDeLaSemana(m.lectura, "jefe", { esSuyo: false, turnoDeSuServicio: false });
  return (
    <div className="mesa-panel">
      <CabezaPanel
        titulo="Mi cola"
        sub={s.nombre}
        ayuda="Toca una cirugía de tu cola y luego un «+» resaltado"
      />
      <div className="mesa-pb mesa-scroll">
        <div className="mesa-cuenta" data-mesa-contador>
          <ChipServicio servicio={s} tamano="semana" />
          <span>
            <b>
              {espacios} {plural(espacios, "espacio", "espacios")} esta semana
            </b>
            <small>Sin tope por servicio</small>
          </span>
        </div>
        {p.motivo ? <p className="mesa-nota">{p.motivo}</p> : null}
        <h3 className="mesa-sub">
          Sin lugar
          <span className="mesa-cnt">{cola.length}</span>
        </h3>
        {cola.length === 0 ? <p className="mesa-calma">Todo lo tuyo tiene lugar.</p> : null}
        {cola.map((i, k) => (
          <FilaCola key={i.ref.id} item={i} orden={k + 1} puedeTomar={p.apartar} />
        ))}
        <h3 className="mesa-sub">Con espacio</h3>
        {puestas.length === 0 ? <p className="mesa-calma">Nada todavía esta semana.</p> : null}
        {puestas.map((c) => (
          <FilaPuesta key={c.programacionId} c={c} />
        ))}
      </div>
      {enlaceSubir ? (
        <div className="mesa-pf">
          <Link href={enlaceSubir} className="mesa-boton" data-primario>
            <Icono nombre="mas" tamano={18} />
            Subir cirugía
          </Link>
        </div>
      ) : null}
    </div>
  );
}
