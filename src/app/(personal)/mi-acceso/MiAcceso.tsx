"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  Alerta,
  Aviso,
  Boton,
  FilaLista,
  Insignia,
  Lista,
  Modal,
  Pantalla,
} from "@/componentes/ui";
import { describirEquipo } from "@/lib/acceso/equipo";
import { LARGO_PIN, MENSAJE_PIN_NO_COINCIDE, problemaPinNuevo } from "@/lib/acceso/pin";
import { RUTA_TEMA } from "@/lib/acceso/rutas-acceso";
import { fechaHoraMerida } from "@/lib/dominio/fechas";
import { bloquearAhora, cerrarMiDispositivo, definirPin } from "@/lib/servidor/acceso-personal";
import { CampoPin } from "../_acceso/CampoPin";

interface Dispositivo {
  id: string;
  navegador: string | null;
  creado: string;
  ultimoUso: string | null;
  esEste: boolean;
}

/** Mi acceso: PIN personal, dispositivos propios y bloquear ahora. */
export function MiAcceso({
  tienePin,
  dispositivos,
}: {
  tienePin: boolean;
  dispositivos: Dispositivo[];
}) {
  const router = useRouter();
  const [pinAbierto, setPinAbierto] = useState(false);
  const [pin, setPin] = useState("");
  const [otraVez, setOtraVez] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);
  const [cerrar, setCerrar] = useState<Dispositivo | null>(null);
  const [ocupado, iniciar] = useTransition();

  function guardarPin() {
    setError(null);
    const problema = problemaPinNuevo(pin);
    if (problema) return setError(problema);
    if (pin !== otraVez) return setError(MENSAJE_PIN_NO_COINCIDE);
    iniciar(async () => {
      const r = await definirPin(pin);
      if (!r.ok) return setError(r.error);
      setPinAbierto(false);
      setPin("");
      setOtraVez("");
      setHecho(tienePin ? "PIN cambiado." : "PIN creado.");
      router.refresh();
    });
  }

  return (
    <Pantalla titulo="Mi acceso" volver={{ href: "/hoy", etiqueta: "Resumen" }}>
      <div className="flex flex-col gap-8 pb-8">
        {hecho ? (
          <Aviso tono="exito" anunciar="cortes">
            {hecho}
          </Aviso>
        ) : null}
        <Lista
          titulo="PIN personal"
          pie="Tu PIN son 6 números. Te sirve en un equipo nuevo y en la computadora del piso."
        >
          <FilaLista
            icono="escudo"
            colorIcono="verde"
            titulo={tienePin ? "Cambiar mi PIN" : "Crear mi PIN"}
            onClick={() => {
              setError(null);
              setPinAbierto(true);
            }}
          />
        </Lista>

        <Lista titulo="Apariencia" pie="Color del modo claro, intensidad y claro u oscuro.">
          <FilaLista href={RUTA_TEMA} icono="luna" colorIcono="indigo" titulo="Tema" />
        </Lista>

        <Lista
          titulo="Mis dispositivos"
          pie="Si ves uno que no reconoces, ciérralo y avisa a tu jefe de servicio."
        >
          {dispositivos.map((d) => (
            <FilaLista
              key={d.id}
              icono="telefono"
              colorIcono="gris"
              titulo={
                <span className="flex flex-wrap items-center gap-2">
                  <span>{describirEquipo(d.navegador)}</span>
                  {d.esEste ? <Insignia tono="gris">Este</Insignia> : null}
                </span>
              }
              detalle={`Desde el ${fechaHoraMerida(new Date(d.creado))}`}
              accesorio={
                d.esEste ? undefined : (
                  <Boton variante="peligro-tintado" tamano="compacto" onClick={() => setCerrar(d)}>
                    Cerrar
                  </Boton>
                )
              }
            />
          ))}
        </Lista>

        <Lista>
          <FilaLista
            accion
            titulo="Bloquear ahora"
            onClick={() =>
              iniciar(async () => {
                await bloquearAhora();
                window.location.replace("/desbloquear");
              })
            }
          />
        </Lista>
      </div>

      <Modal
        abierto={pinAbierto}
        alCerrar={() => setPinAbierto(false)}
        titulo={tienePin ? "Cambiar mi PIN" : "Crear mi PIN"}
        tamano="chico"
        cerrarConVelo={!ocupado}
        acciones={
          <>
            <Boton
              tamano="grande"
              cargando={ocupado}
              textoCargando="Guardando…"
              onClick={guardarPin}
            >
              Guardar PIN
            </Boton>
            <Boton variante="gris" tamano="grande" onClick={() => setPinAbierto(false)}>
              Cancelar
            </Boton>
          </>
        }
      >
        <div className="flex flex-col gap-4 pt-1">
          <CampoPin
            etiqueta="PIN nuevo"
            valor={pin}
            alCambiar={setPin}
            largo={LARGO_PIN}
            autoFocus
          />
          <CampoPin
            etiqueta="Escríbelo otra vez"
            valor={otraVez}
            alCambiar={setOtraVez}
            largo={LARGO_PIN}
            error={error}
          />
        </div>
      </Modal>

      <Alerta
        abierto={cerrar !== null}
        alCerrar={() => setCerrar(null)}
        icono="telefono"
        tonoIcono="rojo"
        titulo="¿Cerrar ese dispositivo?"
        mensaje="Quien lo tenga dejará de entrar. Para volver a usarlo necesitarás un enlace nuevo de tu jefe."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setCerrar(null) },
          {
            etiqueta: "Cerrar",
            estilo: "destructiva",
            alElegir: () => {
              const d = cerrar;
              setCerrar(null);
              if (d)
                iniciar(async () => {
                  await cerrarMiDispositivo(d.id);
                  setHecho("Dispositivo cerrado.");
                  router.refresh();
                });
            },
          },
        ]}
      />
    </Pantalla>
  );
}
