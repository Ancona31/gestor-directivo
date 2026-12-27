import { diaYMes, horaDe } from "@/lib/acceso/cuando";
import { fechaEn } from "@/lib/dominio/fechas";

/** «Vio esta fecha hoy, 08:55» o «Vio esta fecha el 26 dic, 08:55». */
export function textoDeVista(vistaEn: string, hoy: string, zona: string): string {
  const dia =
    fechaEn(new Date(vistaEn), zona) === hoy ? "hoy" : `el ${diaYMes(vistaEn, zona)}`;
  return `Vio esta fecha ${dia}, ${horaDe(vistaEn, zona)}`;
}
