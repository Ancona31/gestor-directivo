"use client";

import { useState, useTransition } from "react";
import {
  Aviso,
  Boton,
  Embudo,
  EnlaceTransicion,
  Icono,
  clasesBoton,
  useNavegar,
  type PasoEmbudo,
  type Respuestas,
} from "@/componentes/ui";
import {
  GRADOS,
  limpiarNombre,
  matriculaValida,
  nombreValido,
  TURNOS_LABORALES,
  type Grado,
  type TurnoLaboral,
} from "@/lib/dominio/plantilla";
import { altaPersonal, cambiarActivo, crearEnlacePersona } from "../../acciones";
import { EnlaceNuevo } from "../../_componentes/EnlaceNuevo";

const esBase = (r: Respuestas) => r.tipo === "medico_base";

const pasos: PasoEmbudo[] = [
  {
    id: "tipo",
    tipo: "unica",
    pregunta: "¿A quién das de alta?",
    ayuda: "Toca una opción y pasa sola a la siguiente pregunta.",
    opciones: [
      {
        valor: "medico_base",
        etiqueta: "Médico de base",
        descripcion: "Opera, da consulta y recibe pacientes por rol",
      },
      {
        valor: "residente",
        etiqueta: "Residente",
        descripcion: "Aparece en la lista de nombres del censo",
      },
    ],
  },
  {
    id: "nombre",
    tipo: "texto",
    pregunta: "¿Cómo se llama?",
    ayuda: "Nombre completo, como va en la programación. Solo datos de prueba.",
    marcador: "Dr. Nombre Apellido",
    autocompletar: "off",
  },
  {
    id: "matricula",
    tipo: "texto",
    pregunta: "¿Cuál es su matrícula?",
    ayuda: "Solo números (de 5 a 12).",
    marcador: "99000000",
    mostrarSi: esBase,
  },
  {
    id: "grado",
    tipo: "unica",
    pregunta: "¿Qué grado cursa?",
    columnas: 2,
    opciones: GRADOS.map((g) => ({ valor: g, etiqueta: g })),
    mostrarSi: (r) => r.tipo === "residente",
  },
  {
    id: "turno",
    tipo: "unica",
    pregunta: "¿En qué turno trabaja?",
    obligatorio: false,
    opciones: Object.entries(TURNOS_LABORALES).map(([valor, etiqueta]) => ({ valor, etiqueta })),
  },
  {
    id: "acceso_hasta",
    tipo: "fecha",
    pregunta: "¿Hasta cuándo rota?",
    ayuda:
      "Solo si es residente rotante: su último día. Al terminar ese día su acceso se apaga solo y te avisamos 7 días antes. En blanco si es del servicio.",
    obligatorio: false,
    minimo: () => new Date().toISOString().slice(0, 10),
    mostrarSi: (r) => r.tipo === "residente",
  },
  {
    id: "rol",
    tipo: "unica",
    pregunta: "¿Recibe pacientes por rol?",
    ayuda:
      "Los ingresos se reparten en orden entre los médicos del rol. Entra al final; el orden se cambia en Rol.",
    opciones: [
      { valor: "si", etiqueta: "Sí, al final del rol" },
      { valor: "no", etiqueta: "No por ahora" },
    ],
    mostrarSi: esBase,
  },
];

