"use client";

import { useState } from "react";
import { Boton, clases, Icono } from "@/componentes/ui";
import type { AvisoAgenda } from "@/lib/dominio/agenda-avisos";
import { useCalendario } from "./contexto";

/** Lo que el jefe tiene por resolver: uno o dos a la vista; con más, «N por resolver» que se abre. */
export function Avisos({ avisos }: { avisos: AvisoAgenda[] }) {
  const [abierto, setAbierto] = useState(false);
  const varios = avisos.length > 2;
  if (!avisos.length) return null;
  return (
    <section
      className={clases("ca-avisos", avisos.length === 2 && "dos")}
      aria-label="Por resolver"
      data-avisos=""
    >
      {varios ? (
        <button
          type="button"
          className={clases("ca-av", avisos[0].tipo === "cirugias" && "rojo")}
          aria-expanded={abierto}
          onClick={() => setAbierto((x) => !x)}
        >
          <Icono nombre="atencion" tamano={18} />
          <span className="font-semibold">{avisos.length} por resolver</span>
          <Icono nombre="chevron-derecha" tamano={16} className="giro" />
        </button>
      ) : null}
      {!varios || abierto ? avisos.map((a) => <Aviso key={a.clave} a={a} />) : null}
    </section>
  );
}

function Aviso({ a }: { a: AvisoAgenda }) {
  const { captura, abrir } = useCalendario();
  const hacer = (boton: HTMLElement) => {
    switch (a.tipo) {
      case "cirugias":
        return captura?.resolver(a.ausencia);
      case "sin-acceso":
        return captura?.resolver({ persona: a.persona, desde: a.dia, hasta: a.hasta }, true);
      case "sin-suplente":
        return captura?.ponerSuplente(a.ausencia);
      case "guardias":
        return captura?.ponerSuplenteDeGuardia(a.dias);
      case "r1":
        return abrir({ tipo: "r1", anio: a.anio }, boton);
    }
  };
  const texto = {
    cirugias: "Resolver",
    "sin-acceso": "Resolver",
    "sin-suplente": "Poner suplente",
    guardias: "Ver",
    r1: "Decidir",
  }[a.tipo];
  return (
    <div className={clases("ca-av", (a.tipo === "cirugias" || a.tipo === "sin-acceso") && "rojo")}>
      <Icono nombre={a.tipo === "r1" ? "campana" : "atencion"} tamano={18} />
      <span>{a.texto}</span>
      <Boton
        variante="secundario"
        tamano="compacto"
        disabled={captura?.guardando}
        aria-label={`${texto}: ${a.texto}`}
        onClick={(e) => hacer(e.currentTarget)}
      >
        {texto}
      </Boton>
    </div>
  );
}
