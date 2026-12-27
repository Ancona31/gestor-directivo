"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ipDeCabeceras } from "@/lib/acceso/canje";
import {
  codigoCoincide,
  codigoConfigurado,
  limpiarPrimerArranque,
  LIMITE_GLOBAL,
  LIMITE_POR_IP,
  problemaPrimerArranque,
} from "@/lib/acceso/primer-arranque";
import { leer, SIN_LEER, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { pasoPendiente } from "@/lib/datos/acceso";
import { clienteServidor } from "@/lib/datos/servidor";
import { estadoCuenta } from "@/lib/datos/sesion";
import { claveDeIntento, registrarIntento } from "@/lib/servidor/privilegiado/acceso";
import { crearPrimerArranque, hayCuentaLigada } from "@/lib/servidor/privilegiado/primer-arranque";

/**
 * Acción de /instalar (primer arranque, 0091). Solo funciona si INSTALACION_CODIGO está puesta,
 * el código tecleado coincide y la base aún no tiene ninguna cuenta ligada. Todo fallo da un
 * mensaje genérico; nada del código, del correo ni de la contraseña sale en errores ni registros.
 */

export interface EstadoPrimerArranque {
  error: string | null;
}

const NO_DISPONIBLE = "La instalación no está disponible.";
const NO_SE_PUDO = "No se pudo instalar. Revisa el código y los datos, y vuelve a intentarlo.";
/** Falló el sistema. Todo rechazo de los datos dice NO_SE_PUDO (no dice si ese correo ya tiene cuenta). */
const NO_SE_TERMINO = "No se pudo instalar. Vuelve a intentarlo.";
const DEMASIADOS = "Demasiados intentos. Espera unos minutos.";

export async function instalarPrimerArranque(
  _previo: EstadoPrimerArranque,
  datos: FormData,
): Promise<EstadoPrimerArranque> {
  const configurado = codigoConfigurado(process.env.INSTALACION_CODIGO);
  if (!configurado) return { error: NO_DISPONIBLE };

  const texto = (k: string) => String(datos.get(k) ?? "");
  const ip = ipDeCabeceras(await headers());
  // El freno cuenta TODOS los intentos (antes de mirar el código): por IP y para todo el sistema.
  const [porIp, global] = await Promise.all([
    leer(
      registrarIntento(
        claveDeIntento("primer_arranque", ip),
        LIMITE_POR_IP.maximo,
        LIMITE_POR_IP.ventanaSegundos,
      ),
    ),
    leer(
      registrarIntento(
        claveDeIntento("primer_arranque", "global"),
        LIMITE_GLOBAL.maximo,
        LIMITE_GLOBAL.ventanaSegundos,
      ),
    ),
  ]);
  if (porIp === false || global === false) return { error: DEMASIADOS };
  if (porIp !== true || global !== true) return { error: TEXTO_SIN_COMPROBAR };

  if (await hayCuentaLigada().catch(() => true)) return { error: NO_DISPONIBLE };
  if (!codigoCoincide(texto("codigo"), configurado)) return { error: NO_SE_PUDO };

  const formulario = {
    unidad: texto("unidad"),
    servicio: texto("servicio"),
    jefe: texto("jefe"),
    correo: texto("correo"),
    contrasena: texto("contrasena"),
    otraVez: texto("otra_vez"),
  };
  const problema = problemaPrimerArranque(formulario);
  if (problema) return { error: problema };
  const limpio = limpiarPrimerArranque(formulario);

  let sinRespuesta = false;
  try {
    const r = await crearPrimerArranque(limpio);
    if (r !== "ok") return { error: r === "saturado" ? DEMASIADOS : NO_SE_PUDO };
  } catch {
    sinRespuesta = true;
  }

  // Entra con lo que acaba de teclear; el siguiente paso es registrar su huella o cara.
  const cliente = await clienteServidor();
  const { error } = await cliente.auth.signInWithPassword({
    email: limpio.correo,
    password: limpio.contrasena,
  });
  if (sinRespuesta) {
    // Pudo quedar instalado aunque no llegara la respuesta: lo dice la cuenta, si entra y ya es el jefe.
    const cuenta = error ? null : await leer(estadoCuenta(cliente));
    if (!cuenta || cuenta === SIN_LEER || !cuenta.titular) {
      if (!error) await cliente.auth.signOut({ scope: "local" }).catch(() => undefined);
      return { error: NO_SE_TERMINO };
    }
  } else if (error) redirect("/entrar");
  redirect((await pasoPendiente(cliente)) ?? "/jefatura");
}
