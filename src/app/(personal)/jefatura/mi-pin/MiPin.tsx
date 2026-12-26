"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Alerta, Aviso, Boton, FilaLista, Lista, Modal, Pantalla } from "@/componentes/ui";
import { usarPasskey } from "@/lib/acceso/passkey-cliente";
import {
  cuandoIntento,
  esPinJefe,
  explicacionSinPin,
  MENSAJE_LARGO_PIN_JEFE,
  MENSAJE_PIN_OBVIO,
  pinObvio,
  type IntentoPin,
  type MotivoSinPin,
} from "@/lib/acceso/pin-jefe";
import { salirDeLaCuenta } from "@/app/(personal)/_acceso/salir-de-la-cuenta";
import { opcionesVerificacionCuenta, verificarCuenta } from "@/lib/servidor/passkeys";
import {
  definirPinJefe,
  desbloquearPinJefe,
  quitarPinJefe,
  verAvisoPinJefe,
} from "@/lib/servidor/pin-jefe";
import { CampoPin } from "../../_acceso/CampoPin";
import { salirConCuidado } from "@/lib/navegacion/antes-de-salir";
import { RUTA_PARTE } from "@/lib/navegacion/configuracion";
import { noHuboRespuesta, fallaDeAccionCallada, guardarAccion } from "@/lib/navegacion/acciones";

/**
 * PIN de la cuenta del jefe: crear, cambiar, quitar, intentos y desbloquear. `sinPin`: en esta
 * sesión no se puede usar (0603) y la pantalla dice por qué y qué hacer.
 */
