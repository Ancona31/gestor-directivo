"use client";

import { useMemo, useState, useTransition } from "react";
import { Avatar, Aviso, Boton, FilaLista, Insignia, Lista, Modal } from "@/componentes/ui";
import {
  claveDeNombre,
  diaCorto,
  etiquetaColegiada,
  MAXIMO_ALTA_EN_BLOQUE,
  NOMBRE_GRUPO_COLEGIADA,
  renglonesDeNombres,
  type GrupoColegiada,
} from "@/lib/acceso/colegiada";
import { iniciales } from "@/lib/dominio/plantilla";
import { agregarALaColegiada, type PersonaDeLaHoja } from "@/lib/servidor/colegiada";
import {
  GrupoAjustes,
  RenglonArea,
  RenglonCampo,
  RenglonSegmentos,
} from "../_piso/AjustesDelPendiente";
import type { PersonaColegiada } from "./Moderacion";

const GRUPOS = [
  { valor: "colegiada_medico", titulo: "Médico" },
  { valor: "colegiada_asistente", titulo: "Asistente" },
] as const;

/** Lo que vale un código de la hoja (0805): 7 días. */
const DIAS_CODIGO = 7;

/**
 * «Agregar personas» de la colegiada (maqueta J, en su versión para la colegiada): pegar la lista
 * (un nombre por renglón), el grupo y el servicio de origen → vista previa (marca a quien ya está
 * en la colegiada) → «Agregar e imprimir hoja de códigos». Lo demás se cambia después en «⋯».
 */
export function AgregarPersonas({
  abierto,
  alCerrar,
  existentes,
  alAgregar,
}: {
  abierto: boolean;
  alCerrar: () => void;
  existentes: PersonaColegiada[];
  alAgregar: (hoja: PersonaDeLaHoja[]) => void;
}) {
  const [paso, setPaso] = useState<"escribir" | "previa">("escribir");
  const [texto, setTexto] = useState("");
  const [grupo, setGrupo] = useState<GrupoColegiada>("colegiada_medico");
  const [origen, setOrigen] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const [vence] = useState(() => new Date(Date.now() + DIAS_CODIGO * 86_400_000).toISOString());

  const yaEstan = useMemo(
    () =>
      new Set(existentes.filter((p) => p.estado !== "baja").map((p) => claveDeNombre(p.nombre))),
    [existentes],
  );
  const renglones = renglonesDeNombres(texto);
  const nuevas = renglones.filter((n) => !yaEstan.has(claveDeNombre(n)));
  const demasiadas = nuevas.length > MAXIMO_ALTA_EN_BLOQUE;

  function cerrar() {
    setPaso("escribir");
    setError(null);
    alCerrar();
  }

  function agregar() {
    setError(null);
    iniciar(async () => {
      const r = await agregarALaColegiada(nuevas, grupo, origen || null);
      if (!r.ok) return setError(r.error);
      setTexto("");
      setOrigen("");
      setPaso("escribir");
      alAgregar(r.personas);
    });
  }

  const detalleNuevo = `${NOMBRE_GRUPO_COLEGIADA[grupo]} · ${etiquetaColegiada(origen)}`;

  return (
    <Modal
      abierto={abierto}
      alCerrar={cerrar}
      titulo={paso === "escribir" ? "Agregar personas" : "Vista previa"}
      tamano="mediano"
      cerrarConVelo={false}
      acciones={
        paso === "escribir" ? (
          <>
            <Boton
              tamano="grande"
              disabled={renglones.length === 0}
              onClick={() => {
                setError(null);
                setPaso("previa");
              }}
            >
              Vista previa ({nuevas.length})
            </Boton>
            <Boton variante="plano" tamano="grande" onClick={cerrar}>
              Cancelar
            </Boton>
          </>
        ) : (
          <>
            {nuevas.length && !demasiadas ? (
              <Boton tamano="grande" icono="imprimir" cargando={ocupado} onClick={agregar}>
                Agregar e imprimir hoja de códigos
              </Boton>
            ) : null}
            <Boton variante="plano" tamano="grande" onClick={() => setPaso("escribir")}>
              Atrás
            </Boton>
          </>
        )
      }
    >
      {paso === "escribir" ? (
        <div className="flex flex-col gap-3 pb-2">
          <GrupoAjustes>
            <RenglonArea
              etiqueta="Nombres, uno por renglón"
              rows={6}
              spellCheck={false}
              value={texto}
              onChange={(e) => setTexto(e.currentTarget.value)}
              ayuda="Puedes copiarlos de Excel, de un correo o de WhatsApp."
            />
          </GrupoAjustes>
          <GrupoAjustes>
            <RenglonSegmentos
              etiqueta="Grupo"
              opciones={GRUPOS}
              elegida={grupo}
              alElegir={(v) => v && setGrupo(v as GrupoColegiada)}
            />
            <RenglonCampo
              etiqueta="Servicio de origen (opcional)"
              placeholder="Anestesiología, Urología, enfermería…"
              value={origen}
              autoComplete="off"
              onChange={(e) => setOrigen(e.currentTarget.value)}
            />
          </GrupoAjustes>
          <p className="px-1 text-pie text-texto-secundario">
            Es el mismo para toda la lista. Si alguien viene de otro servicio, cámbialo después en
            «⋯ › Cambiar datos».
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3 pb-2">
          <Lista aria-label="Vista previa">
            {renglones.map((n) => {
              const ya = yaEstan.has(claveDeNombre(n));
              return (
                <FilaLista
                  key={n}
                  inicio={<Avatar texto={iniciales(n) || "?"} semilla={n} />}
                  titulo={n}
                  detalle={ya ? "Ya está en la colegiada; no se agrega" : detalleNuevo}
                  accesorio={
                    <Insignia tono={ya ? "naranja" : "verde"} intensidad="suave">
                      {ya ? "Ya está" : "Nuevo"}
                    </Insignia>
                  }
                />
              );
            })}
          </Lista>
          <p className="px-1 text-pie text-texto-secundario">
            {demasiadas
              ? `Son más de ${MAXIMO_ALTA_EN_BLOQUE}. Agrégalos en partes.`
              : nuevas.length
                ? `Se agregarán ${nuevas.length} ${nuevas.length === 1 ? "persona" : "personas"}. Cada una recibe un código de un solo uso, válido hasta el ${diaCorto(vence)}.`
                : "No hay nadie nuevo que agregar."}
          </p>
          {error ? (
            <Aviso tono="error" anunciar="urgente">
              {error}
            </Aviso>
          ) : null}
        </div>
      )}
    </Modal>
  );
}
