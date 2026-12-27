/**
 * Vale de material de osteosíntesis del pedido nuevo (1284): UNO por paciente, con sus opciones en
 * orden. Misma estética e identidad que el vale de Piso (`formatos/hojas.tsx`, que no cambia): usa sus
 * mismas piezas. Lo que se pidió sin número sale con el espacio en blanco para llenarlo a mano. Nunca
 * lleva proveedor ni precios.
 *
 * FRONTERA: hoja en papel que se entrega en mano. Nada se envía a ningún sistema.
 */
import { Document, Page, Text, View } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import { fechaCorta } from "@/lib/dominio/formatos";
import { folioDeVale, type RenglonPedido, type ValeMaterial } from "@/lib/material/pedido";
import { PESO, prepararTipografia } from "../tipografia";
import { nssImpreso } from "./formatos/hojas";
import { MARGEN, NEGRO, piezasDe, type IdentidadImpresa, type PieImpreso } from "./formatos/piezas";

prepararTipografia();

const TITULO = "Solicitud de material de osteosíntesis y endoprótesis";
const ANCHOS = { numero: 25.5, clave: 72, cuantas: 55.5 } as const;
const ALTO_PIE = 16;

export interface PropsValeMaterial {
  vale: ValeMaterial;
  identidad: IdentidadImpresa;
  /** Fecha y hora en que se pidió: «02/12/2026 07:42». */
  pedido: string;
  /** Quien firma, ya con su cargo y matrícula. */
  firma: string | null;
  pie: PieImpreso;
  marca: string;
}

export function PlantillaValeMaterial({
  vale: v,
  identidad,
  pedido,
  firma,
  pie,
  marca,
}: PropsValeMaterial) {
  const P = piezasDe(false, false);
  const p = v.paciente;
  const operacion = [v.cie9, v.procedimiento].filter(Boolean).join(" ");
  return (
    <Document title={`Vale de material ${folioDeVale(v.folio)}`}>
      <Page
        size="LETTER"
        style={{
          paddingTop: MARGEN.arriba,
          paddingHorizontal: MARGEN.lados,
          paddingBottom: MARGEN.abajo + ALTO_PIE,
          fontFamily: "Inter",
          fontSize: 9,
          color: NEGRO,
          flexDirection: "column",
        }}
      >
        <P.Cabecera titulo={TITULO} clave="Vale de material" identidad={identidad} />
        <P.Caja arriba>
          <P.Fila>
            <P.Campo rotulo="Vale n.º" valor={folioDeVale(v.folio)} span={3} />
            <P.Campo rotulo="Fecha" valor={pedido.slice(0, 10)} span={3} />
            <P.Campo rotulo="Hora" valor={pedido.slice(11)} span={2} />
            <P.Campo
              rotulo="Fecha de cirugía"
              valor={v.urgencia ? "URGENCIA" : v.dia ? fechaCorta(v.dia) : "Por programar"}
              span={4}
              ultimaCol
              enfasis
            />
          </P.Fila>
          <P.FilaPaciente
            p={{
              nombre: p.nombre.toLocaleUpperCase("es-MX"),
              nss: nssImpreso(p.nss),
              agregado: p.agregado ?? "",
              edad: p.edad !== null ? `${p.edad} a` : "",
              sexo: p.sexo ?? "",
              cama: p.cama ?? (p.internado ? "" : v.urgencia ? "Urgencias" : "C. ext."),
            }}
          />
          <P.Fila ultima>
            <P.Campo rotulo="Diagnóstico" valor={v.diagnostico || null} span={6} />
            <P.Campo rotulo="Operación" valor={operacion || null} span={6} ultimaCol />
          </P.Fila>
        </P.Caja>
        {v.opciones.map((o) => (
          <View key={o.orden} style={{ marginTop: 3 }}>
            {/* El título no se queda solo al final de una hoja. */}
            <View wrap={false} minPresenceAhead={40}>
              <P.Seccion
                titulo={`Opción ${o.orden} · ${o.nombre}`}
                nota={o.orden > 1 ? "Solo si no hay la anterior" : undefined}
              />
              <Encabezado />
            </View>
            {o.renglones.map((r, i) => (
              <Renglon key={i} n={i + 1} r={r} />
            ))}
          </View>
        ))}
        {v.observaciones ? (
          <View wrap={false} style={{ marginTop: 7.5 }}>
            <P.Caja>
              <P.Fila ultima>
                <P.Campo
                  rotulo="Observaciones"
                  valor={v.observaciones}
                  span={12}
                  ultimaCol
                  lineas={5}
                />
              </P.Fila>
            </P.Caja>
          </View>
        ) : null}
        <View style={{ flexGrow: 1 }} />
        <View wrap={false}>
          <P.Firmas
            firmas={[
              {
                rotulo: "Médico que solicita",
                nota: "(nombre, matrícula y firma)",
                nombre: firma,
                espacio: "grande",
              },
              {
                rotulo: "Personal de almacén que recibe",
                nota: "(nombre, matrícula y firma)",
                espacio: "grande",
              },
              {
                rotulo: "Personal de CEyE o subCEyE que recibe",
                nota: "(nombre, matrícula y firma)",
                espacio: "grande",
              },
            ]}
          />
        </View>
        {/* De la segunda hoja en adelante se sabe de quién es. */}
        <Text
          fixed
          style={{ position: "absolute", top: 14, right: MARGEN.lados, fontSize: 7 }}
          render={({ pageNumber, totalPages }) =>
            pageNumber > 1
              ? `Vale ${folioDeVale(v.folio)} · ${p.nombre} · hoja ${pageNumber} de ${totalPages}`
              : ""
          }
        />
        <View
          fixed
          style={{
            position: "absolute",
            left: MARGEN.lados,
            right: MARGEN.lados,
            bottom: MARGEN.abajo,
          }}
        >
          <P.Pie pie={pie} marca={marca} />
        </View>
      </Page>
    </Document>
  );
}

