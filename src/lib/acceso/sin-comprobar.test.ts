import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import ts from "typescript";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { congelar } from "@/lib/dominio/guardado";

/**
 * «No se pudo comprobar» no es «tu sesión terminó». Abajo, dos partes: la guarda que recorre todos
 * los usos (falla si uno nuevo confunde los dos casos) y las acciones y rutas de verdad con la
 * sesión buena, terminada y sin poder leerse.
 */

// ── La guarda ─────────────────────────────────────────────────────────────────

const RAIZ = resolve(__dirname, "../../..");
const SRC = join(RAIZ, "src");

function archivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) return archivos(ruta);
    return /\.tsx?$/.test(nombre) && !/\.test\.tsx?$/.test(nombre) ? [ruta] : [];
  });
}

/** Responden tres casos: a su `const x = await …` le sigue el `if` de `SIN_COMPROBAR`. */
const DE_TRES_CASOS = new Set([
  "capturaVigente",
  "capturaConNombre",
  "comprobar",
  "comprobarIdentidad",
  "comprobarJefe",
]);
/** Donde se definen: ahí se pasan los tres casos tal cual. */
const DEFINEN = new Set([
  "src/lib/datos/censo/exigir-captura.ts",
  "src/lib/datos/jefatura/comun.ts",
]);
/** Lecturas de sesión: si se traga su error, una falla parece «sin sesión». */
const LECTURAS = new Set([
  "sesionDeCaptura",
  "sesionVigente",
  "jefeVigente",
  "estadoDispositivo",
  "estadoCuenta",
]);

/**
 * Las que aún se tragan el error, por archivo: el proxy, que lo lleva otro.
 * SOLO PUEDE BAJAR: al arreglar un archivo, baja su número o quítalo; nunca se agrega ni se sube.
 */
const PENDIENTES: Record<string, number> = {
  "src/proxy.ts": 1,
};

const nombreDe = (n: ts.CallExpression) =>
  ts.isPropertyAccessExpression(n.expression)
    ? n.expression.name.text
    : ts.isIdentifier(n.expression)
      ? n.expression.text
      : "";

function cadaNodo(raiz: ts.Node, ver: (n: ts.Node) => void) {
  ver(raiz);
  ts.forEachChild(raiz, (h) => cadaNodo(h, ver));
}

const compacto = (n: ts.Node) => n.getText().replace(/\s+/g, " ");

/** ¿El `if` de `SIN_COMPROBAR` contesta algo que no se confunda con la sesión terminada? */
function contestaBien(n: ts.IfStatement): boolean {
  const cond = compacto(n.expression);
  const solo = /^(\w+) === SIN_COMPROBAR$/.exec(cond);
  const junto = /^!(\w+) \|\| \1 === SIN_COMPROBAR$/.exec(cond);
  const hace = compacto(n.thenStatement).replace(/^\{ (.*) \}$/, "$1");
  if (junto) return hace === "return null;" || hace === `return ${junto[1]};`;
  if (!solo) return false;
  return (
    hace === "return null;" ||
    hace === `return ${solo[1]};` ||
    hace === 'return { estado: "no_disponible" };' ||
    (/\b(NO_SE_PUDO_COMPROBAR|TEXTO_SIN_COMPROBAR)\b/.test(hace) && !/\b40[13]\b/.test(hace))
  );
}

