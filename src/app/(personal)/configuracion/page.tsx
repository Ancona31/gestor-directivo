import type { Metadata } from "next";
import { Suspense } from "react";
import { FilaLista, Lista, Pantalla } from "@/componentes/ui";
import { BuscadorConfiguracion } from "@/componentes/navegacion/BuscadorConfiguracion";
import { leerTipoHospital } from "@/lib/datos/tipo-hospital";
import { PARTES, RUTA_CONFIGURACION } from "@/lib/navegacion/configuracion";
import { plural } from "../_piso/formato";
import { leerQuien } from "../_piso/datos";
import { EsperaDeRuta } from "../jefatura/_componentes/MarcoJefatura";
import { jefeDeLaPeticion, leerAvisosAcceso } from "../jefatura/datos";
import { MiCuentaDelPersonal } from "./_comun/MiCuentaDelPersonal";
import { PaginaDelJefe } from "./_comun/piezas";

export const metadata: Metadata = { title: "Configuración" };

/**
 * Configuración (el engrane; propuesta configuracion-organizacion.md, aprobada el 17-dic). El jefe
 * titular y su suplente ven las siete partes: en escritorio también en la barra lateral, con
 * «Buscar en configuración»; en el teléfono, esta lista. Quien no es jefe solo tiene «Mi cuenta» y
 * la ve aquí directo, sin lista. Quién es sale de la sesión, nunca de la URL.
 */
export default function PaginaConfiguracion() {
  return (
    <Suspense fallback={<EsperaDeRuta />}>
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  const quien = await leerQuien();
  if (!quien.esJefe) return <MiCuentaDelPersonal quien={quien} activo={RUTA_CONFIGURACION} />;
  return (
    <PaginaDelJefe activo={RUTA_CONFIGURACION} titulo="Configuración">
      <Partes />
    </PaginaDelJefe>
  );
}

async function Partes() {
  const { cliente, jefe } = await jefeDeLaPeticion();
  const [tipo, accesos] = await Promise.all([
    leerTipoHospital(cliente, jefe.servicioId).catch(() => null),
    leerAvisosAcceso().catch(() => null),
  ]);
  const porRevisar = (accesos?.pinesBloqueados ?? 0) + (accesos?.dispositivosNuevos ?? 0);
  const esperan = accesos?.solicitudes.length ?? 0;
  // Lo que pide algo va en naranja en lugar de la descripción (poco texto; el detalle, al tocar).
  // Primero quien espera autorización (la pestaña Solicitudes abre la parte).
  const atencion: Partial<Record<string, string>> = {
    personas: esperan
      ? `${plural(esperan, "persona espera", "personas esperan")} tu autorización`
      : porRevisar
        ? `${plural(porRevisar, "acceso", "accesos")} por revisar`
        : undefined,
    // Sin tipo de hospital, una invitación sobria a elegirlo (de él salen nivel e indicadores).
    hospital: tipo && !tipo.tipo ? "Falta elegir el tipo de hospital" : undefined,
  };
  return (
    <Pantalla titulo="Configuración">
      <div className="flex flex-col gap-6 pb-8">
        <BuscadorConfiguracion>
          <Lista>
            {PARTES.map((p) => (
              <FilaLista
                key={p.clave}
                href={p.href}
                icono={p.icono}
                colorIcono={p.color}
                titulo={p.etiqueta}
                detalle={
                  atencion[p.clave] ? (
                    <span className="font-semibold text-naranja-texto">{atencion[p.clave]}</span>
                  ) : (
                    p.descripcion
                  )
                }
                valor={p.rotulo}
              />
            ))}
          </Lista>
        </BuscadorConfiguracion>
      </div>
    </Pantalla>
  );
}
