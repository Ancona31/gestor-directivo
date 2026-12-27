"use client";

import { useEffect, useState, useTransition } from "react";
import { Avatar, Aviso, Boton, useZona } from "@/componentes/ui";
import { diaCorto, nombreParaTitulo } from "@/lib/acceso/accesos-jefatura";
import type { TipoCodigo } from "@/lib/acceso/codigos";
import { usarPasskey } from "@/lib/acceso/passkey-cliente";
import { estaEntregado, porQueSeMuestra, type EstadoEntrega } from "@/lib/acceso/resultado-envio";
import { iniciales } from "@/lib/dominio/plantilla";
import {
  anularCodigoDe,
  mandarCodigoAlta,
  mandarCodigoPin,
  mensajeParaCompartirCodigo,
  verCodigoEnviado,
  type CodigoMandado,
} from "@/lib/servidor/envio-codigos";
import { opcionesVerificacionCuenta, verificarCuenta } from "@/lib/servidor/passkeys";
import { useCompartir, VistaCompartir } from "./Compartir";
import {
  AvisoFugaz,
  CajaCodigo,
  CuentaRegresiva,
  Encabezado,
  FilaValor,
  GrupoValores,
  IconoGrande,
} from "./PiezasEnvio";
import { noHuboRespuesta, guardarAccion, noSabemos } from "@/lib/navegacion/acciones";

/**
 * Mandarle un código a una persona (maqueta acceso-telegram.html, secciones 4A y 5A), igual en
 * Jefatura › Accesos y en la colegiada:
 *  - «Mandar código para crear PIN nuevo» (quien ya tiene PIN): confirmar (las tres filas), huella
 *    o cara de quien lo manda, y «Código enviado…» con su cuenta regresiva de 10 minutos, «No le
 *    llegó: ver el código» y «Anular este código». Sin teléfono o sin Telegram, el código a la
 *    vista con «Compartir».
 *  - «Mandar otro código de alta» (quien aún no crea su PIN): 7 días; «Mandar código» por Telegram
 *    o «Mejor lo comparto yo». El anterior deja de servir.
 * El código en claro solo vive aquí, en memoria; para verlo después de mandarlo, el sello.
 */

export interface PersonaDelCodigo {
  id: string;
  nombre: string;
  /** «···· 0177», o null sin teléfono. */
  telefonoTapado: string | null;
}

type Vista = "confirmar" | "enviado" | "codigo";

