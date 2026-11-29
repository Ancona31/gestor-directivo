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
import { clienteServidor } from "@/lib/datos/servidor";
import { estadoCuenta, pasoDeCuenta } from "@/lib/datos/sesion";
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
    registrarIntento(
      claveDeIntento("primer_arranque", ip),
      LIMITE_POR_IP.maximo,
      LIMITE_POR_IP.ventanaSegundos,
    ).catch(() => false),
    registrarIntento(
      claveDeIntento("primer_arranque", "global"),
      LIMITE_GLOBAL.maximo,
      LIMITE_GLOBAL.ventanaSegundos,
    ).catch(() => false),
  ]);
  if (!porIp || !global) return { error: "Demasiados intentos. Espera unos minutos." };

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

  try {
    await crearPrimerArranque(limpio);
  } catch {
    return { error: NO_SE_PUDO };
  }

  // Entra con lo que acaba de teclear; el siguiente paso es registrar su huella o cara.
  const cliente = await clienteServidor();
  const { error } = await cliente.auth.signInWithPassword({
    email: limpio.correo,
    password: limpio.contrasena,
  });
  if (error) redirect("/entrar");
  const cuenta = await estadoCuenta(cliente).catch(() => null);
  redirect((cuenta && pasoDeCuenta(cuenta)) ?? "/jefatura");
}
