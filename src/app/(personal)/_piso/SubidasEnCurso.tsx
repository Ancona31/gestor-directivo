"use client";

/**
 * Las fotos y documentos que siguen subiendo con su hoja ya cerrada (cola-de-subidas.ts), en toda la
 * app: «Subiendo… sin guardar aún», «Guardado» o «No se guardó · Reintentar», siempre con el nombre
 * de SU paciente. Lo que está subiendo no estorba (los toques pasan a la pantalla); lo que falló se
 * queda hasta que se reintente o se descarte. Va dentro de la hoja que esté abierta.
 *
 * Si la sesión se bloquea o cambia la persona, lo que no terminó se suelta: la foto no se le enseña a
 * quien sigue. Solo se dice, sin nombre, que una no terminó de guardarse.
 *
 * En la misma pila van «Guardando», «Actualizando» y los pendientes que no se guardaron
 * (AvisosDeGuardado.tsx).
 */
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Aviso, Boton, Icono } from "@/componentes/ui";
import { useLugarArriba } from "@/componentes/ui/useLugarArriba";
import { rutaDeAcceso } from "@/lib/acceso/rutas-acceso";
import { AntesDeSalir } from "./AntesDeSalir";
import { AvisoDeSubida } from "./AvisoDeSubida";
import { PILDORA, useAvisosDeGuardado } from "./AvisosDeGuardado";
import type { Subida } from "./cola-de-subidas";
import { alCerrarseLaSesion } from "@/lib/navegacion/sesion-cerrada";
import { empezarDeNuevo, olvidarMarca, soltarPorSesion, subidas, useSubidas } from "./subidas";

/** Cuánto se queda «Guardado». */
const GUARDADO_MS = 4_000;
/** Donde se entra, se desbloquea o se elige quién captura. */
const cambiaLaPersona = (ruta: string) => rutaDeAcceso(ruta) || ruta === "/elige-nombre";

export function SubidasEnCurso() {
  return (
    <>
      <Subidas />
      <AntesDeSalir />
    </>
  );
}

function Subidas() {
  const entrando = cambiaLaPersona(usePathname());
  const sinHoja = useSubidas().filter((s) => !s.enHoja);
  const [sinTerminar, setSinTerminar] = useState(false);

  // Se dice a quien ya entró: mientras se entra, la marca espera a su persona (pestana.ts).
  useEffect(() => {
    if (entrando) soltarPorSesion();
    else if (empezarDeNuevo()) queueMicrotask(() => setSinTerminar(true));
  }, [entrando]);

  // Bloqueada o con otra persona: en el acto, sin esperar a que cargue la pantalla de desbloqueo.
  useEffect(
    () =>
      alCerrarseLaSesion(() => {
        if (soltarPorSesion()) setSinTerminar(true);
      }),
    [],
  );

  const guardado = useAvisosDeGuardado(entrando);
  const lugar = useLugarArriba(
    !entrando && (sinTerminar || sinHoja.length > 0 || guardado !== null),
  );
  if (!lugar) return null;
  const subiendo = sinHoja.filter((s) => s.estado === "subiendo");
  const fallaron = sinHoja.filter((s) => s.estado === "no-guardado" || s.estado === "no-sabemos");
  return createPortal(
    <div
      data-subidas=""
      className="pointer-events-none fixed inset-x-0 top-[calc(var(--zona-superior)+0.5rem)] z-[55] flex flex-col items-center gap-2 px-4"
    >
      {guardado}
      {subiendo.length > 0 ? <Subiendo subidas={subiendo} /> : null}
      {sinHoja
        .filter((s) => s.estado === "guardado")
        .map((s) => (
          <Guardado key={s.id} s={s} />
        ))}
      {fallaron.map((s) => (
        <div
          key={s.id}
          data-subida={s.estado}
          className="pointer-events-auto w-full max-w-sm rounded-grupo shadow-lg"
        >
          <AvisoDeSubida
            subida={s}
            de={deQuien(s)}
            alReintentar={() => void subidas.reintentar(s.id)}
            otra={
              <Boton variante="plano" tamano="compacto" onClick={() => subidas.quitar(s.id)}>
                {s.estado === "no-sabemos" ? "Cerrar" : "Descartar"}
              </Boton>
            }
          />
        </div>
      ))}
      {sinTerminar ? (
        <div
          data-subida="sin-terminar"
          className="pointer-events-auto w-full max-w-sm rounded-grupo shadow-lg"
        >
          <Aviso
            tono="atencion"
            anunciar="urgente"
            titulo="Una foto no terminó de guardarse"
            accion={
              <Boton
                variante="tintado"
                tamano="compacto"
                onClick={() => {
                  olvidarMarca();
                  setSinTerminar(false);
                }}
              >
                Entendido
              </Boton>
            }
          >
            La página se cerró o cambió la sesión mientras se subía. Revisa los estudios del
            paciente antes de tomarla otra vez.
          </Aviso>
        </div>
      ) : null}
    </div>,
    lugar,
  );
}

const deQuien = (s: Subida) => [s.que, s.paciente].filter(Boolean).join(" · ");

function Subiendo({ subidas: s }: { subidas: readonly Subida[] }) {
  const progreso = s.reduce((n, x) => n + x.progreso, 0) / s.length;
  return (
    <p role="status" data-subida="subiendo" className={PILDORA}>
      <span className="shrink-0 font-semibold">Subiendo… sin guardar aún</span>
      <span className="truncate text-texto-secundario">
        {s.length === 1 ? s[0].paciente || s[0].que : `${s.length} archivos`}
      </span>
      <span aria-hidden="true" className="shrink-0 tabular-nums">
        {Math.round(progreso * 100)} %
      </span>
    </p>
  );
}

function Guardado({ s }: { s: Subida }) {
  useEffect(() => {
    const t = setTimeout(() => subidas.quitar(s.id), GUARDADO_MS);
    return () => clearTimeout(t);
  }, [s.id]);
  return (
    <p role="status" data-subida="guardado" className={PILDORA}>
      <Icono nombre="cheque" tamano={14} grosor={2.6} className="shrink-0 text-verde-texto" />
      <span className="shrink-0 font-semibold">Guardado</span>
      <span className="truncate text-texto-secundario">{deQuien(s)}</span>
    </p>
  );
}
