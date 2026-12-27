"use client";

import { RUTA_GUARDIAS } from "@/lib/navegacion/configuracion";
import { useState, useTransition } from "react";
import {
  Aviso,
  Boton,
  Embudo,
  EnlaceTransicion,
  EstadoVacio,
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
import {
  altaMedicoBase,
  altaResidente,
  crearEnlacePersona,
  darDeBajaOReactivar,
} from "../../acciones";
import { useReloj } from "@/componentes/RelojDelHospital";
import { EnlaceNuevo } from "../../_componentes/EnlaceNuevo";
import type { GuardiaCatalogo } from "../../datos";
import type { ClasePlantilla } from "../Plantilla";
import { noSabemos } from "@/lib/navegacion/acciones";
import { useVisto } from "@/componentes/ui/useVisto";

/** Turnos del médico de base (la jornada acumulada sigue en el catálogo para los que ya la tienen). */
const TURNOS_ALTA: TurnoLaboral[] = ["matutino", "vespertino", "nocturno"];

const pasosBase: PasoEmbudo[] = [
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
  },
  {
    id: "turno",
    tipo: "unica",
    pregunta: "¿En qué turno trabaja?",
    opciones: TURNOS_ALTA.map((valor) => ({ valor, etiqueta: TURNOS_LABORALES[valor] })),
  },
  {
    id: "rol",
    tipo: "unica",
    pregunta: "¿Entra al rol de médico tratante?",
    ayuda:
      "Los ingresos se reparten en orden entre los médicos del rol. Entra al final; el orden se cambia en Rol.",
    opciones: [
      { valor: "si", etiqueta: "Sí, al final del rol" },
      { valor: "no", etiqueta: "No por ahora" },
    ],
  },
];

const esRotante = (r: Respuestas) => r.rotante === "si";

export function pasosResidente(guardias: GuardiaCatalogo[], hoy: string): PasoEmbudo[] {
  return [
    {
      id: "nombre",
      tipo: "texto",
      pregunta: "¿Cómo se llama?",
      ayuda: "Nombre completo. Solo datos de prueba.",
      marcador: "Dr. Nombre Apellido",
      autocompletar: "off",
    },
    {
      id: "grado",
      tipo: "unica",
      pregunta: "¿Qué grado cursa?",
      columnas: 2,
      opciones: GRADOS.map((g) => ({ valor: g, etiqueta: g })),
    },
    {
      id: "guardia",
      tipo: "unica",
      pregunta: "¿En qué guardia está?",
      ayuda: "Todo residente pertenece a una guardia, también los rotantes.",
      columnas: guardias.length > 3 ? 2 : 1,
      opciones: guardias.map((g) => ({ valor: g.id, etiqueta: `Guardia ${g.nombre}` })),
    },
    {
      id: "matricula",
      tipo: "texto",
      pregunta: "¿Cuál es su matrícula?",
      ayuda: "Solo números (de 5 a 12). Si no la sabes, déjala en blanco.",
      marcador: "99000000",
      obligatorio: false,
    },
    {
      id: "rotante",
      tipo: "unica",
      pregunta: "¿Es rotante?",
      ayuda: "Rotante: viene de otro hospital o especialidad por un tiempo.",
      opciones: [
        { valor: "no", etiqueta: "No, es del servicio" },
        { valor: "si", etiqueta: "Sí, rota aquí" },
      ],
    },
    {
      id: "fin_rotacion",
      tipo: "fecha",
      pregunta: "¿Hasta cuándo rota?",
      ayuda:
        "Su último día. Al terminar ese día su acceso se apaga solo y te avisamos 7 días antes. En blanco si aún no se sabe.",
      obligatorio: false,
      minimo: hoy,
      mostrarSi: esRotante,
    },
  ];
}

/**
 * Alta en un embudo corto, una pregunta por pantalla: cada plantilla con su propio flujo y sus
 * campos (residentes aparte, 30 nov). Médico de base: nombre, matrícula, turno y rol. Residente:
 * nombre, grado, guardia, matrícula y rotación.
 */
