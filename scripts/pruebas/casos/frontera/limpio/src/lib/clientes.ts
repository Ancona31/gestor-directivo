// Caso sembrado limpio: solo hosts de la lista blanca y menciones al IMSS/PHEDS como texto.
import datos from "./datos.json";
import "./globals.css";

export const supabase = "https://abcdefghijkl.supabase.co/rest/v1/";
export const telegram = `https://api.telegram.org/bot${process.env.X}/sendMessage`;
export const resend = "https://api.resend.com/emails";
export const vincular = "https://t.me/mi_bot?start=abc";
export const svg = '<svg xmlns="http://www.w3.org/2000/svg"></svg>';
export const local = "http://localhost:3000/api/salud";
export const ejemplo = "https://demo.example.com/ruta";
export const membrete = "Hospital General de Zona · IMSS · Servicio de Ortopedia";
export const aviso = "Transcribe esta hoja a PHEDS a mano; no hay integración.";
export { datos };
