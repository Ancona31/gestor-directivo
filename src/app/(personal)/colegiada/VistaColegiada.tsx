"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import {
  Alerta,
  Avatar,
  Aviso,
  Boton,
  FilaLista,
  IconoRecuadro,
  Lista,
  Modal,
  useZona,
} from "@/componentes/ui";
import {
  etiquetaColegiada,
  RUTA_MI_ACCESO_COLEGIADA,
  hace,
  NOMBRE_GRUPO_COLEGIADA,
  type GrupoColegiada,
} from "@/lib/acceso/colegiada";
import { describirEquipo } from "@/lib/acceso/equipo";
import { nombreCorto } from "@/lib/acceso/nombres";
import { passkeyDisponible, registrarPasskey } from "@/lib/acceso/passkey-cliente";
import { RUTA_DESBLOQUEAR, RUTA_ENTRADA } from "@/lib/acceso/rutas-acceso";
import type { AvisoColegiada, Equipo } from "@/lib/datos/colegiada-acceso";
import { noSabemosSi } from "@/lib/dominio/quirofano/mesa/textos";
import { iniciales } from "@/lib/dominio/plantilla";
import { salirConCuidado } from "@/lib/navegacion/antes-de-salir";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { dejarPestana } from "@/lib/navegacion/pestana";
import { bloquearAhora, cerrarMiDispositivo, definirPin } from "@/lib/servidor/acceso-personal";
import { cerrarEquipoDelAviso, marcarAvisoColegiada } from "@/lib/servidor/colegiada";
import { cerrarTodosMisAccesos } from "@/lib/servidor/mi-acceso";
import { opcionesRegistroDispositivo, verificarRegistroDispositivo } from "@/lib/servidor/passkeys";
import { FlujoCrearPin } from "../_acceso/FlujoCrearPin";

export type { AvisoColegiada, Equipo };

/**
 * Vista de la persona de la colegiada (sesión de ámbito colegiada, 0810): nunca ve Piso. Su
 * bienvenida, sus avisos (equipo nuevo, código de PIN dado), el lugar reservado donde Quirófano
 * pondrá lo suyo y su acceso: cambiar PIN, huella o cara, sus equipos y bloquear (maqueta H1, en
 * corto; «Mi acceso» completo es del personal de Piso).
 *
 * `compacto` (/colegiada): sin saludo ni listas; sus avisos, lo de Quirófano y, al final, una sola
 * fila «Mi acceso» que abre el detalle (/colegiada/mi-acceso, esta misma vista sin `compacto`). Si
 * lo de Quirófano ya trae esa fila (`filaMiAcceso={false}`), solo sus avisos.
 */
