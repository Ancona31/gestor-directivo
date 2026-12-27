/**
 * Todo lo que la app deja guardado en el navegador, y de quién es:
 *  - «persona»: es de quien lo dejó. Se borra al salir y cuando entra otra persona (pestana.ts).
 *    Con `escrito`, es algo que dejó a medias: no se borra sin decirlo.
 *  - «equipo»: es del aparato (cómo se ve, qué se instaló) y no dice nada de nadie. Se queda.
 *
 * Una llave nueva se anota aquí antes de usarla: `casilla()` solo acepta estas (el tipo) y
 * llaves.test.ts no deja usar el almacenamiento por otro lado. Lo que no esté anotado cuenta como de
 * la persona. Un `*` final es «lo que siga»: `embudo:*`.
 *
 * Lo que un módulo guarda en memoria no se anota: es siempre de la persona, y se va porque salir o
 * cambiar de persona carga la página completa.
 */
export const LLAVES = [
  // El pase de visita, para «Volver»: dirección y cama.
  { llave: "argus.pase.retorno", en: "sesion", de: "persona" },
  // Lo capturado a medias en los embudos y en qué borrador se iba.
  { llave: "embudo:*", en: "sesion", de: "persona", escrito: true },
  { llave: "gd:borradores:*", en: "sesion", de: "persona", escrito: true },
  { llave: "gd:reanudar", en: "sesion", de: "persona" },
  // De dónde venía, para «Volver a…» en Configuración.
  { llave: "gd-ubicacion-trabajo", en: "sesion", de: "persona" },
  // La solicitud externa que se mandó y aún no se sabe si llegó.
  { llave: "gd:externa:envio", en: "sesion", de: "persona", escrito: true },
  // Algo suyo no terminó de guardarse.
  { llave: "gd_foto_sin_terminar", en: "sesion", de: "persona", escrito: true },
  { llave: "gd_sin_terminar", en: "sesion", de: "persona", escrito: true },
  // La colegiada ya abrió su mesa en esta visita.
  { llave: "colegiada:mesa-abierta", en: "sesion", de: "persona" },
  // La entrada del paciente, sin cuenta: su sesión firmada, sin su nombre. Se va al cerrar la pestaña.
  { llave: "argus:atencion", en: "sesion", de: "persona" },
  // El aviso «Reprogramar» de un paciente que ya cerró, con su motivo.
  { llave: "argus:reprogramar-cerrada:*", en: "local", de: "persona" },

  // Se borró algo a medias al salir en otra pestaña y falta decirlo: ni de quién ni qué.
  { llave: "gd:se-borro", en: "sesion", de: "equipo" },
  // Recargas por versión nueva: a cuál y cuándo, para no repetirlas sin fin.
  { llave: "gestor:recarga-hacia", en: "sesion", de: "equipo" },
  { llave: "gestor:recarga-version", en: "sesion", de: "equipo" },
  // Efectos y transiciones que aguanta este aparato.
  { llave: "gd_efectos", en: "local", de: "equipo" },
  { llave: "gd_efectos_medido", en: "local", de: "equipo" },
  { llave: "gd_vt_captura_lenta", en: "local", de: "equipo" },
  // Paneles abiertos o plegados en esta pantalla.
  { llave: "gd_barra_angosta", en: "local", de: "equipo" },
  { llave: "gd_barra_amplia", en: "local", de: "equipo" },
  // Los módulos que alguien dejó cerrados en la barra lateral. Lleva su id interno (sin nombre) para
  // que en la computadora del piso cada quien encuentre lo suyo: por eso se queda al cambiar de persona.
  { llave: "gd_barra_modulos:*", en: "local", de: "equipo" },
  { llave: "gd_mesa_panel", en: "local", de: "equipo" },
  { llave: "gd_mesa_equilibrio", en: "local", de: "equipo" },
  { llave: "gd_mi_servicio_panel", en: "local", de: "equipo" },
  { llave: "gd:ficha-secciones", en: "local", de: "equipo" },
  // Computadora fija o que se lleva en el recorrido, y el papel de su impresora.
  { llave: "argus.modo.aparato", en: "local", de: "equipo" },
  { llave: "argus.aviso-papel.v1", en: "local", de: "equipo" },
  // La programación pública no tiene cuenta: sus palomitas son del equipo que la abre.
  { llave: "argus-programacion-capturadas", en: "local", de: "equipo" },

  // Archivos fijos de la app: la página «Sin conexión» y el lector de cartilla.
  { llave: "gestor-sin-conexion-v2", en: "cache", de: "equipo" },
  { llave: "gestor-ocr-v1", en: "cache", de: "equipo" },
] as const satisfies readonly {
  llave: string;
  en: "sesion" | "local" | "cache";
  de: "persona" | "equipo";
  escrito?: true;
}[];

type Anotada = Exclude<(typeof LLAVES)[number], { en: "cache" }>["llave"];
type Abierta<T extends string> = T extends `${infer Inicio}*` ? `${Inicio}${string}` : T;
/** Una llave anotada de sessionStorage o localStorage. */
export type Llave = Abierta<Anotada>;

/** Cómo está anotada, o null si nadie la anotó. */
export function anotada(llave: string): {
  llave: string;
  en: "sesion" | "local" | "cache";
  de: "persona" | "equipo";
  escrito?: true;
} | null {
  return (
    LLAVES.find((x) =>
      x.llave.endsWith("*") ? llave.startsWith(x.llave.slice(0, -1)) : x.llave === llave,
    ) ?? null
  );
}
