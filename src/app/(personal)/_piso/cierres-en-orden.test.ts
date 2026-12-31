import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enSegundoPlano, guardarAccion, hayEnviosEnCamino } from "@/lib/navegacion/acciones";
import { enOrden, los } from "./cierres-en-orden";
import { noSePudo } from "./en-camino";

/** Las que cierran un pendiente, o se lo quitan a quien lo tiene: esperan a su «No se pudo». */
const ESPERAN = [
  "actualizarHoyAccion",
  "agregarLabAccion",
  "agregarPedidoAccion",
  "anularIngresoAccion",
  "anularPendienteAccion",
  "asignarPendienteAccion",
  "cambiarSerieAccion",
  "cancelarTercerNivelAccion",
  "capturarBateriaAccion",
  "capturarValoracionAccion",
  "cerrarConSuFotoAccion",
  "cerrarEstudioConFotosAccion",
  "cerrarPendienteAccion",
  "completarIngresoAccion",
  "contestarCirugiaAccion",
  "contestarInterconsultaAccion",
  "corregirDiagnosticoAccion",
  "corregirLabAccion",
  "decidirNoCandidatoAccion",
  "decidirNoSePudoAccion",
  "dejarEnAltaDemoradaAccion",
  "detenerProgramarAccion",
  "egresarAccion",
  "entregarGuardiaAccion",
  "guardarProtocolo",
  "marcarImpresasAccion",
  "marcarPreparacionAccion",
  "marcarPrioritarioAccion",
  "marcarSolicitudImpresaAccion",
  "masTardeAccion",
  "noAplicaPendienteAccion",
  "pasarALaboratoriosAccion",
  "pedirProtocoloAccion",
  "ponerCamaAccion",
  "quitarDetencionAccion",
  "registrarDonadoresAccion",
  "registrarRegresoAccion",
  "regresaAccion",
  "resolverPendienteAccion",
  "responderEstudioAccion",
  "retirarPorErrorAccion",
  "solicitarSinImprimirAccion",
  "todaviaNoEnCondicionesAccion",
  "tomarTandaAccion",
  "usarCamaApartadaAccion",
  "valoracionNoAptaAccion",
  "yaEnCondicionesAccion",
];

/** Las que no, y por qué. Las que empiezan con «deshacer», «leer» o «version» no se apuntan. */
const NO_ESPERAN: Record<string, readonly string[]> = {
  "espera en en-camino.ts (`antesDeMandar`): su cola manda después": ["guardarAntecedenteAccion"],
  "es el propio «No se pudo»": ["noSePudoAccion", "noSePudoComunAccion"],
  "agrega o prepara: el pendiente todavía no existe": [
    "agregarPendienteDelJefeAccion",
    "confirmarIngreso",
    "crearPedidoAccion",
    "crearPrioritarioAccion",
    "crearSerieAccion",
    "pedirPendienteAccion",
    "prepararEstudioAccion",
    "prepararFormatoAccion",
    "prepararPedidoAccion",
    "prepararPrioritarioAccion",
  ],
  "el pendiente ya estaba cerrado": ["agregarResultadoAccion", "corregirRecomendacionesAccion"],
  "deja un pendiente abierto o lo regresa": [
    "anularActualizacionAccion",
    "anularLabAccion",
    "noSeImprimioAccion",
    "pedirRevaloracionAccion",
    "regresarEstadoAccion",
  ],
  "la foto se guarda; lo que cierra es la acción que sigue": [
    "anularAdjunto",
    "confirmarAdjuntoAccion",
    "prepararAdjuntoAccion",
  ],
  "cambia al paciente, no cierra ninguno de sus pendientes": [
    "anotarDondeEsperaAccion",
    "cambiarFechaAltaAccion",
    "cancelarAltaAccion",
    "concluirManejoConjuntoAccion",
    "darDeAltaAccion",
    "diferirAltaAccion",
    "liberarEsaCamaAccion",
    "liberarSuCamaAccion",
    "marcarGraveAccion",
    "marcarGraveSalidaAccion",
    "otroServicioAccion",
    "programarConLabsAlteradosAccion",
    "programarDirectoAccion",
    "reabrirManejoConjuntoAccion",
    "reasignarAccion",
    "registrarSalidaDelOperadoAccion",
    "registrarSalidaDeUnidadAccion",
    "registrarTrasladoAccion",
    "sigueIgualAccion",
  ],
  "del jefe, que no dice «No se pudo»": [
    "darPorEntregadaAccion",
    "dirigirPrioritarioAccion",
    "pedirEntregaAccion",
    "quitarPrioridadAccion",
    "reintentarPrioritarioAccion",
  ],
  "toma, o suelta al salir, sin cerrar": [
    "enteradoAccion",
    "soltarTandaAccion",
    "tomarPrioritarioAccion",
  ],
  "no es de un pendiente, o solo se lee": [
    "acusarEntregaAccion",
    "anularVistoAccion",
    "apagarColumnasAccion",
    "buscarCirugiasLigables",
    "buscarOperacion",
    "buscarPorNss",
    "canalEnVivoAccion",
    "cuentasDeDonadoresAccion",
    "entregadasSinImprimirAccion",
    "fotosDelPendienteAccion",
    "fotosGuardadasAccion",
    "guardarEstiloImpresoAccion",
    "guardarFilasImpresoAccion",
    "guardarPestanaAccion",
    "guardarVigilarAccion",
    "guardarVistaAccion",
    "hojasEmitidasAccion",
    "latidoModoAccion",
    "marcarVistoAccion",
    "marcarVistosAccion",
    "misAsignadosAccion",
    "ordenarColumnasAccion",
    "registrarCompartido",
    "registrarImpreso",
    "residentesParaAsignarAccion",
    "seriesDelPisoAccion",
    "urlDeDescarga",
  ],
};
const SIN_APUNTAR = /^(deshacer|leer|version)[A-Z]/;

