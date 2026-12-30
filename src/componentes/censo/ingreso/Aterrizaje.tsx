"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  AlertaEnLinea,
  Aviso,
  CuadroIcono,
  EstadoResumen,
  PendientesResumen,
  clasesBoton,
} from "@/componentes/ui";
import { ETIQUETA_ESTADO, type ColorSemaforo, type EstadoVisible } from "@/lib/dominio/censo";
import { AnularIngreso } from "./AnularIngreso";
import { olvidarBorrador, reabrirTrasAnular } from "./borrador-ingreso";

const nuevaClave = () => crypto.randomUUID();

/** «Completar protocolo · faltan 6» (o «falta 1»); sin cuenta, «Completar protocolo». */
export function textoCompletar(faltan: number): string {
  return faltan > 0
    ? `Completar protocolo · ${faltan === 1 ? "falta 1" : `faltan ${faltan}`}`
    : "Completar protocolo";
}

export interface ResultadoAterrizaje {
  nombre: string;
  cama: string | null;
  /** Espera cama (0410): «Espera cama · Recuperación». null si tiene cama. */
  espera?: string | null;
  estado: EstadoVisible;
  estadoMotivo: string | null;
  semaforo: ColorSemaforo;
  medico: string | null;
  pendientes: string[];
  alergias: string[];
  anticoagulante: string | null;
  diagnostico: string;
  /** Hasta cuándo se puede anular (null si ya no). */
  anulableHasta: string | null;
  /** Temporal (modo "rol al asignar cama" sin cama). */
  tratanteTemporal: boolean;
  /** Pendientes del protocolo prequirúrgico que le faltan («Completar protocolo · faltan N»). */
  faltanProtocolo: number;
}

/**
 * Pantalla tras confirmar el ingreso. UN botón: «Completar protocolo · faltan N» si le falta, o
 * «Listo»; «Ingresar otro» e «Ir al censo» como texto, y "Deshacer" mientras se puede anular. NO
 * se va sola: espera el toque (decisión de la prueba 1 de Ángel). El protocolo guardado no tiene nada que elegir: va directo
 * al censo con el paciente resaltado.
 */
