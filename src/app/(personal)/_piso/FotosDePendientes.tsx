"use client";

/**
 * Lugar FIJO de la foto de un pendiente ("Ajustes tras verlo construido", 30 nov): VPO, VPA,
 * electrocardiograma, tele de tórax y radiografía de control tienen su foto a la mano aunque el
 * aviso de "Resuelto" ya se haya ido y aunque el pendiente ya esté resuelto.
 *  - Pestaña "Estudios y labs": una fila por pendiente (abierto o resuelto). Sin foto: tocar la
 *    fila abre la cámara (un toque). Con foto: tocar la fila la abre en el visor (ver, descargar,
 *    compartir registrado; el jefe la anula); la cámara discreta a la derecha agrega otra.
 *  - Tarjeta de valoraciones (VPO, VPA): "Tomar foto" o "Ver foto", en texto, sin botón gritón.
 * La foto queda ligada a su pendiente (0120, 0135). No hay borrar: "reemplazar" es agregar otra
 * y que el jefe anule la anterior, como el resto de los adjuntos.
 */
import { useEffect, useState } from "react";
import { Icono, IconoRecuadro, Lista } from "@/componentes/ui";
import { VisorAdjuntos } from "@/componentes/censo/VisorAdjuntos";
import {
  ETIQUETA_PENDIENTE,
  GRUPO_PENDIENTE,
  textoAdjunto,
  type FotosDePendiente,
  type TipoPendienteConFoto,
} from "@/lib/dominio/censo";
import { leerFotosDePendientesAccion } from "./acciones-adjuntos";
import { usePiso } from "./contexto";
import { fechaCorta, ICONO_GRUPO } from "./piezas";

/** Pendientes con foto del internamiento; se vuelve a leer al guardar o anular una foto. */
export function useFotosDePendientes(estanciaId: string) {
  const piso = usePiso();
  const [lista, setLista] = useState<FotosDePendiente[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [vuelta, setVuelta] = useState(0);
  useEffect(() => {
    let vigente = true;
    void leerFotosDePendientesAccion(estanciaId).then((r) => {
      if (!vigente) return;
      if (r.ok) {
        setLista(r.valor);
        setError(null);
      } else setError(r.error);
    });
    return () => {
      vigente = false;
    };
  }, [estanciaId, piso.versionFotos, vuelta]);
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

/** Sección de la pestaña "Estudios y labs". */
export function SeccionFotosDePendientes({
  estanciaId,
  paciente,
}: {
  estanciaId: string;
  paciente: string;
}) {
  const piso = usePiso();
  const { lista, error, recargar } = useFotosDePendientes(estanciaId);
  const [visor, setVisor] = useState<{ tipo: TipoPendienteConFoto; id: string } | null>(null);
  if (error) {
    return (
      <p className="px-4 text-pie text-texto-secundario" role="status">
        No se pudieron leer las fotos de valoraciones y estudios. {error}
      </p>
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
          const g = ICONO_GRUPO[GRUPO_PENDIENTE[f.tipo]];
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
                  fotos.length ? setVisor({ tipo: f.tipo, id: fotos[0].id }) : tomar(f)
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
      <VisorAdjuntos
        adjuntos={enVisor ? vivas(enVisor) : []}
        abierto={enVisor ? visor!.id : null}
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

/**
 * En la tarjeta de una valoración (VPO o VPA): "Tomar foto" o "Ver foto", en texto. Solo si la
 * valoración tiene su pendiente (abierto o resuelto) en este internamiento.
 */
export function FotoDeValoracion({
  item,
  estanciaId,
  paciente,
}: {
  item: FotosDePendiente | undefined;
  estanciaId: string;
  paciente: string;
}) {
  const piso = usePiso();
  const [abierto, setAbierto] = useState<string | null>(null);
  if (!item) return null;
  const fotos = vivas(item);
  const nombre = ETIQUETA_PENDIENTE[item.tipo];
  return (
    <>
      <button
        type="button"
        aria-label={fotos.length ? `Ver foto: ${nombre}` : `Tomar foto: ${nombre}`}
        onClick={() =>
          fotos.length
            ? setAbierto(fotos[0].id)
            : piso.tomarFoto({
                pendienteId: item.pendiente_id,
                estanciaId,
                tipo: item.tipo,
                paciente,
              })
        }
        className="mt-1 inline-flex items-center gap-1 self-start text-pie font-medium text-acento"
      >
        <Icono nombre="camara" tamano={13} grosor={2.2} />
        {fotos.length ? "Ver foto" : "Tomar foto"}
      </button>
      <VisorAdjuntos
        adjuntos={fotos}
        abierto={abierto}
        alCerrar={() => setAbierto(null)}
        alCambiar={setAbierto}
        esJefe={piso.esJefe}
      />
    </>
  );
}
