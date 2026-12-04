/**
 * Los siete formatos imprimibles, cada uno en UNA hoja carta vertical (maqueta aprobada:
 * docs/maquetas/formatos-imprimibles.html; análisis campo por campo:
 * docs/propuestas/formatos-imprimibles.md §3). Lo que Argus sabe se imprime solo; lo capturado
 * antes de imprimir sale marcado; lo que llena otra área (o no existe en Argus: dirección,
 * hematocrito…) queda como renglón a pluma.
 *
 * FRONTERA: hojas en papel que se entregan en mano. Nada se envía a ningún sistema.
 */
import { Document, Page, Text, View } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import {
  FICHA_FORMATO,
  MOTIVOS_REFERENCIA,
  PRODUCTOS_SANGRE,
  REGIONES_RX,
  RENGLONES_ALTERNATIVO,
  RENGLONES_MATERIAL,
  diagnosticoImpreso,
  fechaCorta,
  type ContenidoPorFormato,
  type DatosFormato,
  type Formato,
  type PersonaFormato,
  type RenglonMaterial,
} from "@/lib/dominio/formatos";
import { abreviaturaEspera } from "@/lib/dominio/censo/espera";
import { leyendaDonacion } from "@/lib/dominio/censo/pedido";
import { PESO, TABULAR, prepararTipografia } from "../../tipografia";
import {
  MARGEN,
  NEGRO,
  piezasDe,
  type IdentidadImpresa,
  type PacienteImpreso,
  type PieImpreso,
} from "./piezas";

prepararTipografia();

// ── Textos legales del consentimiento (entrevista del 2 dic, punto 25) ────────
// Ortografía y puntuación corregidas y la cita actualizada a la NOM-004-SSA3-2012 (sustituyó a la
// NOM-168-SSA1-1998 que citaba el original). El sentido se conserva íntegro.
export const FUNDAMENTO_CONSENTIMIENTO =
  "Con fundamento en el Reglamento de la Ley General de Salud en Materia de Prestación de Servicios de Atención Médica, artículos 80, 81, 82 y 83, y en la Norma Oficial Mexicana NOM-004-SSA3-2012, Del expediente clínico, numeral 10.1 (cartas de consentimiento bajo información).";
export const DECLARACION_CONSENTIMIENTO =
  "Expreso mi libre voluntad para autorizar el procedimiento o intervención quirúrgica señalada en este documento, después de haberme proporcionado la información completa sobre mi enfermedad y estado actual, la cual fue realizada en forma amplia, precisa y suficiente, en un lenguaje claro y sencillo, informándome sobre los posibles riesgos, complicaciones y secuelas, y de igual forma los beneficios. El médico me informó la existencia de procedimientos alternativos, el derecho a cambiar mi decisión en cualquier momento y a manifestarla antes del procedimiento o intervención. Con el propósito de que mi atención sea adecuada, me comprometo a proporcionar información completa y veraz, así como a seguir las indicaciones médicas. Otorgo mi autorización al personal de salud para la atención de contingencias y urgencias derivadas del acto médico señalado, atendiendo al principio de libertad prescriptiva.";

// ── Datos de una hoja ──────────────────────────────────────────────────────────
export interface HojaFormato<F extends Formato = Formato> {
  formato: F;
  /** null en la plantilla en blanco. */
  datos: DatosFormato | null;
  contenido: ContenidoPorFormato[F] | null;
  identidad: IdentidadImpresa;
  pie: PieImpreso;
  blanco: boolean;
  /** Marca de Argus del pie (`marcaDePie()`). */
  marca: string;
}

interface PropsHoja<F extends Formato> {
  h: HojaFormato<F>;
}

// ── Utilidades de texto ────────────────────────────────────────────────────────
/** NSS como en el papel: «0099 46 0012 3». */
export function nssImpreso(nss: string | null | undefined): string {
  const d = (nss ?? "").replace(/\D/g, "");
  if (d.length === 11) return `${d.slice(0, 4)} ${d.slice(4, 6)} ${d.slice(6, 10)} ${d.slice(10)}`;
  if (d.length === 10) return `${d.slice(0, 4)} ${d.slice(4, 6)} ${d.slice(6, 10)}`;
  return nss ?? "";
}

/** Con cama o esperándola (0410): está hospitalizado, no es externo. */
const hospitalizado = (d: DatosFormato) => !!d.estancia.cama || !!d.estancia.esperaLugar;

export function pacienteImpreso(d: DatosFormato | null): PacienteImpreso | null {
  if (!d) return null;
  return {
    nombre: d.paciente.nombre.toLocaleUpperCase("es-MX"),
    nss: nssImpreso(d.paciente.nss),
    agregado: d.paciente.agregado ?? "",
    edad: d.paciente.edad !== null ? `${d.paciente.edad} a` : "",
    sexo: d.paciente.sexo ?? "",
    // La celda la acomoda en uno o dos renglones sin salirse (`ajustarCama`). Sin cama: dónde
    // espera, corto («URG», «REC»; 0410).
    cama: (
      d.estancia.cama ??
      abreviaturaEspera({
        lugar: d.estancia.esperaLugar ?? "urgencias",
        detalle: d.estancia.esperaDetalle,
      })
    ).trim(),
  };
}

const CARGO: Record<string, string> = {
  jefe: "Jefe de servicio",
  medico_base: "Médico de base",
  residente: "Residente",
};

/** «Dra. Laura Pech Dzul\nMédico de base · Mat. 99000087». */
export function personaEnFirma(
  p: PersonaFormato | null | undefined,
  enUnRenglon = false,
): string | null {
  if (!p) return null;
  const cargo = p.suplente
    ? "Encargado de la jefatura"
    : p.tipo === "residente" && p.grado
      ? p.grado
      : p.tipo
        ? CARGO[p.tipo]
        : null;
  const mat = p.matricula ? `Mat. ${p.matricula}` : null;
  const segunda = [cargo, mat].filter(Boolean).join(" · ");
  if (!segunda) return p.nombre;
  return enUnRenglon ? `${p.nombre} · ${segunda}` : `${p.nombre}\n${segunda}`;
}

