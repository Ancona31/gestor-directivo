"use client";

import { useMemo, useState } from "react";
import { LectorCartilla } from "@/componentes/cartilla/LectorCartilla";
import { Aviso, Pantalla, Selector, Tarjeta } from "@/componentes/ui";
import { leerConFalso, leerConLectorLocal, precargarLectorLocal } from "@/lib/cartilla/cliente";
import { ESCENARIOS_FALSOS, type EscenarioFalso } from "@/lib/cartilla/falso";
import type { DatosConfirmadosCartilla } from "@/lib/cartilla/tipos";

type Proveedor = "local" | "local-tesseract" | "local-paddle" | EscenarioFalso;

/**
 * Muestra del lector de cartilla (datos ficticios, sin sesión: no audita). Por omisión usa el
 * proveedor falso; "Lector local" corre el OCR real en este navegador con las cartillas de
 * prueba de src/lib/cartilla/__fixtures__/.
 */
export function MuestraLector() {
  const [proveedor, setProveedor] = useState<Proveedor>("limpia");
  const [confirmado, setConfirmado] = useState<DatosConfirmadosCartilla | null>(null);
  const [aMano, setAMano] = useState(false);
  const [vuelta, setVuelta] = useState(0);

  const leer = useMemo(
    () =>
      proveedor === "local"
        ? leerConLectorLocal({ auditar: false })
        : proveedor === "local-tesseract"
          ? leerConLectorLocal({ auditar: false, motor: "tesseract" })
          : proveedor === "local-paddle"
            ? leerConLectorLocal({ auditar: false, motor: "paddle" })
            : leerConFalso(proveedor),
    [proveedor],
  );

  const reiniciar = () => {
    setConfirmado(null);
    setAMano(false);
    setVuelta((v) => v + 1);
  };

  return (
    <Pantalla
      titulo="Lector de cartilla"
      subtitulo="Muestra con datos ficticios. No se guarda nada."
      volver={{ href: "/muestra", etiqueta: "Galería" }}
    >
      <div className="mx-auto flex w-full max-w-md flex-col gap-5 pb-10">
        <Selector
          etiqueta="Proveedor de la muestra"
          value={proveedor}
          onChange={(e) => {
            setProveedor(e.target.value as Proveedor);
            reiniciar();
          }}
          opciones={[
            ...ESCENARIOS_FALSOS.map((e) => ({
              valor: e.escenario,
              etiqueta: `Falso: ${e.etiqueta}`,
            })),
            { valor: "local", etiqueta: "Lector local (OCR en este navegador)" },
            { valor: "local-tesseract", etiqueta: "Lector local: Tesseract" },
            { valor: "local-paddle", etiqueta: "Lector local: PaddleOCR (evaluación)" },
          ]}
        />
        {confirmado ? (
          <Tarjeta titulo="Datos confirmados" descripcion="Así pasarían al embudo de ingreso.">
            <dl
              className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-cuerpo"
              data-prueba="confirmado"
            >
              <dt className="text-texto-secundario">Nombre</dt>
              <dd className="text-texto">{confirmado.nombre}</dd>
              <dt className="text-texto-secundario">NSS</dt>
              <dd className="text-texto tabular-nums">{confirmado.nss}</dd>
              <dt className="text-texto-secundario">Agregado</dt>
              <dd className="text-texto tabular-nums">{confirmado.agregado}</dd>
            </dl>
          </Tarjeta>
        ) : aMano ? (
          <Aviso titulo="Escribir a mano">
            Aquí seguiría el embudo con los campos vacíos (lo construye el equipo del ingreso).
          </Aviso>
        ) : (
          <LectorCartilla
            key={`${proveedor}-${vuelta}`}
            leer={leer}
            alAbrirCamara={
              leer.motorLocal ? () => precargarLectorLocal(leer.motorLocal) : undefined
            }
            onConfirmar={setConfirmado}
            onEscribirAMano={() => setAMano(true)}
          />
        )}
        {confirmado || aMano ? (
          <button type="button" className="text-cuerpo text-acento" onClick={reiniciar}>
            Empezar de nuevo
          </button>
        ) : null}
      </div>
    </Pantalla>
  );
}
