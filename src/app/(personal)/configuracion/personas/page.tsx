import type { Metadata } from "next";
import { FilaLista, Lista } from "@/componentes/ui";
import { RUTA_COLEGIADA } from "@/lib/acceso/colegiada";
import { contextoAcceso } from "@/lib/datos/acceso";
import { RUTA_PARTE } from "@/lib/navegacion/configuracion";
import { plural } from "../../_piso/formato";
import {
  jefeDeLaPeticion,
  leerAvisosAcceso,
  leerDispositivos,
  leerPlantilla,
  RUTA_DISPOSITIVOS,
} from "../../jefatura/datos";
import { PaginaDelJefe, PantallaDeConfiguracion } from "../_comun/piezas";

export const metadata: Metadata = { title: "Personas y acceso · Configuración" };

/**
 * Personas y acceso (entrega 1): índice de las pantallas de siempre. Las pestañas por tipo y la
 * ficha única de la propuesta llegan después; aquí cada renglón lleva a la pantalla actual.
 */
export default function PaginaPersonas() {
  return (
    <PaginaDelJefe activo={RUTA_PARTE.personas} titulo="Personas y acceso">
      <Contenido />
    </PaginaDelJefe>
  );
}

const ATENCION = "font-semibold text-naranja-texto";

async function Contenido() {
  const { cliente } = await jefeDeLaPeticion();
  const [{ personas }, dispositivos, accesos, acceso] = await Promise.all([
    leerPlantilla(),
    leerDispositivos(),
    leerAvisosAcceso(),
    contextoAcceso(cliente).catch(() => null),
  ]);
  const activos = personas.filter((p) => p.activo && p.tipo !== "jefe");
  const medicos = activos.filter((p) => p.tipo === "medico_base").length;
  const residentes = activos.filter((p) => p.tipo === "residente").length;
  const sinGuardia = activos.filter((p) => p.tipo === "residente" && !p.guardia).length;
  return (
    <PantallaDeConfiguracion titulo="Personas y acceso">
      <Lista titulo="Personas">
        <FilaLista
          href="/jefatura/plantilla"
          icono="estetoscopio"
          colorIcono="indigo"
          titulo="Médicos de base"
          detalle={medicos ? plural(medicos, "activo", "activos") : "Ninguno dado de alta"}
        />
        <FilaLista
          href="/jefatura/residentes"
          icono="personas"
          colorIcono="indigo"
          titulo="Residentes"
          detalle={
            sinGuardia ? (
              <span className={ATENCION}>
                {plural(sinGuardia, "residente", "residentes")} sin guardia
              </span>
            ) : residentes ? (
              plural(residentes, "activo", "activos")
            ) : (
              "Ninguno dado de alta"
            )
          }
        />
        {/* Colegiada (0810): el jefe titular la estrena o, si la modera, la administra. El
            suplente no la ve aquí (como antes en Configuración). */}
        {acceso?.grupo === "jefe" || acceso?.esModerador ? (
          <FilaLista
            href={RUTA_COLEGIADA}
            icono="personas"
            colorIcono="indigo"
            titulo="Colegiada"
            detalle={
              acceso.esModerador
                ? "Médicos y asistentes de otros servicios del hospital"
                : "Estrénala para los otros servicios del hospital"
            }
          />
        ) : null}
      </Lista>
      <Lista titulo="Acceso">
        <FilaLista
          href="/jefatura/accesos"
          icono="candado"
          colorIcono="gris"
          titulo="Accesos"
          detalle={
            accesos.pinesBloqueados ? (
              <span className={ATENCION}>
                {plural(accesos.pinesBloqueados, "PIN bloqueado", "PIN bloqueados")}
              </span>
            ) : (
              "PIN, códigos, proveedores y dirección para entrar"
            )
          }
        />
        <FilaLista
          href={RUTA_DISPOSITIVOS}
          icono="telefono"
          colorIcono="gris"
          titulo="Dispositivos"
          detalle={
            accesos.dispositivosNuevos ? (
              <span className={ATENCION}>
                {plural(accesos.dispositivosNuevos, "dispositivo nuevo", "dispositivos nuevos")} por
                revisar
              </span>
            ) : (
              plural(dispositivos.length, "con acceso", "con acceso")
            )
          }
        />
      </Lista>
    </PantallaDeConfiguracion>
  );
}
