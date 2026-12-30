"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Boton, Campo } from "@/componentes/ui";
import {
  errorDeDatos,
  REVISE_SUS_DATOS,
  type CampoDelPaciente,
  type DatosDelPaciente,
  type InicioDelPaciente,
} from "@/lib/dominio/atencion-paciente";
import { Ayuda, enfocar, Final, Solo, Titulo, useEnvio } from "./piezas";
import type { Corregir, Pedir } from "./usePaciente";

/**
 * Al abrir la pantalla pregunta una vez cómo va: pudo cambiar desde que entró. No se actualiza sola. Con `cuando` (su día
 * y su hora), además cuenta como que ya los vio; si cambian, otra vez. Con `yaLeido`, lo que
 * hay acaba de llegar y no se vuelve a preguntar.
 */
export function useAlDia(pedir: Pedir, cuando: string | null, yaLeido = false) {
  const [queda, setQueda] = useState<"espera" | "listo" | "sinRed">(yaLeido ? "listo" : "espera");
  const leer = useCallback(
    () =>
      pedir(cuando ? { que: "fecha" } : { que: "abrir", sello: null }).then(({ lo }) =>
        setQueda(lo ? "listo" : "sinRed"),
      ),
    [pedir, cuando],
  );
  useEffect(() => {
    if (!yaLeido) void leer();
  }, [leer, yaLeido]);
  return { queda, leer };
}

/** No se pudo preguntar: no se enseña lo de antes como si fuera de ahora. */
export const SinRed = ({ alReintentar }: { alReintentar: () => Promise<void> }) => {
  const [cargando, setCargando] = useState(false);
  return (
    <Solo titulo="No se pudo abrir" texto="Revise su internet.">
      <Boton
        tamano="grande"
        ancho="completo"
        cargando={cargando}
        onClick={() => {
          setCargando(true);
          void alReintentar().finally(() => setCargando(false));
        }}
      >
        Volver a intentar
      </Boton>
    </Solo>
  );
};

/** Nada que mostrar con esos datos: los que escribió, para revisarlos y corregirlos ahí mismo. */
export function Revisar({
  de,
  inicio,
  curp,
  corregir,
  alPedirTelefono,
}: {
  /** De qué pantalla es. */
  de: string;
  inicio: InicioDelPaciente;
  /** La que escribió en esta página; vacía, la vuelve a poner. */
  curp: string;
  corregir: Corregir;
  alPedirTelefono: () => void;
}) {
  const [datos, setDatos] = useState<DatosDelPaciente>({
    nombre: inicio.nombre,
    afiliacion: inicio.afiliacion ?? "",
    curp,
  });
  const [mal, setMal] = useState<ReturnType<typeof errorDeDatos>>(null);
  const [otraVez, setOtraVez] = useState(false);
  const { enviando, enviar, aviso } = useEnvio((p) =>
    p.que === "entrar" ? corregir(p.datos) : Promise.resolve({ lo: null, error: null }),
  );

  function buscar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const falta = errorDeDatos(datos);
    setMal(falta);
    setOtraVez(false);
    if (falta) return enfocar(e.currentTarget, falta.campo);
    void enviar({ que: "entrar", datos }, ({ lo }) => {
      if (lo?.estado === "abierta" && lo.inicio && !lo.inicio.telefono) alPedirTelefono();
      else setOtraVez(true);
    });
  }
  const campo = (c: CampoDelPaciente) => ({
    name: c,
    value: datos[c],
    error: mal?.campo === c ? mal.texto : undefined,
    onChange: (e: { currentTarget: { value: string } }) => {
      setDatos({ ...datos, [c]: e.currentTarget.value });
      setOtraVez(false);
      if (mal?.campo === c) setMal(null);
    },
    autoComplete: "off",
    autoCorrect: "off",
    spellCheck: false,
  });

  return (
    <form className="flex flex-1 flex-col gap-5" noValidate onSubmit={buscar}>
      <div>
        <p className="mb-1 text-subencabezado font-semibold text-texto-secundario">{de}</p>
        <Titulo>{REVISE_SUS_DATOS.titulo}</Titulo>
        <Ayuda>
          <span role="status">{otraVez ? REVISE_SUS_DATOS.otraVez : REVISE_SUS_DATOS.texto}</span>
        </Ayuda>
      </div>
      <Campo
        etiqueta="Nombre completo"
        {...campo("nombre")}
        autoCapitalize="words"
        maxLength={120}
      />
      <Campo
        etiqueta="Número de afiliación"
        {...campo("afiliacion")}
        autoCapitalize="characters"
        maxLength={30}
      />
      {curp && mal?.campo !== "curp" ? null : (
        <Campo etiqueta="CURP" {...campo("curp")} autoCapitalize="characters" maxLength={24} />
      )}
      {aviso}
      <Final>
        <Boton type="submit" tamano="grande" ancho="completo" cargando={enviando}>
          Buscar otra vez
        </Boton>
        <p className="px-2 text-center text-cuerpo text-texto-secundario">
          {REVISE_SUS_DATOS.informes}
        </p>
      </Final>
    </form>
  );
}