function revisar(ruta: string, texto: string) {
  const fuente = ts.createSourceFile(ruta, texto, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const donde = (n: ts.Node) =>
    `${relative(RAIZ, ruta)}:${fuente.getLineAndCharacterOfPosition(n.getStart()).line + 1}`;
  const confunden: string[] = [];
  const tragan: string[] = [];
  let usos = 0;
  const define = DEFINEN.has(relative(RAIZ, ruta));
  // `comprobar` es un nombre común: solo cuenta el de sin-comprobar.ts.
  const suyo = /\bcomprobar\b[^;]*from "@\/lib\/acceso\/sin-comprobar"/.test(texto);
  cadaNodo(fuente, (n) => {
    if (!define && ts.isIfStatement(n) && /\bSIN_COMPROBAR\b/.test(n.expression.getText()))
      if (!contestaBien(n)) confunden.push(donde(n));
    if (!ts.isCallExpression(n)) return;
    const nombre = nombreDe(n);
    // `lectura(…).catch(() => …)`: el error se pierde.
    const p = n.parent;
    if (
      (LECTURAS.has(nombre) &&
        ts.isPropertyAccessExpression(p) &&
        p.name.text === "catch" &&
        ts.isCallExpression(p.parent)) ||
      nombre === "sesionDeJefe"
    )
      tragan.push(donde(n));
    if (define || !DE_TRES_CASOS.has(nombre) || (nombre === "comprobar" && !suyo)) return;
    usos++;
    // Sube solo por `await` y `a ? b : c` hasta su declaración: cualquier otra cosa no se admite.
    let e: ts.Node = n;
    while (ts.isAwaitExpression(e.parent) || ts.isConditionalExpression(e.parent)) e = e.parent;
    const d = e.parent;
    const sentencia = ts.isVariableDeclaration(d) ? d.parent.parent : null;
    const bloque = sentencia?.parent;
    const sigue =
      sentencia && bloque && ts.isBlock(bloque)
        ? bloque.statements[bloque.statements.indexOf(sentencia as ts.Statement) + 1]
        : null;
    const variable = ts.isVariableDeclaration(d) ? d.name.getText() : "";
    if (
      !sigue ||
      !ts.isIfStatement(sigue) ||
      !compacto(sigue.expression).endsWith(`${variable} === SIN_COMPROBAR`)
    )
      confunden.push(donde(n));
  });
  return { confunden, tragan, usos };
}

describe("ningún uso confunde «no se pudo comprobar» con «tu sesión terminó»", () => {
  it("todos los usos distinguen los dos casos", () => {
    const confunden: string[] = [];
    const tragan = new Map<string, string[]>();
    let usos = 0;
    for (const ruta of archivos(SRC)) {
      const r = revisar(ruta, readFileSync(ruta, "utf8"));
      confunden.push(...r.confunden);
      usos += r.usos;
      if (r.tragan.length) tragan.set(relative(RAIZ, ruta), r.tragan);
    }
    expect(usos).toBeGreaterThan(50);
    expect(
      confunden,
      "Tras leer la sesión: `if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;`",
    ).toEqual([]);
    expect(
      [...tragan].flatMap(([a, h]) => (h.length > (PENDIENTES[a] ?? 0) ? h : [])),
      "Usa comprobar(…) de @/lib/acceso/sin-comprobar en vez de .catch(…)",
    ).toEqual([]);
    expect(
      Object.entries(PENDIENTES).filter(([a, n]) => (tragan.get(a)?.length ?? 0) < n),
      "Baja su número en PENDIENTES",
    ).toEqual([]);
  }, 60_000);

  it("detecta los que confunden y deja pasar los que no (caso sembrado)", () => {
    const f = (cuerpo: string[]) =>
      revisar(join(SRC, "sembrado.ts"), ["async function f() {", ...cuerpo, "}"].join("\n"));
    const bien = [
      [
        "const s = await capturaVigente();",
        "if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;",
      ],
      ["const s = await capturaVigente();", "if (!s || s === SIN_COMPROBAR) return null;"],
      [
        "const s = a ? await capturaConNombre() : await capturaVigente();",
        "if (s === SIN_COMPROBAR) return fallo(503, TEXTO_SIN_COMPROBAR);",
      ],
    ];
    for (const c of bien) expect(f(c), c.join(" ")).toMatchObject({ confunden: [], tragan: [] });
    const mal = [
      ["const s = await capturaVigente();", "if (!s) return SIN_SESION;"],
      ["const s = await capturaVigente().catch(() => null);", "if (s === SIN_COMPROBAR) return s;"],
      ["const s = await capturaVigente();", "if (!s || s === SIN_COMPROBAR) return SIN_SESION;"],
      ["const s = await capturaVigente();", "if (s === SIN_COMPROBAR) return SIN_SESION;"],
      [
        "const s = await capturaVigente();",
        "if (s === SIN_COMPROBAR) return fallo(401, TEXTO_SIN_COMPROBAR);",
      ],
      ["return (await capturaVigente()) ? 1 : SIN_SESION;"],
    ];
    for (const c of mal) expect(f(c).confunden, c.join(" ")).not.toEqual([]);
    expect(f(["const j = await jefeVigente(c).catch(() => null);"]).tragan).toHaveLength(1);
    expect(f(["const j = await sesionDeJefe(c);"]).tragan).toHaveLength(1);
  });
});

// ── Las acciones y las rutas, con los tres casos ──────────────────────────────

const mock = vi.hoisted(() => ({ cliente: {} as unknown, refresh: vi.fn() }));
vi.mock("next/cache", () => ({ refresh: mock.refresh, revalidatePath: mock.refresh }));
vi.mock("next/navigation", () => ({
  redirect: (d: string) => {
    throw new Error(`redirect ${d}`);
  },
}));
vi.mock("next/server", async (original) => ({
  ...(await original<object>()),
  connection: async () => undefined,
}));
vi.mock("@/lib/datos/servidor", () => ({ clienteServidor: async () => mock.cliente }));

const ID = "3f0e8b6a-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
const RED = { message: "sin respuesta", code: "" };
type Falla = "cuentas" | "base" | null;

/** Cliente falso: `null` responde «no hay sesión»; las fallas no dejan leerla. */
function clienteDe(falla: Falla) {
  const rpc = vi.fn(async (nombre: string) =>
    falla
      ? { data: null, error: RED }
      : nombre === "fn_identidad"
        ? { data: null, error: { message: "Sin sesión", code: "42501" } }
        : { data: null, error: null },
  );
  const from = vi.fn();
  return {
    auth: {
      getClaims: async () =>
        falla === "cuentas"
          ? { data: null, error: { message: "fetch failed", status: undefined } }
          : { data: { claims: { sub: "u", is_anonymous: false } }, error: null },
    },
    schema: () => ({ rpc }),
    rpc,
    from,
  };
}

const { TEXTO_SIN_COMPROBAR, NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } =
  await import("./sin-comprobar");
const { capturaConNombre, capturaVigente } = await import("@/lib/datos/censo/exigir-captura");

const acciones: [string, () => Promise<unknown>][] = [
  [
    "resolver un pendiente",
    async () => (await import("@/app/(personal)/_piso/acciones")).resolverPendienteAccion(ID),
  ],
  [
    "leer los adjuntos",
    async () =>
      (await import("@/app/(personal)/_piso/acciones-visor-adjuntos")).leerAdjuntosEstancia(ID),
  ],
  [
    "deshacer el egreso",
    async () =>
      (await import("@/app/(personal)/censo/[estancia]/acciones-salidas")).deshacerEseEgresoAccion(
        ID,
        { egreso: "2026-12-26T12:00:00+00:00", desde: "aviso" },
      ),
  ],
  [
    "dejar en alta demorada",
    async () =>
      (
        await import("@/app/(personal)/censo/[estancia]/acciones-salidas")
      ).dejarEnAltaDemoradaAccion(ID, {
        causa: "ambulancia",
        sinCirugia: null,
        visto: congelar({ estado: { estado: "en_evolucion", motivo: null } }),
      }),
  ],
  [
    "ingresar",
    async () =>
      (await import("@/app/(personal)/censo/ingresar/acciones")).confirmarIngreso({} as never),
  ],
  [
    "el jefe: iniciar guardias",
    async () =>
      (await import("@/app/(personal)/jefatura/acciones")).iniciarGuardias(3, {
        visto: congelar({ guardias: [] }),
        clave: ID,
      }),
  ],
  [
    "el jefe: espera por cama",
    async () =>
      (await import("@/app/(personal)/jefatura/servicio/acciones-espera")).alertaEsperaCamaAccion(
        6,
      ),
  ],
  [
    "el jefe: marcar una opción de material",
    async () =>
      (await import("@/app/(personal)/_material/acciones")).marcarOpcion(ID, "confirmada", 1),
  ],
  [
    "Accesos: ficha de una persona",
    async () => (await import("@/app/(personal)/jefatura/accesos/acciones")).fichaDeAcceso(ID),
  ],
  [
    "Accesos: cambiar la dirección",
    async () =>
      (await import("@/app/(personal)/jefatura/accesos/acciones")).cambiarDireccionHospital(),
  ],
  [
    "Accesos: autorizar",
    async () =>
      (await import("@/app/(personal)/jefatura/accesos/acciones-registro")).autorizarSolicitudes([
        ID,
      ]),
  ],
  [
    "Accesos: no autorizar",
    async () =>
      (await import("@/app/(personal)/jefatura/accesos/acciones-registro")).rechazarSolicitudes([
        ID,
      ]),
  ],
  [
    "Accesos: recibir solicitudes",
    async () =>
      (await import("@/app/(personal)/jefatura/accesos/acciones-registro")).recibirSolicitudes(
        true,
      ),
  ],
  [
    "Accesos: cambiar enlace",
    async () =>
      (await import("@/app/(personal)/jefatura/accesos/acciones-registro")).cambiarEnlace(),
  ],
  [
    "Accesos: código de alta",
    async () => (await import("@/lib/servidor/codigos-jefatura")).nuevoCodigoAlta(ID),
  ],
  [
    "Accesos: código de PIN",
    async () => (await import("@/lib/servidor/codigos-jefatura")).darCodigoPin(ID),
  ],
  [
    "Accesos: agregar personas",
    async () =>
      (await import("@/lib/servidor/codigos-jefatura")).agregarPersonas(
        ["Ana Ruiz"],
        "residente",
        null,
      ),
  ],
];
const pedido = () => new Request("https://argus.test/x?ranura=principal");
const rutas: [string, () => Promise<Response>][] = [
  [
    "pendientes de hoy",
    async () => (await import("@/app/api/pendientes-de-hoy/impreso/route")).GET(pedido()),
  ],
  ["censo", async () => (await import("@/app/api/censo/impreso/route")).GET()],
  ["logo", async () => (await import("@/app/api/identidad/logo/route")).GET(pedido())],
  [
    "censo anterior",
    async () =>
      (await import("@/app/api/censo/historial/[fecha]/impreso/route")).GET(pedido(), {
        params: Promise.resolve({ fecha: "2026-12-01" }),
      } as never),
  ],
];

/** Lo único que se puede haber pedido es la sesión misma. */
function soloSeLeyoLaSesion() {
  const c = mock.cliente as ReturnType<typeof clienteDe>;
  expect(c.from).not.toHaveBeenCalled();
  for (const [nombre] of c.rpc.mock.calls)
    expect(["sesion_con_zona", "jefe_con_zona", "fn_identidad"]).toContain(nombre);
  expect(mock.refresh).not.toHaveBeenCalled();
}

describe.each(["cuentas", "base"] as const)("no se pudo leer la sesión (falla: %s)", (falla) => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    mock.cliente = clienteDe(falla);
  });

  it("la captura lo dice aparte y no manda a ningún lado", async () => {
    expect(await capturaVigente()).toBe(SIN_COMPROBAR);
    expect(await capturaConNombre()).toBe(SIN_COMPROBAR);
  });

  it.each(acciones)("%s: no se hace y se dice que no se pudo comprobar", async (_, accion) => {
    const r = await accion();
    expect(r).toEqual(NO_SE_PUDO_COMPROBAR);
    expect(r).not.toHaveProperty("sesionVencida");
    soloSeLeyoLaSesion();
  });

  it.each(rutas)("%s: 503 con las mismas palabras", async (_, ruta) => {
    const r = await ruta();
    expect(r.status).toBe(503);
    expect(await r.text()).toBe(TEXTO_SIN_COMPROBAR);
    soloSeLeyoLaSesion();
  });
});

describe("la sesión terminó de verdad", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mock.cliente = clienteDe(null);
  });

  it("la captura es null", async () => {
    expect(await capturaVigente()).toBeNull();
    expect(await capturaConNombre()).toBeNull();
  });

  it.each(acciones)("%s: se sigue diciendo que terminó", async (_, accion) => {
    expect(await accion()).toMatchObject({
      ok: false,
      error: expect.stringMatching(/^Tu sesión (de jefe )?terminó/),
    });
    soloSeLeyoLaSesion();
  });

  it.each(rutas)("%s: 401 o 403", async (_, ruta) => {
    expect([401, 403]).toContain((await ruta()).status);
    soloSeLeyoLaSesion();
  });
});

describe("la sesión es buena", () => {
  it("la captura trae cliente y quién es", async () => {
    const c = clienteDe(null);
    const sesion = { id: ID, ambito: "personal", servicio_id: "s", personal_declarado_id: "r" };
    c.rpc.mockResolvedValue({ data: [{ sesion }], error: null } as never);
    mock.cliente = c;
    expect(await capturaVigente()).toMatchObject({ cliente: c, captura: { personalId: "r" } });
    expect(await capturaConNombre()).toMatchObject({ captura: { tipo: "dispositivo" } });
  });
});