export function MiPin({
  sinPin = null,
  tienePin,
  conPasskey,
  intentos,
  bloqueoTotal,
}: {
  sinPin?: MotivoSinPin | null;
  tienePin: boolean;
  conPasskey: boolean;
  intentos: IntentoPin[];
  bloqueoTotal: boolean;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [quitar, setQuitar] = useState(false);
  const [pin, setPin] = useState("");
  const [otraVez, setOtraVez] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const [ahora] = useState(() => new Date());

  // Lo que está a la vista ya se vio: el aviso no vuelve a salir al confirmar con la passkey.
  const sinVer = intentos.some((i) => i.sinVer > 0);
  useEffect(() => {
    if (conPasskey && sinVer) void verAvisoPinJefe().catch(fallaDeAccionCallada);
  }, [conPasskey, sinVer]);

  const bloqueado = bloqueoTotal || intentos.some((i) => i.bloqueadoHasta);

  function confirmar() {
    setError(null);
    iniciar(async () => {
      const e = await usarPasskey(opcionesVerificacionCuenta, verificarCuenta);
      if (e) return setError(e);
      router.refresh();
    });
  }

  function guardar() {
    setError(null);
    if (!esPinJefe(pin)) return setError(MENSAJE_LARGO_PIN_JEFE);
    if (pinObvio(pin)) return setError(MENSAJE_PIN_OBVIO);
    if (pin !== otraVez) return setError("Los dos PIN no coinciden.");
    iniciar(async () => {
      const r = await definirPinJefe(pin).catch(noHuboRespuesta);
      if (!r.ok) return setError(r.error);
      setAbierto(false);
      setPin("");
      setOtraVez("");
      setHecho(tienePin ? "PIN cambiado." : "PIN creado. Ya puedes usarlo en la computadora.");
      router.refresh();
    });
  }

  return (
    <Pantalla
      titulo="PIN de la computadora"
      subtitulo="Para entrar sin sacar el teléfono"
      volver={{ href: RUTA_PARTE.cuenta, etiqueta: "Mi cuenta", soloTelefono: true }}
    >
      <div className="flex flex-col gap-8 pb-8">
        {hecho ? (
          <Aviso tono="exito" anunciar="cortes">
            {hecho}
          </Aviso>
        ) : null}

        {sinPin ? (
          <div className="flex flex-col gap-4">
            <Aviso tono={sinPin === "fallo" ? "error" : "info"}>{explicacionSinPin(sinPin)}</Aviso>
            {sinPin === "fallo" ? (
              <Boton tamano="grande" ancho="completo" onClick={() => router.refresh()}>
                Volver a intentar
              </Boton>
            ) : sinPin === "sin_contrasena" ? (
              <Boton
                tamano="grande"
                ancho="completo"
                cargando={ocupado}
                onClick={() =>
                  salirConCuidado(() =>
                    guardarAccion(
                      iniciar,
                      {
                        nombre: "Cerrar sesión",
                        accion: salirDeLaCuenta,
                        args: () => [],
                        repetible: true,
                        sinValor: true,
                      },
                      () => undefined,
                    ),
                  )
                }
              >
                Salir y entrar con mi contraseña
              </Boton>
            ) : null}
          </div>
        ) : !conPasskey ? (
          <div className="flex flex-col gap-4">
            <Aviso tono="info">
              Para crear, cambiar o desbloquear tu PIN, confirma primero con tu teléfono, huella o
              cara. Con el PIN no se cambia el PIN.
            </Aviso>
            {error ? (
              <Aviso tono="error" anunciar="urgente">
                {error}
              </Aviso>
            ) : null}
            <Boton
              tamano="grande"
              ancho="completo"
              icono="escudo"
              cargando={ocupado}
              onClick={confirmar}
            >
              Confirmar con huella o cara
            </Boton>
          </div>
        ) : (
          <>
            <Lista
              titulo="Tu PIN"
              pie="4 o 6 números que no sean fáciles de adivinar (nada de 1234, 123456, 0000, 1212, 2580 ni años). Si ya tienes uno de 4, sigue sirviendo. En la computadora lo pones en lugar de usar el teléfono, siempre después de tu contraseña. Si alguien lo intenta 5 veces en un equipo, se bloquea 10 minutos ahí; tu huella o cara siguen funcionando."
            >
              <FilaLista
                icono="candado"
                colorIcono="verde"
                titulo={tienePin ? "Cambiar mi PIN" : "Crear mi PIN"}
                onClick={() => {
                  setError(null);
                  setAbierto(true);
                }}
              />
              {tienePin ? (
                <FilaLista
                  accion
                  destructiva
                  titulo="Quitar mi PIN"
                  onClick={() => setQuitar(true)}
                />
              ) : null}
            </Lista>

            {intentos.length ? (
              <Lista
                titulo="Intentos fallidos · 30 días"
                pie="Solo llega al PIN quien ya puso tu contraseña. Si no fuiste tú, cambia tu contraseña y tu PIN."
              >
                {intentos.map((i) => (
                  <FilaLista
                    key={`${i.equipo}-${i.ultimo}`}
                    icono={i.bloqueadoHasta ? "candado" : "telefono"}
                    colorIcono={i.bloqueadoHasta ? "naranja" : "gris"}
                    titulo={i.equipo}
                    detalle={`${i.veces === 1 ? "1 vez" : `${i.veces} veces`} · la última ${cuandoIntento(i.ultimo, i.zona, ahora)}`}
                    valor={
                      i.bloqueadoHasta ? (
                        <span className="font-semibold text-naranja-texto">Bloqueado</span>
                      ) : undefined
                    }
                  />
                ))}
                {bloqueado ? (
                  <FilaLista
                    accion
                    titulo={bloqueoTotal ? "Volver a encender mi PIN" : "Desbloquear mi PIN"}
                    onClick={() =>
                      guardarAccion(
                        iniciar,
                        {
                          nombre: "Desbloquear mi PIN",
                          accion: desbloquearPinJefe,
                          args: () => [],
                          repetible: false,
                        },
                        (r) => {
                          if (!r.ok) return setError(r.error);
                          setHecho("PIN desbloqueado en todos tus equipos.");
                          router.refresh();
                        },
                      )
                    }
                  />
                ) : null}
              </Lista>
            ) : null}
            {error && !abierto ? (
              <Aviso tono="error" anunciar="urgente">
                {error}
              </Aviso>
            ) : null}
          </>
        )}
      </div>

      <Modal
        abierto={abierto}
        alCerrar={() => setAbierto(false)}
        titulo={tienePin ? "Cambiar mi PIN" : "Crear mi PIN"}
        tamano="chico"
        cerrarConVelo={!ocupado}
        acciones={
          <>
            <Boton tamano="grande" cargando={ocupado} textoCargando="Guardando…" onClick={guardar}>
              Guardar PIN
            </Boton>
            <Boton variante="gris" tamano="grande" onClick={() => setAbierto(false)}>
              Cancelar
            </Boton>
          </>
        }
      >
        <form
          className="flex flex-col gap-4 pt-1"
          onSubmit={(e) => {
            e.preventDefault();
            guardar();
          }}
        >
          {/* 4 o 6 números (0821): se guarda con el botón, así que no hace falta elegir el largo. */}
          <CampoPin
            etiqueta="PIN nuevo"
            valor={pin}
            alCambiar={setPin}
            largo={6}
            ayuda="4 o 6 números."
            autoFocus
          />
          <CampoPin
            etiqueta="Escríbelo otra vez"
            valor={otraVez}
            alCambiar={setOtraVez}
            largo={6}
            error={error}
          />
          <button type="submit" hidden aria-hidden tabIndex={-1} />
        </form>
      </Modal>

      <Alerta
        abierto={quitar}
        alCerrar={() => setQuitar(false)}
        icono="candado"
        tonoIcono="rojo"
        titulo="¿Quitar tu PIN?"
        mensaje="En la computadora tendrás que confirmar con tu teléfono, huella o cara."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setQuitar(false) },
          {
            etiqueta: "Quitar",
            estilo: "destructiva",
            alElegir: () => {
              setQuitar(false);
              guardarAccion(
                iniciar,
                {
                  nombre: "Quitar mi PIN",
                  accion: quitarPinJefe,
                  args: () => [],
                  repetible: false,
                },
                (r) => {
                  if (!r.ok) return setError(r.error);
                  setHecho("PIN quitado.");
                  router.refresh();
                },
              );
            },
          },
        ]}
      />
    </Pantalla>
  );
}
