"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alerta, Aviso, Boton, Icono } from "@/componentes/ui";
import {
  ACCION_TEXTO,
  textoResultadoExtemporaneo,
} from "@/lib/dominio/quirofano/mesa/extemporanea";
import { enFecha, permisosMesa } from "@/lib/dominio/quirofano/mesa/permisos";
import type { CirugiaMesa, LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { fallaDeAccion } from "@/lib/navegacion/acciones";
import { liberarExtemporaneoAccion } from "@/lib/servidor/quirofano/mesa/extemporanea";
import "./extemporanea.css";

export interface PropsAccionesExtemporaneas {
  cirugia: CirugiaMesa;
  lectura: LecturaMesa;
  /** «Mover»: la mesa resalta los «+» y al tocar uno llama a mover (queda por autorizar). */
  alMover?: () => void;
  /** Después de liberar (la ficha se cierra). */
  alTerminar?: () => void;
}

/**
 * Las acciones de la ficha después del cierre de la junta (mesa-decisiones §4.7): «Mover» y
 * «Liberar». Si las hace el jefe del servicio quedan «por autorizar» (el lugar de antes se guarda
 * bloqueado al mover) y se avisa a los moderadores; si las hace un moderador (o el jefe en su sala
 * fija) entran directo y quedan en el registro. Con un cambio esperando, solo lo dice. Fuera de la
 * fase «cerrada» no pinta nada (eso es la ficha de siempre).
 */
export function AccionesExtemporaneas({
  cirugia,
  lectura: completa,
  alMover,
  alTerminar,
}: PropsAccionesExtemporaneas) {
  const lectura = enFecha(completa, cirugia.fecha);
  const router = useRouter();
  const [confirmar, setConfirmar] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState<{ texto: string; error: boolean } | null>(null);
  if (lectura.fase !== "cerrada") return null;
  const esSuyo = cirugia.servicioHospitalId === lectura.miServicioHospitalId;
  const turno = lectura.turnos.find(
    (t) => t.salaId === cirugia.salaId && t.fecha === cirugia.fecha && t.turno === cirugia.turno,
  );
  // S4: sin «propio tramo»; lo de un servicio en su sala propia se cambia en «Mi servicio».
  if (turno?.propiaDe && turno.propiaDe === cirugia.servicioHospitalId) return null;
  const p = permisosMesa(lectura.fase, lectura.rol, { esSuyo, turnoDeSuServicio: false });
  if (!p.mover && !p.liberar) return null;

  if (cirugia.porAutorizar)
    return (
      <div className="mesa-ext" data-acciones-extemporaneas="">
        <p className="mesa-ext-nota">
          <Icono nombre="reloj" tamano={18} className="mt-0.5 flex-none" />
          <span>
            <b>{ACCION_TEXTO[cirugia.porAutorizar]}</b> por autorizar
            {lectura.rol === "moderador"
              ? ": está en «Por autorizar»."
              : ": el moderador lo decide y te avisa."}
          </span>
        </p>
      </div>
    );

  async function liberar() {
    setConfirmar(false);
    setOcupado(true);
    const r = await liberarExtemporaneoAccion({
      programacionId: cirugia.programacionId,
      version: cirugia.version,
    }).catch(fallaDeAccion);
    setOcupado(false);
    if (!r) return;
    if (!r.ok) return setMensaje({ texto: r.mensaje, error: true });
    setMensaje({ texto: textoResultadoExtemporaneo("liberar", r), error: false });
    router.refresh();
    alTerminar?.();
  }

  return (
    <div className="mesa-ext" data-acciones-extemporaneas="">
      <p className="mesa-ext-nota">
        <Icono nombre="atencion" tamano={18} className="mt-0.5 flex-none" />
        <span>
          {p.extemporaneo
            ? "La junta ya se cerró: lo que cambies queda por autorizar."
            : "La junta ya se cerró: el cambio entra directo y queda registrado."}
        </span>
      </p>
      {mensaje ? (
        <Aviso tono={mensaje.error ? "error" : "exito"} anunciar="cortes">
          {mensaje.texto}
        </Aviso>
      ) : null}
      <div className="mesa-ext-botones">
        {p.mover && alMover ? (
          <Boton variante="tintado" tamano="compacto" onClick={alMover} disabled={ocupado}>
            Mover
          </Boton>
        ) : null}
        {p.liberar ? (
          <Boton
            variante="peligro-tintado"
            tamano="compacto"
            cargando={ocupado}
            onClick={() => setConfirmar(true)}
          >
            Liberar
          </Boton>
        ) : null}
      </div>
      <Alerta
        abierto={confirmar}
        alCerrar={() => setConfirmar(false)}
        titulo="¿Liberar este lugar?"
        mensaje={
          p.extemporaneo
            ? "Sigue en su lugar hasta que el moderador lo autorice."
            : "La cirugía regresa a la cola de su servicio."
        }
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setConfirmar(false) },
          { etiqueta: "Liberar", estilo: "destructiva", alElegir: () => void liberar() },
        ]}
      />
    </div>
  );
}
