"use client";

import { useState } from "react";
import { Boton, Modal } from "@/componentes/ui";
import type { ItemColaMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { retirarSolicitudExterna } from "@/lib/servidor/quirofano/solicitud-externa";
import { RetirarSolicitud } from "../RetirarSolicitud";

/**
 * «Retirar de la cola» una de consulta externa (la jefatura, con motivo; QX): al tomarla de la cola o,
 * si algo la detiene, en su renglón. El médico que la mandó la ve «Retirada».
 */
export function RetirarMs({ item: i, alHecho }: { item: ItemColaMs; alHecho: () => void }) {
  const [abierto, setAbierto] = useState(false);
  if (i.cola !== "externa") return null;
  const paciente = i.paciente.nombre ?? i.paciente.iniciales;
  return (
    <>
      <Boton
        variante="gris"
        tamano="compacto"
        onClick={() => setAbierto(true)}
        data-ms-retirar={i.ref.id}
      >
        Retirar de la cola
      </Boton>
      {abierto ? (
        <Modal
          abierto
          alCerrar={() => setAbierto(false)}
          titulo="Retirar de la cola"
          descripcion={paciente}
        >
          <RetirarSolicitud
            paciente={paciente}
            quien="jefatura"
            alCancelar={() => setAbierto(false)}
            alRetirar={async (motivo) => {
              const r = await retirarSolicitudExterna(i.ref.id, motivo).catch(fallaDeAccionCallada);
              if (!r) return "No se pudo. Vuelve a intentarlo.";
              if (!r.ok) return r.error;
              setAbierto(false);
              alHecho();
              return null;
            }}
          />
        </Modal>
      ) : null}
    </>
  );
}
