/**
 * Casos de uso de la jefatura, sin Next (docs/auditoria-arquitectura.md §6, punto 4). Firma de
 * todos: `(s: SesionJefe, …) → Promise<Salida<T>>`; quien llama (la acción de servidor u otro
 * proceso) arma la sesión con `sesionDeJefe(cliente)` y decide qué hacer con `refrescar`.
 */
export * from "./comun";
export * from "./choque";
export * from "./plantilla";
export * from "./configuracion";
export * from "./guardias";
export * from "./acceso";
