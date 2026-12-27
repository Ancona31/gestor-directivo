"use client";

import { useEffect, useState, useTransition } from "react";
import { Avatar, Aviso, Boton, IconoRecuadro } from "@/componentes/ui";
import { diaCorto } from "@/lib/acceso/mis-equipos";
import { nombreCorto } from "@/lib/acceso/nombres";
import { passkeyDisponible, registrarPasskey } from "@/lib/acceso/passkey-cliente";
import { iniciales } from "@/lib/dominio/plantilla";
import { definirPin } from "@/lib/servidor/acceso-personal";
import { migrarMiEquipo } from "@/lib/servidor/mi-acceso";
import { opcionesRegistroDispositivo, verificarRegistroDispositivo } from "@/lib/servidor/passkeys";
import { FlujoCrearPin } from "../_acceso/FlujoCrearPin";
import { FotoGuardada, PasoFoto } from "../_acceso/PasoFoto";
import { noHuboRespuesta, noSabemos } from "@/lib/navegacion/acciones";

/**
 * Pasos del primer ingreso (maqueta C1) y de la transición desde el enlace de antes (maqueta L), en
 * orden. «aviso» solo en la transición; «foto» solo para la gente de Piso (obligatoria para
 * residentes); la huella se salta si el equipo ya la tiene o no la permite.
 */
const PASOS = ["aviso", "crear", "foto", "huella", "listo"] as const;
type Paso = (typeof PASOS)[number] | "despues";

/**
 * - primer_ingreso: entró con el código de su hoja (o su PIN se apagó): PIN → foto → huella → listo.
 * - transicion: abrió su enlace de antes y aún no tiene PIN de 6: aviso → PIN → foto → huella → listo;
 *   al crear el PIN, el teléfono pasa al acceso nuevo (app.fn_migrar_mi_equipo).
 * - por_empezar: ya creó su PIN y su primer día no llega: solo ve cuándo entra.
 * - foto: residente sin foto (se la quitaron o no la puso): solo «Tu foto» y a su pantalla.
 */
export type ModoBienvenida = "primer_ingreso" | "transicion" | "foto" | "por_empezar";