function Celda({
  ancho,
  centro = false,
  ultima = false,
  children,
}: {
  ancho?: number;
  centro?: boolean;
  ultima?: boolean;
  children?: ReactNode;
}) {
  return (
    <View
      style={{
        ...(ancho ? { width: ancho } : { flexGrow: 1, flexBasis: 0 }),
        borderRightWidth: ultima ? 0 : 0.75,
        borderRightColor: NEGRO,
        paddingHorizontal: 4.5,
        paddingVertical: 2.4,
        justifyContent: "center",
        alignItems: centro ? "center" : "flex-start",
      }}
    >
      {children}
    </View>
  );
}

const FILETE = { borderColor: NEGRO, borderLeftWidth: 0.75, borderRightWidth: 0.75 } as const;

function Encabezado() {
  const t = (texto: string) => (
    <Text
      style={{
        fontSize: 5.9,
        fontWeight: PESO.semi,
        letterSpacing: 0.35,
        textTransform: "uppercase",
      }}
    >
      {texto}
    </Text>
  );
  return (
    <View
      style={{ flexDirection: "row", ...FILETE, borderTopWidth: 0.75, borderBottomWidth: 0.75 }}
    >
      <Celda ancho={ANCHOS.numero} centro>
        {t("N.º")}
      </Celda>
      <Celda ancho={ANCHOS.clave}>{t("Clave")}</Celda>
      <Celda>{t("Descripción y medidas")}</Celda>
      <Celda ancho={ANCHOS.cuantas} centro ultima>
        {t("Cuántas")}
      </Celda>
    </View>
  );
}

function Renglon({ n, r }: { n: number; r: RenglonPedido }) {
  const juego = r.tipo === "juego";
  const claves = juego ? r.claves.map((c) => c.clave) : r.clave ? [r.clave] : [];
  // La terminación, en su propio renglón: junta no cabe en la columna.
  if (r.terminacion) claves.push(r.terminacion);
  const cuerpo = { fontSize: 8.6, fontWeight: PESO.medio, lineHeight: 1.2 } as const;
  return (
    <View
      wrap={false}
      style={{ flexDirection: "row", minHeight: 17, ...FILETE, borderBottomWidth: 0.75 }}
    >
      <Celda ancho={ANCHOS.numero} centro>
        <Text style={{ fontSize: 7.5, fontWeight: PESO.semi }}>{n}</Text>
      </Celda>
      <Celda ancho={ANCHOS.clave}>
        <Text style={{ fontSize: claves.length > 1 ? 7 : 8.2, lineHeight: 1.2 }}>
          {claves.join("\n")}
        </Text>
      </Celda>
      <Celda>
        <Text style={cuerpo}>
          {r.nombre}
          {juego ? ", todas las medidas" : r.complemento ? `, ${r.complemento}` : ""}
        </Text>
      </Celda>
      <Celda ancho={ANCHOS.cuantas} centro ultima>
        <Text style={{ ...cuerpo, fontWeight: PESO.semi }}>
          {juego ? "Juego" : (r.cantidad ?? "")}
        </Text>
      </Celda>
    </View>
  );
}