const v = (x: string | null | undefined) => (x && x.trim() ? x : null);
const ml = (x: number | undefined) => (x === undefined ? null : String(x));

function Hoja({ children }: { children: ReactNode }) {
  return (
    <Page
      size="LETTER"
      style={{
        paddingTop: MARGEN.arriba,
        paddingHorizontal: MARGEN.lados,
        paddingBottom: MARGEN.abajo,
        fontFamily: "Inter",
        fontSize: 9,
        color: NEGRO,
        flexDirection: "column",
      }}
    >
      {children}
    </Page>
  );
}

// ── 1 · 4-30-8 · Referencia – contrarreferencia ───────────────────────────────
function HojaReferencia({ h }: PropsHoja<"referencia">) {
  const P = piezasDe(h.blanco, false);
  const c = h.contenido;
  const d = h.datos;
  const f = FICHA_FORMATO.referencia;
  return (
    <Hoja>
      <P.Cabecera titulo={f.titulo} clave={f.clave} identidad={h.identidad} />
      <P.Caja arriba>
        <P.Fila>
          <P.CampoOpciones rotulo="Prioridad" span={4}>
            <P.Casilla texto="Ordinario" marcada={c?.prioridad !== "urgente"} />
            <P.Casilla texto="Urgente" marcada={c?.prioridad === "urgente"} />
          </P.CampoOpciones>
          <P.Campo rotulo="Fecha de solicitud" valor={d ? fechaCorta(d.hoy) : null} span={3} />
          <P.Campo
            rotulo="Fecha de cita de primera vez"
            nota="(día / mes / año · la anota la unidad que recibe)"
            span={5}
            ultimaCol
          />
        </P.Fila>
        <P.FilaPaciente p={pacienteImpreso(d)} ultima />
      </P.Caja>
      <P.Seccion titulo="Envío" />
      <P.Caja>
        <P.Fila>
          <View style={{ width: `${(5 / 12) * 100}%`, flexDirection: "column" }}>
            <P.Fila>
              <P.Campo
                rotulo="Envío a la especialidad de"
                valor={v(c?.especialidad)}
                span={12}
                ultimaCol
              />
            </P.Fila>
            <P.Fila ultima>
              <P.Campo rotulo="Unidad a la que se envía" valor={v(c?.unidad_destino)} span={7} />
              <P.Campo rotulo="Delegación" valor={v(c?.delegacion_destino)} span={5} ultimaCol />
            </P.Fila>
          </View>
          <View
            style={{
              flexGrow: 1,
              flexBasis: 0,
              flexDirection: "row",
              borderLeftWidth: 0.75,
              borderLeftColor: NEGRO,
            }}
          >
            <P.Campo
              rotulo="Diagnóstico(s) de envío"
              valor={v(c?.diagnostico)}
              span={12}
              ultimaCol
              lineas={4}
            />
          </View>
        </P.Fila>
        <P.Fila ultima>
          <P.Campo rotulo="Unidad que envía" valor={h.identidad.unidad} span={9} />
          <P.Campo rotulo="Delegación" valor={h.identidad.delegacion} span={3} ultimaCol />
        </P.Fila>
      </P.Caja>
      <P.Seccion
        titulo="Resumen clínico"
        nota="Padecimiento actual, antecedentes y qué se solicita"
      />
      <View
        style={{
          flexGrow: 1,
          borderWidth: 0.75,
          borderColor: NEGRO,
          paddingTop: 1.5,
          paddingHorizontal: 5.25,
          paddingBottom: 4.5,
        }}
      >
        <P.Renglones texto={c?.resumen} maxLineas={14} />
      </View>
      <P.Seccion titulo="Motivo del envío" nota="Marque uno" />
      <P.Caja>
        <P.Fila ultima>
          <P.CampoOpciones span={6} columna>
            {MOTIVOS_REFERENCIA.slice(0, 5).map((m, i) => (
              <P.Casilla key={m} texto={`${i + 1}. ${m}`} marcada={c?.motivo === i + 1} />
            ))}
          </P.CampoOpciones>
          <P.CampoOpciones span={6} ultimaCol columna>
            <P.Casilla texto={`6. ${MOTIVOS_REFERENCIA[5]}`} marcada={c?.motivo === 6} />
            <P.Casilla texto={`7. ${MOTIVOS_REFERENCIA[6]}`} marcada={c?.motivo === 7} />
            <View
              style={{
                flexDirection: "row",
                alignItems: "flex-end",
                paddingLeft: 14.25,
                marginBottom: 2.5,
              }}
            >
              <Text style={{ fontSize: 8.6 }}>Método anticonceptivo</Text>
              <P.Raya ancho={150} />
            </View>
            <P.Casilla texto={`8. ${MOTIVOS_REFERENCIA[7]}`} marcada={c?.motivo === 8} />
            <View style={{ flexDirection: "row", alignItems: "flex-end", paddingLeft: 14.25 }}>
              <Text style={{ fontSize: 8.6 }}>Especifique</Text>
              <P.Raya ancho={190} />
            </View>
          </P.CampoOpciones>
        </P.Fila>
      </P.Caja>
      <P.Firmas
        firmas={[
          { rotulo: "Firma de aceptación del paciente" },
          {
            rotulo: "Médico responsable",
            nota: "(nombre, matrícula, cargo y firma)",
            nombre: personaEnFirma(d?.tratante ?? d?.quien),
          },
          {
            rotulo: "Médico directivo que autoriza",
            nota: "(nombre, matrícula, cargo y firma)",
            nombre: personaEnFirma(d?.jefe),
          },
        ]}
      />
      <P.Pie pie={h.pie} marca={h.marca} />
    </Hoja>
  );
}

