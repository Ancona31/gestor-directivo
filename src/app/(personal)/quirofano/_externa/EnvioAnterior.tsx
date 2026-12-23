"use client";

import { useEffect, useState } from "react";
import { Aviso, clasesBoton } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { RUTA_MIS_SOLICITUDES } from "@/lib/navegacion/bloques";
import { comprobarEnvioExterna } from "@/lib/servidor/quirofano/solicitud-externa";
import { envioRecordado, olvidarEnvio } from "./envio-pendiente";

type Estado = { tipo: "quedo"; paciente: string } | { tipo: "no_quedo" } | { tipo: "sin_saber" };

/**
 * Se recargó la página sin saber si el último envío quedó: se le pregunta a la base (por la clave
 * del envío) y se dice, para que nadie lo repita ni lo dé por hecho. Solo mira al abrir la página; lo
 * que se mande después lo cuenta el formulario (`oculto` mientras él tenga algo que decir).
 */
export function EnvioAnterior({ oculto }: { oculto: boolean }) {
  const [estado, setEstado] = useState<Estado | null>(null);

  useEffect(() => {
    const clave = envioRecordado();
    if (!clave) return;
    let vigente = true;
    async function comprobar(clave: string) {
      const r = await comprobarEnvioExterna(clave).catch(fallaDeAccionCallada);
      if (!vigente) return;
      if (!r?.ok) return setEstado({ tipo: "sin_saber" });
      window.removeEventListener("online", alVolver);
      if (r.valor.estado === "ajeno") return;
      olvidarEnvio(clave);
      setEstado(
        r.valor.estado === "quedo"
          ? { tipo: "quedo", paciente: r.valor.paciente }
          : { tipo: "no_quedo" },
      );
    }
    const alVolver = () => void comprobar(clave);
    window.addEventListener("online", alVolver);
    void comprobar(clave);
    return () => {
      vigente = false;
      window.removeEventListener("online", alVolver);
    };
  }, []);

  if (!estado || oculto) return null;
  if (estado.tipo === "no_quedo")
    return (
      <div data-envio-anterior="no_quedo">
        <Aviso tono="atencion" titulo="Tu solicitud anterior no quedó registrada" anunciar="cortes">
          Se cortó la señal antes de que llegara. Captúrala y envíala otra vez.
        </Aviso>
      </div>
    );
  return (
    <div data-envio-anterior={estado.tipo}>
      <Aviso
        tono={estado.tipo === "quedo" ? "exito" : "atencion"}
        titulo={
          estado.tipo === "quedo"
            ? `${estado.paciente} ya está en la cola de consulta externa`
            : "No sabemos si tu solicitud anterior quedó"
        }
        anunciar="cortes"
      >
        <p>
          {estado.tipo === "quedo"
            ? "Tu envío anterior sí quedó: no lo repitas. Si llevaba archivos, revísalos en «Mis solicitudes»."
            : "Revísalo en «Mis solicitudes» antes de repetirlo."}
        </p>
        <EnlaceTransicion
          href={RUTA_MIS_SOLICITUDES}
          className={clasesBoton({ variante: "gris", tamano: "compacto" }) + " mt-2"}
        >
          Ver mis solicitudes
        </EnlaceTransicion>
      </Aviso>
    </div>
  );
}
