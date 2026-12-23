"use client";

import { useState } from "react";
import { Boton, Modal } from "@/componentes/ui";
import { comoSistema, puestas, type OpcionBorrador } from "@/lib/material/pedido";
import {
  NOMBRE_SISTEMA_MAX,
  NOMBRE_SISTEMA_MIN,
  nombreDeRegion,
  nombreOcupado,
  ordenarRegiones,
  type DetalleSistema,
  type FilaSistema,
} from "@/lib/material/sistemas";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { SIN_CONEXION, type FuentesDePedir } from "./fuentes";

/** Solo jefatura: guarda lo armado como un sistema que todos los médicos verán al pedir. */
export function GuardarComoSistema({
  opcion,
  sistemas,
  guardar,
  alCerrar,
  alGuardado,
}: {
  /** null = cerrado. */
  opcion: OpcionBorrador | null;
  sistemas: readonly FilaSistema[];
  guardar: NonNullable<FuentesDePedir["guardarComoSistema"]>;
  alCerrar: () => void;
  alGuardado: (s: DetalleSistema) => void;
}) {
  const [nombre, setNombre] = useState("");
  const [region, setRegion] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const regiones = ordenarRegiones(
    [...new Set(sistemas.map((s) => s.region))].map((r) => ({ region: r })),
  );
  const ocupado = nombreOcupado(nombre, sistemas, null);
  const listo = nombre.trim().length >= NOMBRE_SISTEMA_MIN && region !== "" && !ocupado;

  async function alEnviar() {
    if (!opcion) return;
    setGuardando(true);
    setError(null);
    const r = await guardar({
      nombre: nombre.trim(),
      region,
      renglones: comoSistema(opcion),
    }).catch(siFallaLaAccion(SIN_CONEXION));
    setGuardando(false);
    if (!r.ok) return setError(r.error);
    setNombre("");
    setRegion("");
    alGuardado(r.valor);
  }

  return (
    <Modal
      abierto={opcion !== null}
      alCerrar={alCerrar}
      tamano="chico"
      titulo="Guardar como sistema"
      descripcion="Tus médicos lo verán al pedir"
      acciones={
        <Boton
          tamano="grande"
          disabled={!listo}
          cargando={guardando}
          textoCargando="Guardando…"
          onClick={() => void alEnviar()}
        >
          Guardar
        </Boton>
      }
    >
      <div className="mto">
        <label className="mto-campo mt-1!">
          <span>Nombre</span>
          <input
            type="text"
            autoComplete="off"
            maxLength={NOMBRE_SISTEMA_MAX}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
          />
        </label>
        {ocupado ? (
          <p className="mto-falta mt-1.5">Ya hay uno que se llama «{ocupado}». Ponle otro.</p>
        ) : null}
        <label className="mto-campo">
          <span>Región</span>
          <select value={region} onChange={(e) => setRegion(e.target.value)}>
            <option value="">Elige la región</option>
            {regiones.map((r) => (
              <option key={r.region} value={r.region}>
                {nombreDeRegion(r.region)}
              </option>
            ))}
          </select>
        </label>
        {opcion ? (
          <p className="mto-mini mt-3!">
            {puestas(opcion)
              .map((p) => p.nombre)
              .join(", ")}
            . Sin cantidades.
          </p>
        ) : null}
        {error ? (
          <p className="mto-error mt-2" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
