"use client";

/**
 * Las excepciones del protocolo que llevan motivo (0641, 0960). Con Hb para transfundir o glucosa no
 * operable, «Programar de todos modos» (Ángel, 11 dic): lo que lo detiene, el motivo de un toque
 * (obligatorio) y un solo botón; lo registrado lleva el valor. Si además falta protocolo, la misma
 * decisión pone las dos marcas. Con una marca puesta: quién, cuándo, lo que falta y «Deshacer».
 *
 * A quien solo le falta protocolo ya no se le pide aquí: es «Programar sin protocolo quirúrgico»,
 * una advertencia sin motivo (1509, `ProgramarDirecto`).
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
}: {
  estanciaId: string;
  nombre: string;
  /** Lo que falta o detiene (de la base), con su número. */
  faltan: readonly FaltaSinProtocolo[];
  /** Las marcas vigentes; vacío para pedir «Programar de todos modos». */
  marcas: readonly MarcaSinProtocolo[];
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
        nombre: "Programar de todos modos",
        accion: programarConLabsAlteradosAccion,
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

  const puesta = marcas.length > 0;
  return (
    <Pantalla
      titulo={
        !puesta || marcas.some((m) => m.tipo === "labs")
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
          !puesta ? "pedir" : marcas.some((m) => m.tipo === "labs") ? "puesta" : undefined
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
            <Aviso tono="error" titulo="Tiene laboratorios alterados">
              Se programa por excepción. Queda registrado quién, cuándo, el motivo y el valor
              alterado.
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
              Programar de todos modos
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
