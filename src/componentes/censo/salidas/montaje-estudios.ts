/**
 * Punto de montaje de los estudios en la entrega de guardia. Hoy apunta a la versión mínima
 * propia; en el merge final se cambia esta línea por los componentes compartidos de
 * src/componentes/censo/ (f1-censo-pantallas-3), con la misma interfaz:
 *   TiraEstudios({ estanciaId, adjuntos, onAbrir }) · VisorAdjunto({ adjunto, alCerrar })
 */
export {
  TiraEstudios,
  VisorAdjunto,
  type PropsTiraEstudios,
  type PropsVisorAdjunto,
} from "./estudios-minimos";
