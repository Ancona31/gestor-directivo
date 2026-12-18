"use client";

/**
 * "Resultado de la cirugía · Rx de control" (docs/decisiones/2026-11-30-cirugias-sin-salida.md):
 * la radiografía de control no es parte del protocolo prequirúrgico, pero es el cierre de la
 * cirugía, así que se ve SIEMPRE debajo del protocolo: pendiente (un toque la resuelve) o hecha
 * con su fecha, y su foto ligada ("Ver" o "Tomar foto"). Nunca se va a "Otros pendientes
 * completados". Solo aparece cuando existe el pendiente (se pide al operar, con "Agregar
 * pendiente → Rx de control"); antes de la cirugía no se muestra nada: un renglón apagado sería
 * ruido para quien aún no se opera.
 */
import { useState, type ReactNode } from "react";
import { FilaLista } from "@/componentes/ui";
import { VisorAdjuntos } from "@/componentes/censo/VisorAdjuntos";
import { textoAdjunto, type FotosDePendiente, type RenglonHistorial } from "@/lib/dominio/censo";
import { momentoDeFoto } from "@/lib/dominio/censo/estudios-de-imagen";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import { usePiso } from "./contexto";
import { FilaHecha } from "./HistorialPendientes";
import { SeccionPlegableFicha, type SeccionesFicha } from "./SeccionesFicha";
import { fechaCorta } from "./piezas";

type Pendiente = PacienteDelCenso["pendientes"][number];
type Fila =
  { tipo: "abierto"; p: Pendiente } | { tipo: "hecho" | "optimista"; r: RenglonHistorial };

export function ResultadoCirugia({
  filas,
  fotos,
  filaAbierta,
  alAbrir,
  estanciaId,
  paciente,
  secciones,
  alComparar,
}: {
  /** El bloque de la tarjeta (se pliega como los demás). */
  secciones: SeccionesFicha;
  /** «Comparar» de una Rx de control con foto: abre el antes y después de la tarjeta. */
  alComparar?: (pendienteId: string) => void;
  filas: Fila[];
  /** De app.fotos_de_pendientes: las fotos vivas de cada pendiente. */
  fotos: FotosDePendiente[];
  filaAbierta: (p: Pendiente) => ReactNode;
  alAbrir: (id: string) => void;
  estanciaId: string;
  paciente: string;
}) {
  const piso = usePiso();
  const [visor, setVisor] = useState<{ pendiente: string; id: string } | null>(null);
  const fotosDe = (id: string) =>
    (fotos.find((f) => f.pendiente_id === id)?.fotos ?? []).filter((a) => !a.anulado_en);
  const enVisor = visor ? fotosDe(visor.pendiente) : [];
  return (
    <>
      <SeccionPlegableFicha
        seccion="resultado"
        secciones={secciones}
        titulo="Resultado de la cirugía"
        etiqueta="Resultado de la cirugía"
        icono="cheque"
        color="verde"
        resumen={
          secciones.abierta("resultado")
            ? null
            : `${filas.length} ${filas.length === 1 ? "estudio" : "estudios"} de control`
        }
      >
        {filas.map((x) => {
          const id = x.tipo === "abierto" ? x.p.id : x.r.id;
          const lista = fotosDe(id);
          // El del cierre de la cirugía se distingue del control pedido después (1129).
          const resultado = lista.some((a) => momentoDeFoto(a) === "resultado");
          return [
            x.tipo === "abierto" ? (
              filaAbierta(x.p)
            ) : (
              <FilaHecha
                key={id}
                r={x.r}
                optimista={x.tipo === "optimista"}
                alAbrir={() => alAbrir(id)}
              />
            ),
            <FilaLista
              key={`${id}:foto`}
              icono="camara"
              colorIcono="gris"
              titulo={
                <span className="text-texto-secundario">
                  {resultado
                    ? "Foto del resultado posquirúrgico"
                    : "Foto de la radiografía de control"}
                </span>
              }
              detalle={
                lista.length
                  ? `${lista.length === 1 ? "1 foto" : `${lista.length} fotos`} · ${fechaCorta(lista[0].subido_en ?? lista[0].creado_en)}`
                  : "Sin foto"
              }
              valor={<span className="text-acento">{lista.length ? "Ver" : "Tomar foto"}</span>}
              extremo={
                lista.length && alComparar ? (
                  <button
                    type="button"
                    data-comparar-control={id}
                    onClick={() => alComparar(id)}
                    className="relative rounded-full bg-acento-suave px-3 py-1.5 text-pie font-semibold text-acento after:absolute after:-inset-1 after:content-['']"
                  >
                    Comparar
                  </button>
                ) : undefined
              }
              chevron={false}
              etiqueta={
                lista.length ? "Ver foto: Estudio de imagen" : "Tomar foto: Estudio de imagen"
              }
              onClick={() =>
                lista.length
                  ? setVisor({ pendiente: id, id: lista[0].id })
                  : piso.tomarFoto({ pendienteId: id, estanciaId, tipo: "rx_control", paciente })
              }
            />,
          ];
        })}
      </SeccionPlegableFicha>
      <VisorAdjuntos
        adjuntos={enVisor}
        abierto={visor && enVisor.length ? visor.id : null}
        alCerrar={() => setVisor(null)}
        alCambiar={(id) => setVisor((v) => (v ? { ...v, id } : v))}
        esJefe={piso.esJefe}
        alAnular={(a) => {
          setVisor(null);
          piso.avisar({
            titulo: "Foto anulada",
            mensaje: textoAdjunto(a),
            icono: "deshacer",
            tono: "acento",
          });
        }}
      />
    </>
  );
}
