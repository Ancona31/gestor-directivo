import { StyleSheet, Text, View } from "@react-pdf/renderer";
import { CodigoBarras } from "../CodigoBarras";
import { CodigoQR } from "../CodigoQR";
import { DocumentoPDF, type Orientacion, type TamanoHoja } from "../DocumentoPDF";
import type { Membrete } from "../membrete";
import { TablaPDF, type ColumnaPDF } from "../TablaPDF";
import { TABULAR } from "../tipografia";

/**
 * PRUEBA TÉCNICA DEL MOTOR DE PDF. No es un formato clínico ni se parece a
 * uno a propósito: ejercita paginación, encabezado repetido, filas altas,
 * acentos, números tabulares, QR y Code 128 con renglones genéricos.
 */

export const QR_PRUEBA = "https://gestor.invalid/prueba-tecnica/qr";
export const BARRAS_PRUEBA = "PRUEBA-0001";
export const RENGLONES_PRUEBA = 60;
export const LEYENDA_PRUEBA = "PRUEBA TÉCNICA · NO ES UN FORMATO CLÍNICO";

const MEMBRETE_PRUEBA: Membrete = {
  color: "#4B5563",
  logo: null,
  unidad: "Motor de PDF",
  servicio: "Prueba técnica de componentes",
  responsable: null,
};

interface Renglon {
  numero: number;
  texto: string;
  cifra: number;
}

const TEXTOS = [
  "Texto con acentos y eñe: áéíóú ÁÉÍÓÚ ñÑ üÜ ¿¡",
  "Renglón corto",
  "Renglón largo que ocupa varias líneas para comprobar que una fila alta pasa completa a la página siguiente y nunca se parte por la mitad",
  "Cifras tabulares alineadas",
];

export function renglonesDePrueba(cantidad = RENGLONES_PRUEBA): Renglon[] {
  return Array.from({ length: cantidad }, (_, i) => ({
    numero: i + 1,
    texto: TEXTOS[i % TEXTOS.length],
    cifra: ((i + 1) * 7919) % 100000,
  }));
}

const COLUMNAS: ColumnaPDF<Renglon>[] = [
  {
    titulo: "Renglón",
    ancho: 1,
    alinear: "right",
    valor: (r) => <Text style={[TABULAR, { textAlign: "right" }]}>{r.numero}</Text>,
  },
  { titulo: "Contenido de prueba", ancho: 8, valor: (r) => r.texto },
  {
    titulo: "Cifra",
    ancho: 1.5,
    alinear: "right",
    valor: (r) => <Text style={[TABULAR, { textAlign: "right" }]}>{r.cifra}</Text>,
  },
];

const e = StyleSheet.create({
  codigos: { flexDirection: "row", alignItems: "flex-end", gap: 24, marginBottom: 12 },
  nota: { fontSize: 8, color: "#55555B", maxWidth: 220 },
});

/** Hoja de prueba, sin hospital: cualquier zona sirve. */
const ZONA_PRUEBA = "America/Mexico_City";

export function PlantillaPruebaMotor({
  generadoEn,
  tamano = "carta",
  orientacion = "vertical",
  membrete = MEMBRETE_PRUEBA,
}: {
  generadoEn?: Date;
  tamano?: TamanoHoja;
  orientacion?: Orientacion;
  membrete?: Membrete;
}) {
  return (
    <DocumentoPDF
      titulo="Prueba técnica del motor"
      subtitulo="Paginación, tipografía y códigos"
      membrete={membrete}
      leyenda={LEYENDA_PRUEBA}
      generadoEn={generadoEn}
      zona={ZONA_PRUEBA}
      tamano={tamano}
      orientacion={orientacion}
    >
      <View style={e.codigos}>
        <CodigoQR valor={QR_PRUEBA} tamano={80} />
        <CodigoBarras valor={BARRAS_PRUEBA} alto={40} modulo={1.2} />
        <Text style={e.nota}>
          QR a una dirección .invalid y código de barras de prueba. Sin datos de personas.
        </Text>
      </View>
      <TablaPDF columnas={COLUMNAS} filas={renglonesDePrueba()} cebra clave={(r) => r.numero} />
    </DocumentoPDF>
  );
}
