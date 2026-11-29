"use client";

import { useState } from "react";
import {
  EnlaceTransicion,
  Embudo,
  Icono,
  clasesBoton,
  useNavegar,
  type PasoEmbudo,
  type Respuestas,
} from "@/componentes/ui";

const pasos: PasoEmbudo[] = [
  {
    id: "cama",
    tipo: "unica",
    pregunta: "¿En qué cama queda?",
    ayuda: "Camas libres del servicio de prueba. Toca una y pasa sola a la siguiente pregunta.",
    opciones: [
      { valor: "00-12", etiqueta: "Cama 00-12", descripcion: "Piso de ejemplo" },
      { valor: "00-14", etiqueta: "Cama 00-14", descripcion: "Piso de ejemplo" },
      { valor: "00-21", etiqueta: "Cama 00-21", descripcion: "Aislado de ejemplo" },
      { valor: "U-03", etiqueta: "Urgencias 03", descripcion: "Mientras se libera cama" },
    ],
  },
  {
    id: "nombre",
    tipo: "texto",
    pregunta: "¿Cómo se llama?",
    ayuda: "Solo datos ficticios.",
    marcador: "Paciente Prueba 11",
  },
  {
    id: "edad",
    tipo: "numero",
    pregunta: "¿Qué edad tiene?",
    minimo: 0,
    maximo: 120,
    sufijo: "años",
  },
  {
    id: "alertas",
    tipo: "multiple",
    pregunta: "¿Alergias o anticoagulantes?",
    ayuda: "Lo que marques aparece en rojo en todo el censo.",
    obligatorio: false,
    opciones: [
      { valor: "alergia", etiqueta: "Alergia a sustancia ficticia X" },
      { valor: "anticoagulante", etiqueta: "Toma fármaco ficticio Y" },
    ],
  },
];

export function Ingreso() {
  const navegar = useNavegar();
  const [listo, setListo] = useState<Respuestas | null>(null);

  if (listo) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-md animate-aparecer flex-col items-center justify-center gap-4 text-center">
        <span className="flex size-20 items-center justify-center rounded-full bg-verde text-sobre-verde">
          <Icono nombre="cheque" tamano={44} grosor={3} />
        </span>
        <h1 className="text-titulo-1 text-texto">Ingreso guardado</h1>
        <p className="text-cuerpo text-texto-secundario tabular-nums">
          {String(listo.nombre ?? "Paciente de prueba")} quedó en la cama{" "}
          {String(listo.cama ?? "—")}. Es una demostración: no se guardó nada.
        </p>
        <div className="mt-4 flex w-full flex-col gap-2.5">
          <EnlaceTransicion
            href="/muestra/censo"
            transicion="despedir"
            className={clasesBoton({ tamano: "grande", ancho: "completo" })}
          >
            Ver censo
          </EnlaceTransicion>
          <button
            type="button"
            onClick={() => setListo(null)}
            className={clasesBoton({ variante: "plano", ancho: "completo" })}
          >
            Otro ingreso
          </button>
        </div>
      </div>
    );
  }

  return (
    <Embudo
      id="muestra-ingreso"
      titulo="Ingreso de prueba"
      pasos={pasos}
      pantallaCompleta
      alCancelar={() => navegar("/muestra/censo", "despedir")}
      alTerminar={async (r) => {
        await new Promise((listo) => setTimeout(listo, 500));
        setListo(r);
      }}
    />
  );
}
