"use client";

/**
 * Camino 2: «Programar sin protocolo / de urgencia» (0632), la única salida de lo que detiene el
 * camino normal. Ángel: «evidentemente con un aviso de que al paciente le hacen falta cosas…
 * el motivo sí obligatorio». Primero, TODO lo que falta (de la base); luego el motivo de un toque
 * (Urgencia · Indicación de la dirección o del servicio · No hay especialista en la unidad · Otro
 * con texto) y un solo botón. Con la marca puesta: quién, cuándo, lo que falta y «Deshacer».
 */
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Aviso, Boton, Campo, EstadoResumen, FilaLista, Lista, Pantalla } from "@/componentes/ui";
import {
  ETIQUETA_MOTIVO_SIN_PROTOCOLO,
  MOTIVOS_SIN_PROTOCOLO,
  type MotivoSinProtocolo,
} from "@/lib/dominio/censo";
import {
  deshacerSinProtocoloAccion,
  programarSinProtocoloAccion,
} from "@/app/(personal)/censo/[estancia]/acciones-salidas";

export interface FaltaSinProtocolo {
  texto: string;
  rojo: boolean;
}

export function ProgramarSinProtocolo({
  estanciaId,
  nombre,
  faltan,
  marca,
}: {
  estanciaId: string;
  nombre: string;
  /** Lo que falta o detiene (de la base), con su número. */
  faltan: readonly FaltaSinProtocolo[];
  /** La marca vigente, si ya está puesta. */
  marca: {
    id: string;
    leyenda: string;
    puedeDeshacer: boolean;
    esUrgenciaAceptada: boolean;
  } | null;
}) {
  const router = useRouter();
  const [motivo, setMotivo] = useState<MotivoSinProtocolo | null>(null);
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const [clave] = useState(() => crypto.randomUUID());
  const ficha = `/censo?paciente=${estanciaId}`;

  function programar() {
    if (!motivo) return;
    iniciar(async () => {
      const r = await programarSinProtocoloAccion(estanciaId, { motivo, nota, clave });
      if (!r.ok) setError(r.error);
      else router.push(ficha);
    });
  }
  function deshacer(id: string) {
    iniciar(async () => {
      const r = await deshacerSinProtocoloAccion(estanciaId, id);
      if (!r.ok) setError(r.error);
      else router.push(ficha);
    });
  }

  const listaFaltan = (
    <Lista titulo="Le falta" aria-label="Lo que le falta">
      {faltan.map((f, i) => (
        <FilaLista
          key={`${f.texto}-${i}`}
          icono={f.rojo ? "error" : "atencion"}
          colorIcono={f.rojo ? "rojo" : "naranja"}
          titulo={f.texto}
        />
      ))}
    </Lista>
  );

  return (
    <Pantalla
      titulo={marca ? "Sin protocolo completo" : "Programar sin protocolo"}
      subtitulo={nombre}
      izquierda={
        <Boton variante="vidrio" tamano="compacto" onClick={() => router.push(ficha)}>
          Cerrar
        </Boton>
      }
    >
      <div className="flex flex-col gap-5 pb-8" data-sin-protocolo={marca ? "puesta" : "pedir"}>
        {marca ? (
          <>
            <EstadoResumen color="amarillo" titulo="Listo para programar" detalle={marca.leyenda} />
            {faltan.length ? listaFaltan : null}
            <p className="px-1 text-pie text-texto-secundario">
              Los pendientes del protocolo siguen abiertos. Al completarse, la marca se quita sola.
            </p>
            {marca.puedeDeshacer ? (
              <Boton
                variante="tintado"
                ancho="completo"
                cargando={ocupado}
                onClick={() => deshacer(marca.id)}
              >
                Deshacer «Sin protocolo completo»
              </Boton>
            ) : marca.esUrgenciaAceptada ? (
              <p className="px-1 text-pie text-texto-secundario">
                Viene de «Se opera aceptando el riesgo»: se deshace donde se decidió.
              </p>
            ) : null}
          </>
        ) : (
          <>
            <Aviso tono="atencion" titulo="Al paciente le hacen falta cosas">
              Se programa por excepción. Queda registrado quién, cuándo, el motivo y lo que faltaba.
            </Aviso>
            {listaFaltan}
            <Lista titulo="Motivo (obligatorio)">
              {MOTIVOS_SIN_PROTOCOLO.map((m) => (
                <FilaLista
                  key={m}
                  titulo={ETIQUETA_MOTIVO_SIN_PROTOCOLO[m]}
                  icono={motivo === m ? "cheque" : undefined}
                  colorIcono="azul"
                  deshabilitada={ocupado}
                  onClick={() => {
                    setMotivo(m);
                    setError(null);
                  }}
                  seleccionada={motivo === m}
                />
              ))}
            </Lista>
            {motivo === "otro" ? (
              <Campo
                etiqueta="Motivo"
                placeholder="Ej. Lo indica el jefe de cirugía"
                value={nota}
                maxLength={300}
                onChange={(e) => setNota(e.target.value)}
                autoFocus
              />
            ) : null}
            <Boton
              ancho="completo"
              cargando={ocupado}
              textoCargando="Guardando…"
              disabled={!motivo || (motivo === "otro" && !nota.trim())}
              onClick={programar}
            >
              Programar sin protocolo
            </Boton>
          </>
        )}
        {error ? (
          <Aviso tono="error" titulo="No se guardó" anunciar="urgente">
            {error}
          </Aviso>
        ) : null}
      </div>
    </Pantalla>
  );
}