export function VistaColegiada({
  nombre,
  grupo,
  servicioOrigen,
  avisos,
  equipos,
  maximoEquipos,
  tienePasskey,
  recordado,
  quirofano,
  compacto = false,
  filaMiAcceso = true,
}: {
  nombre: string;
  grupo: GrupoColegiada;
  servicioOrigen: string | null;
  avisos: AvisoColegiada[];
  equipos: Equipo[];
  /** Equipos recordados que admite su servicio (`dispositivos_por_persona`; 2 de fábrica). */
  maximoEquipos: number;
  tienePasskey: boolean;
  recordado: boolean;
  /**
   * Lo de Quirófano en el lugar reservado (Q4A: el encabezado del ciclo); sin él, el aviso de
   * espera; con `null`, nada (el detalle de «Mi acceso»).
   */
  quirofano?: ReactNode;
  /** Una sola fila «Mi acceso» al final en vez del saludo y las listas (aprobado por Ángel). */
  compacto?: boolean;
  /**
   * Con `compacto`: pinta la fila «Mi acceso». Apagada cuando lo de Quirófano ya trae la suya (el
   * inicio del médico de la colegiada), para que quede una sola.
   */
  filaMiAcceso?: boolean;
}) {
  const router = useRouter();
  const zona = useZona();
  const [ahora] = useState(() => new Date());
  const [ocupado, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);
  const [cambiarPin, setCambiarPin] = useState(false);
  const [cerrar, setCerrar] = useState<Equipo | null>(null);
  const [cerrarTodo, setCerrarTodo] = useState(false);
  const [huellaAqui, setHuellaAqui] = useState<boolean | null>(null);
  const [conHuella, setConHuella] = useState(tienePasskey);
  const recordados = equipos.length;

  useEffect(() => {
    void passkeyDisponible().then(setHuellaAqui);
  }, []);

  function aviso(a: AvisoColegiada) {
    const equipoNuevo = a.tipo === "equipo_nuevo";
    // «El moderador te dio un código…»: si no lo pidió, cierra todo (especificación §4.5).
    const codigoDado = a.tipo === "codigo_pin_dado";
    return (
      <Aviso
        key={a.id}
        tono="atencion"
        titulo={equipoNuevo ? "Equipo nuevo" : a.titulo}
        accion={
          <div className="flex flex-wrap gap-2">
            <Boton
              variante="secundario"
              tamano="compacto"
              disabled={ocupado}
              onClick={() =>
                iniciar(async () => {
                  setError(null);
                  const r = await marcarAvisoColegiada(a.id).catch(
                    siFallaLaAccion(() => ({ ok: false as const, error: noSabemosSi() })),
                  );
                  if (!r.ok) setError(r.error);
                })
              }
            >
              Fui yo
            </Boton>
            {equipoNuevo && a.sesionId ? (
              <Boton
                variante="peligro-tintado"
                tamano="compacto"
                disabled={ocupado}
                onClick={() =>
                  iniciar(async () => {
                    setError(null);
                    const r = await cerrarEquipoDelAviso(a.id, a.sesionId!).catch(
                      siFallaLaAccion(() => ({
                        ok: false as const,
                        error: noSabemosSi("se cerró ese equipo"),
                      })),
                    );
                    if (r.ok)
                      setHecho("Cerramos ese equipo. Cambia tu PIN por si alguien lo conoce.");
                    else setError(r.error);
                  })
                }
              >
                Cerrar ese equipo
              </Boton>
            ) : null}
            {codigoDado ? (
              <Boton
                variante="peligro-tintado"
                tamano="compacto"
                disabled={ocupado}
                onClick={() => setCerrarTodo(true)}
              >
                Cerrar mis accesos
              </Boton>
            ) : null}
          </div>
        }
      >
        {equipoNuevo
          ? `Entraste desde un equipo nuevo (${hace(a.creado, ahora, zona)}). ¿No fuiste tú?`
          : `${a.cuerpo ?? ""} (${hace(a.creado, ahora, zona)})`}
      </Aviso>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-8 pb-8">
      {compacto ? (
        <h1 className="sr-only">Colegiada</h1>
      ) : (
        <header className="flex flex-col items-center gap-3 pt-2 text-center">
          <Avatar texto={iniciales(nombre)} semilla={nombre} tamano="grande" />
          <div className="flex flex-col gap-1">
            <h1 className="text-titulo-1 text-balance text-texto">Hola, {nombreCorto(nombre)}</h1>
            <p className="text-subencabezado text-texto-secundario">
              {NOMBRE_GRUPO_COLEGIADA[grupo]} · {etiquetaColegiada(servicioOrigen)}
            </p>
          </div>
        </header>
      )}

      {hecho ? (
        <Aviso tono="exito" anunciar="cortes">
          {hecho}
        </Aviso>
      ) : null}
      {error ? (
        <Aviso tono="error" anunciar="urgente">
          {error}
        </Aviso>
      ) : null}

      {avisos.length ? (
        <section aria-label="Avisos" className="flex flex-col gap-3">
          {avisos.map(aviso)}
        </section>
      ) : null}

      {/* Lugar reservado: aquí pone Quirófano lo de la colegiada (calendario y compromisos). */}
      {quirofano === null ? null : quirofano ? (
        <section data-reservado-quirofano="" aria-label="Quirófano" className="flex flex-col gap-3">
          {quirofano}
        </section>
      ) : (
        <section
          data-reservado-quirofano=""
          aria-label="Quirófano"
          className="esquina-continua flex flex-col items-center gap-3 rounded-grupo bg-superficie px-6 py-8 text-center shadow-tarjeta"
        >
          <IconoRecuadro icono="calendario" color="indigo" className="size-12! rounded-[12px]!" />
          <div className="flex flex-col gap-1">
            <h2 className="text-titulo-3 text-texto">Quirófano</h2>
            <p className="text-subencabezado text-balance text-texto-secundario">
              Aquí verás lo de la colegiada en Quirófano.
            </p>
          </div>
        </section>
      )}

      {compacto ? (
        filaMiAcceso ? (
          <Lista aria-label="Mi acceso">
            <FilaLista
              icono="candado"
              colorIcono="gris"
              titulo="Mi acceso"
              detalle="PIN, huella y equipos"
              href={RUTA_MI_ACCESO_COLEGIADA}
              chevron
            />
          </Lista>
        ) : null
      ) : (
        <>
          <Lista
            titulo="Entrar"
            pie="Tu PIN son 6 números. Te sirve en un equipo nuevo, con tu nombre."
          >
            <FilaLista
              icono="candado"
              colorIcono="azul"
              titulo="Cambiar mi PIN"
              chevron
              onClick={() => {
                setError(null);
                setHecho(null);
                setCambiarPin(true);
              }}
            />
            <FilaLista
              icono="escudo"
              colorIcono="verde"
              titulo="Huella o cara en este equipo"
              valor={conHuella ? "Activada" : undefined}
              accesorio={
                conHuella || huellaAqui === false || !recordado ? undefined : (
                  <Boton
                    tamano="compacto"
                    cargando={ocupado}
                    onClick={() =>
                      iniciar(async () => {
                        setError(null);
                        const e = await registrarPasskey(
                          opcionesRegistroDispositivo,
                          verificarRegistroDispositivo,
                        ).catch(siFallaLaAccion(() => noSabemosSi("se activó")));
                        if (e) return setError(e);
                        setConHuella(true);
                        setHecho("Listo. La próxima vez abre con tu huella o cara.");
                      })
                    }
                  >
                    Activar
                  </Boton>
                )
              }
            />
          </Lista>

          <Lista
            titulo={`Mis equipos · ${recordados} de ${maximoEquipos}`}
            pie={`Puedes tener hasta ${maximoEquipos} ${maximoEquipos === 1 ? "equipo recordado" : "equipos recordados"}. Si ves uno que no reconoces, ciérralo.`}
          >
            {equipos.map((d) => (
              <FilaLista
                key={d.id}
                icono="telefono"
                colorIcono="gris"
                titulo={describirEquipo(d.navegador)}
                detalle={
                  d.esEste
                    ? `Este equipo · desde ${hace(d.creado, ahora, zona)}`
                    : `Desde ${hace(d.creado, ahora, zona)}${d.ultimoUso ? ` · usado ${hace(d.ultimoUso, ahora, zona)}` : ""}`
                }
                accesorio={
                  d.esEste ? undefined : (
                    <Boton
                      variante="peligro-tintado"
                      tamano="compacto"
                      onClick={() => setCerrar(d)}
                    >
                      Cerrar
                    </Boton>
                  )
                }
              />
            ))}
          </Lista>

          <Lista>
            <FilaLista
              icono="candado"
              colorIcono="azul"
              titulo="Bloquear ahora"
              accion
              onClick={() =>
                iniciar(async () => {
                  setError(null);
                  const listo = await bloquearAhora()
                    .then(() => true)
                    .catch(siFallaLaAccion(() => false));
                  if (!listo) return setError(noSabemosSi("se bloqueó"));
                  window.location.replace(RUTA_DESBLOQUEAR);
                })
              }
            />
          </Lista>
        </>
      )}

      <Modal
        abierto={cambiarPin}
        alCerrar={() => setCambiarPin(false)}
        titulo="Cambiar mi PIN"
        descripcion="6 números. El anterior deja de servir."
        tamano="chico"
      >
        <div className="pb-4">
          <FlujoCrearPin
            alGuardar={async (pin) => {
              const r = await definirPin(pin).catch(
                siFallaLaAccion(() => ({
                  ok: false as const,
                  error: noSabemosSi("se cambió tu PIN"),
                })),
              );
              if (!r.ok) return r.error;
              setCambiarPin(false);
              setHecho("PIN cambiado.");
              return null;
            }}
          />
        </div>
      </Modal>

      <Alerta
        abierto={cerrarTodo}
        alCerrar={() => setCerrarTodo(false)}
        titulo="¿Cerrar todos tus accesos?"
        mensaje="Se cierran tus equipos y se apaga tu PIN. Para volver a entrar, pide un código al moderador."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setCerrarTodo(false) },
          {
            etiqueta: "Cerrar todo",
            estilo: "destructiva",
            alElegir: () => {
              setCerrarTodo(false);
              salirConCuidado(() =>
                iniciar(async () => {
                  setError(null);
                  const r = await cerrarTodosMisAccesos().catch(
                    siFallaLaAccion(() => ({
                      ok: false as const,
                      error: noSabemosSi("se cerraron tus accesos"),
                    })),
                  );
                  if (!r.ok) return setError(r.error);
                  dejarPestana(RUTA_ENTRADA);
                }),
              );
            },
          },
        ]}
      />

      <Alerta
        abierto={cerrar !== null}
        alCerrar={() => setCerrar(null)}
        titulo="¿Cerrar ese equipo?"
        mensaje="Quien lo tenga dejará de entrar. Para volver a usarlo, entra con tu nombre y PIN."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setCerrar(null) },
          {
            etiqueta: "Cerrar",
            estilo: "destructiva",
            alElegir: () => {
              const d = cerrar;
              setCerrar(null);
              if (!d) return;
              iniciar(async () => {
                setError(null);
                const r = await cerrarMiDispositivo(d.id).catch(siFallaLaAccion(() => null));
                if (!r) return setError(noSabemosSi("se cerró ese equipo"));
                if (r.ok) {
                  setHecho("Equipo cerrado.");
                  router.refresh();
                } else setError("No se pudo cerrar. Vuelve a intentarlo.");
              });
            },
          },
        ]}
      />
    </div>
  );
}
