"use client";

import { useState } from "react";
import { EstadoVacio, Icono } from "@/componentes/ui";
import type { ConfiguracionQuirofano } from "@/lib/datos/quirofano/configuracion";
import { serviciosEnSemana, resumenSala, type SalaConfig } from "@/lib/dominio/quirofano/tramos";
import { guardarSalaAccion } from "@/lib/servidor/quirofano/configuracion";
import { EditorSala } from "./EditorSala";
import { useAviso, useConfiguracion } from "./estado";
import { estiloServicio } from "./Piezas";
import { TurnosHospital } from "./TurnosHospital";

type Resultado = { ok: true } | { ok: false; error: string };

/**
 * Configuración › Salas y turnos (maqueta `cfgSalas`): arriba los turnos del hospital y la
 * preparación; abajo la lista ANGOSTA de salas, siempre a la vista, y el editor ANCHO de la sala
 * elegida (sin subir y bajar). En pantallas angostas la lista ocupa todo y tocar una sala abre su
 * pantalla con «Atrás».
 */
export function SalasYTurnos({ inicial }: { inicial: ConfiguracionQuirofano }) {
  const { config, setConfig, recargar } = useConfiguracion(inicial);
  const { avisar, aviso } = useAviso();
  const salas = [...config.salas].sort(
    (a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre, "es"),
  );
  const [elegida, setElegida] = useState<string | null>(salas[0]?.id ?? null);
  const [vista, setVista] = useState<"lista" | "sala">("lista");
  const [ocupado, setOcupado] = useState(false);
  const sala = salas.find((s) => s.id === elegida) ?? salas[0] ?? null;
  const porId = new Map(config.servicios.map((s) => [s.id, s]));

  function cambiar(optimista: SalaConfig | null, trabajo: () => Promise<Resultado | void>) {
    if (optimista)
      setConfig((c) => ({
        ...c,
        salas: c.salas.map((s) => (s.id === optimista.id ? optimista : s)),
      }));
    setOcupado(true);
    void (async () => {
      try {
        const r = await trabajo();
        if (r && !r.ok) avisar({ titulo: r.error, tono: "rojo" });
      } catch {
        avisar({ titulo: "No se pudo. Vuelve a intentarlo.", tono: "rojo" });
      } finally {
        await recargar();
        setOcupado(false);
      }
    })();
  }

  function abrir(id: string) {
    setElegida(id);
    setVista("sala");
  }

  function agregar() {
    cambiar(null, async () => {
      const r = await guardarSalaAccion(null, {}, null);
      if (!r.ok) return r;
      abrir(r.id);
      avisar({ titulo: "Sala agregada", mensaje: "Ponle nombre y elige quién la usa." });
      return r;
    });
  }

  function mover(e: React.KeyboardEvent, i: number) {
    const otro = e.key === "ArrowDown" ? salas[i + 1] : e.key === "ArrowUp" ? salas[i - 1] : null;
    if (!otro) return;
    e.preventDefault();
    setElegida(otro.id);
    document.getElementById(`cq-sala-${otro.id}`)?.focus();
  }

  return (
    <>
      {aviso}
      <TurnosHospital config={config} alGuardar={recargar} avisar={avisar} />
      <div className="cq-salas-envoltura">
        <div className="cq-salas" data-vista={sala ? vista : "lista"}>
          <nav className="cq-lista" aria-label="Salas del hospital">
            <div className="cq-lista-h">
              <span>Salas del hospital</span>
              <span>{salas.length}</span>
            </div>
            {salas.map((s, i) => {
              const fija = s.fija ? porId.get(s.fija) : null;
              const puntos = fija
                ? [fija]
                : (s.admite === "lista" ? s.permitidos : serviciosEnSemana(s))
                    .slice(0, 4)
                    .map((id) => porId.get(id))
                    .filter(Boolean);
              return (
                <button
                  key={s.id}
                  id={`cq-sala-${s.id}`}
                  type="button"
                  className="cq-sala"
                  aria-current={s.id === sala?.id ? "true" : undefined}
                  onClick={() => abrir(s.id)}
                  onKeyDown={(e) => mover(e, i)}
                >
                  <span className="n">{s.nombre}</span>
                  <span className="s">
                    {puntos.map((p) => (
                      <i key={p!.id} className="cq-punto" style={estiloServicio(p)} />
                    ))}
                    <span>{resumenSala(s, porId)}</span>
                  </span>
                  <Icono nombre="chevron-derecha" tamano={15} className="ch" />
                </button>
              );
            })}
            <button type="button" className="cq-agregar" disabled={ocupado} onClick={agregar}>
              <Icono nombre="mas" tamano={15} grosor={2.6} />
              Agregar sala
            </button>
          </nav>
          {sala ? (
            <EditorSala
              key={sala.id}
              sala={sala}
              config={config}
              ocupado={ocupado}
              cambiar={cambiar}
              avisar={avisar}
              alAtras={() => setVista("lista")}
              alQuitada={() => {
                const resto = salas.filter((s) => s.id !== sala.id);
                setElegida(resto[0]?.id ?? null);
                setVista("lista");
              }}
            />
          ) : (
            <div className="cq-editor">
              <EstadoVacio
                icono="bisturi"
                titulo="No hay salas"
                descripcion="Agrega la primera sala del hospital."
              />
            </div>
          )}
        </div>
      </div>
    </>
  );
}
