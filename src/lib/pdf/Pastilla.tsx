import { Text, View } from "@react-pdf/renderer";
import type { Tono } from "./paleta";
import { PESO } from "./tipografia";

export interface PastillaProps {
  texto: string;
  tono: Tono;
  /** Tamaño de letra en puntos. Por omisión, 6. */
  tamano?: number;
  /** Relleno sólido (tinta de fondo, texto blanco) para lo que no se puede pasar por alto. */
  solida?: boolean;
}

/** Etiqueta redondeada de estado o alerta. No se parte: va completa o pasa al siguiente renglón. */
export function Pastilla({ texto, tono, tamano = 6, solida = false }: PastillaProps) {
  return (
    <View
      wrap={false}
      style={{
        alignSelf: "flex-start",
        backgroundColor: solida ? tono.tinta : tono.fondo,
        borderRadius: tamano * 0.5,
        paddingHorizontal: tamano * 0.55,
        paddingVertical: tamano * 0.18,
        marginTop: 1,
        marginRight: 2,
      }}
    >
      <Text style={{ fontSize: tamano, fontWeight: PESO.semi, color: solida ? "#FFFFFF" : tono.tinta, lineHeight: 1.15 }}>
        {texto}
      </Text>
    </View>
  );
}
