"use client";

import Link from "next/link";
import { useState } from "react";
import { Alerta, Boton, clasesBoton, Hoja, Icono, Insignia, useVisto } from "@/componentes/ui";
import { congelar, vistoTrasChoque, type Choque, type Visto } from "@/lib/dominio/guardado";
import type { FichaEmpresa, FilaEmpresa, PersonaPorLigar } from "@/lib/material/contratos";
import { apartarChoque, esViejo, type ConChoque } from "@/lib/material/guardado";
import { loQueSeManda } from "@/lib/material/repetir";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { pestanaPersonas } from "@/lib/navegacion/configuracion";
import { useCambios } from "../../../jefatura/_componentes/useCambios";
import { ligarPersona } from "./acciones";
import { Apartado, BotonIcono, Grupo } from "./piezas";
import { TarjetaDeChoque } from "./TarjetaDeChoque";

const SIN_CONEXION = () => ({
  ok: false as const,
  error: "No hubo conexión. Vuelve a intentarlo.",
});

/** Un cambio de empresa pedido: a quién, y a cuál estaba ligada en la pantalla al pedirlo. */
interface Pedido {
  id: string;
  nombre: string;
  ligar: boolean;
  visto: Visto<{ empresa: string | null }>;
}

/**
 * Quién entra a la página de esta empresa: se liga una persona ya dada de alta en Accesos y desde ese
 * momento ve sus cirugías y confirma. Aquí no se dan de alta cuentas ni se toca su PIN.
 */
