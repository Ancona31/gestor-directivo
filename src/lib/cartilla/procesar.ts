/**
 * De la transcripción cruda (LecturaCruda) al resultado que ve el usuario (ResultadoCartilla):
 * normaliza los tres campos, corre las comprobaciones cruzadas y asigna confianza por campo.
 *
 * Confianza:
 *   no_leida  no hay nada que prellenar.
 *   dudosa    hay valor pero algo lo pone en duda: un "?", una corrección de carácter, un
 *             formato que no cuadra, una comprobación que no coincide, o algo encima (sello,
 *             firma…) sin una comprobación que confirme lo leído.
 *   segura    legible, completo, con formato válido y sin comprobaciones en contra.
 * Lo dudoso se entrega como se leyó, marcado; nunca se completa ni se corrige por adivinanza.
 *
 * CURP, edad y fecha de nacimiento solo entran a las comprobaciones: el resultado no los trae.
 */
import { validarAgregado } from "@/lib/dominio/agregado";
import { fechaMerida } from "@/lib/dominio/fechas";
import {
  comprobarAnioConCurp,
  comprobarAnioConFecha,
  comprobarEdadConAnio,
  comprobarNombreConCurp,
  comprobarSexoConCurp,
  comprobarVerificadorNss,
  datosDeCurp,
} from "./comprobar";
import {
  DESCONOCIDO,
  nombreCompleto,
  normalizarAgregadoLeido,
  normalizarNssLeido,
  normalizarRenglonNombre,
} from "./normalizar";
import type {
  CampoCartilla,
  ComprobacionesCartilla,
  Confianza,
  LecturaCruda,
  Obstruccion,
  RenglonLeido,
  ResultadoCartilla,
} from "./tipos";

/** Cómo se nombra cada campo en los motivos ("Un sello tapa el nombre."). */
const ARTICULO: Record<"nombre" | "nss" | "agregado", string> = {
  nombre: "el nombre",
  nss: "el NSS",
  agregado: "el agregado",
};

function motivoObstruccion(o: Obstruccion, campo: keyof typeof ARTICULO): string | null {
  const a = ARTICULO[campo];
  switch (o) {
    case "ninguna":
      return null;
    case "sello":
      return `Un sello tapa ${a}.`;
    case "firma":
      return `Una firma cruza ${a}.`;
    case "grapa":
      return `Una grapa tapa ${a}.`;
    case "borroso":
      return `${capital(a)} se ve borroso.`;
    case "reflejo":
      return `Un reflejo tapa ${a}.`;
    case "recorte":
      return `${capital(a)} quedó fuera de la foto.`;
    case "otra":
      return `Algo tapa ${a}.`;
  }
}

