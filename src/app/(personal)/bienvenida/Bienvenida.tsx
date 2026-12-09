"use client";

import { useEffect, useState, useTransition } from "react";
import { Aviso, Boton, IconoRecuadro } from "@/componentes/ui";
import { nombreCorto } from "@/lib/acceso/nombres";
import { passkeyDisponible, registrarPasskey } from "@/lib/acceso/passkey-cliente";
import { definirPin } from "@/lib/servidor/acceso-personal";
import { opcionesRegistroDispositivo, verificarRegistroDispositivo } from "@/lib/servidor/passkeys";
import { FlujoCrearPin } from "../_acceso/FlujoCrearPin";

/**
 * Pasos del primer ingreso, en orden (maqueta C1). La tanda 3 inserta «foto» entre «crear» y
 * «huella» (PasoFoto, obligatoria para residentes): solo se agrega aquí y su pantalla abajo.
 */
const PASOS = ["crear", "huella", "listo"] as const;
type Paso = (typeof PASOS)[number];

function despuesDe(paso: Paso): Paso {
  return PASOS[Math.min(PASOS.indexOf(paso) + 1, PASOS.length - 1)];
}

export function Bienvenida({
  nombre,
  destino,
  recordado,
  tienePasskey,
}: {
  nombre: string;
  /** A dónde sigue al terminar (/hoy para el personal). */
  destino: string;
  recordado: boolean;
  tienePasskey: boolean;
}) {
  const [paso, setPaso] = useState<Paso>("crear");
  const [disponible, setDisponible] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();

  useEffect(() => {
    void passkeyDisponible().then(setDisponible);
  }, []);

  /** Al siguiente paso; la huella se salta si este equipo ya la tiene o no la permite. */
  function avanzar(desde: Paso) {
    let siguiente = despuesDe(desde);
    if (siguiente === "huella" && (tienePasskey || disponible === false))
      siguiente = despuesDe(siguiente);
    setError(null);
    setPaso(siguiente);
  }

  const empezar = () => window.location.replace(destino);

  return (
    <div key={paso} className="flex animate-paso-adelante flex-col gap-6">
      {paso === "crear" ? (
        <>
          <div className="flex flex-col gap-1.5 text-center">
            <h1 className="text-titulo-1 text-texto">Crea tu PIN</h1>
            <p className="text-subencabezado text-texto-secundario">
              6 números. Con él entras en un equipo nuevo y en la computadora del piso.
            </p>
          </div>
          <FlujoCrearPin
            alGuardar={async (pin) => {
              const r = await definirPin(pin);
              if (!r.ok) return r.error;
              avanzar("crear");
              return null;
            }}
          />
        </>
      ) : null}

      {paso === "huella" ? (
        <>
          <div className="flex flex-col items-center gap-3 pt-4 text-center">
            <IconoRecuadro icono="escudo" color="azul" className="size-14! rounded-[14px]!" />
            <h1 className="text-titulo-1 text-texto">Abrir con huella o cara en este teléfono</h1>
            <p className="text-subencabezado text-texto-secundario">
              Así no tendrás que escribir tu PIN aquí. Tu huella no sale de tu teléfono.
            </p>
          </div>
          {error ? (
            <Aviso tono="error" anunciar="urgente">
              {error}
            </Aviso>
          ) : null}
          <div className="flex flex-col gap-2.5">
            <Boton
              tamano="grande"
              ancho="completo"
              cargando={ocupado}
              onClick={() =>
                iniciar(async () => {
                  const e = await registrarPasskey(
                    opcionesRegistroDispositivo,
                    verificarRegistroDispositivo,
                  );
                  if (e) setError(e);
                  else avanzar("huella");
                })
              }
            >
              Activar
            </Boton>
            <Boton variante="plano" ancho="completo" onClick={() => avanzar("huella")}>
              Ahora no
            </Boton>
          </div>
        </>
      ) : null}

      {paso === "listo" ? (
        <>
          <div className="flex flex-col items-center gap-3 pt-4 text-center">
            <IconoRecuadro icono="cheque" color="verde" className="size-14! rounded-[14px]!" />
            <h1 className="text-titulo-1 text-texto">Listo, {nombreCorto(nombre)}</h1>
            <p className="text-subencabezado text-texto-secundario">
              {recordado
                ? "Este teléfono queda recordado. Mañana entras con un toque."
                : "Al cerrar la app tendrás que volver a poner tu PIN."}
            </p>
          </div>
          <Boton tamano="grande" ancho="completo" onClick={empezar}>
            Empezar
          </Boton>
        </>
      ) : null}
    </div>
  );
}
