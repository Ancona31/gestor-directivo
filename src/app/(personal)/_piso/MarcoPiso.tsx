import { Suspense, type ReactNode } from "react";
import { Esqueleto, Pantalla } from "@/componentes/ui";
import { MarcoBloques } from "@/componentes/navegacion/MarcoBloques";
import { RUTA_MI_ACCESO } from "@/lib/acceso/rutas-acceso";
import { ContadorEngrane } from "../jefatura/_componentes/Contadores";
import {
  capturaDeLaPeticion,
  cargarPrioritarios,
  cargarVersionPrioritarios,
  type Quien,
} from "./datos";
import { VigiaPrioritarios } from "./Prioritarios";
import { fechaLarga } from "./formato";
import { ProveedorAsignados } from "./Asignados";
import { ProveedorSeries } from "./Series";
import { ProveedorEnVivo, type OpcionesEnVivo } from "./EnVivo";
import { huellaDeLoLeido } from "@/lib/datos/en-vivo";
import type { AsignadoAMi } from "@/lib/dominio/asignados";

/**
 * Marco de las pantallas del bloque Piso (Hoy, Censo, Más): navegación por bloques. Médicos y
 * residentes ven solo Piso (barra lateral en escritorio; Hoy · Censo · Ingresar · Más en el
 * teléfono). El jefe además tiene Inicio, el selector de bloques y el engrane de Configuración.
 */
export function MarcoPiso({
  activo,
  quien,
  servicio = null,
  denso = false,
  pantallaCompleta = false,
  asignados,
  enVivo,
  children,
}: {
  activo: string;
  /** null mientras carga (aún no se sabe si es el jefe). */
  quien: Quien | null;
  servicio?: string | null;
  denso?: boolean;
  /** Teléfono sin pestañas (modo pendientes). */
  pantallaCompleta?: boolean;
  /**
   * Lo asignado a quien mira (0595, `cargarMisAsignados`), leído con la pantalla para que la franja
   * y las marcas salgan desde el primer cuadro. Sin él, el marco lo lee al montar.
   */
  asignados?: AsignadoAMi[] | null;
  /**
   * La pantalla se pone al día sola con lo que cambia otra persona del servicio (l1; Ángel, 6 dic:
   * «para toda la app»). Una sola suscripción por pantalla, aquí. Sin él, la pantalla no escucha.
   */
  enVivo?: OpcionesEnVivo;
  children: ReactNode;
}) {
  const esJefe = quien?.esJefe ?? false;
  const contenido = <ProveedorSeries vigilar={quien !== null}>{children}</ProveedorSeries>;
  return (
    <MarcoBloques
      activo={activo}
      persona={quien}
      servicio={servicio}
      fecha={esJefe ? fechaLarga(new Date().toISOString()) : ""}
      contador={esJefe ? <ContadorEngrane /> : null}
      rutaMiAcceso={RUTA_MI_ACCESO}
      denso={denso}
      pantallaCompleta={pantallaCompleta}
    >
      {/* Aviso de asignados (0595): la franja, las marcas «para ti» y el aviso de lo nuevo. */}
      <ProveedorAsignados
        inicial={asignados}
        vigilar={quien?.tipo === "residente"}
        generadoEn={quien ? new Date().toISOString() : ""}
      >
        {/* Pendientes recurrentes (0599): las omisiones del piso, para la ficha, el pase y el jefe. */}
        {enVivo && quien ? (
          <EnVivoDeLaPantalla {...enVivo}>{contenido}</EnVivoDeLaPantalla>
        ) : (
          contenido
        )}
      </ProveedorAsignados>
      {/* Aviso de prioritarios del jefe (hoja con «Enterado») y sondeo ligero de su versión. */}
      {quien ? (
        <Suspense fallback={null}>
          <AvisosDelPiso />
        </Suspense>
      ) : null}
    </MarcoBloques>
  );
}

/**
 * El en vivo de la pantalla con la huella con que se pintó (q2): la de `capturaDeLaPeticion`, que
 * toda lectura de la pantalla espera antes de leer (ya está resuelta cuando se llega aquí). Y con
 * quién mira, según la sesión: el personal o el jefe.
 */
export async function EnVivoDeLaPantalla({
  children,
  ...opciones
}: OpcionesEnVivo & { children: ReactNode }) {
  const { huellaEnVivo, captura, cliente } = await capturaDeLaPeticion();
  // La página ya leyó lo suyo antes de pintar el marco: si algo falló, no queda como al día.
  const huella = huellaDeLoLeido(cliente, huellaEnVivo);
  return (
    <ProveedorEnVivo
      {...opciones}
      yo={opciones.yo ?? captura.personalId}
      sesion={`${captura.personalId}|${captura.servicioId}`}
      huella={huella}
    >
      {children}
    </ProveedorEnVivo>
  );
}

async function AvisosDelPiso() {
  const [lectura, version] = await Promise.all([cargarPrioritarios(), cargarVersionPrioritarios()]);
  return (
    <VigiaPrioritarios
      version={version}
      avisos={lectura.avisos}
      activos={lectura.activos}
      ahora={lectura.generadoEn || new Date().toISOString()}
    />
  );
}

/** Esqueleto sobrio mientras llegan los datos (bloques con la forma de la pantalla). */
export function CargandoPiso({ titulo, columnas = 1 }: { titulo: string; columnas?: 1 | 3 }) {
  return (
    <Pantalla titulo={titulo} ancho={columnas === 3 ? "amplio" : "lectura"}>
      <div
        aria-busy="true"
        className={columnas === 3 ? "grid gap-6 pb-8 lg:grid-cols-3" : "flex flex-col gap-6 pb-8"}
      >
        <div className="flex flex-col gap-3">
          <Esqueleto forma="linea" etiqueta={`Cargando ${titulo}`} className="w-1/3" />
          <Esqueleto forma="bloque" className="h-16 w-full" etiqueta="" />
          <Esqueleto forma="bloque" className="h-36 w-full" etiqueta="" />
        </div>
        <div className="flex flex-col gap-3">
          <Esqueleto forma="linea" className="w-1/3" etiqueta="" />
          <Esqueleto forma="bloque" className="h-64 w-full" etiqueta="" />
        </div>
        {columnas === 3 ? (
          <div className="flex flex-col gap-3">
            <Esqueleto forma="linea" className="w-1/3" etiqueta="" />
            <Esqueleto forma="bloque" className="h-48 w-full" etiqueta="" />
          </div>
        ) : null}
      </div>
    </Pantalla>
  );
}