// ── 2 · Hoja quirúrgica ───────────────────────────────────────────────────────
function HojaQuirurgica({ h }: PropsHoja<"hoja_quirurgica">) {
  const P = piezasDe(h.blanco, false);
  const c = h.contenido;
  const d = h.datos;
  const f = FICHA_FORMATO.hoja_quirurgica;
  const grupo = d?.paciente.tipoSangre?.replace(/[+-]$/, "") ?? null;
  const rh = d?.paciente.tipoSangre
    ? d.paciente.tipoSangre.endsWith("-")
      ? "Negativo"
      : d.paciente.tipoSangre.endsWith("+")
        ? "Positivo"
        : null
    : null;
  return (
    <Hoja>
      <P.Cabecera titulo={f.titulo} clave={f.clave} identidad={h.identidad} />
      <P.Caja arriba>
        <P.FilaPaciente p={pacienteImpreso(d)} />
        <P.Fila ultima>
          <P.Campo rotulo="Teléfono" valor={d?.paciente.telefono} span={3} />
          <P.Campo rotulo="Dirección" span={9} ultimaCol />
        </P.Fila>
      </P.Caja>
      <P.Seccion titulo="1 · Solicitud de intervención quirúrgica" nota="La llena el servicio" />
      <P.Caja>
        <P.Fila>
          <P.Campo rotulo="Fecha" valor={d ? fechaCorta(d.hoy) : null} span={2} />
          <P.Campo
            rotulo="Fecha solicitada"
            valor={c?.fecha_solicitada ? fechaCorta(c.fecha_solicitada) : null}
            span={2}
          />
          <P.Campo rotulo="Hora" valor={v(c?.hora)} span={2} />
          <P.CampoOpciones rotulo="Prioridad" span={3}>
            <P.Casilla texto="Baja" marcada={c?.prioridad === "baja"} />
            <P.Casilla texto="Media" marcada={c?.prioridad === "media"} />
            <P.Casilla texto="Alta" marcada={c?.prioridad === "alta"} />
          </P.CampoOpciones>
          <P.CampoOpciones rotulo="Tipo" span={3} ultimaCol>
            <P.Casilla texto="Electiva" marcada={c?.tipo === "electiva"} />
            <P.Casilla texto="Urgencia" marcada={c?.tipo === "urgencia"} />
          </P.CampoOpciones>
        </P.Fila>
        <P.Fila>
          <P.Campo
            rotulo="Diagnóstico preoperatorio"
            valor={v(c?.diagnostico)}
            span={8}
            lineas={2}
          />
          <P.Campo
            rotulo="Tiempo estimado de cirugía"
            valor={v(c?.tiempo_estimado)}
            span={4}
            ultimaCol
          />
        </P.Fila>
        <P.Fila>
          <P.Campo rotulo="Operación planeada" valor={v(c?.operacion)} span={8} lineas={2} />
          <P.CampoOpciones rotulo="Anestesia proyectada" span={4} ultimaCol>
            <P.Casilla texto="Local" marcada={c?.anestesia === "local"} />
            <P.Casilla texto="Regional" marcada={c?.anestesia === "regional"} />
            <P.Casilla texto="General" marcada={c?.anestesia === "general"} />
          </P.CampoOpciones>
        </P.Fila>
        <P.Fila ultima>
          <P.Celda span={12} ultimaCol>
            <P.Rotulo texto="Solicitud de sangre" />
            <View style={{ flexDirection: "row", alignItems: "flex-end", paddingTop: 2 }}>
              <EnLinea blanco={h.blanco} rotulo="Grupo" valor={grupo} />
              <EnLinea blanco={h.blanco} rotulo="Rh" valor={rh} />
              <EnLinea
                blanco={h.blanco}
                rotulo="En quirófano"
                valor={ml(c?.sangre_quirofano_ml)}
                unidad="ml"
              />
              <EnLinea
                blanco={h.blanco}
                rotulo="En reserva"
                valor={ml(c?.sangre_reserva_ml)}
                unidad="ml"
              />
            </View>
          </P.Celda>
        </P.Fila>
      </P.Caja>
      <P.Firmas
        firmas={[
          {
            rotulo: "Nombre, matrícula y firma del MNF cirujano",
            nombre: personaEnFirma(d?.tratante, true),
          },
          {
            rotulo: "Nombre y firma del jefe de servicio",
            nota: "(Mat.)",
            nombre: personaEnFirma(d?.jefe, true),
          },
        ]}
      />
      <P.Seccion titulo="2 · Programación del quirófano" nota="La llena la unidad quirúrgica" />
      <P.Caja>
        <P.Fila ultima>
          <P.Campo rotulo="Día" span={2} />
          <P.Campo rotulo="Hora" span={2} />
          <P.Campo rotulo="Sala" span={2} />
          <P.Campo
            rotulo="Nombre, matrícula y firma del jefe o encargado de la unidad quirúrgica"
            span={6}
            ultimaCol
            alto={33}
          />
        </P.Fila>
      </P.Caja>
      <P.Seccion titulo="3 · Registro de intervención quirúrgica" nota="Se llena en sala, a mano" />
      <P.Caja grow>
        <P.Fila>
          <P.Campo rotulo="Hora de entrada del paciente a la sala quirúrgica" span={4} />
          <P.Campo rotulo="Hora de inicio de anestesia" span={4} />
          <P.Campo rotulo="Anestesia administrada" span={4} ultimaCol />
        </P.Fila>
        <P.Fila grow>
          <P.Campo rotulo="Diagnóstico postoperatorio" span={12} ultimaCol grow />
        </P.Fila>
        <P.Fila grow>
          <P.Campo rotulo="Operación realizada" span={12} ultimaCol grow />
        </P.Fila>
        <P.Fila>
          <P.Campo rotulo="Ayudantes · 1" span={4} />
          <P.Campo rotulo="2" span={4} />
          <P.Campo rotulo="3" span={4} ultimaCol />
        </P.Fila>
        <P.Fila>
          <P.Campo rotulo="Examen histopatológico transoperatorio solicitado" span={6} />
          <P.Campo rotulo="Otros estudios transoperatorios" span={6} ultimaCol />
        </P.Fila>
        <P.Fila>
          <P.Campo rotulo="Conteo del sangrado" span={4} />
          <P.CampoOpciones
            rotulo="Reporte de gasas, compresas, instrumental y canalizaciones"
            span={8}
            ultimaCol
          >
            <P.Casilla texto="Completa" deArgus={false} />
            <P.Casilla texto="Incompleta" deArgus={false} />
          </P.CampoOpciones>
        </P.Fila>
        <P.Fila ultima grow>
          <P.Campo rotulo="Nombre, matrícula y firma del médico anestesiólogo" span={4} grow />
          <P.Campo
            rotulo="Nombre, matrícula y firma de la enfermera especialista quirúrgica"
            span={4}
            grow
          />
          <P.Campo
            rotulo="Nombre, matrícula y firma de la enfermera general (circulante)"
            span={4}
            ultimaCol
            grow
          />
        </P.Fila>
      </P.Caja>
      <P.Pie pie={h.pie} marca={h.marca} />
    </Hoja>
  );
}

