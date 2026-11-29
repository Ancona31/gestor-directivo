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
}

/**
 * Página mínima tras confirmar. Si la lista del censo ya existe (la construye otro equipo en
 * /censo), se va ahí con ?ingresado=<estancia>; si no, muestra el resultado con sus salidas.
 */
export function Aterrizaje({
  estanciaId,
  resultado,
  paciente,
}: {
  estanciaId: string | null;
  resultado: string;
  paciente: ResultadoAterrizaje | null;
}) {
  const router = useRouter();
  const [mostrar, setMostrar] = useState(false);
  useEffect(() => {
    let vigente = true;
    void fetch("/censo", { method: "HEAD", cache: "no-store", redirect: "manual" })
      .then((r) => {
        if (!vigente) return;
        if (r.ok && estanciaId) router.replace(`/censo?ingresado=${estanciaId}`);
        else setMostrar(true);
      })
      .catch(() => vigente && setMostrar(true));
    return () => {
      vigente = false;
    };
  }, [estanciaId, router]);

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
                ? `Médico tratante: ${paciente.medico}`
                : "Sin médico tratante: lo asigna el jefe",
            ]
              .filter(Boolean)
              .join(" · ")}
          />
          <PendientesResumen pendientes={paciente.pendientes.map((texto) => ({ texto }))} />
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
