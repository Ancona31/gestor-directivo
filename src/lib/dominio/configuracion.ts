/**
 * Parámetros versionados del servicio que el jefe edita (configuracion_servicio, 0002/0016).
 * Cada cambio crea una versión nueva en configuracion_historial (disparador de 0002).
 *
 * Solo se ofrecen los umbrales cuyo valor de fábrica coincide con lo que decidió el dueño o que
 * él pidió editables (decisiones del 28-nov-2026, especificación del censo §16). Los que la
 * tercera ronda sustituyó (TP, INR, TTPa, plaquetas, lista de regiones de control de Hb) NO se
 * muestran hasta que la base tenga los valores nuevos: editarlos aquí confundiría.
 */

export interface DefinicionUmbral {
  clave: string;
  titulo: string;
  grupo: "Clínicos" | "Alertas de tiempo" | "Incapacidades" | "Quirófano y turnos";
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
    titulo: "Pedir valoración desde",
    grupo: "Clínicos",
    unidad: "años",
    minimo: 18,
    maximo: 90,
    paso: 1,
    ayuda: "O con cualquier enfermedad crónica.",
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
    clave: "incapacidad_aviso_1_dias",
    titulo: "Primer aviso",
    grupo: "Incapacidades",
    unidad: "días",
    minimo: 1,
    maximo: 365,
    paso: 1,
  },
  {
    clave: "incapacidad_aviso_2_dias",
    titulo: "Segundo aviso",
    grupo: "Incapacidades",
    unidad: "días",
    minimo: 1,
    maximo: 365,
    paso: 1,
  },
  {
    clave: "incapacidad_prolongada_dias",
    titulo: "Incapacidad prolongada",
    grupo: "Incapacidades",
    unidad: "días",
    minimo: 1,
    maximo: 365,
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

export interface ConfigQuirofano {
  matutino: string;
  vespertino: string;
  tiempoMuertoMin: number;
  cirugiasPorTurno: number;
}

/** Lee configuracion_servicio.quirofano (forma de 0002). */
export function leerQuirofano(valor: unknown): ConfigQuirofano {
  const v = (valor && typeof valor === "object" ? valor : {}) as Record<string, unknown>;
  const turnos = (v.turnos && typeof v.turnos === "object" ? v.turnos : {}) as Record<
    string,
    unknown
  >;
  return {
    matutino: typeof turnos.matutino === "string" ? turnos.matutino : "08:00",
    vespertino: typeof turnos.vespertino === "string" ? turnos.vespertino : "14:00",
    tiempoMuertoMin: typeof v.tiempo_muerto_min === "number" ? v.tiempo_muerto_min : 45,
    cirugiasPorTurno:
      typeof v.cirugias_por_turno_sin_aviso === "number" ? v.cirugias_por_turno_sin_aviso : 2,
  };
}

/** Vuelve a la forma guardada, conservando cualquier otra clave que ya hubiera. */
export function quirofanoParaGuardar(
  anterior: unknown,
  c: ConfigQuirofano,
): Record<string, unknown> {
  const base = (anterior && typeof anterior === "object" ? anterior : {}) as Record<
    string,
    unknown
  >;
  const turnos = (base.turnos && typeof base.turnos === "object" ? base.turnos : {}) as Record<
    string,
    unknown
  >;
  return {
    ...base,
    turnos: { ...turnos, matutino: c.matutino, vespertino: c.vespertino },
    tiempo_muerto_min: c.tiempoMuertoMin,
    cirugias_por_turno_sin_aviso: c.cirugiasPorTurno,
  };
}

export function errorQuirofano(c: ConfigQuirofano): string | null {
  const hora = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
  if (!hora.test(c.matutino) || !hora.test(c.vespertino)) return "Escribe la hora como 08:00.";
  if (c.matutino >= c.vespertino) return "El turno vespertino empieza después del matutino.";
  if (!Number.isInteger(c.tiempoMuertoMin) || c.tiempoMuertoMin < 0 || c.tiempoMuertoMin > 180)
    return "El tiempo muerto va de 0 a 180 minutos.";
  if (!Number.isInteger(c.cirugiasPorTurno) || c.cirugiasPorTurno < 1 || c.cirugiasPorTurno > 10)
    return "Las cirugías por turno van de 1 a 10.";
  return null;
}