function capital(t: string): string {
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Acumula motivos y decide la confianza con las reglas de arriba. */
class Evaluacion {
  readonly motivos: string[] = [];
  private duda = false;

  dudar(motivo: string) {
    this.duda = true;
    if (!this.motivos.includes(motivo)) this.motivos.push(motivo);
  }

  confianza(valor: string): Confianza {
    if (valor.replaceAll(DESCONOCIDO, "").trim() === "") return "no_leida";
    return this.duda ? "dudosa" : "segura";
  }
}

/** Duda por el estado del renglón y por lo que tenga encima. */
function revisarRenglon(
  e: Evaluacion,
  r: RenglonLeido,
  campo: keyof typeof ARTICULO,
  confirmado: boolean,
) {
  const obstruccion = motivoObstruccion(r.obstruccion, campo);
  // Lo que está tapado solo se da por bueno si una comprobación lo confirma COMPLETO: hoy solo
  // el verificador del NSS (detecta cualquier error de un dígito). Las iniciales de la CURP no
  // confirman un nombre entero, ni el año y el sexo confirman todo el agregado.
  if (obstruccion && (r.estado !== "legible" || !confirmado)) e.dudar(obstruccion);
  if (r.estado === "parcial") e.dudar(`Parte de ${ARTICULO[campo]} no se distinguió.`);
  if (r.estado === "ilegible" && !obstruccion) e.dudar(`No se pudo leer ${ARTICULO[campo]}.`);
}

export interface OpcionesProceso {
  /** Fecha de hoy (AAAA-MM-DD, Mérida) para acotar años y edades. Por omisión, hoy. */
  hoy?: string;
}

export function procesarLectura(
  cruda: LecturaCruda,
  opciones: OpcionesProceso = {},
): ResultadoCartilla {
  const hoy = opciones.hoy ?? fechaMerida(new Date());
  const anioActual = Number(hoy.slice(0, 4));
  const r = cruda.renglones;
  const curp = datosDeCurp(r.curp.texto, anioActual);

  // ── NSS ────────────────────────────────────────────────────────────────────
  const nss = normalizarNssLeido(r.nss.texto);
  const verificadorNss = comprobarVerificadorNss(nss.diez, nss.verificador);
  const eNss = new Evaluacion();
  revisarRenglon(eNss, r.nss, "nss", verificadorNss === "coincide");
  if (nss.diez.includes(DESCONOCIDO) || nss.extrano)
    eNss.dudar("Algún dígito del NSS no se distinguió.");
  // Letra parecida cambiada por su dígito: vale solo si el verificador la confirma.
  let correccionNss: string | null = null;
  if (nss.corregido) {
    if (verificadorNss === "coincide" && !nss.diez.includes(DESCONOCIDO))
      correccionNss = "Se cambió una letra por el número que parecía; lo confirma el verificador.";
    else eNss.dudar("Había letras donde van números en el NSS.");
  }
  if (nss.diez.replaceAll(DESCONOCIDO, "") !== "" && nss.diez.length !== 10)
    eNss.dudar(`El NSS debe tener 10 dígitos más el verificador; se leyeron ${nss.diez.length}.`);
  if (verificadorNss === "no_coincide")
    eNss.dudar("El dígito verificador no coincide: revisa los 11 dígitos.");
  if (nss.diezCompletos && !nss.verificadorCompleto)
    eNss.dudar("No se leyó el dígito verificador: revisa los 10 dígitos.");

  // ── Agregado ───────────────────────────────────────────────────────────────
  const agr = normalizarAgregadoLeido(r.agregado.texto);
  const agrValido = validarAgregado(agr.texto, anioActual);
  const anioAgr = agrValido.valido ? agrValido.anioNacimiento : null;
  const sexoAgr = agrValido.valido ? agrValido.sexo : null;
  const anioConCurp = comprobarAnioConCurp(anioAgr, curp);
  const anioConFechaNacimiento = comprobarAnioConFecha(anioAgr, r.nacimiento_anio.texto);
  const sexoConCurp = comprobarSexoConCurp(sexoAgr, curp);
  const edadConAnio = comprobarEdadConAnio(r.edad.texto, anioAgr, anioActual);
  const agrConfirmado =
    [anioConCurp, anioConFechaNacimiento, sexoConCurp].includes("coincide") &&
    ![anioConCurp, anioConFechaNacimiento, sexoConCurp, edadConAnio].includes("no_coincide");

  const eAgr = new Evaluacion();
  revisarRenglon(eAgr, r.agregado, "agregado", false);
  if (agr.texto.includes(DESCONOCIDO)) eAgr.dudar("Algún carácter del agregado no se distinguió.");
  // Un carácter parecido (O/0, I/1, S/5, B/8) solo se da por corregido si una comprobación
  // cubre esa parte sin ambigüedad: el año, con la CURP o la fecha de nacimiento. El dígito
  // inicial y el régimen no tienen con qué comprobarse: quedan dudosos.
  let correccionAgr: string | null = null;
  if (agr.corregido) {
    const anioConfirmado =
      agrConfirmado && (anioConCurp === "coincide" || anioConFechaNacimiento === "coincide");
    // Régimen: OR, ES o PE son las únicas formas posibles; un dígito parecido en esas dos
    // posiciones ("0R") tiene una sola lectura válida. Se acepta y se dice.
    const regimenValido = agrValido.valido;
    const partesConfirmadas = agr.corregidoEn.every(
      (p) => (p === "anio" && anioConfirmado) || (p === "regimen" && regimenValido),
    );
    if (partesConfirmadas && !agr.texto.includes(DESCONOCIDO)) {
      const textos: string[] = [];
      if (agr.corregidoEn.includes("anio"))
        textos.push(
          anioConCurp === "coincide"
            ? "Corregido con la CURP: un carácter del año parecía letra."
            : "Corregido con la fecha de nacimiento: un carácter del año parecía letra.",
        );
      if (agr.corregidoEn.includes("regimen"))
        textos.push("Corregido por el formato: el régimen solo puede ser OR, ES o PE.");
      correccionAgr = textos.join(" ");
    } else eAgr.dudar("Se cambió un carácter del agregado que parecía otro.");
  }
  if (agr.texto !== "" && !agrValido.valido && !agr.texto.includes(DESCONOCIDO)) {
    eAgr.dudar(
      agrValido.motivo === "anio"
        ? "El año del agregado no es posible."
        : "El agregado no tiene la forma 1M1990OR.",
    );
  }
  if (anioConCurp === "no_coincide") eAgr.dudar("El año del agregado no coincide con la CURP.");
  if (anioConFechaNacimiento === "no_coincide")
    eAgr.dudar("El año del agregado no coincide con la fecha de nacimiento.");
  if (sexoConCurp === "no_coincide") eAgr.dudar("El sexo del agregado no coincide con la CURP.");
  if (edadConAnio === "no_coincide")
    eAgr.dudar("La edad impresa no cuadra con el año del agregado.");
  // "Segura" exige al menos una comprobación a favor: un dígito mal leído con buena letra no
  // se nota de otro modo. Sin CURP ni fecha de nacimiento legibles, el agregado queda dudoso.
  if (anioConCurp !== "coincide" && anioConFechaNacimiento !== "coincide")
    eAgr.dudar("No se pudo comprobar con la CURP ni con la fecha de nacimiento.");

  // ── Nombre ─────────────────────────────────────────────────────────────────
  const apellidos = normalizarRenglonNombre(r.apellidos.texto);
  const nombres = normalizarRenglonNombre(r.nombres.texto);
  const nombreConCurp = comprobarNombreConCurp(apellidos.texto, nombres.texto, curp);
  const eNom = new Evaluacion();
  for (const renglon of [r.apellidos, r.nombres]) revisarRenglon(eNom, renglon, "nombre", false);
  const completo = nombreCompleto(nombres.texto, apellidos.texto);
  if (completo.includes(DESCONOCIDO) || apellidos.extrano || nombres.extrano)
    eNom.dudar("Alguna letra del nombre no se distinguió.");
  if (completo !== "" && (apellidos.texto === "" || nombres.texto === ""))
    eNom.dudar(
      apellidos.texto === "" ? "No se leyeron los apellidos." : "No se leyó el nombre de pila.",
    );
  if (nombreConCurp === "no_coincide") eNom.dudar("Las iniciales no coinciden con la CURP.");
  // Igual que el agregado: sin las iniciales de la CURP para comprobar, el nombre queda dudoso.
  if (nombreConCurp === "sin_datos") eNom.dudar("No se pudo comprobar con la CURP.");

  // ── Toda la foto ───────────────────────────────────────────────────────────
  const avisos: string[] = [];
  if (!cruda.es_cartilla) {
    avisos.push("La foto no parece una cartilla. Revisa cada dato o escríbelo a mano.");
    for (const e of [eNss, eAgr, eNom]) e.dudar("La foto no parece una cartilla.");
  }
  if (cruda.calidad === "mala") {
    avisos.push("La foto salió poco legible. Si puedes, tómala otra vez con más luz y de frente.");
  }

  const comprobaciones: ComprobacionesCartilla = {
    verificadorNss,
    anioConCurp,
    anioConFechaNacimiento,
    sexoConCurp,
    edadConAnio,
    nombreConCurp,
  };

  const campo = (
    valor: string,
    e: Evaluacion,
    nombre: keyof typeof ARTICULO,
    correccion: string | null = null,
  ): CampoCartilla => {
    const confianza = e.confianza(valor);
    if (confianza === "no_leida" && e.motivos.length === 0)
      e.dudar(`No se pudo leer ${ARTICULO[nombre]}.`);
    return {
      valor: confianza === "no_leida" ? "" : valor,
      confianza,
      motivos: confianza === "segura" ? [] : e.motivos,
      correccion: confianza === "segura" ? correccion : null,
    };
  };

  const campoNss = campo(nss.diez, eNss, "nss", correccionNss);
  const campoNom = campo(completo, eNom, "nombre");
  return {
    nombre: { ...campoNom, apellidos: apellidos.texto, nombres: nombres.texto },
    nss: { ...campoNss, verificador: nss.verificador },
    agregado: campo(agr.texto, eAgr, "agregado", correccionAgr),
    avisos,
    comprobaciones,
  };
}
