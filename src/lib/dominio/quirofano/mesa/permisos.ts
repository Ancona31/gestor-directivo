/**
 * Quién hace qué en la mesa según la fase (mesa-decisiones §2 y §7; aclaración 6: durante la junta
 * los jefes no apartan, acomoda el moderador; fuera de la junta sí; después del cierre, extemporáneo
 * por autorizar). Espejo de `app.mesa_lugar` (1152). Cortesía para la pantalla: la regla que manda
 * es la de la base.
 */
import type { FaseMesa, RolMesa } from "./tipos";

export interface PermisosMesa {
  apartar: boolean;
  mover: boolean;
  liberar: boolean;
  /** «Pedir este lugar» (chip de otro servicio, en la carga). */
  pedir: boolean;
  /** Lo que haga queda «por autorizar». */
  extemporaneo: boolean;
  /** Puede pasarse del fin aprovechable (con confirmación). */
  forzar: boolean;
  motivo: string | null;
}

const NADA = (motivo: string | null): PermisosMesa => ({
  apartar: false,
  mover: false,
  liberar: false,
  pedir: false,
  extemporaneo: false,
  forzar: false,
  motivo,
});

const MOTIVO: Partial<Record<FaseMesa, string>> = {
  por_abrir: "La carga de la colegiada aún no abre.",
  sin_ciclo: "Esa semana todavía no se reparte en la colegiada.",
  pausada: "La colegiada está en pausa.",
  en_sesion:
    "Junta abierta: solo los moderadores programan o mueven en la colegiada y en lo prestado u ofrecido; tú aceptas o no lo que te propone.",
  congelada: "La junta terminó su hora: espera a que el moderador la cierre.",
};

export function permisosMesa(
  fase: FaseMesa,
  rol: RolMesa,
  opts: { esSuyo: boolean; turnoDeSuServicio: boolean },
): PermisosMesa {
  const { esSuyo, turnoDeSuServicio } = opts;
  if (rol === "apoyo" || rol === "lector") return NADA("Ves la mesa; no apartas lugares.");
  if (rol === "moderador") {
    const sinJunta = fase === "por_abrir" || fase === "pausada" || fase === "sin_ciclo";
    if (sinJunta && !turnoDeSuServicio) return { ...NADA(MOTIVO[fase] ?? null), forzar: false };
    return {
      apartar: true,
      mover: true,
      liberar: true,
      pedir: false,
      extemporaneo: false,
      forzar: true,
      motivo: null,
    };
  }
  // Jefe.
  if (fase === "en_sesion" || fase === "congelada") return NADA(MOTIVO[fase] ?? null);
  if (turnoDeSuServicio) {
    return {
      apartar: true,
      mover: esSuyo,
      liberar: esSuyo,
      pedir: false,
      extemporaneo: false,
      forzar: false,
      motivo: null,
    };
  }
  if (fase === "carga") {
    return {
      apartar: true,
      mover: esSuyo,
      liberar: esSuyo,
      pedir: !esSuyo,
      extemporaneo: false,
      forzar: false,
      motivo: null,
    };
  }
  if (fase === "cerrada") {
    return {
      apartar: true,
      mover: esSuyo,
      liberar: esSuyo,
      pedir: false,
      extemporaneo: true,
      forzar: false,
      motivo: "La junta ya se cerró: lo que hagas queda por autorizar.",
    };
  }
  return NADA(MOTIVO[fase] ?? null);
}
