/**
 * Datos ficticios de los siete formatos (los de la maqueta aprobada) para las pruebas y para mirar
 * los PDF. Ninguna persona, número ni clave es real; ningún logo institucional.
 */
import {
  CATALOGOS_FABRICA,
  contenidoInicial,
  normalizarContenido,
  type ContenidoPorFormato,
  type DatosFormato,
  type Formato,
} from "@/lib/dominio/formatos";
import { marcaDePie } from "@/lib/marca";
import type { HojaFormato } from "./hojas";
import type { IdentidadImpresa, PieImpreso } from "./piezas";

export const IDENTIDAD_DEMO: IdentidadImpresa = {
  instituciones: ["Institución de prueba", "Órgano de operación de prueba"],
  unidad: "Hospital General Regional de Prueba",
  servicio: "Traumatología y Ortopedia",
  delegacion: "Delegación de prueba",
  ciudad: "Ciudad de Prueba",
  logo: null,
  logoSecundario: null,
};

export const PIE_DEMO: PieImpreso = {
  impreso: "02/12/2026 07:42",
  quien: "Dr. Raúl Canul Tun, R2",
  folio: "000128",
  leyenda: "DATOS DE PRUEBA",
};

const persona = (
  nombre: string,
  matricula: string,
  tipo: "jefe" | "medico_base" | "residente",
  grado: string | null = null,
) => ({
  nombre,
  matricula,
  tipo,
  grado,
});

export function datosDemo(
  cambios: Partial<DatosFormato["paciente"]> = {},
  estancia: Partial<DatosFormato["estancia"]> = {},
): DatosFormato {
  return {
    hoy: "2026-12-02",
    zona: null,
    paciente: {
      nombre: "Chan Uc, Pedro Alberto",
      nss: "00994600123",
      agregado: "4M1946PE",
      curp: "CAUP461103HYNHCD09",
      sexo: "M",
      telefono: "999 555 0142",
      tipoSangre: "O+",
      edad: 78,
      ...cambios,
    },
    estancia: {
      id: "00000000-0000-4000-8000-00000000d001",
      cama: "312",
      esperaLugar: null,
      esperaDetalle: null,
      diagnosticoTexto: "Fractura transtrocantérica de fémur",
      diagnosticoCie10: "S72.1",
      lado: "derecho",
      fechaIngreso: "2026-11-30",
      comorbilidades: ["hipertension", "tiroides"],
      comorbilidadOtra: null,
      hbUltima: 11.8,
      envioDestino: "Hospital de Especialidades de Prueba",
      region: "femur",
      ...estancia,
    },
    labs: { hb: 11.8, tp: 12.4, plaquetas: 231000, glucosa: 104, tsh: null },
    cirugia: {
      origen: "piso",
      prioridad: 2,
      diagnosticoTexto: "Fractura transtrocantérica de fémur derecho",
      diagnosticoCie10: "S72.1",
      procedimiento: "Osteosíntesis con clavo centromedular de fémur derecho",
      procedimientoCie9: "79.35",
      requiereMaterial: true,
      fecha: "2026-12-04",
      duracionMin: 90,
    },
    firma: persona("Dra. Laura Pech Dzul", "99000087", "medico_base"),
    tratante: persona("Dra. Laura Pech Dzul", "99000087", "medico_base"),
    jefe: { ...persona("Dr. Ernesto May Cauich", "99000015", "jefe"), suplente: false },
    quien: persona("Dr. Raúl Canul Tun", "99000412", "residente", "R2"),
  };
}

/** Lo capturado de ejemplo para cada formato (como en la maqueta). */
export function contenidoDemo<F extends Formato>(
  formato: F,
  datos = datosDemo(),
): ContenidoPorFormato[F] {
  const base = contenidoInicial(formato, datos, CATALOGOS_FABRICA, null);
  const extra: Partial<Record<Formato, unknown>> = {
    referencia: {
      ...base,
      especialidad: "Cardiología",
      delegacion_destino: "Delegación de prueba",
      diagnostico:
        "Fractura transtrocantérica de fémur derecho (S72.1). Fibrilación auricular de reciente diagnóstico.",
    },
    estudios: {
      laboratorio: { estudios: ["Biometría hemática"], prioridad: "urgente" },
      rayos: {
        regiones: ["huesos"],
        proyecciones: ["AP", "Lateral"],
        datos_clinicos:
          "Rx AP y lateral de rodilla derecha. Control posquirúrgico de osteosíntesis con placa.",
      },
    },
    material: {
      ...base,
      material: [
        { clave: "DEMO-0231", descripcion: "Placa tercio de caña, 7 orificios", cantidad: "1" },
        { clave: "DEMO-0410", descripcion: "Tornillo cortical 3.5 mm × 14 mm", cantidad: "4" },
        { clave: "DEMO-0412", descripcion: "Tornillo cortical 3.5 mm × 16 mm", cantidad: "4" },
        {
          clave: "DEMO-0455",
          descripcion: "Tornillo esponjoso 4.0 mm × 40 mm, rosca parcial",
          cantidad: "2",
        },
        { descripcion: "Clavo de Kirschner 1.6 mm", cantidad: "2" },
      ],
      alternativo: [
        {
          clave: "DEMO-0240",
          descripcion: "Placa de reconstrucción 3.5 mm, 7 orificios",
          cantidad: "1",
        },
      ],
    },
    transfusion: { ...base, hora_operacion: "08:00", reacciones: "No" },
  };
  return normalizarContenido(formato, extra[formato] ?? base);
}

