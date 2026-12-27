import { StyleSheet, Text, View } from "@react-pdf/renderer";
import { DocumentoPDF } from "../DocumentoPDF";
import { TINTA } from "../paleta";
import { PESO, TABULAR } from "../tipografia";
import {
  estadoValor,
  fechaToma,
  nivelValor,
  tendenciaEnFila,
  type FilaTabla,
  type Historico,
  type Toma,
} from "@/lib/dominio/historico-labs";
import { NOTA_EN_TEXTO, TITULO_EN_TEXTO } from "@/lib/dominio/censo/textos-de-laboratorio";

/**
 * Histórico de laboratorios en papel (carta horizontal, blanco y negro): la misma tabla de la
 * pantalla, con nombre, cama y rango normal de cada renglón. Lo más reciente a la izquierda; si no
 * caben todas las tomas, siguen en otra hoja con la primera columna repetida. Fuera de rango con
 * ↑ ↓ en negritas; la glucosa en alerta (0711, amarillo en pantalla) con ↑ subrayado, sin negritas,
 * para que se distinga sin color; la tendencia con ▲ ▼ pequeños; lo anulado tachado; lo corregido
 * marcado.
 */
export interface DatosHistoricoImpreso {
  historico: Historico;
  unidad: string;
  servicio: string;
  generadoEn: Date;
  leyenda: string | null;
}

/** Tomas por hoja (columnas de valores junto a la de parámetros). */
export const TOMAS_POR_HOJA = 9;

const s = StyleSheet.create({
  tabla: { borderTopWidth: 0.9, borderColor: "#000000" },
  fila: {
    flexDirection: "row",
    borderBottomWidth: 0.4,
    borderColor: "#BBBBBB",
    minHeight: 22,
  },
  encabezado: { flexDirection: "row", borderBottomWidth: 0.9, borderColor: "#000000" },
  primera: { width: 150, paddingVertical: 3, paddingHorizontal: 4 },
  columna: { flex: 1, paddingVertical: 3, paddingHorizontal: 3, alignItems: "flex-end" },
  nombre: { fontSize: 8.6, fontWeight: PESO.semi },
  unidad: { fontSize: 6.8, color: TINTA.secundaria },
  rango: { fontSize: 6.8, color: TINTA.secundaria, marginTop: 1 },
  dia: { fontSize: 7.6, fontWeight: PESO.semi, textAlign: "right" },
  hora: { fontSize: 6.8, color: TINTA.secundaria, textAlign: "right" },
  valor: { fontSize: 8.6, ...TABULAR, textAlign: "right" },
  fuera: { fontWeight: PESO.semi },
  alerta: { textDecoration: "underline" },
  marca: { fontSize: 6.2, color: TINTA.secundaria, textAlign: "right" },
  anulado: { fontSize: 7.4, color: TINTA.secundaria, textDecoration: "line-through" },
  vacio: { fontSize: 8.6, color: "#BBBBBB", textAlign: "right" },
  enTexto: { marginTop: 8 },
  renglonTexto: { fontSize: 8.6, marginTop: 2 },
  nota: { fontSize: 7, color: TINTA.secundaria, marginTop: 6, lineHeight: 1.3 },
});

const FLECHA = { sube: "▲", baja: "▼", igual: "" } as const;

