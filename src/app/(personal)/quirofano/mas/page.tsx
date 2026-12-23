import type { Metadata } from "next";
import { Suspense } from "react";
import { FilaLista, Lista, Pantalla } from "@/componentes/ui";
import { destinosDeQuirofanoMas, RUTA_QUIROFANO_MAS } from "@/lib/navegacion/bloques";
import { RUTA_PARTE } from "@/lib/navegacion/configuracion";
import { CerrarSesion } from "../../mas/CerrarSesion";
import { leerQuien } from "../../_piso/datos";
import { CargandoPiso, MarcoPiso } from "../../_piso/MarcoPiso";

export const metadata: Metadata = { title: "Más" };

/**
 * «Más» del bloque Quirófano (cuarta pestaña del teléfono): lo del bloque que no cabe en la barra
 * («Ajustes de quirófano», solicitar cirugía, sus solicitudes, vigencias; cada quien ve lo suyo), su
 * cuenta y salir. En escritorio todo esto ya está en la barra lateral.
 */
export default function PaginaMasQuirofano() {
  return (
    <Suspense
      fallback={
        <MarcoPiso activo={RUTA_QUIROFANO_MAS} quien={null}>
          <CargandoPiso titulo="Más" />
        </MarcoPiso>
      }
    >
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  const quien = await leerQuien();
  const destinos = destinosDeQuirofanoMas(quien.tipo, quien.esJefe);
  return (
    <MarcoPiso activo={RUTA_QUIROFANO_MAS} quien={quien}>
      <Pantalla titulo="Más">
        <div className="flex flex-col gap-8 pb-8" data-quirofano-mas="">
          {destinos.length ? (
            <Lista>
              {destinos.map((d) => (
                <FilaLista
                  key={d.href}
                  href={d.href}
                  icono={d.icono}
                  colorIcono={d.color}
                  titulo={d.etiqueta}
                />
              ))}
            </Lista>
          ) : null}
          <Lista>
            {/* El resto no tiene selector de bloques en esta pantalla: aquí regresa a Piso. */}
            {quien.esJefe ? null : (
              <FilaLista
                href="/hoy"
                transicion="pestana"
                icono="cama"
                colorIcono="azul"
                titulo="Piso"
              />
            )}
            <FilaLista
              href={RUTA_PARTE.cuenta}
              icono="persona"
              colorIcono="gris"
              titulo="Mi cuenta"
              detalle={
                quien.esJefe
                  ? "Tu PIN, tu tema y salir"
                  : quien.miAcceso
                    ? "Tu PIN, tus equipos y el tema"
                    : "Tema y salir"
              }
            />
            <CerrarSesion esJefe={quien.esJefe} />
          </Lista>
        </div>
      </Pantalla>
    </MarcoPiso>
  );
}
