/**
 * Tabla «Equilibrio» del moderador (mesa-decisiones §10, paso 2): por servicio, espacios de la
 * semana y pendientes; % espacios = espacios / (ocupados + libres); % pendientes = cola / total de
 * colas. Informativa.
 */
import { espaciosDeServicio, libresEnLaMesa, ocupadosEnLaMesa } from "./contadores";
import type { FilaEquilibrio, LecturaMesa } from "./tipos";

export function equilibrio(lectura: LecturaMesa, colas: Record<string, number>): FilaEquilibrio[] {
  const n = lectura.reglas.espaciosPorTurno;
  let ocupados = 0;
  let libres = 0;
  for (const t of lectura.turnos) {
    ocupados += ocupadosEnLaMesa(t, n);
    libres += libresEnLaMesa(t, n);
  }
  const totalColas = Object.values(colas).reduce((s, x) => s + x, 0);
  const capacidad = ocupados + libres;
  return lectura.servicios
    .filter((s) => s.opera)
    .map((s) => {
      const espacios = espaciosDeServicio(lectura, s.id);
      const pendientes = colas[s.id] ?? 0;
      return {
        servicioHospitalId: s.id,
        espacios,
        pendientes,
        pctEspacios: capacidad > 0 ? Math.round((espacios / capacidad) * 1000) / 10 : 0,
        pctPendientes: totalColas > 0 ? Math.round((pendientes / totalColas) * 1000) / 10 : 0,
      };
    })
    .filter((f) => f.espacios > 0 || f.pendientes > 0);
}

export function ordenarEquilibrio(
  filas: FilaEquilibrio[],
  por: "espacios" | "pendientes",
): FilaEquilibrio[] {
  return [...filas].sort((a, b) =>
    por === "espacios"
      ? b.pctEspacios - a.pctEspacios || b.espacios - a.espacios
      : b.pendientes - a.pendientes || b.pctPendientes - a.pctPendientes,
  );
}
