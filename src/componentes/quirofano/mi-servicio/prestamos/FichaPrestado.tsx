"use client";

import { useRouter } from "next/navigation";
import { useContext, useState } from "react";
import { Boton, Icono, Modal, useZona } from "@/componentes/ui";
import { textoMarca } from "@/lib/dominio/quirofano/mi-servicio/fechas";
import {
  faseDelDia,
  pasoRecuperar,
  puedeRecuperar,
} from "@/lib/dominio/quirofano/mi-servicio/prestamos";
import type { LecturaMiServicio, PrestamoMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { recuperarMsAccion } from "@/lib/servidor/quirofano/mi-servicio/acciones";
import { ContextoMs } from "../contexto";
import { cirugiaAjena, lugarPrestamo } from "./comun";
import "./prestamos.css";

export interface PropsFichaPrestado {
  prestamo: PrestamoMs;
  /** Fuera del tablero (sin `useMiServicio`): la semana (salas, fase, hoy y zona). */
  lectura?: LecturaMiServicio | null;
  /** Cerrar la ficha (dentro del tablero, por omisión cierra la hoja de «Mi servicio»). */
  alCerrar?: () => void;
}

/**
 * La ficha de un espacio (o turno) prestado en «Mi servicio» (S4):
 *   libre   «Está libre en la mesa de la colegiada; el primero que lo aparte se lo queda. Prestado
 *           <cuándo> por <quién>» con «Recuperar» (no durante la junta abierta; con «Deshacer»);
 *   tomado  «Lo apartó CG en la mesa: <cirugía en lectura>. Apartada <cuándo> por <quién>. Ya no se
 *           puede recuperar».
 */
export function FichaPrestado({ prestamo: p, lectura: lecturaProp, alCerrar }: PropsFichaPrestado) {
  const ms = useContext(ContextoMs);
  const router = useRouter();
  const lectura = lecturaProp ?? ms?.lectura ?? null;
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cerrar = () => (alCerrar ? alCerrar() : ms?.abrir(null));
  const zona = useZona();
  const pasado = !!lectura && p.fecha < lectura.hoy;
  const motivo = pasado ? "Día pasado" : puedeRecuperar(p, faseDelDia(lectura, p.fecha));
  const titulo = p.turnoCompleto ? "Turno prestado" : "Espacio prestado";

  const recuperar = async () => {
    setOcupado(true);
    setError(null);
    try {
      if (ms) {
        const r = await ms.ejecutar(
          { op: "recuperar", prestamoId: p.id },
          { exito: "Recuperado: vuelve a tu sala", deshacer: pasoRecuperar(p) },
        );
        if (!r.ok) setError(r.mensaje);
        else cerrar();
      } else {
        const r = await recuperarMsAccion({ prestamoId: p.id, version: p.version });
        if (!r.ok) setError(r.mensaje);
        else {
          router.refresh();
          cerrar();
        }
      }
    } finally {
      setOcupado(false);
    }
  };

  const prestado = textoMarca(p.prestadoEn, zona);
  return (
    <Modal
      abierto
      alCerrar={cerrar}
      titulo={titulo}
      descripcion={lugarPrestamo(p, lectura)}
      acciones={
        p.tomado ? undefined : (
          <div className="ms-fp-pie">
            <Boton variante="gris" onClick={cerrar}>
              Cerrar
            </Boton>
            <Boton
              onClick={() => void recuperar()}
              disabled={!!motivo || ocupado}
              aria-busy={ocupado || undefined}
            >
              Recuperar
            </Boton>
          </div>
        )
      }
    >
      <div
        className="ms-fp"
        data-ms-ficha-prestado={p.id}
        data-estado={p.tomado ? "tomado" : "libre"}
      >
        {p.tomado ? (
          <div className="ms-fp-caja" data-estado="tomado">
            <Icono nombre="candado" tamano={17} />
            <p>
              Lo apartó <b>{p.tomado.abreviatura || "otro servicio"}</b> en la mesa:{" "}
              {cirugiaAjena(p.tomado)}.
              <br />
              {textoMarca(p.tomado.apartadoEn, zona)
                ? `Apartada ${textoMarca(p.tomado.apartadoEn, zona)}${
                    p.tomado.apartadoPor ? ` por ${p.tomado.apartadoPor}` : ""
                  }. `
                : ""}
              Ya no se puede recuperar.
            </p>
          </div>
        ) : (
          <div className="ms-fp-caja" data-estado="libre">
            <Icono nombre="flecha-derecha" tamano={17} />
            <p>
              Está libre en la mesa de la colegiada; el primero que lo aparte se lo queda.
              {prestado ? (
                <>
                  <br />
                  Prestado {prestado}
                  {p.prestadoPor ? ` por ${p.prestadoPor}` : ""}.
                </>
              ) : null}
            </p>
          </div>
        )}
        {!p.tomado && motivo ? (
          <p className="ms-fp-motivo" role="status">
            {motivo}
          </p>
        ) : null}
        {error ? (
          <p className="ms-fp-motivo" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