/** «Grupo O», «En quirófano 300 ml»: rótulo en línea con el valor grande. */
function EnLinea({
  rotulo,
  valor,
  unidad,
  blanco,
}: {
  rotulo: string;
  valor: string | null;
  unidad?: string;
  blanco: boolean;
}) {
  const P = piezasDe(blanco, false);
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", marginRight: 16.5 }}>
      <Text style={{ fontSize: 8.6, marginRight: 3 }}>{rotulo}</Text>
      {valor && !blanco ? (
        <Text style={[TABULAR, { fontSize: 11, fontWeight: PESO.semi, lineHeight: 1 }]}>
          {valor}
        </Text>
      ) : (
        <P.Raya ancho={40} />
      )}
      {unidad ? <Text style={{ fontSize: 8.6, marginLeft: 2 }}>{unidad}</Text> : null}
    </View>
  );
}

// ── 3 · 4-30-200 · Solicitud de servicios (dos tantos) ────────────────────────
function TantoServicios({
  h,
  tanto,
  derecha,
}: PropsHoja<"servicios"> & { tanto: string; derecha: string }) {
  const P = piezasDe(h.blanco, false);
  const c = h.contenido;
  const d = h.datos;
  const f = FICHA_FORMATO.servicios;
  return (
    <P.Tanto>
      <P.Cabecera titulo={f.titulo} clave={f.clave} identidad={h.identidad} mini tanto={tanto} />
      <P.Caja arriba>
        <P.FilaPaciente p={pacienteImpreso(d)} />
        <P.Fila>
          <P.Campo rotulo="Para ser atendido por" valor={v(c?.para)} span={7} enfasis />
          <P.Campo rotulo="Enviado por" valor={d ? h.identidad.servicio : null} span={3} />
          <P.Campo rotulo="Fecha" valor={d ? fechaCorta(d.hoy) : null} span={2} ultimaCol />
        </P.Fila>
        <P.Fila ultima>
          <P.Campo
            rotulo="Diagnóstico"
            valor={v(c?.diagnostico) ?? (d ? diagnosticoImpreso(d.estancia) : null)}
            span={12}
            ultimaCol
            lineas={2}
          />
        </P.Fila>
      </P.Caja>
      <View
        style={{
          flexGrow: 1,
          borderWidth: 0.75,
          borderTopWidth: 0,
          borderColor: NEGRO,
          paddingTop: 2.25,
          paddingHorizontal: 5.25,
          paddingBottom: 4.5,
        }}
      >
        <P.Rotulo texto="Motivo de la solicitud y datos clínicos" />
        <P.Renglones texto={c?.motivo} maxLineas={7} />
      </View>
      <P.Firmas
        firmas={[
          {
            rotulo: "Solicita",
            nota: "(nombre, matrícula y firma)",
            nombre: personaEnFirma(d?.quien ?? d?.tratante, true),
            espacio: "chico",
          },
          { rotulo: "Recibió", nota: "(nombre, fecha y hora)", espacio: "chico" },
        ]}
      />
      <P.Pie pie={h.pie} derecha={derecha} marca={h.marca} />
    </P.Tanto>
  );
}

function HojaServicios({ h }: PropsHoja<"servicios">) {
  const P = piezasDe(h.blanco, false);
  return (
    <Hoja>
      <TantoServicios h={h} tanto="Original · servicio que atiende" derecha="Tanto 1 de 2" />
      <P.Corte />
      <TantoServicios h={h} tanto="Copia · acuse para el expediente" derecha="Tanto 2 de 2" />
    </Hoja>
  );
}