function Celdas({
  fila,
  toma,
  tomas,
  h,
}: {
  fila: FilaTabla;
  toma: Toma;
  tomas: Toma[];
  h: Historico;
}) {
  const cs = fila.celdas[toma.id];
  if (!cs?.length) return <Text style={s.vacio}>—</Text>;
  const t = tendenciaEnFila(fila, tomas, toma.id);
  return (
    <View>
      {cs.map((c, i) => {
        const e = fila.clave && c.valor !== null ? estadoValor(fila.clave, c.valor, h.config) : 0;
        const nivel =
          fila.clave && c.valor !== null ? nivelValor(fila.clave, c.valor, h.config) : "normal";
        if (c.anulado)
          return (
            <Text key={i} style={s.anulado}>
              {c.texto} anulado
            </Text>
          );
        return (
          <View key={i}>
            {c.corregido || c.convertido ? (
              <Text style={s.marca}>
                {[c.corregido ? "corregido" : null, c.convertido ? "convertido" : null]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
            ) : null}
            <Text
              style={
                nivel === "rojo"
                  ? [s.valor, s.fuera]
                  : nivel === "alerta"
                    ? [s.valor, s.alerta]
                    : s.valor
              }
            >
              {e > 0 ? "↑" : e < 0 ? "↓" : ""}
              {c.texto}
              {t && i === cs.findIndex((x) => !x.anulado) ? ` ${FLECHA[t]}` : ""}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

function Hoja({ h, tomas, todas }: { h: Historico; tomas: Toma[]; todas: Toma[] }) {
  return (
    <View style={s.tabla} wrap={false}>
      <View style={s.encabezado}>
        <View style={s.primera}>
          <Text style={s.nombre}>Parámetro</Text>
          <Text style={s.rango}>rango normal</Text>
        </View>
        {tomas.map((t) => {
          const [dia, hora] = [
            fechaToma(t.tomadoEn, false, h.zona),
            t.conHora ? fechaToma(t.tomadoEn, true, h.zona).split(" ").pop() : "",
          ];
          return (
            <View key={t.id} style={s.columna}>
              <Text style={s.dia}>{dia}</Text>
              <Text style={s.hora}>{hora}</Text>
            </View>
          );
        })}
      </View>
      {h.filas.map((f) => (
        <View key={f.id} style={s.fila}>
          <View style={s.primera}>
            <Text style={s.nombre}>
              {f.nombre}
              {f.unidad ? <Text style={s.unidad}> {f.unidad}</Text> : null}
            </Text>
            <Text style={s.rango}>{f.rango ?? "sin rango"}</Text>
          </View>
          {tomas.map((t) => (
            <View key={t.id} style={s.columna}>
              <Celdas fila={f} toma={t} tomas={todas} h={h} />
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

export function PlantillaHistoricoLabs({ datos }: { datos: DatosHistoricoImpreso }) {
  const h = datos.historico;
  const recientes = [...h.tomas].reverse();
  const hojas: Toma[][] = [];
  for (let i = 0; i < recientes.length; i += TOMAS_POR_HOJA)
    hojas.push(recientes.slice(i, i + TOMAS_POR_HOJA));
  if (!hojas.length) hojas.push([]);
  const convertidos = h.filas.some((f) =>
    Object.values(f.celdas).some((cs) => cs.some((c) => c.convertido)),
  );
  return (
    <DocumentoPDF
      titulo="Histórico de laboratorios"
      subtitulo={[h.cama ? `Cama ${h.cama}` : null, h.paciente].filter(Boolean).join(" · ")}
      membrete={{ color: "#000000", logo: null, unidad: datos.unidad, servicio: datos.servicio }}
      leyenda={datos.leyenda}
      generadoEn={datos.generadoEn}
      zona={h.zona}
      tamano="carta"
      orientacion="horizontal"
      monocromo
      rotuloPagina="Hoja"
    >
      {hojas.map((tomas, i) => (
        <View key={i} break={i > 0}>
          <Hoja h={h} tomas={tomas} todas={h.tomas} />
        </View>
      ))}
      {h.enTexto.length ? (
        <View style={s.enTexto} wrap={false}>
          <Text style={s.nombre}>{TITULO_EN_TEXTO}</Text>
          {h.enTexto.map((t, i) => (
            <Text key={i} style={s.renglonTexto}>
              {t.partes.join(", ")}
              <Text style={s.unidad}>
                {" "}
                · {t.solo_foto ? "solo hay foto, anotado" : "anotado"} el{" "}
                {fechaToma(t.anotado_en, false, h.zona)}
              </Text>
            </Text>
          ))}
          <Text style={s.rango}>{NOTA_EN_TEXTO}</Text>
        </View>
      ) : null}
      <Text style={s.nota}>
        Lo más reciente a la izquierda. ↑ ↓ en negritas: fuera del rango normal del servicio;
        {h.filas.some((f) => f.clave === "glucosa")
          ? " ↑ subrayado, sin negritas: glucosa en alerta (arriba del normal, sin pasar del corte de no operable);"
          : ""}{" "}
        ▲ ▼ sube o baja respecto a la toma anterior. Lo anulado va tachado; lo corregido, marcado.
        {convertidos
          ? ` PCR capturada en otra unidad, convertida a ${h.config.pcrUnidad} (1 mg/dL = 10 mg/L).`
          : ""}{" "}
        Cambiar un rango no altera lo capturado.
      </Text>
    </DocumentoPDF>
  );
}