export function AltaPersonal({
  clase,
  guardias = [],
}: {
  clase: ClasePlantilla;
  guardias?: GuardiaCatalogo[];
}) {
  const navegar = useNavegar();
  const { hoy } = useReloj();
  // La misma clave mientras se reintente la misma alta; otra al terminar.
  const { clave, guardado, soltarClave } = useVisto(clase, {});
  const [listo, setListo] = useState<{ id: string; nombre: string } | null>(null);
  const [deshecho, setDeshecho] = useState(false);
  const [errorDeshacer, setErrorDeshacer] = useState<string | null>(null);
  const [deshaciendo, iniciar] = useTransition();
  const [enlace, setEnlace] = useState<string | null>(null);
  const [creandoEnlace, iniciarEnlace] = useTransition();
  const lista = clase === "base" ? "/jefatura/plantilla" : "/jefatura/residentes";
  const activas = guardias.filter((g) => g.activa);

  if (clase === "residentes" && activas.length === 0) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-4 text-center">
        <EstadoVacio
          icono="reloj-arena"
          titulo="Primero, las guardias"
          descripcion="Todo residente pertenece a una guardia. Crea las guardias del servicio y vuelve a dar de alta."
          accion={
            <EnlaceTransicion
              href={RUTA_GUARDIAS}
              transicion="despedir"
              className={clasesBoton({ tamano: "grande" })}
            >
              Configurar guardias
            </EnlaceTransicion>
          }
        />
        <EnlaceTransicion
          href={lista}
          transicion="despedir"
          className={clasesBoton({ variante: "plano" })}
        >
          Volver a Residentes
        </EnlaceTransicion>
      </div>
    );
  }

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
                  const r = await crearEnlacePersona(listo.id).catch(noSabemos);
                  if (r.ok) setEnlace(r.valor.enlace);
                  else setErrorDeshacer(r.error);
                })
              }
            >
              Crear su enlace
            </Boton>
          ) : null}
          <EnlaceTransicion
            href={lista}
            transicion="despedir"
            className={clasesBoton({ variante: "gris", tamano: "grande", ancho: "completo" })}
          >
            {clase === "base" ? "Ver médicos de base" : "Ver residentes"}
          </EnlaceTransicion>
          <button
            type="button"
            onClick={() => {
              setListo(null);
              setDeshecho(false);
            }}
            className={clasesBoton({ variante: "plano", ancho: "completo" })}
          >
            {clase === "base" ? "Dar de alta a otro médico" : "Dar de alta a otro residente"}
          </button>
          {!deshecho ? (
            <button
              type="button"
              disabled={deshaciendo}
              onClick={() =>
                iniciar(async () => {
                  setErrorDeshacer(null);
                  const r = await darDeBajaOReactivar(
                    listo.id,
                    false,
                    clave({ baja: listo.id }),
                  ).catch(noSabemos);
                  if (r.ok) setDeshecho(true);
                  else {
                    if ("viejo" in r && r.viejo) soltarClave();
                    setErrorDeshacer(r.error);
                  }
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
      id={clase === "base" ? "jefatura-alta-medico" : "jefatura-alta-residente"}
      titulo={clase === "base" ? "Alta de médico de base" : "Alta de residente"}
      pasos={clase === "base" ? pasosBase : pasosResidente(activas, hoy)}
      pantallaCompleta
      textoTerminar="Dar de alta"
      alCancelar={() => navegar(lista, "despedir")}
      alTerminar={async (r) => {
        const nombre = limpiarNombre(String(r.nombre ?? ""));
        if (!nombreValido(nombre)) throw new Error("Escribe el nombre completo (toca Cambiar).");
        const matricula = typeof r.matricula === "string" ? r.matricula.trim() : "";
        if ((clase === "base" || matricula) && !matriculaValida(matricula))
          throw new Error("La matrícula lleva de 5 a 12 dígitos (toca Cambiar).");
        let resultado;
        if (clase === "base") {
          const datos = {
            nombre,
            matricula,
            turno: typeof r.turno === "string" && r.turno ? (r.turno as TurnoLaboral) : undefined,
            entraAlRol: r.rol === "si",
          };
          resultado = await altaMedicoBase(datos, clave(datos)).catch(noSabemos);
        } else {
          const datos = {
            nombre,
            grado: String(r.grado) as Grado,
            guardiaId: String(r.guardia ?? ""),
            matricula: matricula || undefined,
            rotante: esRotante(r),
            finRotacion:
              esRotante(r) && typeof r.fin_rotacion === "string" && r.fin_rotacion
                ? r.fin_rotacion
                : undefined,
          };
          resultado = await altaResidente(datos, clave(datos)).catch(noSabemos);
        }
        if (!resultado.ok) {
          if ("viejo" in resultado && resultado.viejo) soltarClave();
          throw new Error(resultado.error);
        }
        guardado({});
        setListo({ id: resultado.valor.id, nombre });
      }}
    />
  );
}