export function PersonasConAcceso({
  ficha,
  empresas,
  alCambiar,
  alReleer,
}: {
  ficha: FichaEmpresa;
  empresas: readonly FilaEmpresa[];
  alCambiar: (f: FichaEmpresa) => void;
  /** Volver a leer la ficha (alguien más la cambió). */
  alReleer: () => void;
}) {
  const { guardar, ocupado, avisos } = useCambios();
  const [eligiendo, setEligiendo] = useState(false);
  const [mover, setMover] = useState<PersonaPorLigar | null>(null);
  const [quitar, setQuitar] = useState<{ id: string; nombre: string } | null>(null);
  const nombreDe = (id: string | null) => empresas.find((e) => e.id === id)?.nombre ?? null;

  const { clave, guardado } = useVisto(ficha.id, {});
  const [choque, setChoque] = useState<{ choque: Choque; pedido: Pedido } | null>(null);

  function cambiar(pedido: Pedido, tras: Choque | null = null) {
    const { id, nombre, ligar, visto } = pedido;
    setEligiendo(false);
    setMover(null);
    setQuitar(null);
    guardar<ConChoque<FichaEmpresa>>(
      () =>
        ligarPersona(ficha.id, id, ligar, {
          visto,
          clave: clave(loQueSeManda({ id, ligar }, visto, tras)),
        })
          .catch(siFallaLaAccion(SIN_CONEXION))
          .then((r) => {
            // La lista vuelve con lo que hay; pedirlo otra vez ya es otro cambio.
            if (esViejo(r)) {
              guardado({});
              alReleer();
            }
            return apartarChoque(r);
          }),
      (r) => {
        if (r.choque) {
          setChoque({ choque: r.choque, pedido });
          return null;
        }
        setChoque(null);
        guardado({});
        alCambiar(r.valor);
        return {
          mensaje: ligar
            ? `Listo: ${nombre} ya ve las cirugías de ${ficha.nombre}.`
            : `${nombre} ya no ve las cirugías de ${ficha.nombre}.`,
        };
      },
      (ok) => {
        if (!ok) setChoque(null);
      },
    );
  }
  const ligarla = (p: PersonaPorLigar) =>
    cambiar({ id: p.id, nombre: p.nombre, ligar: true, visto: congelar({ empresa: p.ligadaA }) });
  const escribirEmpresa = (_: string, id: unknown) =>
    id === null
      ? "Sin empresa"
      : id === ficha.id
        ? ficha.nombre
        : (nombreDe(String(id)) ?? "Otra empresa");

  return (
    <>
      <Apartado>Personas con acceso</Apartado>
      <Grupo>
        {ficha.personas.length === 0 ? (
          <p className="px-4 py-3.5 text-subencabezado text-texto-secundario">
            Nadie todavía: esta empresa no ve sus cirugías.
          </p>
        ) : (
          <ul role="list" className="flex list-none flex-col pl-0">
            {ficha.personas.map((p, i) => (
              <li
                key={p.id ?? `${p.nombre}-${i}`}
                className="flex min-h-[3.25rem] items-center gap-3 pr-2 pl-4 [&+&]:border-t [&+&]:border-separador"
              >
                <Icono
                  nombre="persona"
                  tamano={18}
                  grosor={2.2}
                  className="shrink-0 text-texto-secundario"
                />
                <span className="min-w-0 flex-1 text-cuerpo text-texto [overflow-wrap:anywhere]">
                  {p.nombre}
                </span>
                {p.activo ? null : <Insignia tono="gris">De baja</Insignia>}
                {p.id && p.activo ? (
                  <BotonIcono
                    icono="cruz"
                    etiqueta={`Quitar a ${p.nombre}`}
                    ayuda="Quitar de esta empresa"
                    tono="neutro"
                    deshabilitado={ocupado}
                    alTocar={() => setQuitar({ id: p.id!, nombre: p.nombre })}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {ficha.activo && ficha.porLigar ? (
          <button
            type="button"
            onClick={() => setEligiendo(true)}
            disabled={ocupado}
            className="flex min-h-[3.25rem] w-full items-center gap-3 border-t border-separador px-4 text-left text-cuerpo text-acento focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco active:bg-resaltado disabled:opacity-40 [@media(hover:hover)]:hover:bg-superficie-presionada/60"
          >
            <Icono nombre="mas" tamano={18} grosor={2.4} className="shrink-0" />
            {ocupado ? "Guardando…" : "Ligar una persona"}
          </button>
        ) : null}
      </Grupo>
      {avisos ? <div className="pt-2">{avisos}</div> : null}

      {ficha.porLigar ? (
        <Hoja
          abierto={eligiendo}
          alCerrar={() => setEligiendo(false)}
          titulo="Ligar una persona"
          tamano="chico"
          accionIzquierda={
            <Boton variante="plano" onClick={() => setEligiendo(false)}>
              Cancelar
            </Boton>
          }
        >
          <div className="flex flex-col gap-3">
            <p className="text-pie text-texto-secundario">
              Verá las cirugías con material de {ficha.nombre}.
            </p>
            {ficha.porLigar.length ? (
              <Grupo>
                <ul role="list" className="flex list-none flex-col pl-0">
                  {ficha.porLigar.map((p) => {
                    const otra = nombreDe(p.ligadaA);
                    return (
                      <li key={p.id} className="[&+&]:border-t [&+&]:border-separador">
                        <button
                          type="button"
                          onClick={() => {
                            if (!otra) return ligarla(p);
                            setEligiendo(false);
                            setMover(p);
                          }}
                          className="flex min-h-14 w-full flex-col justify-center px-4 py-2 text-left focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco active:bg-resaltado [@media(hover:hover)]:hover:bg-superficie-presionada/60"
                        >
                          <span className="text-cuerpo text-texto [overflow-wrap:anywhere]">
                            {p.nombre}
                          </span>
                          <span className="text-pie text-texto-secundario [overflow-wrap:anywhere]">
                            {otra ? `Hoy ve lo de ${otra}` : p.empresa}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </Grupo>
            ) : (
              <p className="py-2 text-subencabezado text-texto-secundario">
                No hay a quién ligar. Primero dale acceso a la persona.
              </p>
            )}
            <Link
              href={pestanaPersonas("proveedores").href}
              className={clasesBoton({ variante: "plano" })}
            >
              Dar acceso a alguien nuevo
            </Link>
          </div>
        </Hoja>
      ) : null}
      <Alerta
        abierto={mover !== null}
        alCerrar={() => setMover(null)}
        titulo={`¿Cambiar de empresa a ${mover?.nombre ?? ""}?`}
        mensaje={`Deja de ver lo de ${nombreDe(mover?.ligadaA ?? null) ?? "su empresa"} y ve lo de ${ficha.nombre}.`}
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setMover(null) },
          { etiqueta: "Cambiar", alElegir: () => mover && ligarla(mover) },
        ]}
      />
      <Alerta
        abierto={quitar !== null}
        alCerrar={() => setQuitar(null)}
        titulo={`¿Quitar a ${quitar?.nombre ?? ""}?`}
        mensaje={`Deja de ver las cirugías de ${ficha.nombre}. Su acceso sigue; puedes volver a ligarla.`}
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setQuitar(null) },
          {
            etiqueta: "Quitar",
            estilo: "destructiva",
            alElegir: () =>
              quitar &&
              cambiar({ ...quitar, ligar: false, visto: congelar({ empresa: ficha.id }) }),
          },
        ]}
      />
      <TarjetaDeChoque
        choque={choque?.choque ?? null}
        mio={{ empresa: choque?.pedido.ligar ? ficha.id : null }}
        visto={{ ...choque?.pedido.visto }}
        escribir={escribirEmpresa}
        textos={{ titulo: "Su empresa ya cambió" }}
        descripcion={choque?.pedido.nombre}
        guardando={ocupado}
        // No hay nada escrito que conservar. La lista no se relee: volver a pedirlo choca otra vez.
        alCerrar={() => setChoque(null)}
        alDejar={() => {
          setChoque(null);
          alReleer();
        }}
        alPoner={() =>
          choque &&
          cambiar(
            {
              ...choque.pedido,
              visto: vistoTrasChoque(choque.pedido.visto, choque.choque),
            },
            choque.choque,
          )
        }
      />
    </>
  );
}
