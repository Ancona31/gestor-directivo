/**
 * Parámetros versionados del servicio que el jefe edita (configuracion_servicio, 0002/0016).
 * Cada cambio crea una versión nueva en configuracion_historial (disparador de 0002).
 *
 * Solo se ofrecen los umbrales cuyo valor de fábrica coincide con lo que decidió el dueño o que
 * él pidió editables (decisiones del 28-nov-2026, especificación del censo §16). Los que la
 * tercera ronda sustituyó (TP, INR, TTPa, plaquetas, lista de regiones de control de Hb) NO se
 * muestran hasta que la base tenga los valores nuevos: editarlos aquí confundiría.
 *
 * Incapacidades (E-18, entrevista 3): se quitan del censo; sus umbrales (incapacidad_aviso_1_dias,
 * incapacidad_aviso_2_dias, incapacidad_prolongada_dias) siguen guardados en la base, sin
 * mostrarse ni alertar. Si se ocupan, se agregan después.
 */

export interface DefinicionUmbral {
  clave: string;
  titulo: string;
  grupo: "Clínicos" | "Alertas de tiempo" | "Quirófano y turnos";
  unidad: string;
  minimo: number;
  maximo: number;
  paso: number;
  ayuda?: string;
}

export const UMBRALES_EDITABLES: DefinicionUmbral[] = [
  {
    clave: "hb_minima_cirugia",
    titulo: "Hemoglobina para operar",
    grupo: "Clínicos",
    unidad: "g/dL",
    minimo: 6,
    maximo: 14,
    paso: 0.5,
    ayuda: "Por debajo se pinta en rojo. Nunca bloquea.",
  },
  {
    clave: "hb_critica_posquirurgica",
    titulo: "Valorar transfusión",
    grupo: "Clínicos",
    unidad: "g/dL",
    minimo: 5,
    maximo: 12,
    paso: 0.5,
    ayuda: "Hemoglobina posquirúrgica por debajo de este valor.",
  },
  {
    clave: "edad_valoracion_prequirurgica",
    titulo: "Pedir VPO (medicina interna) desde",
    grupo: "Clínicos",
    unidad: "años",
    minimo: 18,
    maximo: 90,
    paso: 1,
    ayuda:
      "O con cualquier enfermedad crónica. La preanestésica (VPA) se pide a todo paciente con protocolo.",
  },
  {
    clave: "estancia_prolongada_dias",
    titulo: "Estancia prolongada",
    grupo: "Clínicos",
    unidad: "días",
    minimo: 1,
    maximo: 60,
    paso: 1,
  },
  {
    clave: "estancia_esperada_default_dias",
    titulo: "Estancia esperada sin diagnóstico",
    grupo: "Clínicos",
    unidad: "días",
    minimo: 1,
    maximo: 60,
    paso: 1,
  },
  {
    clave: "alerta_listo_alta_dias",
    titulo: "Listo para alta sin egreso",
    grupo: "Alertas de tiempo",
    unidad: "días",
    minimo: 1,
    maximo: 30,
    paso: 1,
  },
  {
    clave: "alerta_en_evolucion_dias",
    titulo: "En evolución",
    grupo: "Alertas de tiempo",
    unidad: "días",
    minimo: 1,
    maximo: 30,
    paso: 1,
  },
  {
    clave: "reloj_cadera_amarillo_h",
    titulo: "Fractura de cadera: amarillo",
    grupo: "Alertas de tiempo",
    unidad: "horas",
    minimo: 1,
    maximo: 240,
    paso: 1,
    ayuda: "Desde el ingreso a piso.",
  },
  {
    clave: "reloj_cadera_rojo_h",
    titulo: "Fractura de cadera: rojo",
    grupo: "Alertas de tiempo",
    unidad: "horas",
    minimo: 1,
    maximo: 240,
    paso: 1,
  },
  {
    clave: "interconsulta_sin_respuesta_dias",
    titulo: "Interconsulta sin respuesta",
    grupo: "Alertas de tiempo",
    unidad: "días",
    minimo: 1,
    maximo: 30,
    paso: 1,
  },
  {
    clave: "suspendida_sin_reprogramar_dias",
    titulo: "Suspendida sin reprogramar",
    grupo: "Alertas de tiempo",
    unidad: "días",
    minimo: 1,
    maximo: 60,
    paso: 1,
  },
  {
    clave: "cirugia_sin_cierre_h",
    titulo: "Cirugía sin cierre",
    grupo: "Alertas de tiempo",
    unidad: "horas",
    minimo: 1,
    maximo: 168,
    paso: 1,
  },
  {
    clave: "turnos_aviso_inactividad_min",
    titulo: "Turnos: ¿sigues aquí?",
    grupo: "Quirófano y turnos",
    unidad: "min",
    minimo: 5,
    maximo: 120,
    paso: 5,
  },
];

/** Valor numérico de un umbral en el jsonb guardado (o null si falta o no es número). */
export function valorUmbral(umbrales: unknown, clave: string): number | null {
  if (!umbrales || typeof umbrales !== "object") return null;
  const v = (umbrales as Record<string, unknown>)[clave];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** Error del valor propuesto para un umbral, o null si sirve. */
export function errorUmbral(def: DefinicionUmbral, valor: number): string | null {
  if (!Number.isFinite(valor)) return "Escribe un número.";
  if (valor < def.minimo || valor > def.maximo)
    return `Debe estar entre ${def.minimo} y ${def.maximo} ${def.unidad}.`;
  const pasos = (valor - def.minimo) / def.paso;
  if (Math.abs(pasos - Math.round(pasos)) > 1e-9) return `Usa saltos de ${def.paso}.`;
  return null;
}

/** Camas censables: entero positivo (check de 0016); vacío = sin configurar. */
export function errorCamas(valor: number | null): string | null {
  if (valor === null) return null;
  if (!Number.isInteger(valor) || valor < 1 || valor > 999)
    return "Escribe un número de camas de 1 a 999.";
  return null;
}
