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
import { FilaLista, Lista } from "@/componentes/ui";
import { VisorAdjuntos } from "@/componentes/censo/VisorAdjuntos";
import { textoAdjunto, type FotosDePendiente, type RenglonHistorial } from "@/lib/dominio/censo";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import { usePiso } from "./contexto";
import { FilaHecha } from "./HistorialPendientes";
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
}: {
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
      <Lista titulo="Resultado de la cirugía">
        {filas.map((x) => {
          const id = x.tipo === "abierto" ? x.p.id : x.r.id;
          const lista = fotosDe(id);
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
                <span className="text-texto-secundario">Foto de la radiografía de control</span>
              }
              detalle={
                lista.length
                  ? `${lista.length === 1 ? "1 foto" : `${lista.length} fotos`} · ${fechaCorta(lista[0].subido_en ?? lista[0].creado_en)}`
                  : "Sin foto"
              }
              valor={<span className="text-acento">{lista.length ? "Ver" : "Tomar foto"}</span>}
              chevron={false}
              etiqueta={
                lista.length
                  ? "Ver foto: Radiografía de control"
                  : "Tomar foto: Radiografía de control"
              }
              onClick={() =>
                lista.length
                  ? setVisor({ pendiente: id, id: lista[0].id })
                  : piso.tomarFoto({ pendienteId: id, estanciaId, tipo: "rx_control", paciente })
              }
            />,
          ];
        })}
      </Lista>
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
