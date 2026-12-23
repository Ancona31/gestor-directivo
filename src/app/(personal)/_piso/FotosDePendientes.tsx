"use client";

/**
 * Lugar FIJO de la foto de un pendiente ("Ajustes tras verlo construido", 30 nov): VPO, VPA,
 * electrocardiograma, tele de tórax y radiografía de control tienen su foto a la mano aunque el
 * aviso de "Resuelto" ya se haya ido y aunque el pendiente ya esté resuelto.
 *  - Pestaña "Estudios y labs": una fila por pendiente (abierto o resuelto). Sin foto: tocar la
 *    fila abre la cámara (un toque). Con foto: tocar la fila abre la más reciente en el visor de
 *    fotos (f1: se desliza a las demás; descargar, compartir registrado; el jefe la anula); la
 *    cámara discreta a la derecha agrega otra.
 * La foto queda ligada a su pendiente (0120, 0135). No hay borrar: "reemplazar" es agregar otra
 * y que el jefe anule la anterior, como el resto de los adjuntos.
 */
import { useEffect, useState } from "react";
import { Icono, IconoRecuadro, Lista } from "@/componentes/ui";
import { VisorFotos } from "@/componentes/censo/fotos/Galeria";
import {
  ETIQUETA_PENDIENTE,
  textoAdjunto,
  type FotosDePendiente,
  type TipoPendienteConFoto,
} from "@/lib/dominio/censo";
import { cuadrosDeFotos } from "@/lib/dominio/evolucion-fotos";
import { leerFotosDePendientesAccion } from "./acciones-adjuntos";
import { usePiso } from "./contexto";
import { useVersionEnVivo } from "./EnVivo";
import { ErrorDeLectura, sinRespuesta } from "./HistorialPendientes";
import { fechaCorta, iconoDePendiente } from "./piezas";

/** Pendientes con foto del internamiento; se vuelve a leer al guardar o anular una foto. */
export function useFotosDePendientes(estanciaId: string) {
  const piso = usePiso();
  // En vivo (l1): también cuando alguien del servicio cambia algo de ESTE paciente.
  const vivo = useVersionEnVivo(estanciaId);
  const [lista, setLista] = useState<FotosDePendiente[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [vuelta, setVuelta] = useState(0);
  useEffect(() => {
    let vigente = true;
    // Sin red la acción rechaza: sin este catch la sección se quedaba vacía y sin aviso.
    leerFotosDePendientesAccion(estanciaId).then(
      (r) => {
        if (!vigente) return;
        if (r.ok) {
          setLista(r.valor);
          setError(null);
        } else setError(r.error);
      },
      (e: unknown) => {
        const m = sinRespuesta(e);
        if (vigente) setError(m);
      },
    );
    return () => {
      vigente = false;
    };
  }, [estanciaId, piso.versionFotos, vuelta, vivo]);
  return { lista, error, recargar: () => setVuelta((v) => v + 1) };
}

const vivas = (f: FotosDePendiente) => f.fotos.filter((a) => !a.anulado_en);

/** "Resuelto 30 nov · 1 foto" / "Pendiente · sin foto". */
function detalle(f: FotosDePendiente) {
  const n = vivas(f).length;
  const estado =
    f.estado === "resuelto" && f.cerrado_en ? `Resuelto ${fechaCorta(f.cerrado_en)}` : "Pendiente";
  return `${estado} · ${n === 0 ? "sin foto" : n === 1 ? "1 foto" : `${n} fotos`}`;
}

/**
 * Sección del bloque «Estudios» de la tarjeta. Recibe la lectura de quien la contiene (la tarjeta
 * ya la hace para las placas): una sola lectura por paciente.
 */
export function SeccionFotosDePendientes({
  estanciaId,
  paciente,
  fotos,
}: {
  estanciaId: string;
  paciente: string;
  fotos: ReturnType<typeof useFotosDePendientes>;
}) {
  const piso = usePiso();
  const { lista, error, recargar } = fotos;
  const [visor, setVisor] = useState<{ tipo: TipoPendienteConFoto; id: string } | null>(null);
  if (error) {
    return (
      <ErrorDeLectura
        que="las fotos de valoraciones y estudios"
        error={error}
        alReintentar={recargar}
      />
    );
  }
  if (!lista || lista.length === 0) return null;
  const tomar = (f: FotosDePendiente) =>
    piso.tomarFoto({ pendienteId: f.pendiente_id, estanciaId, tipo: f.tipo, paciente });
  const enVisor = visor
    ? (lista.find((f) => f.tipo === visor.tipo && vivas(f).some((a) => a.id === visor.id)) ?? null)
    : null;
  return (
    <>
      <Lista titulo="Fotos de valoraciones y estudios">
        {lista.map((f) => {
          const g = iconoDePendiente(f.tipo);
          const fotos = vivas(f);
          const nombre = ETIQUETA_PENDIENTE[f.tipo];
          return (
            <li
              key={f.pendiente_id}
              data-foto-pendiente={f.tipo}
              className="relative flex min-h-fila items-center gap-3 pr-2 pl-4 after:absolute after:right-0 after:bottom-0 after:left-[3.6rem] after:h-px after:bg-separador after:content-[''] last:after:hidden"
            >
              <IconoRecuadro icono={g.icono} color={g.color} />
              <button
                type="button"
                onClick={() =>
                  fotos.length
                    ? setVisor({ tipo: f.tipo, id: cuadrosDeFotos(fotos, {}).at(-1)!.clave })
                    : tomar(f)
                }
                aria-label={fotos.length ? `Ver foto: ${nombre}` : `Tomar foto: ${nombre}`}
                className="flex min-w-0 flex-1 items-center gap-2 py-[11px] text-left"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-cuerpo text-texto">{nombre}</span>
                  <span className="truncate text-subencabezado text-texto-secundario">
                    {detalle(f)}
                  </span>
                </span>
                <span className="shrink-0 text-subencabezado font-medium text-acento">
                  {fotos.length ? "Ver" : "Tomar foto"}
                </span>
              </button>
              {fotos.length ? (
                <button
                  type="button"
                  aria-label={`Agregar otra foto: ${nombre}`}
                  title="Agregar otra foto"
                  onClick={() => tomar(f)}
                  className="boton-resorte relative inline-flex size-9 shrink-0 items-center justify-center rounded-full text-texto-secundario after:absolute after:-inset-1 after:content-[''] hover:bg-relleno"
                >
                  <Icono nombre="camara" tamano={17} grosor={2.1} />
                </button>
              ) : null}
            </li>
          );
        })}
      </Lista>
      <VisorFotos
        cuadros={enVisor ? cuadrosDeFotos(vivas(enVisor), {}) : []}
        abierto={enVisor ? visor!.id : null}
        nombre={enVisor ? ETIQUETA_PENDIENTE[enVisor.tipo] : undefined}
        alCerrar={() => setVisor(null)}
        alCambiar={(id) => setVisor((v) => (v ? { ...v, id } : v))}
        esJefe={piso.esJefe}
        alAnular={(a) => {
          setVisor(null);
          recargar();
          piso.avisar({
            titulo: "Foto anulada",
            mensaje: textoAdjunto(a),
            icono: "deshacer",
            tono: "acento",
          });
        }}
      />
    </>
  );
}