export function MandarCodigo({
  persona,
  tipo,
  telegram,
  foto,
  alCerrar,
  alCancelar,
  alAviso,
  alImprimir,
  restablecer = false,
}: {
  persona: PersonaDelCodigo;
  tipo: TipoCodigo;
  /** ¿Está configurado el envío por Telegram? */
  telegram: boolean;
  foto?: string | null;
  alCerrar: () => void;
  /** «Cancelar» en la confirmación (de vuelta a la ficha, o cerrar). */
  alCancelar: () => void;
  alAviso: (texto: string) => void;
  /** El de alta, a la hoja impresa (respaldo). */
  alImprimir?: (codigo: string, venceEn: string) => void;
  /** Desde «Restablecer PIN» de la ficha de Jefatura: dice qué pasa con el PIN de ahora. */
  restablecer?: boolean;
}) {
  const zona = useZona();
  const [vista, setVista] = useState<Vista>("confirmar");
  const [envio, setEnvio] = useState<CodigoMandado | null>(null);
  const [codigo, setCodigo] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<
    { ok: true; mensaje: string } | { ok: false; error: string } | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  /** Aviso dentro de la hoja (mientras sigue abierta). */
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const { paso, compartir, setPaso, cerrar: cerrarPaso } = useCompartir();
  const corto = nombreParaTitulo(persona.nombre);
  const porTelegram = telegram && Boolean(persona.telefonoTapado);
  const pin = tipo === "pin";
  const lugar = pin ? "«Olvidé mi PIN»" : "«Tengo un código»";

  // El mensaje para compartir se pide en cuanto hay sello (el menú solo se abre en el toque).
  const sello = envio?.sello ?? null;
  useEffect(() => {
    if (!sello) return;
    let vivo = true;
    void mensajeParaCompartirCodigo(sello)
      .catch(noHuboRespuesta)
      .then((m) => {
        if (vivo) setMensaje(m);
      });
    return () => {
      vivo = false;
    };
  }, [sello]);

  function mandar(telegramAhora: boolean) {
    setError(null);
    iniciar(async () => {
      if (pin) {
        const e = await usarPasskey(opcionesVerificacionCuenta, verificarCuenta);
        if (e) return setError(e);
      }
      const r = pin
        ? await mandarCodigoPin(persona.id, telegramAhora).catch(noSabemos)
        : await mandarCodigoAlta(persona.id, telegramAhora).catch(noSabemos);
      if (!r.ok) return setError(r.error);
      setEnvio(r.envio);
      setCodigo(r.envio.codigo);
      setVista(
        estaEntregado(r.envio.estado as EstadoEntrega) || r.envio.estado === "pendiente"
          ? "enviado"
          : "codigo",
      );
    });
  }

  function anular() {
    setError(null);
    guardarAccion(
      iniciar,
      {
        nombre: "Anular el código",
        accion: anularCodigoDe,
        args: () => [persona.id],
        repetible: false,
      },
      (r) => {
        if (!r.ok) return setError("No se pudo anular. Vuelve a intentarlo.");
        alAviso("Código anulado. Ya no sirve.");
        alCerrar();
      },
    );
  }

  function compartirAhora() {
    setError(null);
    if (!mensaje) return setError("Preparando el mensaje… vuelve a tocar en un momento.");
    if (!mensaje.ok) return setError(mensaje.error);
    void compartir({ id: persona.id, nombre: persona.nombre, tipo }, mensaje.mensaje);
  }

  const avisoError = error ? (
    <Aviso tono="error" anunciar="urgente">
      {error}
    </Aviso>
  ) : null;

  const avisoFugaz = aviso ? <AvisoFugaz texto={aviso} alTerminar={() => setAviso(null)} /> : null;

  if (paso)
    return (
      <>
        <VistaCompartir
          paso={paso}
          alCompartir={(p, m) => void compartir(p, m)}
          alPaso={setPaso}
          alAviso={setAviso}
          alTerminar={(marcado) => {
            cerrarPaso();
            if (!marcado) return;
            // La hoja se cierra: el aviso va a la pantalla.
            alAviso("Marcado como entregado por ti.");
            alCerrar();
          }}
        />
        {avisoFugaz}
      </>
    );

  if (vista === "confirmar") {
    return (
      <div className="flex flex-col gap-6 pb-4" data-vista-codigo="confirmar">
        <Encabezado
          arriba={
            <Avatar
              texto={iniciales(persona.nombre)}
              semilla={persona.id}
              tamano="grande"
              foto={foto}
            />
          }
          titulo={
            pin
              ? `¿${restablecer ? "Dar" : "Mandar"} un código a ${corto}?`
              : `¿Mandar otro código a ${corto}?`
          }
        />
        <GrupoValores>
          <FilaValor
            etiqueta="Sirve para"
            valor={pin ? "Crear un PIN nuevo" : "Su primer ingreso"}
          />
          <FilaValor etiqueta="Dura" valor={pin ? "10 minutos, una vez" : "7 días, una vez"} />
          <FilaValor
            etiqueta="Le llega por"
            valor={
              porTelegram
                ? `Telegram · ${persona.telefonoTapado}`
                : persona.telefonoTapado
                  ? "Tú se lo compartes"
                  : "Tú se lo compartes (sin teléfono)"
            }
          />
        </GrupoValores>
        <p className="-mt-3 px-4 text-pie text-texto-secundario">
          {pin && restablecer
            ? "Antes de darlo, confirma que es quien te lo pide. Su PIN de ahora sirve hasta que cree el nuevo. Tú no ves ni escribes ninguno de los dos."
            : pin
              ? "Antes de mandarlo, confirma que es quien te lo pide. Queda registrado quién lo mandó y cuándo, y se le avisa en sus equipos."
              : "Su código anterior deja de servir."}
        </p>
        {avisoError}
        <div className="flex flex-col gap-2.5">
          {pin ? (
            <Boton
              ancho="completo"
              tamano="grande"
              icono="huella"
              cargando={ocupado}
              textoCargando="Confirmando…"
              onClick={() => mandar(porTelegram)}
            >
              Confirmar con huella o cara
            </Boton>
          ) : porTelegram ? (
            <>
              <Boton
                ancho="completo"
                tamano="grande"
                cargando={ocupado}
                onClick={() => mandar(true)}
              >
                Mandar código
              </Boton>
              <Boton
                ancho="completo"
                variante="secundario"
                icono="compartir"
                disabled={ocupado}
                onClick={() => mandar(false)}
              >
                Mejor lo comparto yo
              </Boton>
            </>
          ) : (
            <Boton
              ancho="completo"
              tamano="grande"
              cargando={ocupado}
              onClick={() => mandar(false)}
            >
              Crear código
            </Boton>
          )}
          <Boton ancho="completo" variante="plano" onClick={alCancelar}>
            Cancelar
          </Boton>
        </div>
      </div>
    );
  }

  if (!envio) return null;
  const vence = pin ? (
    <CuentaRegresiva hasta={envio.venceEn} />
  ) : (
    <p className="text-center text-subencabezado text-texto-secundario">
      Sirve una vez y vence el {diaCorto(envio.venceEn, new Date(), zona)}.
    </p>
  );

  if (vista === "enviado") {
    return (
      <div className="flex flex-col gap-6 pb-4" data-vista-codigo="enviado">
        <Encabezado
          arriba={<IconoGrande icono="cheque" tono="verde" />}
          titulo={`Código enviado a ${corto}`}
        >
          Por Telegram al {envio.telefonoTapado}. Lo escribe en {lugar}.
        </Encabezado>
        {vence}
        {pin ? <Aviso tono="info">Se le avisó en sus equipos y queda en su registro.</Aviso> : null}
        {avisoError}
        <div className="flex flex-col gap-2.5">
          <Boton ancho="completo" tamano="grande" onClick={alCerrar}>
            Listo
          </Boton>
          <Boton
            ancho="completo"
            variante="secundario"
            cargando={ocupado}
            onClick={() =>
              iniciar(async () => {
                setError(null);
                const r = await verCodigoEnviado(envio.sello).catch(noHuboRespuesta);
                if (!r.ok) return setError(r.error);
                setCodigo(r.codigo);
                setVista("codigo");
              })
            }
          >
            No le llegó: ver el código
          </Boton>
          <Boton ancho="completo" variante="plano" disabled={ocupado} onClick={anular}>
            Anular este código
          </Boton>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5 pb-4" data-vista-codigo="codigo">
      <Encabezado titulo={`Código para ${corto}`}>
        {porQueSeMuestra(envio.estado as EstadoEntrega)}
      </Encabezado>
      {codigo ? <CajaCodigo codigo={codigo} /> : null}
      {vence}
      <p className="-mt-2 px-2 text-center text-pie text-balance text-texto-secundario">
        Díctaselo, enséñale la pantalla o compártelo. Lo escribe en {lugar}.
      </p>
      {avisoError}
      <div className="flex flex-col gap-2.5">
        <Boton
          ancho="completo"
          tamano="grande"
          variante="secundario"
          icono="compartir"
          onClick={compartirAhora}
        >
          Compartir
        </Boton>
        {!pin && alImprimir && codigo ? (
          <Boton
            ancho="completo"
            variante="secundario"
            icono="imprimir"
            onClick={() => alImprimir(codigo, envio.venceEn)}
          >
            Imprimir hoja (1)
          </Boton>
        ) : null}
        <Boton ancho="completo" tamano="grande" onClick={alCerrar}>
          Listo
        </Boton>
        <Boton ancho="completo" variante="plano" disabled={ocupado} onClick={anular}>
          Anular este código
        </Boton>
      </div>
      {avisoFugaz}
    </div>
  );
}
