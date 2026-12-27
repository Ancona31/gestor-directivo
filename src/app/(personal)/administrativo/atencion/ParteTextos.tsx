"use client";

import { useState } from "react";
import { Aviso, Boton, Campo, FilaLista, Hoja, Lista, useVisto } from "@/componentes/ui";
import { textosDelChoque } from "@/lib/acceso/guardado-datos";
import {
  conLosDeFabrica,
  errorDeTexto,
  escribirTexto,
  LARGO_DONDE,
  LARGO_LLEVA,
  LARGO_OBLIGATORIO,
  largoDeMas,
  limpiarTexto,
  LO_FIJO,
  NOMBRES_DE_TEXTOS,
  OPCIONES,
  resumenDeTexto,
  type Opcion,
  type TextoDeOpcion,
  type TextosGuardados,
} from "@/lib/dominio/atencion-incapacidad";
import { congelar, vistoTrasChoque, type Choque, type Visto } from "@/lib/dominio/guardado";
import type { useCambios } from "../../jefatura/_componentes/useCambios";
import { useTarjetaDeChoque } from "../../jefatura/_componentes/useTarjetaDeChoque";
import { guardarTextosDeIncapacidad } from "./acciones";

const FORMULARIO = "texto-de-incapacidad";
type Cambios = ReturnType<typeof useCambios>;
type Guardados = Record<Opcion, TextoDeOpcion | null>;

/** Lo que lee el paciente en cada opción de Incapacidad: el jefe lo cambia aquí. Lo de la hoja del comprobante es fijo. */
export function ParteTextos({ guardados, cambios }: { guardados: Guardados; cambios: Cambios }) {
  const [abierta, setAbierta] = useState<Opcion | null>(null);
  const textos = conLosDeFabrica(guardados);
  return (
    <>
      <Lista titulo="Incapacidad · Lo que lee el paciente">
        {OPCIONES.map((o) => (
          <FilaLista
            key={o}
            icono={LO_FIJO[o].icono}
            colorIcono={LO_FIJO[o].color}
            titulo={LO_FIJO[o].titulo}
            detalle={resumenDeTexto(textos[o])}
            onClick={() => setAbierta(o)}
          />
        ))}
      </Lista>
      <Editar
        opcion={abierta}
        guardados={guardados}
        cambios={cambios}
        alCerrar={() => setAbierta(null)}
      />
    </>
  );
}

function Editar({
  opcion,
  guardados,
  cambios: { guardar: guardarCambio, ocupado, error, limpiar },
  alCerrar,
}: {
  /** null: cerrada. */
  opcion: Opcion | null;
  guardados: Guardados;
  cambios: Cambios;
  alCerrar: () => void;
}) {
  // La última que se abrió: mientras la hoja se va, sigue diciendo lo mismo. Y lo que se veía al abrirla.
  const [o, setO] = useState<Opcion>("pago");
  const [seVeia, setSeVeia] = useState<TextoDeOpcion | null>(null);
  const [estaba, setEstaba] = useState<Opcion | null>(null);
  const [t, setT] = useState<TextoDeOpcion>(conLosDeFabrica({}).pago);
  const [aviso, setAviso] = useState<string | null>(null);
  if (opcion !== estaba) {
    setEstaba(opcion);
    if (opcion) {
      setO(opcion);
      setSeVeia(guardados[opcion]);
      setT(conLosDeFabrica(guardados)[opcion]);
      setAviso(null);
    }
  }
  const { abrir, tarjeta } = useTarjetaDeChoque(limpiar);
  const { clave, soltarClave } = useVisto(opcion, { texto: seVeia });

  function cerrar() {
    limpiar();
    alCerrar();
  }

  function mandar(texto: TextoDeOpcion, visto: Visto<TextosGuardados>) {
    const envio = { nuevo: { [o]: texto } as TextosGuardados, visto };
    let choco: Choque | null = null;
    guardarCambio(
      async () => {
        const r = await guardarTextosDeIncapacidad({ ...envio, clave: clave(envio) });
        if (r.ok || !r.choque) return r;
        choco = r.choque;
        soltarClave(choco);
        abrir(choco, {
          modo: "elegir",
          descripcion: LO_FIJO[o].titulo,
          ...textosDelChoque(choco, {
            mio: envio.nuevo,
            visto,
            nombres: NOMBRES_DE_TEXTOS,
            escribir: escribirTexto,
          }),
          alPoner: () => mandar(texto, vistoTrasChoque(visto, choco!)),
          alDejar: alCerrar,
        });
        return { ok: true as const, valor: undefined };
      },
      () => (choco ? null : { mensaje: "Texto guardado." }),
      (ok) => {
        if (!ok || choco) return;
        soltarClave();
        alCerrar();
      },
    );
  }

  const campo = (c: keyof TextoDeOpcion) => ({
    value: t[c] ?? "",
    onChange: (e: { currentTarget: { value: string } }) =>
      setT({ ...t, [c]: e.currentTarget.value }),
  });

  return (
    <Hoja
      abierto={opcion !== null}
      alCerrar={cerrar}
      titulo={LO_FIJO[o].titulo}
      cerrarConGesto={!ocupado}
      acciones={
        <Boton type="submit" form={FORMULARIO} tamano="grande" ancho="completo" cargando={ocupado}>
          Guardar
        </Boton>
      }
    >
      <form
        id={FORMULARIO}
        className="flex flex-col gap-4 pt-1"
        onSubmit={(e) => {
          e.preventDefault();
          const limpio = limpiarTexto(o, t);
          const falta = errorDeTexto(o, limpio);
          setAviso(falta);
          if (!falta) mandar(limpio, congelar<TextosGuardados>({ [o]: seVeia }));
        }}
      >
        <Aviso tono="info">Esto lo lee el paciente</Aviso>
        {(aviso ?? error) ? <Aviso tono="error">{aviso ?? error}</Aviso> : null}
        <Campo
          variante="area"
          etiqueta="A dónde ir"
          rows={2}
          maxLength={LARGO_DONDE}
          {...campo("donde")}
        />
        <Campo
          variante="area"
          etiqueta={
            o === "pago"
              ? "Explicación, un párrafo por renglón"
              : "Más indicaciones, si hacen falta"
          }
          rows={o === "pago" ? 12 : 3}
          maxLength={largoDeMas(o)}
          {...campo("mas")}
        />
        {o === "st2" ? (
          <Campo
            etiqueta="Obligatorio"
            maxLength={LARGO_OBLIGATORIO}
            autoComplete="off"
            {...campo("obligatorio")}
          />
        ) : null}
        <Campo
          variante="area"
          etiqueta="Qué llevar, uno por renglón"
          rows={4}
          maxLength={LARGO_LLEVA}
          {...campo("lleva")}
        />
      </form>
      {tarjeta}
    </Hoja>
  );
}