// ── 4 · Consentimiento ────────────────────────────────────────────────────────
function HojaConsentimiento({ h }: PropsHoja<"consentimiento">) {
  const P = piezasDe(h.blanco, false);
  const c = h.contenido;
  const d = h.datos;
  const { blanco } = h;
  const f = FICHA_FORMATO.consentimiento;
  const lugar = d ? [h.identidad.ciudad, fechaCorta(d.hoy)].filter(Boolean).join(" · ") : null;
  return (
    <Hoja>
      <P.Cabecera titulo={f.titulo} clave={f.clave} identidad={h.identidad} />
      <P.Caja arriba>
        <P.FilaPaciente p={pacienteImpreso(d)} />
        <P.Fila ultima>
          <P.Campo rotulo="Lugar y fecha" valor={lugar} span={5} />
          <P.Celda span={7} ultimaCol>
            <Text
              style={{
                fontSize: 6.3,
                fontWeight: PESO.medio,
                lineHeight: 1.35,
                letterSpacing: 0.1,
                textTransform: "uppercase",
              }}
            >
              {FUNDAMENTO_CONSENTIMIENTO}
            </Text>
          </P.Celda>
        </P.Fila>
      </P.Caja>
      <View style={{ flexDirection: "row", alignItems: "flex-end", marginTop: 12 }}>
        <Text style={{ fontSize: 11, fontWeight: PESO.semi, marginRight: 7.5 }}>Yo:</Text>
        <View style={{ flexGrow: 1, alignItems: "center" }}>
          <View
            style={{
              alignSelf: "stretch",
              borderBottomWidth: 0.9,
              borderBottomColor: NEGRO,
              paddingBottom: 1.5,
              minHeight: 15,
            }}
          >
            {d && !blanco ? (
              <Text
                style={{
                  fontSize: d.paciente.nombre.length > 44 ? 8.5 : 11,
                  fontWeight: PESO.semi,
                  textAlign: "center",
                  maxLines: 1,
                  textOverflow: "ellipsis",
                }}
              >
                {d.paciente.nombre.toLocaleUpperCase("es-MX")}
              </Text>
            ) : null}
          </View>
          <View style={{ marginTop: 1.5 }}>
            <P.Rotulo texto="Nombre del paciente" centro />
          </View>
        </View>
      </View>
      <Text
        style={{
          fontSize: 10.6,
          fontWeight: PESO.regular,
          lineHeight: 1.5,
          textAlign: "justify",
          marginTop: 9,
        }}
      >
        {DECLARACION_CONSENTIMIENTO}
      </Text>
      <View style={{ marginTop: 10.5 }}>
        <P.Caja>
          <P.Fila>
            <P.Campo
              rotulo="Diagnóstico previo al procedimiento o intervención quirúrgica"
              valor={v(c?.diagnostico)}
              span={12}
              ultimaCol
              lineas={2}
            />
          </P.Fila>
          <P.Fila>
            <P.Campo
              rotulo="Procedimiento o intervención quirúrgica proyectada"
              valor={v(c?.procedimiento)}
              span={9}
              lineas={2}
            />
            <P.CampoOpciones rotulo="Tipo" span={3} ultimaCol>
              <P.Casilla texto="Electiva" marcada={c?.tipo === "electiva"} />
              <P.Casilla texto="Urgencia" marcada={c?.tipo === "urgencia"} />
            </P.CampoOpciones>
          </P.Fila>
          <P.Fila>
            <P.Celda span={12} ultimaCol alto={40}>
              <P.Rotulo texto="Riesgos más frecuentes inherentes a la intervención quirúrgica y a las condiciones actuales del paciente" />
              {c?.riesgos && !blanco ? (
                <Text
                  style={{
                    fontSize: c.riesgos.length > 500 ? 8.6 : 9.5,
                    fontWeight: PESO.regular,
                    lineHeight: 1.35,
                    marginTop: 1.5,
                    maxLines: 7,
                    textOverflow: "ellipsis",
                  }}
                >
                  {c.riesgos}
                </Text>
              ) : null}
            </P.Celda>
          </P.Fila>
          <P.Fila ultima>
            <P.Celda span={12} ultimaCol alto={40.5}>
              <P.Rotulo texto="Beneficios" />
              {c?.beneficios && !blanco ? (
                <Text
                  style={{
                    fontSize: 9.5,
                    fontWeight: PESO.medio,
                    lineHeight: 1.3,
                    marginTop: 1,
                    maxLines: 2,
                    textOverflow: "ellipsis",
                  }}
                >
                  {c.beneficios}
                </Text>
              ) : null}
            </P.Celda>
          </P.Fila>
        </P.Caja>
      </View>
      <View style={{ flexGrow: 1 }} />
      <P.Firmas
        firmas={[
          {
            rotulo:
              "Nombre completo y firma del paciente, familiar, tutor o persona legalmente responsable",
            nombre: d ? d.paciente.nombre : null,
            espacio: "grande",
          },
          { rotulo: "Nombre completo y firma del testigo", espacio: "grande" },
        ]}
      />
      <P.Firmas
        marginTop={10.5}
        firmas={[
          {
            rotulo: "Nombre completo y firma del médico tratante",
            nombre: personaEnFirma(d?.tratante, true),
            espacio: "grande",
          },
          { rotulo: "Nombre completo y firma del testigo", espacio: "grande" },
        ]}
      />
      <P.Pie pie={h.pie} marca={h.marca} />
    </Hoja>
  );
}

// ── 5 · Rayos X y laboratorio ─────────────────────────────────────────────────
function MitadRayos({
  h,
  mini,
  derecha,
}: PropsHoja<"estudios"> & { mini: boolean; derecha: string }) {
  const P = piezasDe(h.blanco, mini);
  const r = h.contenido?.rayos;
  const d = h.datos;
  return (
    <P.Tanto>
      <P.Cabecera
        titulo="Solicitud de estudios radiográficos"
        clave="Rayos X"
        identidad={h.identidad}
        mini={mini}
      />
      <P.Caja arriba>
        <P.FilaPaciente p={pacienteImpreso(d)} />
        <P.Fila ultima>
          <P.Campo rotulo="CURP" valor={d?.paciente.curp} span={3} />
          <P.Campo rotulo="Unidad de adscripción" valor={d ? h.identidad.unidad : null} span={4} />
          <P.Campo
            rotulo="Servicio que solicita"
            valor={d ? h.identidad.servicio : null}
            span={3}
          />
          <P.Campo
            rotulo="Fecha de la solicitud"
            valor={d ? fechaCorta(d.hoy) : null}
            span={2}
            ultimaCol
          />
        </P.Fila>
      </P.Caja>
      <P.Leyenda texto="A llenar por el médico solicitante · No se acepta si no está completa y legible" />
      <P.Caja sinBordeArriba grow>
        <P.Fila ultima grow>
          <P.CampoOpciones
            rotulo="Región anatómica"
            nota="· señale con una X el estudio solicitado"
            span={5}
          >
            {REGIONES_RX.map((x) => (
              <P.Casilla
                key={x.clave}
                texto={x.etiqueta}
                ancho="50%"
                marcada={r?.regiones.includes(x.clave)}
              />
            ))}
          </P.CampoOpciones>
          <P.Celda span={7} ultimaCol>
            <P.Rotulo texto="IDX." />
            {d && !h.blanco ? (
              <Text
                style={{
                  fontSize: mini ? 8.4 : 9.5,
                  fontWeight: PESO.medio,
                  marginTop: 0.75,
                  maxLines: 2,
                }}
              >
                {diagnosticoImpreso(d.estancia)}
              </Text>
            ) : (
              <View style={{ height: 12 }} />
            )}
            <View style={{ marginTop: 3.75 }}>
              <P.Rotulo texto="Anotar datos clínicos, diagnóstico presuncional y la región anatómica interesada" />
            </View>
            <P.Renglones texto={r?.datos_clinicos} maxLineas={mini ? 4 : 12} />
          </P.Celda>
        </P.Fila>
      </P.Caja>
      <P.Firmas
        firmas={[
          null,
          {
            rotulo: "Nombre, matrícula y firma del médico",
            nombre: personaEnFirma(d?.quien ?? d?.tratante, true),
            espacio: "chico",
          },
        ]}
      />
      <P.Pie pie={h.pie} derecha={derecha} marca={h.marca} />
    </P.Tanto>
  );
}

