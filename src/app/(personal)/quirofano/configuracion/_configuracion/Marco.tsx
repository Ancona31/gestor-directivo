import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { EnlaceTransicion, EstadoVacio, Pantalla, clases } from "@/componentes/ui";
import {
  leerConfiguracionQuirofano,
  type ConfiguracionQuirofano,
} from "@/lib/datos/quirofano/configuracion";
import { leerHuellaDeQuirofano } from "@/lib/datos/quirofano/en-vivo";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { sumarDias } from "@/lib/dominio/quirofano/dia";
import { RUTA_QUIROFANO, RUTA_QUIROFANO_CONFIGURACION } from "@/lib/navegacion/bloques";
import { capturaDeLaPeticion, leerQuien, type Quien } from "../../../_piso/datos";
import { CargandoPiso, MarcoPiso } from "../../../_piso/MarcoPiso";
import { Estreno } from "./Estreno";
import { SECCIONES_CONFIGURACION, type ClaveSeccion } from "./secciones";
import "@/componentes/quirofano/quirofano.css";
import "./configuracion.css";

/**
 * Marco de Configuración del quirófano (Q1P): la pantalla con sus pestañas (Salas y horario ·
 * Servicios · Festivos · Vigencias) y la puerta de entrada.
 *
 *  - Solo el jefe y su suplente (sesión de jefatura) entran; a los demás la ruta los regresa a
 *    «Mi servicio» (tampoco ven la sección en su navegación).
 *  - Configura el jefe o suplente del servicio ANFITRIÓN del quirófano de su hospital; el de otro
 *    servicio lo lee en llano y no ve nada que tocar.
 *  - Si el quirófano aún no se estrena, la primera visita lo estrena con lo de fábrica (Q1,
 *    `fn_estrenar_quirofano`) y lo dice; después se eligen los servicios del hospital.
 */

export interface ContextoConfiguracion {
  quien: Quien;
  config: ConfiguracionQuirofano | null;
  cliente: ClienteSupabase;
  /** Con qué se compara al quedar conectada en vivo (ver `EnVivoConfiguracion`). */
  vigilado: { huella: string | null; desde: string; hasta: string };
}

export async function leerContexto(): Promise<ContextoConfiguracion> {
  const quien = await leerQuien();
  if (!quien.esJefe) redirect(RUTA_QUIROFANO);
  const { cliente } = await capturaDeLaPeticion();
  // Antes que los datos: lo que cambie mientras se leen también se nota. El rango es por los cierres por
  // fecha, lo más que cuenta la huella (62 días), desde ayer: a esta hora «hoy» puede ser otro en su zona.
  const desde = sumarDias(new Date().toISOString().slice(0, 10), -1);
  const hasta = sumarDias(desde, 62);
  const huella = await leerHuellaDeQuirofano(cliente, desde, hasta);
  const config = await leerConfiguracionQuirofano(cliente);
  return { quien, config, cliente, vigilado: { huella, desde, hasta } };
}

export function Pestanas({ seccion }: { seccion: ClaveSeccion }) {
  return (
    <nav aria-label="Secciones de la configuración" className="cq-pestanas">
      {SECCIONES_CONFIGURACION.map((s) => {
        const actual = s.clave === seccion;
        const texto = (
          <>
            <span className="cq-larga">{s.etiqueta}</span>
            <span className="cq-corta" aria-hidden="true">
              {s.corta}
            </span>
          </>
        );
        if (!s.lista)
          return (
            <span
              key={s.clave}
              className="cq-pestana"
              aria-disabled="true"
              aria-label={`${s.etiqueta}: pronto`}
              title="Pronto"
            >
              {texto}
              <small>pronto</small>
            </span>
          );
        return (
          <EnlaceTransicion
            key={s.clave}
            href={s.href}
            transicion="pestana"
            aria-current={actual ? "page" : undefined}
            aria-label={s.etiqueta}
            className={clases("cq-pestana", actual && "cq-pestana-actual")}
          >
            {texto}
          </EnlaceTransicion>
        );
      })}
    </nav>
  );
}

/** La pantalla de una sección, mientras carga. */
export function CargandoConfiguracion() {
  return (
    <MarcoPiso activo={RUTA_QUIROFANO_CONFIGURACION} quien={null}>
      <CargandoPiso titulo="Configuración" />
    </MarcoPiso>
  );
}

/**
 * Pinta la sección si quien mira configura; si no, dice por qué en llano. `contenido` recibe la
 * configuración ya leída (y estrenada).
 */
export function MarcoConfiguracion({
  seccion,
  ctx,
  subtitulo,
  abierta = false,
  marco,
  children,
}: {
  seccion: ClaveSeccion;
  ctx: ContextoConfiguracion;
  subtitulo: string;
  /**
   * La sección decide quién edita (la de la colegiada: el moderador, por la base); todo jefe o
   * suplente la ve una vez estrenado el quirófano.
   */
  abierta?: boolean;
  /**
   * Otro marco para la sección (Configuración › Quirófano, entrega 2A): recibe lo que se pinta
   * (la sección o por qué no) ya dentro de `.qx .cq`. Sin él, el de siempre: Quirófano con sus
   * pestañas.
   */
  marco?: (cuerpo: ReactNode) => ReactNode;
  children: (config: ConfiguracionQuirofano) => ReactNode;
}) {
  const { quien, config } = ctx;
  let cuerpo: ReactNode;
  if (!config) {
    cuerpo = (
      <EstadoVacio
        icono="atencion"
        titulo="No se pudo abrir la configuración"
        descripcion="Tu sesión no tiene un quirófano que configurar."
      />
    );
  } else if (!config.estrenado && (config.puedeEstrenar || config.puedeConfigurar)) {
    cuerpo = <Estreno />;
  } else if (!config.estrenado) {
    cuerpo = (
      <EstadoVacio
        icono="candado"
        titulo="El quirófano aún no se estrena"
        descripcion="La primera vez lo estrena el jefe titular del servicio. Después ya lo puedes configurar."
      />
    );
  } else if (!config.puedeConfigurar && !abierta) {
    cuerpo = (
      <EstadoVacio
        icono="candado"
        titulo="Esta configuración es del servicio anfitrión"
        descripcion="Las salas, los turnos, los servicios y los festivos del hospital los configura el jefe del servicio anfitrión del quirófano o su suplente."
      />
    );
  } else {
    cuerpo = children(config);
  }
  if (marco) return marco(<div className="qx cq pb-10">{cuerpo}</div>);
  return (
    <MarcoPiso activo={RUTA_QUIROFANO_CONFIGURACION} quien={quien}>
      <Pantalla
        titulo="Configuración"
        subtitulo={subtitulo}
        ancho="amplio"
        encabezado={<Pestanas seccion={seccion} />}
      >
        <div className="qx cq pb-10">{cuerpo}</div>
      </Pantalla>
    </MarcoPiso>
  );
}

/** La página de una sección: marco de carga mientras llega lo de la base. */
export function PaginaConfiguracion({ children }: { children: ReactNode }) {
  return <Suspense fallback={<CargandoConfiguracion />}>{children}</Suspense>;
}