/** Alta de personal en un embudo corto: una pregunta por pantalla, resumen y guardar. */
export function AltaPersonal() {
  const navegar = useNavegar();
  const [listo, setListo] = useState<{ id: string; nombre: string } | null>(null);
  const [deshecho, setDeshecho] = useState(false);
  const [errorDeshacer, setErrorDeshacer] = useState<string | null>(null);
  const [deshaciendo, iniciar] = useTransition();
  const [enlace, setEnlace] = useState<string | null>(null);
  const [creandoEnlace, iniciarEnlace] = useTransition();

  if (listo) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-md animate-aparecer flex-col items-center justify-center gap-4 text-center">
        <span
          className={
            deshecho
              ? "flex size-20 items-center justify-center rounded-full bg-gris text-white"
              : "flex size-20 items-center justify-center rounded-full bg-verde text-sobre-verde"
          }
        >
          <Icono nombre={deshecho ? "flecha-izquierda" : "cheque"} tamano={44} grosor={3} />
        </span>
        <h1 className="text-titulo-1 text-texto">{deshecho ? "Alta deshecha" : "Alta guardada"}</h1>
        <p className="text-cuerpo text-texto-secundario">
          {deshecho
            ? `${listo.nombre} quedó inactivo y ya no aparece en la lista de nombres.`
            : `${listo.nombre} ya aparece en la lista de nombres del servicio.`}
        </p>
        {errorDeshacer ? (
          <Aviso tono="error" anunciar="urgente">
            {errorDeshacer}
          </Aviso>
        ) : null}
        <div className="mt-4 flex w-full flex-col gap-2.5">
          {!deshecho ? (
            <Boton
              tamano="grande"
              ancho="completo"
              icono="escudo"
              cargando={creandoEnlace}
              textoCargando="Creando enlace…"
              onClick={() =>
                iniciarEnlace(async () => {
                  setErrorDeshacer(null);
                  const r = await crearEnlacePersona(listo.id);
                  if (r.ok) setEnlace(r.valor.enlace);
                  else setErrorDeshacer(r.error);
                })
              }
            >
              Crear su enlace
            </Boton>
          ) : null}
          <EnlaceTransicion
            href="/jefatura/plantilla"
            transicion="despedir"
            className={clasesBoton({ variante: "gris", tamano: "grande", ancho: "completo" })}
          >
            Ver plantilla
          </EnlaceTransicion>
          <button
            type="button"
            onClick={() => {
              setListo(null);
              setDeshecho(false);
            }}
            className={clasesBoton({ variante: "plano", ancho: "completo" })}
          >
            Dar de alta a otra persona
          </button>
          {!deshecho ? (
            <button
              type="button"
              disabled={deshaciendo}
              onClick={() =>
                iniciar(async () => {
                  setErrorDeshacer(null);
                  const r = await cambiarActivo(listo.id, 1, false);
                  if (r.ok) setDeshecho(true);
                  else setErrorDeshacer(r.error);
                })
              }
              className={clasesBoton({ variante: "plano", ancho: "completo" })}
            >
              {deshaciendo ? "Deshaciendo…" : "Deshacer alta"}
            </button>
          ) : null}
        </div>
        <EnlaceNuevo enlace={enlace} nombre={listo.nombre} alCerrar={() => setEnlace(null)} />
      </div>
    );
  }

  return (
    <Embudo
      id="jefatura-alta-personal"
      titulo="Alta de personal"
      pasos={pasos}
      pantallaCompleta
      textoTerminar="Dar de alta"
      alCancelar={() => navegar("/jefatura/plantilla", "despedir")}
      alTerminar={async (r) => {
        const nombre = limpiarNombre(String(r.nombre ?? ""));
        if (!nombreValido(nombre)) throw new Error("Escribe el nombre completo (toca Cambiar).");
        if (r.tipo === "medico_base" && !matriculaValida(String(r.matricula ?? "")))
          throw new Error("La matrícula lleva de 5 a 12 dígitos (toca Cambiar).");
        const resultado = await altaPersonal({
          tipo: r.tipo === "residente" ? "residente" : "medico_base",
          nombre,
          matricula: typeof r.matricula === "string" ? r.matricula : undefined,
          grado: typeof r.grado === "string" ? (r.grado as Grado) : undefined,
          turno: typeof r.turno === "string" && r.turno ? (r.turno as TurnoLaboral) : undefined,
          entraAlRol: r.rol === "si",
          accesoHasta:
            r.tipo === "residente" && typeof r.acceso_hasta === "string" && r.acceso_hasta
              ? r.acceso_hasta
              : undefined,
        });
        if (!resultado.ok) throw new Error(resultado.error);
        setListo({ id: resultado.valor.id, nombre });
      }}
    />
  );
}