function MitadLaboratorio({
  h,
  mini,
  derecha,
  catalogo,
}: PropsHoja<"estudios"> & { mini: boolean; derecha: string; catalogo: string[] }) {
  const P = piezasDe(h.blanco, mini);
  const l = h.contenido?.laboratorio;
  const d = h.datos;
  const pedidos = l?.estudios ?? [];
  // La lista del servicio y, al final, lo pedido que no está en ella (no se pierde nada).
  const lista = [...catalogo, ...pedidos.filter((x) => !catalogo.includes(x))].slice(0, 24);
  return (
    <P.Tanto>
      <P.Cabecera
        titulo="Solicitud de estudios de laboratorio clínico"
        clave="Laboratorio"
        identidad={h.identidad}
        mini={mini}
      />
      <P.Caja arriba>
        <P.FilaPaciente p={pacienteImpreso(d)} />
        <P.Fila>
          <P.Campo rotulo="Fecha de solicitud" valor={d ? fechaCorta(d.hoy) : null} span={2} />
          <P.CampoOpciones rotulo="Paciente externo" span={2}>
            {/* Quien espera cama está hospitalizado (no es externo; 0410). */}
            <P.Casilla texto="Sí" marcada={Boolean(d && !hospitalizado(d))} />
            <P.Casilla texto="No" marcada={Boolean(d && hospitalizado(d))} />
          </P.CampoOpciones>
          <P.Campo
            rotulo="Servicio que solicita"
            valor={d ? h.identidad.servicio : null}
            span={3}
          />
          <P.Campo rotulo="Fecha de sig. consulta" span={2} />
          <P.CampoOpciones rotulo="Prioridad" span={3} ultimaCol>
            <P.Casilla texto="Ordinaria" marcada={l?.prioridad === "ordinaria"} />
            <P.Casilla texto="Urgente" marcada={l?.prioridad === "urgente"} />
          </P.CampoOpciones>
        </P.Fila>
        <P.Fila ultima>
          <P.Campo
            rotulo="Diagnóstico"
            valor={d ? diagnosticoImpreso(d.estancia) : null}
            span={12}
            ultimaCol
            lineas={2}
          />
        </P.Fila>
      </P.Caja>
      <P.Caja sinBordeArriba grow>
        <P.Fila ultima grow>
          <P.Celda span={12} ultimaCol>
            <P.Rotulo texto="Exámenes solicitados" />
            <View style={{ flexDirection: "row", flexWrap: "wrap", paddingTop: 3 }}>
              {lista.map((x) => (
                <P.Casilla key={x} texto={x} ancho="33.3%" marcada={pedidos.includes(x)} />
              ))}
            </View>
            <View style={{ marginTop: 3 }}>
              <P.Rotulo texto="Otros" />
            </View>
            <P.Renglones texto={l?.otros} maxLineas={mini ? 3 : 10} />
          </P.Celda>
        </P.Fila>
      </P.Caja>
      <P.Firmas
        firmas={[
          null,
          {
            rotulo: "Nombre, firma y matrícula del médico tratante",
            nombre: personaEnFirma(d?.tratante ?? d?.quien, true),
            espacio: "chico",
          },
        ]}
      />
      <P.Pie pie={h.pie} derecha={derecha} marca={h.marca} />
    </P.Tanto>
  );
}

/**
 * Rayos X y laboratorio comparten hoja SOLO si se piden los dos (entrevista del 2 dic, punto 22);
 * si se pide uno, esa mitad ocupa la hoja completa, con cabecera grande y espacio para escribir.
 * En blanco salen las dos mitades (plantilla de respaldo).
 */
function HojaEstudios({ h, catalogo }: PropsHoja<"estudios"> & { catalogo: string[] }) {
  const P = piezasDe(h.blanco, false);
  const lab = h.blanco || Boolean(h.contenido?.laboratorio);
  const rx = h.blanco || Boolean(h.contenido?.rayos);
  if (lab && rx)
    return (
      <Hoja>
        <MitadRayos h={h} mini derecha="Rayos X · mitad 1 de 2" />
        <P.Corte />
        <MitadLaboratorio h={h} mini derecha="Laboratorio · mitad 2 de 2" catalogo={catalogo} />
      </Hoja>
    );
  return (
    <Hoja>
      {rx ? (
        <MitadRayos h={h} mini={false} derecha="Rayos X" />
      ) : (
        <MitadLaboratorio h={h} mini={false} derecha="Laboratorio" catalogo={catalogo} />
      )}
    </Hoja>
  );
}

// ── 6 · Vale de material ──────────────────────────────────────────────────────
function TablaMaterial({
  filas,
  renglones,
  blanco,
}: {
  filas: RenglonMaterial[];
  renglones: number;
  blanco: boolean;
}) {
  const celda = (
    ancho: number | undefined,
    contenido: ReactNode,
    centro = false,
    ultima = false,
  ) => (
    <View
      style={{
        ...(ancho ? { width: ancho } : { flexGrow: 1, flexBasis: 0 }),
        borderRightWidth: ultima ? 0 : 0.75,
        borderRightColor: NEGRO,
        paddingHorizontal: 4.5,
        justifyContent: "center",
        alignItems: centro ? "center" : "flex-start",
      }}
    >
      {contenido}
    </View>
  );
  const cab = (t: string) => (
    <Text
      style={{
        fontSize: 5.9,
        fontWeight: PESO.semi,
        letterSpacing: 0.35,
        textTransform: "uppercase",
      }}
    >
      {t}
    </Text>
  );
  const val = (t: string | undefined) =>
    t && !blanco ? (
      <Text style={{ fontSize: t.length > 12 ? 7.5 : 8.6, fontWeight: PESO.medio, maxLines: 1 }}>
        {t}
      </Text>
    ) : null;
  return (
    <View style={{ borderWidth: 0.75, borderColor: NEGRO }}>
      <View
        style={{
          flexDirection: "row",
          height: 11.25,
          borderBottomWidth: 0.75,
          borderBottomColor: NEGRO,
        }}
      >
        {celda(25.5, cab("N.º"), true)}
        {celda(84, cab("Clave"))}
        {celda(undefined, cab("Descripción"))}
        {celda(55.5, cab("Cantidad"), true, true)}
      </View>
      {Array.from({ length: renglones }, (_, i) => {
        const r = filas[i];
        return (
          <View
            key={i}
            style={{
              flexDirection: "row",
              height: 18,
              borderBottomWidth: i === renglones - 1 ? 0 : 0.75,
              borderBottomColor: NEGRO,
            }}
          >
            {celda(
              25.5,
              <Text style={{ fontSize: 7.5, fontWeight: PESO.semi }}>{i + 1}</Text>,
              true,
            )}
            {celda(84, val(r?.clave))}
            {celda(undefined, val(r?.descripcion))}
            {celda(55.5, val(r?.cantidad), true, true)}
          </View>
        );
      })}
    </View>
  );
}

