"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { ipDeCabeceras } from "@/lib/acceso/canje";
import {
  codigoCoincide,
  codigoConfigurado,
  huellaCodigo,
  LARGO_MINIMO_CONTRASENA,
  LIMITE_GLOBAL,
  LIMITE_POR_IP,
} from "@/lib/acceso/primer-arranque";
import { comprobar, leer, SIN_COMPROBAR, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { pasoPendiente } from "@/lib/datos/acceso";
import { clienteServidor } from "@/lib/datos/servidor";
import { COOKIE_PERSONA } from "@/lib/navegacion/pestana";
import { claveDeIntento, registrarIntento } from "@/lib/servidor/privilegiado/acceso";
import {
  recuperacionDisponible,
  recuperarJefe,
} from "@/lib/servidor/privilegiado/recuperacion-jefe";

/**
 * Acción de /recuperar-jefe (0091): con RECUPERACION_CODIGO (un solo uso) el jefe TITULAR pone
 * una contraseña nueva y, al entrar, registra una passkey nueva (las anteriores se revocan).
 * Mismas protecciones que /instalar: código en tiempo constante, freno por IP y global, mensajes
 * genéricos y nada sensible en registros.
 */

export interface EstadoRecuperacionJefe {
  error: string | null;
}

const NO_DISPONIBLE = "La recuperación no está disponible.";
const NO_SE_PUDO = "No se pudo recuperar el acceso. Revisa el código y los datos.";
const CODIGO_GASTADO = "No se pudo terminar y el código ya se usó. Pide otro.";
const NO_SE_SABE = "No sabemos si se terminó. Si el código ya no sirve, pide otro.";

export async function recuperarAccesoJefe(
  _previo: EstadoRecuperacionJefe,
  datos: FormData,
): Promise<EstadoRecuperacionJefe> {
  const configurado = codigoConfigurado(process.env.RECUPERACION_CODIGO);
  if (!configurado) return { error: NO_DISPONIBLE };

  const texto = (k: string) => String(datos.get(k) ?? "");
  const ip = ipDeCabeceras(await headers());
  const [porIp, global] = await Promise.all([
    leer(
      registrarIntento(
        claveDeIntento("recuperar_jefe", ip),
        LIMITE_POR_IP.maximo,
        LIMITE_POR_IP.ventanaSegundos,
      ),
    ),
    leer(
      registrarIntento(
        claveDeIntento("recuperar_jefe", "global"),
        LIMITE_GLOBAL.maximo,
        LIMITE_GLOBAL.ventanaSegundos,
      ),
    ),
  ]);
  if (porIp === false || global === false)
    return { error: "Demasiados intentos. Espera unos minutos." };
  if (porIp !== true || global !== true) return { error: TEXTO_SIN_COMPROBAR };

  const huella = huellaCodigo(configurado);
  if (!(await recuperacionDisponible(huella).catch(() => false))) return { error: NO_DISPONIBLE };
  if (!codigoCoincide(texto("codigo"), configurado)) return { error: NO_SE_PUDO };

  const correo = texto("correo").trim().toLowerCase();
  const contrasena = texto("contrasena");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) return { error: "Escribe tu correo." };
  if (contrasena.length < LARGO_MINIMO_CONTRASENA)
    return { error: `La contraseña debe tener al menos ${LARGO_MINIMO_CONTRASENA} caracteres.` };
  if (contrasena !== texto("otra_vez")) return { error: "Las dos contraseñas no coinciden." };

  const recuperado = await comprobar(recuperarJefe(huella, correo, contrasena));
  if (recuperado === SIN_COMPROBAR) {
    // Pudo gastarse el código aunque no llegara la respuesta: solo se invita a repetir si todavía sirve.
    const sirve = await leer(recuperacionDisponible(huella));
    if (sirve === true) return { error: TEXTO_SIN_COMPROBAR };
    return { error: sirve === false ? CODIGO_GASTADO : NO_SE_SABE };
  }
  if (recuperado !== "ok")
    return { error: recuperado === "codigo_gastado" ? CODIGO_GASTADO : NO_SE_PUDO };

  const cliente = await clienteServidor();
  const { error } = await cliente.auth.signInWithPassword({ email: correo, password: contrasena });
  if (error) redirect("/entrar");
  // Entró otra persona: quién, lo anota la pantalla que sigue (proxy).
  (await cookies()).delete(COOKIE_PERSONA);
  redirect((await pasoPendiente(cliente)) ?? "/jefatura");
}
