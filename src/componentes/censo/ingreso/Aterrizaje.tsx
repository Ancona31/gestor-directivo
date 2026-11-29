"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  AlertaEnLinea,
  CuadroIcono,
  EstadoResumen,
  PendientesResumen,
  clasesBoton,
} from "@/componentes/ui";
import { ETIQUETA_ESTADO, type ColorSemaforo, type EstadoEstancia } from "@/lib/dominio/censo";
import { AnularIngreso } from "./AnularIngreso";
import { olvidarBorrador, reabrirTrasAnular } from "./borrador-ingreso";

const nuevaClave = () => crypto.randomUUID();

export interface ResultadoAterrizaje {
  nombre: string;
  cama: string | null;
  estado: EstadoEstancia;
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
}

/** Cuánto se queda el aviso con "Deshacer" antes de ir al censo. */
const AVISO_MS = 6000;

/**
 * Página mínima tras confirmar. Si la lista del censo ya existe (la construye otro equipo en
 * /censo), se va ahí con ?paciente=<estancia>; si no, muestra el resultado con sus salidas.
 */
export function Aterrizaje({
  estanciaId,
  resultado,
  paciente,
  borradorId,
  espacio,
}: {
  estanciaId: string | null;
  resultado: string;
  paciente: ResultadoAterrizaje | null;
  /** Borrador del ingreso (para devolverlo al embudo si se anula). */
  borradorId: string | null;
  espacio: string;
}) {
  const router = useRouter();
  const [mostrar, setMostrar] = useState(false);
  const [anulado, setAnulado] = useState(false);
  const [pausa, setPausa] = useState(false);
  // Recién ingresado y aún anulable: primero el aviso con "Deshacer" (sin diálogos), luego al censo.
  const conDeshacer = resultado === "creada" && !!estanciaId && !!paciente?.anulableHasta;
  useEffect(() => {
    if (anulado || pausa) return;
    let vigente = true;
    const ir = () =>
      void fetch("/censo", { method: "HEAD", cache: "no-store", redirect: "manual" })
        .then((r) => {
          if (!vigente) return;
          if (r.ok && estanciaId) {
            if (borradorId) olvidarBorrador(espacio, borradorId);
            router.replace(`/censo?paciente=${estanciaId}`);
          } else setMostrar(true);
        })
        .catch(() => vigente && setMostrar(true));
    const t = window.setTimeout(ir, conDeshacer ? AVISO_MS : 0);
    if (conDeshacer) window.setTimeout(() => vigente && setMostrar(true), 0);
    return () => {
      vigente = false;
      window.clearTimeout(t);
    };
  }, [estanciaId, router, conDeshacer, anulado, pausa, borradorId, espacio]);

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
  if (!mostrar) return null;
  const protocolo = resultado === "protocolo";
  const ya = resultado === "ya_internado";
  const color =
    paciente?.estado === "listo_para_programar" ||
    paciente?.estado === "listo_para_alta" ||
    paciente?.estado === "prealta"
      ? "verde"
      : paciente?.estado === "recien_ingresado"
        ? paciente.semaforo === "rojo"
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
            {paciente.cama ? ` · cama ${paciente.cama}` : " · en espera de cama"}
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
          <PendientesResumen pendientes={paciente.pendientes.map((texto) => ({ texto }))} />
        </div>
      ) : null}
      {conDeshacer && paciente && estanciaId ? (
        <div
          role="status"
          className="esquina-continua flex items-center gap-3 rounded-grupo bg-superficie py-2 pr-2 pl-4 shadow-[0_0_0_0.5px_var(--vidrio-canto)]"
          onPointerDown={() => setPausa(true)}
        >
          <p className="min-w-0 flex-1 text-subencabezado">
            <b className="font-semibold">{paciente.nombre}</b> ingresado.{" "}
            <span className="text-texto-secundario">
              {pausa ? "" : "En unos segundos vas al censo."}
            </span>
          </p>
          <AnularIngreso
            estanciaId={estanciaId}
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
      <div className="mt-2 flex flex-col gap-2.5">
        {paciente?.estado === "recien_ingresado" && estanciaId ? (
          <Link
            href={`/censo/${estanciaId}/protocolo`}
            className={clasesBoton({ tamano: "grande", ancho: "completo" })}
          >
            Completar protocolo
          </Link>
        ) : null}
        <Link
          href="/censo/ingresar"
          className={clasesBoton({
            variante: paciente?.estado === "recien_ingresado" ? "gris" : "primario",
            tamano: "grande",
            ancho: "completo",
          })}
        >
          Ingresar otro paciente
        </Link>
        <Link href="/censo" className={clasesBoton({ variante: "plano", ancho: "completo" })}>
          Ir al censo
        </Link>
      </div>
    </div>
  );
}