function HojaMaterial({ h }: PropsHoja<"material">) {
  const P = piezasDe(h.blanco, false);
  const c = h.contenido;
  const d = h.datos;
  const f = FICHA_FORMATO.material;
  return (
    <Hoja>
      <P.Cabecera titulo={f.titulo} clave={f.clave} identidad={h.identidad} />
      <P.Caja arriba>
        <P.Fila>
          <P.Campo rotulo="Vale n.º" span={3} />
          <P.Campo rotulo="Fecha" valor={d ? fechaCorta(d.hoy) : null} span={3} />
          <P.Campo rotulo="Hora" valor={d ? h.pie.impreso.slice(11) : null} span={2} />
          <P.Campo
            rotulo="Fecha de cirugía"
            valor={c?.fecha_cirugia ? fechaCorta(c.fecha_cirugia) : null}
            span={4}
            ultimaCol
            enfasis
          />
        </P.Fila>
        <P.FilaPaciente p={pacienteImpreso(d)} />
        <P.Fila ultima>
          <P.Campo rotulo="Diagnóstico" valor={v(c?.diagnostico)} span={12} ultimaCol />
        </P.Fila>
      </P.Caja>
      <P.Seccion titulo="Material solicitado" />
      <TablaMaterial blanco={h.blanco} filas={c?.material ?? []} renglones={RENGLONES_MATERIAL} />
      <P.Seccion titulo="Material alternativo" />
      <TablaMaterial
        blanco={h.blanco}
        filas={c?.alternativo ?? []}
        renglones={RENGLONES_ALTERNATIVO}
      />
      <View style={{ flexGrow: 1 }} />
      <P.Firmas
        firmas={[
          {
            rotulo: "Médico que solicita",
            nota: "(apellido paterno, materno y nombre(s) · matrícula · firma)",
            nombre: personaEnFirma(d?.tratante ?? d?.quien, true),
            espacio: "grande",
          },
          {
            rotulo: "Personal de almacén que recibe",
            nota: "(apellido paterno, materno y nombre(s) · matrícula · firma)",
            espacio: "grande",
          },
          {
            rotulo: "Personal de CEyE o subCEyE que recibe",
            nota: "(apellido paterno, materno y nombre(s) · matrícula · firma)",
            espacio: "grande",
          },
        ]}
      />
      <P.Pie pie={h.pie} marca={h.marca} />
    </Hoja>
  );
}

