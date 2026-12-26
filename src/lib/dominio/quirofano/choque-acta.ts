/** La foto del acta y el enlace de la semana que otra persona ya cambió (1467): cómo se veían y cómo se dicen. Puro. */
import { congelar, type DatoCambiado, type Visto } from "@/lib/dominio/guardado";

/** La foto se reconoce por cuándo se subió, que es lo que se ve en la pantalla. */
export interface FotoVista {
  foto: { subida_en: string } | null;
}
export const vistoDeLaFoto = (foto: { subidaEn: string } | null): Visto<FotoVista> =>
  congelar<FotoVista>({ foto: foto && { subida_en: foto.subidaEn } });

export function textosDeFoto(c: DatoCambiado, accion: "poner" | "quitar", descripcion: string) {
  const hay = c.ahora !== null;
  return {
    titulo: !hay
      ? "El acta ya no tiene foto"
      : accion === "poner"
        ? "El acta ya tiene foto"
        : "La foto del acta ya cambió",
    ahora: !hay ? "Sin foto" : accion === "poner" ? "Una foto del acta" : "Otra foto del acta",
    tuyo: accion === "poner" ? "La foto que elegiste" : "Quitar la foto",
    textoDejar: hay ? "Dejar la de ahora" : "Dejar sin foto",
    textoPoner: accion === "poner" ? "Poner la mía" : "Quitar la de ahora",
    descripcion,
  };
}

/** El id del enlace que se tenía a la vista; null: apagado. */
export interface EnlaceVisto {
  enlace: string | null;
}

export function textosDeEnlace(c: DatoCambiado, accion: "cambiar" | "apagar") {
  const hay = c.ahora !== null;
  return {
    titulo: hay ? "El enlace ya cambió" : "El enlace ya se apagó",
    ahora: hay ? "Un enlace nuevo, activo" : "Apagado",
    tuyo: accion === "cambiar" ? "Cambiar el enlace" : "Apagar el enlace",
    textoDejar: hay ? "Dejar el de ahora" : "Dejar apagado",
    textoPoner: !hay
      ? "Crear uno nuevo"
      : accion === "cambiar"
        ? "Cambiar el de ahora"
        : "Apagar el de ahora",
    descripcion: hay
      ? `Si lo ${accion === "cambiar" ? "cambias" : "apagas"}, el de ahora deja de abrir.`
      : undefined,
  };
}