export function Bienvenida({
  modo,
  nombre,
  personaId,
  destino,
  recordado: recordadoInicial,
  tienePasskey,
  foto,
  enlacesHasta,
  empieza = null,
  sinPiso = false,
}: {
  modo: ModoBienvenida;
  nombre: string;
  personaId?: string;
  /** A dónde sigue al terminar (/hoy para el personal). */
  destino: string;
  recordado: boolean;
  tienePasskey: boolean;
  /** Paso «Tu foto»: null si a esta persona no le toca (no es de Piso). */
  foto: { obligatoria: boolean } | null;
  /** Transición: el día en que se apagan los enlaces (AAAA-MM-DD). */
  enlacesHasta?: string | null;
  /** Su primer día (AAAA-MM-DD) si aún no llega: hasta entonces no entra. */
  empieza?: string | null;
  /**
   * De la colegiada o un proveedor de material (0819): no usa Piso, así que su PIN no es «también
   * para la computadora del piso».
   */
  sinPiso?: boolean;
}) {
  const paraQueSirve = sinPiso
    ? "6 números. Con él entras en un equipo nuevo."
    : "6 números. Con él entras en un equipo nuevo y en la computadora del piso.";
  const [paso, setPaso] = useState<Paso>(
    modo === "transicion"
      ? "aviso"
      : modo === "foto"
        ? "foto"
        : modo === "por_empezar"
          ? "listo"
          : "crear",
  );
  const [disponible, setDisponible] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recordado, setRecordado] = useState(recordadoInicial);
  /** URL de la foto recién guardada (para «Foto guardada» en el paso siguiente). */
  const [fotoNueva, setFotoNueva] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const transicion = modo === "transicion";
  const fecha = enlacesHasta ? diaCorto(enlacesHasta) : null;

  useEffect(() => {
    void passkeyDisponible().then(setDisponible);
  }, []);

  /** El paso que sigue a `desde`, saltando los que no le tocan. */
  function siguienteDe(desde: Paso): Paso {
    let i = PASOS.indexOf(desde as (typeof PASOS)[number]);
    for (;;) {
      i = Math.min(i + 1, PASOS.length - 1);
      const p = PASOS[i];
      if (p === "aviso" && !transicion) continue;
      if (p === "foto" && !foto) continue;
      if (p === "huella" && (tienePasskey || disponible === false)) continue;
      return p;
    }
  }

  function avanzar(desde: Paso) {
    setError(null);
    // «Foto guardada» se muestra solo en el paso que sigue a la foto.
    if (desde !== "foto") setFotoNueva(null);
    setPaso(siguienteDe(desde));
  }

  const empezar = () => window.location.replace(destino);

  const encabezado = (titulo: string, texto: string) => (
    <div className="flex flex-col gap-1.5 text-center">
      <h1 className="text-titulo-1 text-balance text-texto">{titulo}</h1>
      <p className="text-subencabezado text-pretty text-texto-secundario">{texto}</p>
    </div>
  );

  const avisoError = error ? (
    <Aviso tono="error" anunciar="urgente">
      {error}
    </Aviso>
  ) : null;

  return (
    <div key={paso} className="flex flex-1 animate-paso-adelante flex-col gap-6">
      {paso === "aviso" ? (
        <>
          <div className="flex flex-col items-center gap-3 pt-4 text-center">
            <IconoRecuadro icono="reloj" color="naranja" className="size-14! rounded-[14px]!" />
            <h1 className="text-titulo-1 text-balance text-texto">
              {fecha ? `Los enlaces se van a apagar el ${fecha}` : "Los enlaces se van a apagar"}
            </h1>
            <p className="text-subencabezado text-pretty text-texto-secundario">
              Crea tu PIN ahora (1 minuto). Después entrarás con tu nombre y PIN, o con tu huella.
            </p>
          </div>
          <div className="mt-auto flex flex-col gap-2.5">
            <Boton tamano="grande" ancho="completo" onClick={() => avanzar("aviso")}>
              Crear mi PIN ahora
            </Boton>
            <Boton variante="plano" ancho="completo" onClick={() => setPaso("despues")}>
              Después
            </Boton>
          </div>
        </>
      ) : null}

      {paso === "despues" ? (
        <>
          <div className="flex flex-col items-center gap-3 pt-4 text-center">
            <IconoRecuadro icono="reloj" color="gris" className="size-14! rounded-[14px]!" />
            <h1 className="text-titulo-1 text-balance text-texto">Entraste con tu enlace</h1>
            <p className="text-subencabezado text-pretty text-texto-secundario">
              Te lo volveremos a pedir la próxima vez.{" "}
              {fecha
                ? `El ${fecha} el enlace deja de servir.`
                : "Pronto el enlace dejará de servir."}
            </p>
          </div>
          <Boton tamano="grande" ancho="completo" className="mt-auto" onClick={empezar}>
            Continuar
          </Boton>
        </>
      ) : null}

      {paso === "crear" ? (
        <>
          {transicion ? (
            <div className="flex flex-col items-center gap-3 text-center">
              <Avatar texto={iniciales(nombre)} semilla={personaId} tamano="grande" />
              {encabezado(`Crea tu PIN, ${nombreCorto(nombre)}`, paraQueSirve)}
            </div>
          ) : (
            encabezado("Crea tu PIN", paraQueSirve)
          )}
          {avisoError}
          <FlujoCrearPin
            alGuardar={async (pin) => {
              const r = await definirPin(pin).catch(noHuboRespuesta);
              if (!r.ok) return r.error;
              if (transicion) {
                // El teléfono del enlace pasa al acceso nuevo (recordado si hay lugar en sus 2).
                const m = await migrarMiEquipo().catch(noSabemos);
                if (!m.ok) return m.error;
                setRecordado(m.recordado);
              }
              avanzar("crear");
              return null;
            }}
          />
        </>
      ) : null}

      {paso === "foto" && foto ? (
        <PasoFoto
          nombre={nombre}
          semilla={personaId}
          obligatoria={foto.obligatoria}
          alTerminar={({ foto: url }) => {
            if (modo === "foto") return empezar();
            setFotoNueva(url);
            avanzar("foto");
          }}
        />
      ) : null}

      {paso === "huella" ? (
        <>
          <div className="flex flex-col items-center gap-3 pt-4 text-center">
            {fotoNueva ? (
              <FotoGuardada nombre={nombre} semilla={personaId} foto={fotoNueva} />
            ) : (
              <IconoRecuadro icono="huella" color="azul" className="size-14! rounded-[14px]!" />
            )}
            <h1 className="text-titulo-1 text-balance text-texto">
              Abrir con huella o cara en este teléfono
            </h1>
            <p className="text-subencabezado text-pretty text-texto-secundario">
              {transicion
                ? "Así no tendrás que escribir tu PIN aquí."
                : "Así no tendrás que escribir tu PIN aquí. Tu huella no sale de tu teléfono."}
            </p>
          </div>
          {avisoError}
          <div className="mt-auto flex flex-col gap-2.5">
            <Boton
              tamano="grande"
              ancho="completo"
              icono="huella"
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
            {/* Si la huella no tocó, la foto recién puesta se confirma aquí (maqueta, paso 5). */}
            {fotoNueva ? (
              <FotoGuardada nombre={nombre} semilla={personaId} foto={fotoNueva} />
            ) : (
              <IconoRecuadro icono="cheque" color="verde" className="size-14! rounded-[14px]!" />
            )}
            <h1 className="text-titulo-1 text-balance text-texto">
              {transicion ? "Listo" : `Listo, ${nombreCorto(nombre)}`}
            </h1>
            <p className="text-subencabezado text-pretty text-texto-secundario">
              {transicion ? "Ya no necesitas tu enlace. " : ""}
              {empieza
                ? `Ya tienes tu PIN. Podrás entrar desde el ${diaCorto(empieza)}, tu primer día.`
                : recordado
                  ? transicion
                    ? "Este teléfono queda recordado."
                    : "Este teléfono queda recordado. Mañana entras con un toque."
                  : "Al cerrar la app tendrás que volver a poner tu PIN."}
            </p>
          </div>
          {empieza ? null : (
            <Boton tamano="grande" ancho="completo" className="mt-auto" onClick={empezar}>
              Empezar
            </Boton>
          )}
        </>
      ) : null}
    </div>
  );
}