// ── 7 · Hemoderivados (tres tantos) ───────────────────────────────────────────
function TantoTransfusion({
  h,
  tanto,
  derecha,
}: PropsHoja<"transfusion"> & { tanto: string; derecha: string }) {
  const P = piezasDe(h.blanco, true);
  const c = h.contenido;
  const d = h.datos;
  const f = FICHA_FORMATO.transfusion;
  // Solicitud de donación (u2, 0566): la misma hoja, para el familiar, con cuántos paquetes se
  // piden. El tipo de sangre del expediente manda; si no hay, el que se dijo al pedirlos.
  const donacion = Boolean(c?.donacion) && !h.blanco;
  const ts = d?.paciente.tipoSangre ?? (donacion ? (c?.tipo_sangre ?? null) : null);
  const grupo = ts ? ts.replace(/[+-]$/, "") : null;
  const rh = ts ? (ts.endsWith("-") ? "Negativo" : ts.endsWith("+") ? "Positivo" : null) : null;
  const hb = d ? (d.labs.hb ?? d.estancia.hbUltima) : null;
  const quien = d?.quien;
  return (
    <P.Tanto>
      <P.Cabecera
        titulo={donacion ? "Solicitud de donación" : f.titulo}
        clave={f.clave}
        identidad={h.identidad}
        mini
        tanto={tanto}
      />
      <P.Caja arriba>
        <P.FilaPaciente p={pacienteImpreso(d)} />
        {donacion ? (
          <P.Fila>
            <P.Campo
              rotulo="Donación de sangre"
              valor={leyendaDonacion(c?.paquetes ?? 1, ts)}
              span={12}
              ultimaCol
              enfasis
            />
          </P.Fila>
        ) : null}
        <P.Fila>
          <P.CampoOpciones rotulo="Por" span={7}>
            {PRODUCTOS_SANGRE.slice(0, 3).map((p) => (
              <P.Casilla key={p.clave} texto={p.etiqueta} marcada={c?.producto === p.clave} />
            ))}
            <View style={{ flexDirection: "row", alignItems: "flex-end" }}>
              <P.Casilla texto="Otros" marcada={c?.producto === "otros"} />
              {c?.producto_otro && !h.blanco ? (
                <Text style={{ fontSize: 7.8, fontWeight: PESO.semi }}>{c.producto_otro}</Text>
              ) : (
                <P.Raya ancho={40} />
              )}
            </View>
          </P.CampoOpciones>
          <P.CampoOpciones span={3}>
            <P.Casilla texto="Ordinaria" marcada={c?.prioridad === "ordinaria"} />
            <P.Casilla texto="Urgente" marcada={c?.prioridad === "urgente"} />
          </P.CampoOpciones>
          <P.Campo
            rotulo="Volumen total solicitado (PG)"
            valor={c?.paquetes ? String(c.paquetes) : null}
            span={2}
            ultimaCol
            enfasis
          />
        </P.Fila>
        <P.Fila>
          <P.Campo rotulo="Diagnóstico" valor={v(c?.diagnostico)} span={4} lineas={2} />
          <P.Campo
            rotulo="Operación el día"
            nota="(con hemoderivados para esta fecha)"
            valor={c?.fecha_operacion ? fechaCorta(c.fecha_operacion) : null}
            span={3}
          />
          <P.Campo
            rotulo="A las"
            valor={c?.hora_operacion ? `${c.hora_operacion} horas` : null}
            span={2}
          />
          <P.CampoOpciones span={3} ultimaCol>
            <P.Casilla texto="Externo" marcada={Boolean(d && !hospitalizado(d))} />
            <P.Casilla texto="Hospitalizado" marcada={Boolean(d && hospitalizado(d))} />
          </P.CampoOpciones>
        </P.Fila>
        <P.Fila>
          <P.Campo
            rotulo="Tener disponible para aplicación inmediata o en quirófano (ml)"
            valor={ml(c?.inmediata_ml)}
            span={4}
          />
          <P.Campo rotulo="Reserva (ml)" valor={ml(c?.reserva_ml)} span={2} />
          <P.Campo rotulo="Grupo sanguíneo A. B. O." valor={grupo} span={2} enfasis />
          <P.CampoOpciones rotulo="Rh(D)" span={2}>
            {rh && !h.blanco ? (
              <Text style={{ fontSize: 8.4, fontWeight: PESO.medio, marginRight: 5 }}>{rh}</Text>
            ) : null}
            <P.Casilla texto="Se desconoce" marcada={Boolean(d && !ts)} />
          </P.CampoOpciones>
          <P.Campo
            rotulo="Hb"
            valor={hb !== null && hb !== undefined ? String(hb) : null}
            span={1}
          />
          <P.Campo rotulo="Ht" span={1} ultimaCol />
        </P.Fila>
        <P.Fila>
          <P.CampoOpciones rotulo="Transfusiones previas" span={2}>
            <P.Casilla texto="Sí" marcada={c?.transfusiones_previas === "si"} />
            <P.Casilla texto="No" marcada={c?.transfusiones_previas === "no"} />
          </P.CampoOpciones>
          <P.Campo
            rotulo="¿Reacciones postransfusionales?"
            valor={v(c?.reacciones)}
            span={3}
            lineas={1}
          />
          <P.Campo rotulo="Fecha de la última" span={2} />
          <P.CampoOpciones rotulo="¿Embarazos previos?" span={2}>
            <P.Casilla texto="Sí" deArgus={false} />
            <P.Casilla texto="No" deArgus={false} />
          </P.CampoOpciones>
          <P.CampoOpciones rotulo="¿Productos con enf. hemolítica?" span={3} ultimaCol>
            <P.Casilla texto="Sí" deArgus={false} />
            <P.Casilla texto="No" deArgus={false} />
          </P.CampoOpciones>
        </P.Fila>
        <P.Fila ultima>
          <P.Campo
            rotulo="Solicita"
            valor={personaEnFirma(quien, true)}
            span={4}
            alto={30}
            lineas={2}
          />
          <P.Campo rotulo="Firma" span={2} alto={30} />
          <P.Campo rotulo="Fecha" valor={d ? fechaCorta(d.hoy) : null} span={2} alto={30} />
          <P.Campo rotulo="Hora" valor={d ? h.pie.impreso.slice(11) : null} span={1} alto={30} />
          <P.Campo
            rotulo="Recibió la solicitud"
            nota="(nombre, fecha y hora)"
            span={3}
            ultimaCol
            alto={30}
          />
        </P.Fila>
      </P.Caja>
      <View style={{ flexGrow: 1 }} />
      <P.Pie pie={h.pie} derecha={derecha} marca={h.marca} />
    </P.Tanto>
  );
}

function HojaTransfusion({ h }: PropsHoja<"transfusion">) {
  const P = piezasDe(h.blanco, true);
  // La de donación se le entrega al familiar «para que vaya a trabajo social, banco de sangre…».
  const tantos =
    h.contenido?.donacion && !h.blanco
      ? ["Para el familiar", "Para trabajo social", "Para banco de sangre"]
      : ["Banco de sangre", "Para laboratorio", "Para enfermería"];
  return (
    <Hoja>
      <TantoTransfusion h={h} tanto={tantos[0]} derecha="Tanto 1 de 3" />
      <P.Corte />
      <TantoTransfusion h={h} tanto={tantos[1]} derecha="Tanto 2 de 3" />
      <P.Corte />
      <TantoTransfusion h={h} tanto={tantos[2]} derecha="Tanto 3 de 3" />
    </Hoja>
  );
}

// ── Documento ──────────────────────────────────────────────────────────────────
function UnaHoja({ h, catalogo }: { h: HojaFormato; catalogo: string[] }) {
  switch (h.formato) {
    case "referencia":
      return <HojaReferencia h={h as HojaFormato<"referencia">} />;
    case "hoja_quirurgica":
      return <HojaQuirurgica h={h as HojaFormato<"hoja_quirurgica">} />;
    case "servicios":
      return <HojaServicios h={h as HojaFormato<"servicios">} />;
    case "consentimiento":
      return <HojaConsentimiento h={h as HojaFormato<"consentimiento">} />;
    case "estudios":
      return <HojaEstudios h={h as HojaFormato<"estudios">} catalogo={catalogo} />;
    case "material":
      return <HojaMaterial h={h as HojaFormato<"material">} />;
    case "transfusion":
      return <HojaTransfusion h={h as HojaFormato<"transfusion">} />;
  }
}

/**
 * Una o varias hojas en un PDF (el paquete prequirúrgico sale junto). `catalogo` es la lista corta
 * de laboratorio del servicio (las casillas de «Exámenes solicitados»).
 */
export function DocumentoFormatos({
  hojas,
  titulo,
  catalogo,
}: {
  hojas: HojaFormato[];
  titulo: string;
  catalogo: string[];
}) {
  return (
    <Document title={titulo} author="Argus" creator="Argus" producer="Argus" language="es-MX">
      {hojas.map((h, i) => (
        <UnaHoja key={i} h={h} catalogo={catalogo} />
      ))}
    </Document>
  );
}
