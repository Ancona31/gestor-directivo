import { Suspense, type ReactNode } from "react";
import { BurbujaIcono, EstadoVacio, FilaLista, Icono, Lista, Pantalla } from "@/componentes/ui";
import {
  GRUPOS_PISO,
  parte,
  type ClaveParte,
  type GrupoPiso,
} from "@/lib/navegacion/configuracion";
import { CargandoPantalla, MarcoJefatura } from "../../jefatura/_componentes/MarcoJefatura";

/**
 * Página de Configuración del jefe (y su suplente): el marco de siempre (la barra lateral con las
 * siete partes en escritorio; píldora y «‹ volver» en el teléfono) y la pantalla en streaming.
 */
export function PaginaDelJefe({
  activo,
  titulo,
  children,
}: {
  activo: string;
  /** Para la espera mientras llegan los datos. */
  titulo: string;
  children: ReactNode;
}) {
  return (
    <MarcoJefatura activo={activo}>
      <Suspense fallback={<CargandoPantalla titulo={titulo} />}>{children}</Suspense>
    </MarcoJefatura>
  );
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

/** Lo que cambia solo el jefe titular: candado con su burbuja (al pasar el cursor o al tocarlo). */
export function CandadoTitular() {
  return (
    <BurbujaIcono
      titulo="Solo el jefe titular"
      texto="Tú lo ves; lo cambia el jefe titular."
      datos={{ "data-candado-titular": "" }}
    >
      <Icono nombre="candado" tamano={16} titulo="Solo el jefe titular" />
    </BurbujaIcono>
  );
}

/** Los grupos de la parte Piso, cada uno a su página. */
export function ListaGruposPiso({ grupos = GRUPOS_PISO }: { grupos?: readonly GrupoPiso[] }) {
  return (
    <Lista>
      {grupos.map((g) => (
        <FilaLista
          key={g.clave}
          href={g.href}
          icono={g.icono}
          colorIcono={g.color}
          titulo={g.etiqueta}
          detalle={g.descripcion}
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
