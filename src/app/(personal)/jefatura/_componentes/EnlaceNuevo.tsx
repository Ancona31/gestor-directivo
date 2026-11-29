"use client";

import { useState } from "react";
import { Boton, Modal, Notificacion, copiarTexto } from "@/componentes/ui";

/**
 * Enlace personal recién creado: se muestra una sola vez (la base guarda solo su huella), con
 * "Copiar". Quien lo abra entra como esa persona, sin elegir nombre.
 */
export function EnlaceNuevo({
  enlace,
  nombre,
  alCerrar,
  titulo,
  descripcion = "Cópialo y envíaselo. Por seguridad no se vuelve a mostrar; si se pierde, regéneralo.",
}: {
  enlace: string | null;
  nombre: string;
  alCerrar: () => void;
  titulo?: string;
  descripcion?: string;
}) {
  const [copiado, setCopiado] = useState(false);
  return (
    <>
      <Modal
        abierto={enlace !== null}
        alCerrar={alCerrar}
        titulo={titulo ?? `Enlace de ${nombre}`}
        descripcion={descripcion}
        tamano="chico"
        acciones={
          <>
            <Boton
              tamano="grande"
              icono="copiar"
              onClick={async () => {
                if (enlace && (await copiarTexto(enlace))) setCopiado(true);
              }}
            >
              Copiar enlace
            </Boton>
            <Boton variante="gris" tamano="grande" onClick={alCerrar}>
              Listo
            </Boton>
          </>
        }
      >
        <p
          data-enlace
          className="esquina-continua rounded-grupo bg-relleno px-4 py-3 text-subencabezado break-all text-texto select-all"
        >
          {enlace}
        </p>
      </Modal>
      <Notificacion
        visible={copiado}
        alCerrar={() => setCopiado(false)}
        titulo="Enlace copiado"
        icono="copiar"
        tono="verde"
        duracion={2600}
      />
    </>
  );
}
