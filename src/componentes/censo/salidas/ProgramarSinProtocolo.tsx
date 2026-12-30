"use client";

/**
 * Camino 2: «Programar sin protocolo / de urgencia» (0641), la única salida de lo que detiene el
 * camino normal. Ángel: «evidentemente con un aviso de que al paciente le hacen falta cosas…
 * el motivo sí obligatorio». Primero, TODO lo que falta (de la base); luego el motivo de un toque
 * (Urgencia · Indicación de la dirección o del servicio · No hay especialista en la unidad · Otro
 * con texto) y un solo botón. Con la marca puesta: quién, cuándo, lo que falta y «Deshacer».
 *
 * «Programar de todos modos» (0960; Ángel, 11 dic): con Hb para transfundir o glucosa no operable,
 * la misma pantalla con su título; lo registrado lleva el valor. Si además falta protocolo, la
 * misma decisión pone las dos marcas.
 */
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Aviso, Boton, Campo, EstadoResumen, FilaLista, Lista, Pantalla } from "@/componentes/ui";
import {
  ETIQUETA_MOTIVO_SIN_PROTOCOLO,
  MOTIVOS_SIN_PROTOCOLO,
  type MotivoSinProtocolo,
  faltaEnRenglon,
} from "@/lib/dominio/censo";
import {
  deshacerLabsAlteradosAccion,
  deshacerSinProtocoloAccion,
  programarConLabsAlteradosAccion,
  programarSinProtocoloAccion,
} from "@/app/(personal)/censo/[estancia]/acciones-salidas";
import { decirDeQuien, guardarAccion } from "@/lib/navegacion/acciones";

export interface FaltaSinProtocolo {
  texto: string;
  rojo: boolean;
}

/** Una marca vigente: «Sin protocolo completo» (0641) o «Programar con labs alterados» (0960). */
export interface MarcaSinProtocolo {
  tipo: "protocolo" | "labs";
  id: string;
  leyenda: string;
  puedeDeshacer: boolean;
  esUrgenciaAceptada: boolean;
}

export function ProgramarSinProtocolo({
  estanciaId,
  nombre,
  faltan,
  marcas,
  graves = false,
}: {
  estanciaId: string;
  nombre: string;
  /** Lo que falta o detiene (de la base), con su número. */
  faltan: readonly FaltaSinProtocolo[];
  /** Las marcas vigentes; vacío para pedirla. */
  marcas: readonly MarcaSinProtocolo[];
  /** Lo detiene un valor grave (Hb para transfundir, glucosa no operable): «de todos modos». */
  graves?: boolean;
}) {
  const router = useRouter();
  const [motivo, setMotivo] = useState<MotivoSinProtocolo | null>(null);
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const ficha = `/censo?paciente=${estanciaId}`;
  useEffect(
    () => decirDeQuien(() => [{ ids: [estanciaId, ...marcas.map((m) => m.id)], nombre }]),
    [estanciaId, marcas, nombre],
  );

  function programar() {
    if (!motivo) return;
    guardarAccion(
      iniciar,
      {
        nombre: "Programar sin su protocolo",
        accion: graves ? programarConLabsAlteradosAccion : programarSinProtocoloAccion,
        args: (clave) => [estanciaId, { motivo, nota, clave }],
        repetible: true,
      },
      (r) => {
        if (!r.ok) setError(r.error);
        else router.push(ficha);
      },
    );
  }
  function deshacer(m: MarcaSinProtocolo) {
    guardarAccion(
      iniciar,
      {
        nombre: "Quitar la excepción del protocolo",
        accion: m.tipo === "labs" ? deshacerLabsAlteradosAccion : deshacerSinProtocoloAccion,
        args: () => [estanciaId, m.id],
        repetible: true,
      },
      (r) => {
        if (!r.ok) setError(r.error);
        else router.push(ficha);
      },
    );
  }

  const listaFaltan = (
    <Lista titulo="Le falta" aria-label="Lo que le falta">
      {faltan.map((f, i) => (
        <FilaLista
          key={`${f.texto}-${i}`}
          icono={f.rojo ? "error" : "atencion"}
          colorIcono={f.rojo ? "rojo" : "naranja"}
          titulo={faltaEnRenglon(f.texto)}
        />
      ))}
    </Lista>
  );

  const accion = graves ? "Programar de todos modos" : "Programar sin protocolo";
  const puesta = marcas.length > 0;
  return (
    <Pantalla
      titulo={
        !puesta
          ? accion
          : marcas.some((m) => m.tipo === "labs")
            ? "Programar de todos modos"
            : "Sin protocolo completo"
      }
      subtitulo={nombre}
      izquierda={
        <Boton variante="vidrio" tamano="compacto" onClick={() => router.push(ficha)}>
          Cerrar
        </Boton>
      }
    >
      <div
        className="flex flex-col gap-5 pb-8"
        data-sin-protocolo={puesta ? "puesta" : "pedir"}
        data-labs-alterados={
          graves ? "pedir" : marcas.some((m) => m.tipo === "labs") ? "puesta" : undefined
        }
      >
        {puesta ? (
          <>
            {marcas.map((m) => (
              <EstadoResumen
                key={m.id}
                color={m.tipo === "labs" ? "rojo" : "amarillo"}
                titulo="Listo para programar"
                detalle={m.leyenda}
              />
            ))}
            {faltan.length ? listaFaltan : null}
            <p className="px-1 text-pie text-texto-secundario">
              {marcas.some((m) => m.tipo === "labs")
                ? "Al llegar un valor corregido, la marca se quita sola."
                : "Los pendientes del protocolo siguen abiertos. Al completarse, la marca se quita sola."}
            </p>
            {marcas.map((m) =>
              m.puedeDeshacer ? (
                <Boton
                  key={m.id}
                  variante="tintado"
                  ancho="completo"
                  cargando={ocupado}
                  onClick={() => deshacer(m)}
                >
                  {m.tipo === "labs"
                    ? "Deshacer «Programar de todos modos»"
                    : "Deshacer «Sin protocolo completo»"}
                </Boton>
              ) : m.esUrgenciaAceptada ? (
                <p key={m.id} className="px-1 text-pie text-texto-secundario">
                  Viene de «Se opera aceptando el riesgo»: se deshace donde se decidió.
                </p>
              ) : null,
            )}
          </>
        ) : (
          <>
            {graves ? (
              <Aviso tono="error" titulo="Tiene laboratorios alterados">
                Se programa por excepción. Queda registrado quién, cuándo, el motivo y el valor
                alterado.
              </Aviso>
            ) : (
              <Aviso tono="atencion" titulo="Al paciente le hacen falta cosas">
                Se programa por excepción. Queda registrado quién, cuándo, el motivo y lo que
                faltaba.
              </Aviso>
            )}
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
              {accion}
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