const SRC = resolve(__dirname, "../../..");
const DE_PISO = ["app/(personal)/_piso", "app/(personal)/censo", "app/(personal)/hoy"]
  .concat("app/(personal)/pendientes", "componentes/censo", "componentes/fotos")
  .map((d) => join(SRC, d));

function archivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) return archivos(ruta);
    return /(?<!\.test)\.tsx?$/.test(nombre) ? [ruta] : [];
  });
}
const codigo = DE_PISO.flatMap(archivos).map((ruta) => ({
  ruta: relative(SRC, ruta),
  texto: readFileSync(ruta, "utf8"),
}));
const deServidor = ({ texto }: { texto: string }) => /^\s*["']use server["']/m.test(texto);

/** Dónde se manda sin pasar por `enOrden`: fuera de los `import`, los tipos y los comentarios. */
function sinOrden(texto: string, accion: string): string[] {
  if (!texto.includes(accion)) return [];
  const limpio = texto
    .replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "")
    .replace(/^import [\s\S]*?from [^\n]*/gm, "")
    .replace(/typeof \w+/g, "");
  return [...limpio.matchAll(new RegExp(`(\\S*\\s*)\\b${accion}\\b`, "g"))].flatMap((m) =>
    /\benOrden\(\s*$/.test(m[1]) ? [] : [m[0].trim()],
  );
}

describe("toda acción de Piso que cierra un pendiente espera a su «No se pudo»", () => {
  it("cada acción está apuntada, una sola vez", () => {
    const hay = codigo
      .filter(deServidor)
      .flatMap((x) => [...x.texto.matchAll(/^export async function (\w+)/gm)].map((m) => m[1]));
    const apuntadas = [...ESPERAN, ...Object.values(NO_ESPERAN).flat()];
    expect(hay.length).toBeGreaterThan(100);
    expect([...new Set(hay)].filter((x) => !SIN_APUNTAR.test(x)).sort()).toEqual(apuntadas.sort());
  });
  it("las que esperan pasan por `enOrden` en todas las pantallas", () => {
    const pantallas = codigo.filter((x) => !deServidor(x));
    const faltan = pantallas.flatMap(({ ruta, texto }) =>
      ESPERAN.flatMap((a) => sinOrden(texto, a).map((donde) => `${ruta}: ${donde}`)),
    );
    expect(faltan).toEqual([]);
    for (const a of ESPERAN)
      expect(
        pantallas.some((x) => new RegExp(`enOrden\\(\\s*${a}\\b`).test(x.texto)),
        a,
      ).toBe(true);
  });
  it("la guardia ve una que se manda sola", () => {
    const con = (x: string) => `import { cerrarPendienteAccion } from "./x";\n${x}`;
    expect(
      sinOrden(con("accion: enOrden(cerrarPendienteAccion),"), "cerrarPendienteAccion"),
    ).toEqual([]);
    expect(sinOrden(con("accion: cerrarPendienteAccion,"), "cerrarPendienteAccion")).toHaveLength(
      1,
    );
    expect(sinOrden(con("await cerrarPendienteAccion(id)"), "cerrarPendienteAccion")).toHaveLength(
      1,
    );
  });
});

describe("enOrden", () => {
  afterEach(() => {
    noSePudo.soltarTodo();
    vi.unstubAllGlobals();
  });
  /** «No se pudo» de la TAC de Ana, detenido hasta que se llama lo que devuelve. */
  function enCamino() {
    vi.stubGlobal("window", new EventTarget());
    let contestar = () => {};
    const llego = new Promise<{ ok: true }>((r) => (contestar = () => r({ ok: true })));
    void noSePudo.decir({
      id: "tac",
      pendientes: ["tac"],
      cuales: [{ id: "tac", estanciaId: "ana", tipo: "rx_lesion" }],
      de: "la 301",
      motivo: "Sin material",
      mandar: () => llego,
    });
    return contestar;
  }
  const accion = () => vi.fn(async (...a: string[]) => ({ ok: true as const, a }));
  const pasa = () => new Promise((r) => setTimeout(r));

  it.each([
    ["el mismo pendiente", 0, ["tac"], true],
    ["otro pendiente", 0, ["ecg"], false],
    ["otro de sus datos", 1, ["ana", "tac"], true],
    ["varios, y uno es ese", () => ["ecg", "tac"], ["x"], true],
    ["los de ese tipo del paciente", los(["rx_lesion"]), ["ana"], true],
    ["los de otro tipo del paciente", los(["labs_tomados"]), ["ana"], false],
    ["todos los del paciente", los(), ["ana"], true],
    ["los de otro paciente", los(), ["beto"], false],
    ["todo lo de quien mira", () => "todos" as const, ["x"], true],
    ["ninguno", () => null, ["tac"], false],
  ])("%s", async (_, de, datos, espera) => {
    const contestar = enCamino();
    const cerrar = accion();
    const r = enOrden(cerrar, { de: de as number })(...datos);
    await pasa();
    expect(cerrar).toHaveBeenCalledTimes(espera ? 0 : 1);
    contestar();
    expect((await r).ok).toBe(true);
    expect(cerrar.mock.calls).toEqual([datos]);
  });
  it("sin nada en camino sale en ese momento, sin esperar a ningún reloj", async () => {
    const cerrar = accion();
    void enOrden(cerrar, { de: () => "todos" })("tac");
    await Promise.resolve();
    expect(cerrar).toHaveBeenCalledTimes(1);
  });
  describe("si el «No se pudo» no contesta", () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());
    it("lo de otro paciente sale ya; lo suyo y entregar la guardia, a los 20 segundos", async () => {
      enCamino();
      const [suyo, entregar, deOtro] = [accion(), accion(), accion()];
      void enOrden(suyo)("tac");
      void enOrden(entregar, { de: () => "todos", cierra: false })();
      void enOrden(deOtro, { de: los() })("beto");
      await vi.advanceTimersByTimeAsync(0);
      expect(deOtro).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(19_999);
      expect(suyo).not.toHaveBeenCalled();
      expect(entregar).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(suyo).toHaveBeenCalledTimes(1);
      expect(entregar).toHaveBeenCalledTimes(1);
    });
  });
  it("dos toques mientras espera llevan la misma clave: la base guarda uno", async () => {
    const contestar = enCamino();
    const cerrar = accion();
    const tocar = () =>
      guardarAccion(
        enSegundoPlano,
        {
          nombre: "Cerrar",
          accion: enOrden(cerrar),
          args: (clave) => ["tac", clave],
          repetible: true,
        },
        () => {},
      );
    tocar();
    tocar();
    await pasa();
    expect(hayEnviosEnCamino()).toBe(true); // el aviso dice «Guardando»
    expect(cerrar).not.toHaveBeenCalled();
    contestar();
    await pasa();
    const [[, una], [, otra]] = cerrar.mock.calls;
    expect(otra).toBe(una);
  });
  it("si cambia la sesión mientras espera, no se manda a nombre de quien sigue", async () => {
    const contestar = enCamino();
    const cerrar = accion();
    const r = enOrden(cerrar)("tac");
    noSePudo.soltarTodo();
    contestar();
    expect(await r).toMatchObject({ ok: false, codigo: "sesion" });
    expect(cerrar).not.toHaveBeenCalled();
  });
});