export function Aterrizaje({
  estanciaId,
  resultado,
  paciente,
  borradorId,
  espacio,
  aviso = null,
}: {
  estanciaId: string | null;
  resultado: string;
  paciente: ResultadoAterrizaje | null;
  /** Borrador del ingreso (para devolverlo al embudo si se anula). */
  borradorId: string | null;
  espacio: string;
  /** Lo que no se pudo con su cirugía de Quirófano (el ingreso sí quedó). */
  aviso?: string | null;
}) {
  const router = useRouter();
  const [anulado, setAnulado] = useState(false);
  const protocolo = resultado === "protocolo";
  const conDeshacer = resultado === "creada" && !!estanciaId && !!paciente?.anulableHasta;
  useEffect(() => {
    if (protocolo && estanciaId) router.replace(`/censo?paciente=${estanciaId}`);
  }, [protocolo, estanciaId, router]);
  /** Al salir hacia el censo u otro ingreso, el borrador oculto (para "Deshacer") ya no hace falta. */
  const soltarBorrador = () => {
    if (borradorId) olvidarBorrador(espacio, borradorId);
  };

  if (anulado) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-1 animate-aparecer flex-col justify-center gap-4 py-10 text-center">
        <h1 className="text-titulo-1 text-texto" data-prueba="resultado-ingreso">
          Ingreso anulado
        </h1>
        <p className="text-cuerpo text-texto-secundario">
          No cuenta en el censo ni en ninguna estadística.
        </p>
        <Link
          href="/censo/ingresar"
          className={clasesBoton({ tamano: "grande", ancho: "completo" })}
        >
          Ingresar de nuevo
        </Link>
      </div>
    );
  }
  if (protocolo && estanciaId) return null;
  const ya = resultado === "ya_internado";
  // Le falta protocolo: lo siguiente es completarlo (lo mismo que diría su ficha). «Completar
  // protocolo» es un recién ingresado de más de 12 h (p. ej. «ya estaba internado»).
  const sinProtocolo =
    paciente?.estado === "recien_ingresado" || paciente?.estado === "en_protocolo";
  const completar = sinProtocolo || (paciente?.faltanProtocolo ?? 0) > 0;
  const color =
    paciente?.estado === "listo_para_programar" ||
    paciente?.estado === "listo_para_alta" ||
    paciente?.estado === "prealta"
      ? "verde"
      : sinProtocolo
        ? paciente?.semaforo === "rojo"
          ? "rojo"
          : "amarillo"
        : "gris";
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 animate-aparecer flex-col justify-center gap-4 py-10">
      <div className="flex flex-col items-center gap-3 text-center">
        <CuadroIcono
          icono={ya ? "info" : "cheque"}
          color={ya ? "naranja" : "verde"}
          tamano="enorme"
        />
        <h1 className="text-titulo-1 text-texto" data-prueba="resultado-ingreso">
          {ya ? "Ya estaba en el censo" : protocolo ? "Protocolo guardado" : "Ingresado al censo"}
        </h1>
        {paciente ? (
          <p className="text-cuerpo text-texto-secundario">
            {paciente.nombre}
            {paciente.cama
              ? ` · cama ${paciente.cama}`
              : ` · ${(paciente.espera ?? "Espera cama").replace(/^E/, "e")}`}
          </p>
        ) : null}
      </div>
      {paciente ? (
        <div>
          {paciente.alergias.length || paciente.anticoagulante ? (
            <div className="flex flex-wrap justify-center gap-x-3 gap-y-1">
              {paciente.alergias.length ? (
                <AlertaEnLinea tipo="alergia">
                  Alergia: {paciente.alergias.join(", ")}
                </AlertaEnLinea>
              ) : null}
              {paciente.anticoagulante ? (
                <AlertaEnLinea tipo="anticoagulante">{paciente.anticoagulante}</AlertaEnLinea>
              ) : null}
            </div>
          ) : null}
          <EstadoResumen
            color={color}
            titulo={`Quedó como: ${ETIQUETA_ESTADO[paciente.estado]}${paciente.estadoMotivo ? ` · ${paciente.estadoMotivo.toLowerCase()}` : ""}`}
            detalle={[
              paciente.diagnostico,
              paciente.medico
                ? `Médico tratante: ${paciente.medico}${paciente.tratanteTemporal ? " (temporal: se asigna al darle cama)" : ""}`
                : "Sin médico tratante: lo asigna el jefe",
            ]
              .filter(Boolean)
              .join(" · ")}
          />
          <PendientesResumen
            pendientes={paciente.pendientes.map((texto) => ({ texto }))}
            yaCreados
          />
        </div>
      ) : null}
      {aviso ? (
        <Aviso tono="atencion" titulo="Ingresado, con un aviso" anunciar="urgente">
          {aviso}
        </Aviso>
      ) : null}
      {conDeshacer && paciente && estanciaId ? (
        <div
          role="status"
          className="esquina-continua flex items-center gap-3 rounded-grupo bg-superficie py-2 pr-2 pl-4 shadow-[0_0_0_0.5px_var(--vidrio-canto)]"
        >
          <p className="min-w-0 flex-1 text-subencabezado">
            <b className="font-semibold">{paciente.nombre}</b> ingresado.
          </p>
          <AnularIngreso
            estanciaId={estanciaId}
            paciente={paciente.nombre}
            anulableHasta={paciente.anulableHasta}
            variante="deshacer"
            alAnular={() => {
              const id = borradorId ? reabrirTrasAnular(espacio, borradorId, nuevaClave) : null;
              if (id) router.replace(`/censo/ingresar?retomar=${id}`);
              else setAnulado(true);
            }}
          />
        </div>
      ) : null}
      {/* Una sola salida (entrevista del 2-dic y mesa, choque C8): «Completar protocolo · faltan
          N» si le falta algo; si no, «Listo». Lo demás como texto. Fijas abajo: con varios
          pendientes quedaban bajo el pliegue a 390 px (D10). */}
      <div className="sticky bottom-0 z-10 -mx-4 mt-2 flex flex-col gap-1 bg-[linear-gradient(to_bottom,transparent,var(--color-fondo)_1rem)] px-4 pt-4 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]">
        {completar && estanciaId ? (
          <Link
            href={`/censo/${estanciaId}/protocolo`}
            onClick={soltarBorrador}
            className={clasesBoton({ tamano: "grande", ancho: "completo" })}
          >
            {textoCompletar(paciente?.faltanProtocolo ?? 0)}
          </Link>
        ) : (
          <Link
            href={estanciaId ? `/censo?paciente=${estanciaId}` : "/censo"}
            onClick={soltarBorrador}
            className={clasesBoton({ tamano: "grande", ancho: "completo" })}
          >
            Listo
          </Link>
        )}
        <div className="flex flex-wrap items-center justify-center gap-x-1">
          <Link
            href="/censo/ingresar"
            onClick={soltarBorrador}
            className="inline-flex min-h-11 items-center px-3 text-subencabezado font-semibold text-acento"
          >
            Ingresar otro paciente
          </Link>
          {completar ? (
            <>
              <span aria-hidden="true" className="text-texto-cuaternario">
                ·
              </span>
              <Link
                href={estanciaId ? `/censo?paciente=${estanciaId}` : "/censo"}
                onClick={soltarBorrador}
                className="inline-flex min-h-11 items-center px-3 text-subencabezado font-semibold text-acento"
              >
                Ir al censo
              </Link>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
