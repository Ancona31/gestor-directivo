import { StyleSheet, Text, View } from "@react-pdf/renderer";
import { generarNssDePrueba } from "@/lib/dominio/nss";
import { CodigoBarras } from "../CodigoBarras";
import { CodigoQR } from "../CodigoQR";
import { DocumentoPDF } from "../DocumentoPDF";
import type { Membrete } from "../membrete";
import { TablaPDF, type ColumnaPDF } from "../TablaPDF";

/**
 * Plantilla de demostración del motor de PDF. TODO es ficticio y lo dice:
 * nombres de "Paciente Ficticio", NSS generados con verificador válido y
 * dominio .invalid en el QR.
 */

export const QR_MUESTRA = "https://gestor.invalid/demo/cirugia/DEMO-0001";
export const BARRAS_MUESTRA = "DEMO-0001";
export const FILAS_MUESTRA = 60;

const MEMBRETE_MUESTRA: Membrete = {
  color: "#2F6B5E",
  logo: null,
  unidad: "Unidad Médica de Demostración",
  servicio: "Servicio de Prueba · Ortopedia y Traumatología",
  responsable: "Responsable: Dra. Ficticia de Ejemplo, jefa de servicio",
};

interface FilaMuestra {
  numero: number;
  cama: string;
  nombre: string;
  nss: string;
  edad: number;
  sexo: "M" | "F";
  diagnostico: string;
  dias: number;
}

const APELLIDOS = ["Núñez", "Peña", "Ibáñez", "Muñoz", "Castañeda", "Oñate", "Pérez", "Gómez"];
const DIAGNOSTICOS = [
  "Fractura de cadera (prueba)",
  "Gonartrosis grado IV — ejemplo",
  "Fractura de radio distal, ficticia",
  "Lesión de menisco en rodilla izquierda; diagnóstico de demostración con texto largo para comprobar que la fila crece sin partirse entre páginas",
  "Pseudoartrosis de tibia (dato de prueba)",
  "Luxación de hombro — caso ilustrativo",
];

export function filasDeMuestra(cantidad = FILAS_MUESTRA): FilaMuestra[] {
  return Array.from({ length: cantidad }, (_, i) => {
    const n = i + 1;
    return {
      numero: n,
      cama: `${100 + Math.floor(i / 4)}-${"ABCD"[i % 4]}`,
      nombre: `Paciente Ficticio ${APELLIDOS[i % APELLIDOS.length]} ${String(n).padStart(2, "0")}`,
      nss: generarNssDePrueba(`muestra-${n}`),
      edad: 18 + ((n * 37) % 70),
      sexo: n % 2 === 0 ? "F" : "M",
      diagnostico: DIAGNOSTICOS[i % DIAGNOSTICOS.length],
      dias: (n * 7) % 23,
    };
  });
}

const COLUMNAS: ColumnaPDF<FilaMuestra>[] = [
  { titulo: "N.º", ancho: "5%", alinear: "right", valor: (f) => f.numero },
  { titulo: "Cama", ancho: "8%", valor: (f) => f.cama },
  { titulo: "Nombre (ficticio)", ancho: 3, valor: (f) => f.nombre },
  { titulo: "NSS de prueba", ancho: "14%", valor: (f) => f.nss },
  { titulo: "Edad", ancho: "6%", alinear: "right", valor: (f) => f.edad },
  { titulo: "Sexo", ancho: "6%", alinear: "center", valor: (f) => f.sexo },
  { titulo: "Diagnóstico", ancho: 4, valor: (f) => f.diagnostico },
  { titulo: "Días", ancho: "6%", alinear: "right", valor: (f) => f.dias },
];

const e = StyleSheet.create({
  codigos: { flexDirection: "row", alignItems: "flex-end", gap: 24, marginBottom: 12 },
  nota: { fontSize: 8, color: "#48484A", maxWidth: 220 },
  pie: { marginTop: 10, fontSize: 8, color: "#48484A" },
});

export function PlantillaMuestra({ generadoEn }: { generadoEn?: Date }) {
  return (
    <DocumentoPDF
      titulo="Censo de muestra"
      subtitulo="Demostración del motor de PDF · acentos: áéíóú ñ ü ¿¡"
      membrete={MEMBRETE_MUESTRA}
      leyenda="DATOS DE PRUEBA"
      generadoEn={generadoEn}
    >
      <View style={e.codigos}>
        <CodigoQR valor={QR_MUESTRA} tamano={80} />
        <CodigoBarras valor={BARRAS_MUESTRA} alto={40} modulo={1.2} />
        <Text style={e.nota}>
          El QR lleva a una dirección .invalid y el código de barras es un folio de demostración.
          Ningún dato de esta hoja corresponde a una persona real.
        </Text>
      </View>
      <TablaPDF columnas={COLUMNAS} filas={filasDeMuestra()} color={MEMBRETE_MUESTRA.color} clave={(f) => f.numero} />
      <Text style={e.pie}>Fin de la muestra: {FILAS_MUESTRA} filas ficticias.</Text>
    </DocumentoPDF>
  );
}
