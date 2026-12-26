/**
 * Configuración de Quirófano: con qué día se pide `app.quirofano_version`. Lo que se configura (salas,
 * turnos, servicios, festivos, juntas) cuenta con cualquier fecha; con un día sin agenda, programar una
 * cirugía no la cambia. Servidor y navegador piden el mismo, así que las dos huellas se comparan.
 */
export const DIA_SIN_AGENDA = "2000-01-01";
