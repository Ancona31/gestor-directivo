# Mesa de la colegiada · P5 Configuración, iconos y requisitos (19-dic-2026)

Rama `mesa-p5` (desde `mesa-colegiada`, P0).

## Qué quedó

- **Configuración de la colegiada** (`componentes/quirofano/mesa/configuracion/`): horario del hospital
  (entre semana y jornada acumulada; en papel, primera cirugía, fin aprovechable, «2.º no antes de»;
  selectores de 30 min, validación igual a la base), reglas (espacios por turno 1–4; extra si sobran
  más de, 0–8 h), salas («Igual que el hospital» / «Horario propio» con «Restablecer al del hospital»,
  días × turnos que no deja cerrar con cirugías, servicios permitidos), servicios de apoyo (agregar del
  hospital o nuevo; quitar = desactivar) e iconos por servicio. Rutas: Configuración › Quirófano › Mesa de
  la colegiada (`/configuracion/quirofano/mesa`) y `/colegiada/configuracion` (moderador sin jefatura).
- **SQL 1180** (salas y apoyo para moderadores) con prueba de dos unidades.
- **Iconos**: 46 propios en 6 categorías (redibujados los flojos), buscador sin acentos con palabras
  de especialidad, `SelectorIcono`, `IconoServicio` en color o en blanco. Licencia:
  `docs/licencias/iconos-servicios.md` (Health Icons evaluado, CC0, no usado).
- **`RequisitosCirugia`**: VPO, VPA, laboratorios (palomeables en pendientes sin Piso por su servicio; lo
  de Piso y consulta externa en lectura), material (aviso) y **donación de hemocomponentes** (0 · 1 · 2,
  no bloquea ni cuenta para el protocolo). Dice qué falta para apartar.
- **«Tiempo de sala»** en los formularios de Quirófano (constante en `dominio/quirofano/tiempo-sala.ts`).

Cambios al contrato: «CAMBIOS AL CONTRATO · P5» de `mesa-plan.md`.
