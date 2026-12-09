"use client";

import { useState, useTransition } from "react";
import { Alerta, Aviso, FilaLista, Lista } from "@/componentes/ui";
import { usarPasskey } from "@/lib/acceso/passkey-cliente";
import { fechaHoraMerida } from "@/lib/dominio/fechas";
import {
  anularCodigos,
  darCodigoPin,
  nuevoCodigoAlta,
  type ResultadoCodigoJefe,
} from "@/lib/servidor/codigos-jefatura";
import { opcionesVerificacionCuenta, verificarCuenta } from "@/lib/servidor/passkeys";

type Codigo = { tipo: "alta" | "pin"; codigo: string; venceEn: string };

/**
 * Códigos de un solo uso desde la ficha de la persona (punto de uso mínimo hasta Jefatura ›
 * Accesos, tanda 3): el código de la hoja para que cree su PIN (primer ingreso o código vencido) y
 * el de 10 minutos para quien olvidó su PIN y no trae su teléfono, confirmando con la huella o
 * cara del jefe o del suplente. El código se ve una sola vez, aquí.
 */
export function CodigosDeAcceso({ personaId, nombre }: { personaId: string; nombre: string }) {
  const [codigo, setCodigo] = useState<Codigo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmarPin, setConfirmarPin] = useState(false);
  const [ocupado, iniciar] = useTransition();

  function mostrar(tipo: Codigo["tipo"], r: ResultadoCodigoJefe) {
    if (r.ok) {
      setCodigo({ tipo, codigo: r.codigo, venceEn: r.venceEn });
      setError(null);
    } else setError(r.error);
  }

  return (
    <>
      <Lista
        titulo="Códigos de acceso"
        pie="Sirven una sola vez y solo para alguien que ya está en la plantilla. No dan de alta a nadie."
      >
        {codigo ? (
          <>
            <FilaLista
              icono="sello"
              colorIcono={codigo.tipo === "pin" ? "indigo" : "azul"}
              titulo={
                <span
                  className="font-mono text-titulo-3 tracking-[0.12em]"
                  aria-label={codigo.codigo.split("").join(" ")}
                >
                  {codigo.codigo}
                </span>
              }
              detalle={
                codigo.tipo === "pin"
                  ? `Para crear un PIN nuevo · vence a las ${fechaHoraMerida(new Date(codigo.venceEn))}`
                  : `Para crear su PIN · válido hasta el ${fechaHoraMerida(new Date(codigo.venceEn))}`
              }
            />
            <FilaLista
              accion
              destructiva
              titulo="Anular este código"
              deshabilitada={ocupado}
              onClick={() =>
                iniciar(async () => {
                  const r = await anularCodigos(personaId);
                  if (r.ok) setCodigo(null);
                  else setError("No se pudo anular. Vuelve a intentarlo.");
                })
              }
            />
          </>
        ) : null}
        <FilaLista
          accion
          titulo="Código para crear su PIN"
          deshabilitada={ocupado}
          onClick={() => iniciar(async () => mostrar("alta", await nuevoCodigoAlta(personaId)))}
        />
        <FilaLista
          accion
          titulo="Dar código para crear PIN nuevo…"
          deshabilitada={ocupado}
          onClick={() => {
            setError(null);
            setConfirmarPin(true);
          }}
        />
      </Lista>
      {error ? (
        <Aviso tono="error" anunciar="urgente">
          {error}
        </Aviso>
      ) : null}
      <Alerta
        abierto={confirmarPin}
        alCerrar={() => setConfirmarPin(false)}
        icono="sello"
        titulo={`¿Dar un código a ${nombre}?`}
        mensaje="Sirve para crear un PIN nuevo. Dura 10 minutos, una vez. Se le avisa y queda registrado quién lo dio y cuándo. Dáselo en persona."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setConfirmarPin(false) },
          {
            etiqueta: "Confirmar con huella o cara",
            alElegir: () => {
              setConfirmarPin(false);
              iniciar(async () => {
                const e = await usarPasskey(opcionesVerificacionCuenta, verificarCuenta);
                if (e) return setError(e);
                mostrar("pin", await darCodigoPin(personaId));
              });
            },
          },
        ]}
      />
    </>
  );
}
