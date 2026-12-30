"use client";

/**
 * Después de retirar por error o anular el ingreso (1497): si se canceló su cirugía, la tarjeta «Se canceló» con «Deshacer»; si no,
 * el aviso de siempre, también con «Deshacer» para quien puede.
 */
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import { camaAjena, camaQuePerdio } from "@/lib/dominio/censo";
import {
  loQueRegreso,
  loQueSeCancelo,
  type CirugiaDelEgreso,
} from "@/lib/dominio/censo/egreso-con-cirugia";
import {
  loQueConserva,
  MOTIVO_REGISTRO_POR_ERROR,
  plazoDelRegistro,
  textosDelRegistro,
  type ComoSeQuita,
  type RegistroQuitado,
} from "@/lib/dominio/censo/registro-por-error";
import { guardarAccion } from "@/lib/navegacion/acciones";
import { deshacerRegistroAccion } from "./acciones";
import { usePiso } from "./contexto";
import { mostrarResultado } from "./resultado-egreso";

type Quitado = Extract<RegistroQuitado, { hecho: true }>;

export function useRegistroQuitado() {
  const piso = usePiso();
  const router = useRouter();
  const [, iniciar] = useTransition();

  const deshacer = (p: PacienteDelCenso, registro: string) =>
    guardarAccion(
      iniciar,
      {
        nombre: "Regresar al censo",
        sobre: `estancia:${p.estancia_id}`,
        accion: deshacerRegistroAccion,
        args: () => [p.estancia_id, registro],
        repetible: true,
      },
      (r) => {
        router.refresh();
        if (!r.ok) {
          if (r.sesionVencida) piso.revisar(r);
          else
            piso.avisar({
              titulo: "No se deshizo",
              mensaje: r.error,
              icono: "atencion",
              tono: "naranja",
            });
          return;
        }
        const perdida = camaQuePerdio(p, r.valor.cama);
        const cirugia = loQueRegreso(r.valor.cirugias);
        if (cirugia || perdida)
          mostrarResultado({
            tipo: "regreso",
            paciente: p.paciente.nombre,
            cama: r.valor.cama,
            perdida,
            cirugia,
          });
        else
          piso.avisar({
            titulo: "Regresó al censo",
            mensaje: r.valor.cama
              ? `${p.paciente.nombre} · cama ${r.valor.cama}`
              : p.paciente.nombre,
            icono: "deshacer",
            tono: "acento",
          });
      },
    );

  /** `vistas`: las que enseñó la tarjeta, por si fue una repetición y esta vez no quitó nada. */
  return (
    como: ComoSeQuita,
    p: PacienteDelCenso,
    r: Quitado,
    vistas: readonly CirugiaDelEgreso[],
  ) => {
    const { hecho } = textosDelRegistro(como);
    const conserva = loQueConserva(r.separadas);
    const registro = r.seDeshace ? r.registro : null;
    const quitadas =
      r.quitadas ??
      vistas.map((c) => ({
        ...c,
        material: c.material && { que: c.material.que, cancelado: true },
      }));
    if (!quitadas.length) {
      piso.avisar({
        titulo: hecho,
        mensaje: conserva
          ? `${p.paciente.nombre} · ${conserva}`
          : como === "retirar"
            ? `${p.paciente.nombre} · se restituye en Jefatura › Servicio`
            : `${p.paciente.nombre} · no cuenta en el censo ni en ninguna estadística`,
        icono: "deshacer",
        tono: "acento",
        accion: registro
          ? { etiqueta: "Deshacer", alElegir: () => deshacer(p, registro) }
          : undefined,
      });
      return;
    }
    const ajena = camaAjena(p);
    mostrarResultado({
      tipo: "egresado",
      deshace: "registro",
      plazo: registro ? plazoDelRegistro(piso.esJefe, r.minutos) : null,
      estanciaId: p.estancia_id,
      paciente: p.paciente.nombre,
      cama: p.cama,
      camaAjena: ajena,
      titulo: hecho,
      detalle: p.cama && !ajena ? `Cama ${p.cama} libre` : null,
      icono: "documento",
      color: "gris",
      seCancelo: loQueSeCancelo(quitadas, MOTIVO_REGISTRO_POR_ERROR),
      conserva,
      egreso: registro,
      confirmados: vistas.flatMap((c) => (c.material?.confirmado ? [c.material.que] : [])),
    });
  };
}