const LARGO =
  "Texto de prueba deliberadamente largo para comprobar que la hoja no se parte en dos ni se encima. ";

/** Datos y capturas al máximo de lo que admite cada campo: la hoja sigue siendo una. */
export function contenidoLargo<F extends Formato>(formato: F): ContenidoPorFormato[F] {
  const t = (n: number) => LARGO.repeat(Math.ceil(n / LARGO.length)).slice(0, n);
  const crudo: Record<Formato, unknown> = {
    referencia: {
      prioridad: "urgente",
      especialidad: t(120),
      unidad_destino: t(160),
      delegacion_destino: t(80),
      diagnostico: t(400),
      resumen: t(2400),
      motivo: 8,
    },
    estudios: {
      laboratorio: { estudios: CATALOGOS_FABRICA.laboratorio, otros: t(200), prioridad: "urgente" },
      rayos: {
        regiones: ["craneo", "torax", "huesos", "especial"],
        proyecciones: ["AP", "Lateral", "Oblicua", "Axial"],
        datos_clinicos: t(400),
      },
    },
    servicios: { para: t(120), motivo: t(1200), diagnostico: t(400) },
    hoja_quirurgica: {
      prioridad: "alta",
      tipo: "urgencia",
      anestesia: "general",
      sangre_quirofano_ml: 900,
      sangre_reserva_ml: 900,
      fecha_solicitada: "2026-12-04",
      hora: "08:00",
      tiempo_estimado: t(40),
      diagnostico: t(400),
      operacion: t(400),
    },
    consentimiento: {
      tipo: "urgencia",
      diagnostico: t(400),
      procedimiento: t(400),
      riesgos: t(1500),
      beneficios: t(600),
    },
    material: {
      material: Array.from({ length: 18 }, (_, i) => ({
        clave: `DEMO-${String(i).padStart(4, "0")}-XXXXXXXXXXXX`,
        descripcion: t(160),
        cantidad: "9999999999",
      })),
      alternativo: Array.from({ length: 3 }, () => ({
        clave: "DEMO-9999",
        descripcion: t(160),
        cantidad: "99",
      })),
      fecha_cirugia: "2026-12-04",
      diagnostico: t(400),
    },
    transfusion: {
      producto: "otros",
      producto_otro: t(60),
      prioridad: "urgente",
      paquetes: 10,
      inmediata_ml: 5000,
      reserva_ml: 5000,
      transfusiones_previas: "si",
      reacciones: t(120),
      fecha_operacion: "2026-12-04",
      hora_operacion: "23:59",
      diagnostico: t(400),
    },
  };
  return normalizarContenido(formato, crudo[formato]);
}

export function datosLargos(): DatosFormato {
  const d = datosDemo(
    {
      nombre:
        "Apellidopaternomuylargo Apellidomaternomuylargo, Nombreuno Nombredos Nombretres Nombrecuatro",
    },
    { cama: "WWWWWWWW", diagnosticoTexto: LARGO.repeat(5).slice(0, 300) },
  );
  return {
    ...d,
    tratante: {
      nombre: "Dra. Nombre Larguísimo De Prueba Con Varios Apellidos Compuestos",
      matricula: "999999999999",
      tipo: "medico_base",
      grado: null,
    },
    jefe: {
      nombre: "Dr. Jefe Con Un Nombre Igualmente Larguísimo Para Probar",
      matricula: "999999999998",
      tipo: "jefe",
      grado: null,
      suplente: true,
    },
  };
}

export function hojaDemo<F extends Formato>(
  formato: F,
  opciones: {
    blanco?: boolean;
    contenido?: ContenidoPorFormato[F];
    datos?: DatosFormato;
    identidad?: IdentidadImpresa;
  } = {},
): HojaFormato<F> {
  const blanco = opciones.blanco ?? false;
  const datos = opciones.datos ?? datosDemo();
  return {
    formato,
    datos: blanco ? null : datos,
    contenido: blanco ? null : (opciones.contenido ?? contenidoDemo(formato, datos)),
    identidad: opciones.identidad ?? IDENTIDAD_DEMO,
    pie: blanco ? { impreso: "", quien: "", folio: "" } : PIE_DEMO,
    blanco,
    marca: marcaDePie(),
  };
}
