"use client";

import { useState } from "react";
import { Boton, Hoja } from "@/componentes/ui";
import { paredEnZona } from "@/lib/dominio/fechas";
import { fechaLarga } from "@/lib/dominio/quirofano/dia";
import type { LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { fallaDeAccion } from "@/lib/navegacion/acciones";
import { iniciarJuntaAccion } from "@/lib/servidor/quirofano/colegiada";
import { AlertaIniciarJunta } from "../../EncabezadoCiclo";
import { PasoCierre } from "../junta/PasoCierre";
import { rangoSemana } from "../util";
import { EnPantallaGrande } from "./piezas";

const PARA_LOS_DEMAS: Partial<Record<LecturaMesa["fase"], string>> = {
  carga: "Aparta tus lugares antes de que empiece. En la junta los mueve el moderador.",
  en_sesion: "La junta está abierta: solo los moderadores programan o mueven.",
  congelada: "La junta terminó su hora: falta que el moderador la cierre.",
  cerrada: "La junta ya se cerró: lo que cambies queda por autorizar.",
  por_abrir: "La carga de esta semana aún no abre.",
  pausada: "La colegiada está en pausa.",
  sin_ciclo: "Esta semana no se reparte en la colegiada.",
};

/**
 * La junta en una hoja: cuándo es y qué días reparte. El moderador la inicia (con confirmación), ve
 * el acta y la cierra con el mismo «Cierre y acta» de pantalla grande; lo demás del orden del día se
 * lleva en pantalla grande y aquí se dice.
 */
export function HojaJunta({
  abierta,
  lectura,
  zona,
  alCerrar,
  alIniciada,
}: {
  abierta: boolean;
  lectura: LecturaMesa;
  zona: string | null;
  alCerrar: () => void;
  alIniciada: () => void;
}) {
  const [confirmar, setConfirmar] = useState(false);
  // El acta se lee la primera vez que se abre (y desde ahí, con cada refresco).
  const [vista, setVista] = useState(false);
  if (abierta && !vista) setVista(true);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const c = lectura.ciclo;
  const moderador = lectura.rol === "moderador";
  const cuando = c ? paredEnZona(new Date(c.juntaEn), zona) : null;
  const dia = cuando ? fechaLarga(cuando.slice(0, 10)) : "";
  const titulo =
    lectura.fase === "cerrada"
      ? "Junta cerrada"
      : lectura.fase === "en_sesion"
        ? "Junta en curso"
        : lectura.fase === "congelada"
          ? "Junta por cerrar"
          : c
            ? "Junta de la colegiada"
            : "Sin junta esta semana";

  async function iniciar() {
    if (!c) return;
    setConfirmar(false);
    setOcupado(true);
    setError(null);
    const r = await iniciarJuntaAccion(c.id, c.version).catch(fallaDeAccion);
    setOcupado(false);
    if (!r) return;
    if (!r.ok) return setError(r.error ?? "No se pudo. Vuelve a intentarlo.");
    alIniciada();
  }

  return (
    <>
      <Hoja
        abierto={abierta}
        alCerrar={() => {
          setError(null);
          alCerrar();
        }}
        titulo={titulo}
        descripcion={
          c
            ? `${dia.charAt(0).toUpperCase()}${dia.slice(1)}, ${cuando!.slice(11, 16)} · reparte ${rangoSemana(c.desde, c.hasta)}`
            : undefined
        }
        estiloTitulo="grande"
        detentes={moderador && c ? ["completa"] : ["media"]}
        tamano="mediano"
        acciones={
          moderador && c && lectura.fase === "carga" ? (
            <Boton
              ancho="completo"
              cargando={ocupado}
              onClick={() => setConfirmar(true)}
              data-iniciar-junta=""
            >
              Iniciar la junta
            </Boton>
          ) : undefined
        }
      >
        <div className="mt-hoja" data-hoja-junta={lectura.fase}>
          {error ? (
            <p className="mt-aviso" data-tono="error" role="alert">
              {error}
            </p>
          ) : null}
          {moderador && c ? (
            <>
              {vista ? <PasoCierre lectura={lectura} /> : null}
              <EnPantallaGrande>
                Presentes, junta pasada, proponer espacios y equilibrio: en pantalla grande.
              </EnPantallaGrande>
            </>
          ) : (
            <p>{PARA_LOS_DEMAS[lectura.fase]}</p>
          )}
        </div>
      </Hoja>
      <AlertaIniciarJunta
        abierto={confirmar}
        alCerrar={() => setConfirmar(false)}
        alIniciar={() => void iniciar()}
      />
    </>
  );
}
