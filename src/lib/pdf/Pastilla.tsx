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
  /**
   * Solo marco, sin relleno: legible en blanco y negro. El grosor distingue
   * intenciones (p. ej. 1 pt anticoagulante, 0.4 pt dato informativo).
   */
  marco?: number;
}

/** Etiqueta redondeada de estado o alerta. No se parte: va completa o pasa al siguiente renglón. */
export function Pastilla({ texto, tono, tamano = 6, solida = false, marco }: PastillaProps) {
  return (
    <View
      wrap={false}
      style={{
        alignSelf: "flex-start",
        backgroundColor: solida ? tono.tinta : marco ? "#FFFFFF" : tono.fondo,
        ...(marco && !solida ? { borderWidth: marco, borderColor: tono.tinta } : {}),
        borderRadius: tamano * 0.5,
        paddingHorizontal: tamano * 0.55,
        paddingVertical: tamano * 0.18,
        marginTop: 1,
        marginRight: 2,
      }}
    >
      <Text
        style={{
          fontSize: tamano,
          fontWeight: PESO.semi,
          color: solida ? "#FFFFFF" : tono.tinta,
          lineHeight: 1.15,
        }}
      >
        {texto}
      </Text>
    </View>
  );
}
