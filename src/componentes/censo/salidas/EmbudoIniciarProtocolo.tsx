"use client";

/**
 * «Iniciar protocolo quirúrgico» / «Volver a pedir el protocolo» (0510). Una sola pantalla: lo que
 * lleva el protocolo, marcado lo que falta; lo que ya tiene, desmarcado con su leyenda («ya tiene ·
 * ayer 21:52») y se puede volver a marcar; lo ya pedido, sin casilla (no se duplica). El material
 * de osteosíntesis, renglón opcional desmarcado, con su texto libre. Un toque confirma; la barra
 * «Sigue» trae «Deshacer» (10 minutos, quien lo inició o el jefe).
 */
import { useMemo, useState } from "react";
import { Aviso, BotonPie, CampoEmbudo, CasillaEmbudo, EmbudoGuiado } from "@/componentes/ui";
import {
  ETIQUETA_RENGLON,
  hechoProtocolo,
  leyendaRenglon,
  marcadosDe,
  porPedir,
  textoBotonProtocolo,
  TITULO_ACCION_PROTOCOLO,
  type ProtocoloPropuesto,
  type RenglonTipo,
} from "@/lib/dominio/censo";
import {
  deshacerInicioProtocoloAccion,
  iniciarProtocoloAccion,
} from "@/app/(personal)/censo/[estancia]/acciones-salidas";
import { ConHecho, Resuelto, errorDe, type PacienteSalida } from "./EmbudosSalida";

export function EmbudoIniciarProtocolo({
  p,
  propuesta,
  accion,
}: {
  p: PacienteSalida;
  propuesta: ProtocoloPropuesto;
  accion: "iniciar" | "volver";
}) {
  return (
    <ConHecho
      estanciaId={p.estanciaId}
      render={(listo, salir) => (
        <Pantalla
          p={p}
          propuesta={propuesta}
          accion={accion}
          alSalir={salir}
          alTerminar={(pedidos, inicioId) =>
            listo({
              ...hechoProtocolo(accion, pedidos, p.nombre),
              icono: "tijeras",
              color: "azul",
              deshacer:
                pedidos.length > 0
                  ? {
                      hacer: async () =>
                        errorDe(await deshacerInicioProtocoloAccion(p.estanciaId, inicioId)),
                    }
                  : null,
              textoDeshecho: "No se pidió nada",
            })
          }
        />
      )}
    />
  );
}

function Pantalla({
  p,
  propuesta,
  accion,
  alSalir,
  alTerminar,
}: {
  p: PacienteSalida;
  propuesta: ProtocoloPropuesto;
  accion: "iniciar" | "volver";
  alSalir: () => void;
  alTerminar: (pedidos: string[], inicioId: string) => void;
}) {
  const [abierto, setAbierto] = useState(true);
  const [marcados, setMarcados] = useState<Set<RenglonTipo>>(() => marcadosDe(propuesta));
  const [material, setMaterial] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<{ texto: string; tono: "atencion" | "error" } | null>(null);
  const [clave] = useState(() => crypto.randomUUID());
  const [ahora] = useState(() => new Date());
  const pedir = useMemo(() => porPedir(propuesta, marcados), [propuesta, marcados]);
  const titulo = TITULO_ACCION_PROTOCOLO[accion];

  function alternar(t: RenglonTipo) {
    if (enviando) return;
    setError(null);
    setMarcados((m) => {
      const n = new Set(m);
      if (n.has(t)) n.delete(t);
      else n.add(t);
      return n;
    });
  }

  async function confirmar() {
    if (enviando || pedir.length === 0) return;
    setEnviando(true);
    setError(null);
    const r = await iniciarProtocoloAccion(p.estanciaId, {
      tipos: pedir,
      material: material.trim() || undefined,
      clave,
    });
    setEnviando(false);
    if (!r.ok) {
      setError({
        texto: r.error,
        tono: r.codigo === "dato" || r.codigo === "regla" ? "atencion" : "error",
      });
      return;
    }
    alTerminar(r.valor.pedidos, r.valor.inicioId);
  }

  const conMaterial = marcados.has("material_osteosintesis");
  return (
    <EmbudoGuiado
      abierto={abierto}
      titulo={titulo}
      paso="protocolo"
      direccion={0}
      seccion={accion === "iniciar" ? "Pasa a manejo quirúrgico" : "Protocolo prequirúrgico"}
      pregunta={accion === "iniciar" ? "¿Qué se pide del protocolo?" : "¿Qué se vuelve a pedir?"}
      ayuda="Marcado lo que falta. Desmarca lo que ya no se ocupa."
      posicion={{ texto: "", textoFaltan: "", fraccion: 1 }}
      resuelto={<Resuelto p={p} />}
      iconoResuelto="tijeras"
      alAtras={() => !enviando && setAbierto(false)}
      alCerrar={() => !enviando && setAbierto(false)}
      alCerrado={alSalir}
      ocupado={enviando}
      pie={
        <BotonPie
          id="f-iniciar-protocolo"
          icono="tijeras"
          cargando={enviando}
          disabled={pedir.length === 0}
          onClick={() => void confirmar()}
        >
          {enviando ? "Guardando…" : textoBotonProtocolo(accion, pedir.length)}
        </BotonPie>
      }
    >
      <div className="flex flex-col gap-2" role="group" aria-label="Lo que lleva el protocolo">
        {propuesta.renglones.map((r) => {
          const ya = r.estado === "abierto";
          return (
            <CasillaEmbudo
              key={r.tipo}
              data-renglon-protocolo={r.tipo}
              data-estado={r.estado}
              titulo={ETIQUETA_RENGLON[r.tipo]}
              descripcion={leyendaRenglon(r, ahora)}
              marcada={!ya && marcados.has(r.tipo)}
              disabled={ya || enviando}
              className={ya ? "opacity-60" : undefined}
              onClick={() => alternar(r.tipo)}
            />
          );
        })}
        {conMaterial ? (
          <div className="mt-1">
            <CampoEmbudo
              etiqueta="Material que se pide (opcional)"
              etiquetaVisible
              valor={material}
              alCambiar={(t) => setMaterial(t.slice(0, 300))}
              placeholder="Ej. Placa DCP 4.5 de 8 orificios"
              nombreCampo="material"
              pista="El detalle va en el vale de material al imprimirlo."
            />
          </div>
        ) : null}
        {pedir.length === 0 && !error ? (
          <p className="px-1 pt-1 text-pie text-texto-secundario" data-nada-que-pedir="">
            {propuesta.renglones.every((r) => r.estado === "abierto")
              ? "Todo el protocolo ya está pedido."
              : "Marca al menos un renglón."}
          </p>
        ) : null}
        {error ? (
          <div className="mt-2">
            <Aviso tono={error.tono} titulo="No se guardó" anunciar="urgente">
              {error.texto}
            </Aviso>
          </div>
        ) : null}
      </div>
    </EmbudoGuiado>
  );
}
