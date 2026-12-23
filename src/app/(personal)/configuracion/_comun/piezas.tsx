import { Suspense, type ReactNode } from "react";
import { EstadoVacio, FilaLista, Lista, Pantalla } from "@/componentes/ui";
import {
  GRUPOS_PISO,
  parte,
  type ClaveParte,
  type GrupoDeParte,
} from "@/lib/navegacion/configuracion";
import { redirect } from "next/navigation";
import { leerQuien } from "../../_piso/datos";
import {
  CargandoPantalla,
  EsperaDeRuta,
  MarcoJefatura,
} from "../../jefatura/_componentes/MarcoJefatura";

export { CandadoTitular } from "./candado";

/**
 * Página de Configuración del jefe (y su suplente): el marco de siempre (la barra lateral con las
 * siete partes en escritorio; píldora y «‹ volver» en el teléfono) y la pantalla en streaming.
 */
export function PaginaDelJefe({
  activo,
  titulo,
  siNoEsJefe,
  children,
}: {
  activo: string;
  /** Para la espera mientras llegan los datos. */
  titulo: string;
  /**
   * A dónde va quien no es jefe (p. ej. el médico que abre un enlace de antes de Quirófano: a «Mi
   * servicio», como antes). Sin él, a la entrada del jefe, como el resto de Configuración.
   */
  siNoEsJefe?: string;
  children: ReactNode;
}) {
  const pagina = (
    <MarcoJefatura activo={activo}>
      <Suspense fallback={<CargandoPantalla titulo={titulo} />}>{children}</Suspense>
    </MarcoJefatura>
  );
  if (!siNoEsJefe) return pagina;
  return (
    <Suspense fallback={<EsperaDeRuta />}>
      <SoloJefe destino={siNoEsJefe}>{pagina}</SoloJefe>
    </Suspense>
  );
}

async function SoloJefe({ destino, children }: { destino: string; children: ReactNode }) {
  const quien = await leerQuien();
  if (!quien.esJefe) redirect(destino);
  return children;
}

/** Pantalla de una parte o un grupo: el título grande y, debajo, sus listas. */
export function PantallaDeConfiguracion({
  titulo,
  subtitulo,
  children,
}: {
  titulo: string;
  subtitulo?: string;
  children: ReactNode;
}) {
  return (
    <Pantalla titulo={titulo} subtitulo={subtitulo}>
      <div className="flex flex-col gap-8 pb-8">{children}</div>
    </Pantalla>
  );
}

/** Los grupos de una parte (Piso, Quirófano), cada uno a su página. */
export function ListaGrupos({
  grupos = GRUPOS_PISO,
  resumen = {},
}: {
  grupos?: readonly GrupoDeParte[];
  /** Teléfono: lo que el grupo tiene puesto, en vez de su descripción (por clave). */
  resumen?: Partial<Record<string, string>>;
}) {
  return (
    <Lista>
      {grupos.map((g) => (
        <FilaLista
          key={g.clave}
          href={g.href}
          icono={g.icono}
          colorIcono={g.color}
          titulo={g.etiqueta}
          detalle={
            resumen[g.clave] ? (
              <>
                <span className="md:hidden">{resumen[g.clave]}</span>
                <span className="max-md:hidden">{g.descripcion}</span>
              </>
            ) : (
              g.descripcion
            )
          }
        />
      ))}
    </Lista>
  );
}

/** Una parte que todavía no se construye en esta versión: su lugar, sin ajustes. */
export function ParteReservada({
  clave,
  titulo,
  valor,
}: {
  clave: ClaveParte;
  titulo: string;
  valor: string;
}) {
  const p = parte(clave);
  return (
    <PantallaDeConfiguracion titulo={p.etiqueta}>
      <Lista>
        <FilaLista icono={p.icono} colorIcono={p.color} titulo={titulo} valor={valor} />
      </Lista>
    </PantallaDeConfiguracion>
  );
}

/** Sin configuración del servicio (la crea el administrador al dar de alta el servicio). */
export function SinConfiguracion({ titulo }: { titulo: string }) {
  return (
    <Pantalla titulo={titulo}>
      <EstadoVacio
        icono="ajustes"
        titulo="El servicio aún no tiene configuración"
        descripcion="La crea el administrador al dar de alta el servicio."
      />
    </Pantalla>
  );
}
