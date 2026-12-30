"use client";

/**
 * Una nota para lo ya hecho, con quién y cuándo (app.fn_agregar_resultado_pendiente): el cierre no se
 * reescribe. La abren «Agregar comentario» del aviso, tras completar de un toque (pedido 127 e), y «Agregar
 * nota» de la evidencia. Empieza vacía; si no se guarda, lo escrito se queda.
 */
import { useState, useTransition } from "react";
import { Aviso, Boton, Icono, Modal } from "@/componentes/ui";
import { GrupoAjustes, RenglonAccion, RenglonCampo } from "./AjustesDelPendiente";
import type { ObjetivoFoto, OrigenFoto } from "./FotoDePendiente";

export function HojaNota({
  objetivo,
  titulo,
  etiqueta,
  alCerrar,
  alGuardar,
  alTomar,
}: {
  /** Con su clave: repetir el guardado no agrega dos. */
  objetivo: { o: ObjetivoFoto; clave: string } | null;
  titulo: string;
  etiqueta: string;
  alCerrar: () => void;
  /** Guarda la nota; devuelve un error o null. */
  alGuardar: (o: ObjetivoFoto, texto: string, clave: string) => Promise<string | null>;
  /** Con ella también se agrega su foto desde aquí. */
  alTomar?: (o: ObjetivoFoto, origen: OrigenFoto) => void;
}) {
  const [texto, setTexto] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();
  const [de, setDe] = useState<string | null>(null);
  if ((objetivo?.clave ?? null) !== de) {
    setDe(objetivo?.clave ?? null);
    if (objetivo) {
      setTexto("");
      setError(null);
    }
  }

  const guardar = () => {
    const t = texto.trim();
    if (!objetivo || !t || guardando) return;
    iniciar(async () => {
      const e = await alGuardar(objetivo.o, t, objetivo.clave);
      if (e) setError(e);
      else alCerrar();
    });
  };
  const tomar = (origen: OrigenFoto) => {
    if (!objetivo || !alTomar) return;
    alTomar(objetivo.o, origen);
    // Con algo escrito la hoja espera: la foto no se lleva el comentario.
    if (!texto.trim()) alCerrar();
  };

  return (
    <Modal
      abierto={objetivo !== null}
      alCerrar={() => {
        if (!guardando) alCerrar();
      }}
      titulo={titulo}
      descripcion={
        objetivo ? [objetivo.o.texto, objetivo.o.paciente].filter(Boolean).join(" · ") : undefined
      }
      tamano="chico"
      cerrarConVelo={!texto}
      acciones={
        <>
          <Boton
            onClick={guardar}
            cargando={guardando}
            disabled={!texto.trim()}
            data-guardar-nota=""
          >
            Guardar
          </Boton>
          <Boton variante="gris" onClick={alCerrar} disabled={guardando}>
            Cancelar
          </Boton>
        </>
      }
    >
      <div className="flex flex-col gap-3 pb-1" data-hoja-nota-evidencia="">
        <GrupoAjustes>
          <RenglonCampo
            etiqueta={etiqueta}
            placeholder="Ej. Se habló con la familiar"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                guardar();
              }
            }}
            maxLength={300}
            enterKeyHint="done"
            autoComplete="off"
            autoFocus
          />
        </GrupoAjustes>
        {alTomar ? (
          <GrupoAjustes>
            <RenglonAccion
              etiqueta="Tomar foto"
              valor={<Icono nombre="camara" tamano={17} grosor={2.2} className="text-acento" />}
              onClick={() => tomar("camara")}
              deshabilitado={guardando}
            />
            <RenglonAccion
              etiqueta="Elegir de la galería"
              valor={<Icono nombre="cuadricula" tamano={17} grosor={2.2} className="text-acento" />}
              onClick={() => tomar("galeria")}
              deshabilitado={guardando}
            />
          </GrupoAjustes>
        ) : null}
        <p className="px-1 text-pie text-texto-secundario">
          Queda con tu nombre y la hora, después del cierre; el cierre no se cambia.
        </p>
        {error ? (
          <Aviso tono="error" anunciar="urgente">
            {error}
          </Aviso>
        ) : null}
      </div>
    </Modal>
  );
}
