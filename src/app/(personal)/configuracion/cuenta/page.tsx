import type { Metadata } from "next";
import { Suspense } from "react";
import { Avatar, FilaLista, Lista } from "@/componentes/ui";
import { textoSinPin } from "@/lib/acceso/pin-jefe";
import { RUTA_MI_PIN, RUTA_TEMA } from "@/lib/acceso/rutas-acceso";
import { fechaEn } from "@/lib/dominio/fechas";
import { iniciales } from "@/lib/dominio/plantilla";
import { RUTA_PARTE } from "@/lib/navegacion/configuracion";
import { leerPinCuentaConMotivo } from "@/lib/servidor/pin-cuenta-lectura";
import { leerQuien } from "../../_piso/datos";
import { EsperaDeRuta } from "../../jefatura/_componentes/MarcoJefatura";
import { Salir } from "../../jefatura/_componentes/Salir";
import { jefeDeLaPeticion, leerMiFotoDeJefe, leerMiMatricula } from "../../jefatura/datos";
import { MiCuentaDelPersonal } from "../_comun/MiCuentaDelPersonal";
import { PaginaDelJefe, PantallaDeConfiguracion } from "../_comun/piezas";
import { MiMatricula } from "./MiMatricula";

export const metadata: Metadata = { title: "Mi cuenta · Configuración" };

/**
 * Mi cuenta del jefe (y su suplente): su matrícula, su PIN de la computadora, su tema y salir. Reúne lo que antes
 * estaba suelto en Configuración («Tu cuenta»); las pantallas siguen siendo las mismas. Quien no es
 * jefe ve aquí su «Mi cuenta» (la misma de /configuracion): «Más» del teléfono lleva aquí.
 */
export default function PaginaMiCuenta() {
  return (
    <Suspense fallback={<EsperaDeRuta />}>
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  const quien = await leerQuien();
  // Quien no es jefe: su «Mi cuenta» (la de /configuracion), aquí también («Más» lleva aquí).
  if (!quien.esJefe) return <MiCuentaDelPersonal quien={quien} activo={RUTA_PARTE.cuenta} />;
  return (
    <PaginaDelJefe activo={RUTA_PARTE.cuenta} titulo="Mi cuenta">
      <Cuenta />
    </PaginaDelJefe>
  );
}

async function Cuenta() {
  const [{ jefe }, pin, foto, matricula] = await Promise.all([
    jefeDeLaPeticion(),
    leerPinCuentaConMotivo(),
    leerMiFotoDeJefe().catch(() => null),
    leerMiMatricula().catch(() => undefined),
  ]);
  // Su PIN de la computadora (0597): siempre a la vista (0603); si en esta sesión no se puede
  // usar, dice qué falta.
  const estadoPin = "estado" in pin ? pin.estado : null;
  const nombre = (
    <FilaLista
      inicio={<Avatar texto={iniciales(jefe.nombre)} semilla={jefe.nombre} foto={foto} />}
      titulo={jefe.nombre}
      detalle={jefe.titular ? "Jefe de servicio" : "Suplente de jefatura"}
    />
  );
  return (
    <PantallaDeConfiguracion titulo="Mi cuenta">
      {matricula === undefined ? (
        <Lista>{nombre}</Lista>
      ) : (
        <MiMatricula
          persona={{
            id: jefe.id,
            tipo: jefe.titular ? "jefe" : "medico_base",
            nombre: jefe.nombre,
            matricula,
            grado: null,
            turno: null,
            telegram: null,
          }}
          hoy={fechaEn(new Date(), jefe.zonaHoraria)}
        >
          {nombre}
        </MiMatricula>
      )}
      <Lista titulo="Entrar">
        <FilaLista
          href={RUTA_MI_PIN}
          icono="candado"
          colorIcono="verde"
          titulo="PIN de la computadora"
          detalle={
            !estadoPin ? (
              textoSinPin("motivo" in pin ? pin.motivo : "fallo")
            ) : estadoPin.bloqueoTotal ? (
              <span className="font-semibold text-naranja-texto">
                Apagado por intentos fallidos
              </span>
            ) : estadoPin.tienePin ? (
              "Entra en la computadora sin sacar el teléfono"
            ) : (
              "Sin crear · para entrar sin sacar el teléfono"
            )
          }
        />
      </Lista>
      <Lista titulo="Pantalla">
        <FilaLista
          href={RUTA_TEMA}
          icono="luna"
          colorIcono="indigo"
          titulo="Tema"
          detalle="Color del modo claro, intensidad y claro u oscuro"
        />
      </Lista>
      <Salir />
    </PantallaDeConfiguracion>
  );
}
