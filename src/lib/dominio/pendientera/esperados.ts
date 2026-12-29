/**
 * ¿Lo que cambió entre dos lecturas lo hizo quien mira EN ESTA PANTALLA? Cada acto propio justifica UN cambio: el
 * que él produce (de qué pendiente, qué parte y cómo queda), y se gasta al llegar. Todo lo demás es ajeno y frena
 * el toque que ya venía: lo de un compañero, lo del jefe y lo de la misma persona en su otro aparato, aunque sea
 * sobre un pendiente que ella acaba de tocar aquí. Ante la duda es ajeno: perder un toque se repite; tocar a
 * otro paciente, no. Puro.
 *
 * Lo leído va por partes, `clase:id`: `p` qué es y dónde está · `t` quién lo lleva · `a` cuándo se dejó para más
 * tarde · `j` lo que pide el jefe (`parteDelJefe`) · `s` su solicitud · `f` cuántas fotos tiene. Quien mira sale
 * como `YO`.
 */
export type Partes = Readonly<Record<string, string>>;

export const YO = "yo";
/** Un pendiente que sigue a la vista ya cerrado (lista de Pendientes). */
export const CERRADO = "cerrado ";

export type Acto =
  | { acto: "hecho" | "pedido" | "vuelve" | "voy_yo" | "no_se_pudo"; id: string }
  /** `desde`: cuándo la guardó la base. Lo leído después ya la trae; lo leído antes solo puede traer la de otro. */
  | { acto: "foto"; id: string; desde: string | null }
  | { acto: "mas_tarde"; ids: readonly string[] }
  /** `llevaba`: lo que se suelta al empezar otra cosa. */
  | { acto: "empezar"; ids: readonly string[]; llevaba: readonly string[] };
export type Esperado = Acto & { n: number };

/** Lo que se ha visto llegar. */
export interface Cuenta {
  gastados: ReadonlySet<number>;
  /** Lo último que decía cada parte que ya no viene: un «Deshacer» la regresa con otro id. */
  idas: Partes;
}
export const CUENTA_NUEVA: Cuenta = { gastados: new Set(), idas: {} };

export const actoDe = (e: Acto, id: string) => ("id" in e ? e.id === id : e.ids.includes(id));

export const parteDelJefe = (p: {
  loTengo: boolean;
  loTiene: { id: string } | null;
  noSePudo: { en: string } | null;
  para: { id: string } | null;
  marcadaEn: string;
  nota: string | null;
}): string =>
  JSON.stringify([
    p.loTengo ? YO : (p.loTiene?.id ?? null),
    p.noSePudo?.en ?? null,
    p.para?.id ?? null,
    p.marcadaEn,
    p.nota,
  ]);

type Cambio = { clase: string; id: string; antes: string | undefined; ahora: string | undefined };
type DelJefe = [quien: string | null, noSePudo: string | null, ...resto: unknown[]];

/** Cambió solo quién lo lleva (o que no se pudo), y así. */
function delJefe(c: Cambio, queda: (antes: DelJefe, ahora: DelJefe) => boolean): boolean {
  if (c.clase !== "j" || !c.antes || !c.ahora) return false;
  const [a, b] = [JSON.parse(c.antes) as DelJefe, JSON.parse(c.ahora) as DelJefe];
  return JSON.stringify(a.slice(2)) === JSON.stringify(b.slice(2)) && queda(a, b);
}
const loToma = (c: Cambio) =>
  c.clase === "t"
    ? c.ahora === YO
    : delJefe(c, (a, b) => a[0] === null && b[0] === YO && a[1] === b[1]);
const loSuelta = (c: Cambio) =>
  c.clase === "t"
    ? c.antes === YO && c.ahora === undefined
    : delJefe(c, (a, b) => a[0] === YO && b[0] === null && a[1] === b[1]);
/** Se sumó una vez, y es de quien mira. */
function loAplaza(c: Cambio): boolean {
  if (c.clase !== "a" || !c.ahora) return false;
  const habia = c.antes?.split(",") ?? [];
  const hay = c.ahora.split(",");
  const nuevas = hay.filter((x) => !habia.includes(x));
  return hay.length === habia.length + 1 && nuevas.length === 1 && nuevas[0].startsWith(`${YO} `);
}

/** Si la trae y solo hay una más, es esa: con la de otra persona serían dos. Sin las dos horas, no se sabe. */
const yaLaTrae = (desde: string | null, leidoEn: string | null) =>
  desde !== null && leidoEn !== null && Date.parse(leidoEn) > Date.parse(desde);

/** El id con que regresó: lo mismo que decía, en uno que no estaba. */
function regresoComo(id: string, antes: Partes, ahora: Partes, idas: Partes): string | null {
  const era = antes[`p:${id}`] ?? idas[`p:${id}`];
  if (era === undefined || ahora[`p:${id}`] === era) return null;
  const x = Object.keys(ahora).find((k) => k.startsWith("p:") && !(k in antes) && ahora[k] === era);
  return x ? x.slice(2) : null;
}

function produce(e: Acto, c: Cambio, antes: Partes, ahora: Partes, idas: Partes): boolean {
  const { clase, id } = c;
  switch (e.acto) {
    case "hecho": {
      if (id !== e.id) return false;
      // Se fue o quedó cerrado, y con él lo suyo.
      const queda = ahora[`p:${id}`];
      if (queda !== undefined && !queda.startsWith(CERRADO)) return false;
      return clase === "p" ? !c.antes?.startsWith(CERRADO) && !!c.antes : c.ahora === undefined;
    }
    case "pedido":
      return id === e.id && ((clase === "s" && c.antes === undefined && !!c.ahora) || loSuelta(c));
    case "vuelve": {
      const nuevo = regresoComo(e.id, antes, ahora, idas);
      if (!nuevo) return false;
      if (id === e.id) return c.ahora === undefined;
      return (
        id === nuevo &&
        c.antes === undefined &&
        c.ahora === (antes[`${clase}:${e.id}`] ?? idas[`${clase}:${e.id}`])
      );
    }
    case "foto":
      return id === e.id && clase === "f" && Number(c.ahora) === Number(c.antes) + 1;
    case "voy_yo":
      return id === e.id && loToma(c);
    case "no_se_pudo":
      return (
        id === e.id &&
        (loSuelta(c) ||
          delJefe(c, (a, b) => (a[0] === YO || a[0] === null) && !b[0] && !a[1] && !!b[1]))
      );
    case "mas_tarde":
      return e.ids.includes(id) && (loAplaza(c) || loSuelta(c));
    case "empezar":
      return (e.ids.includes(id) && loToma(c)) || (e.llevaba.includes(id) && loSuelta(c));
  }
}

/**
 * Entre `antes` y `ahora`: `ajeno` si algo de lo que cambió no lo produjo ningún acto de `esperados` que siga sin
 * gastarse; `propio` si alguno llegó. El que llegó se gasta entero.
 */
export function juzgar(
  antes: Partes,
  ahora: Partes,
  esperados: readonly Esperado[],
  { gastados, idas }: Cuenta,
  /** Cuándo se leyó `ahora`, con el reloj de la base. */
  leidoEn: string | null = null,
): { ajeno: boolean; propio: boolean; llegaron: readonly Esperado[]; cuenta: Cuenta } {
  const vivos = esperados.filter(
    (e) => !gastados.has(e.n) && (e.acto !== "foto" || yaLaTrae(e.desde, leidoEn)),
  );
  const llegaron = new Set(gastados);
  const nuevas: Record<string, string> = { ...idas };
  let ajeno = false;
  for (const parte of Object.keys({ ...antes, ...ahora })) {
    if (antes[parte] === ahora[parte]) continue;
    const i = parte.indexOf(":");
    const c = {
      clase: parte.slice(0, Math.max(i, 0)),
      id: parte.slice(i + 1),
      antes: antes[parte],
      ahora: ahora[parte],
    };
    if (c.ahora === undefined) nuevas[parte] = c.antes!;
    const suyos = vivos.filter((e) => produce(e, c, antes, ahora, idas));
    for (const e of suyos) llegaron.add(e.n);
    if (!suyos.length) ajeno = true;
  }
  return {
    ajeno,
    propio: llegaron.size > gastados.size,
    llegaron: vivos.filter((e) => llegaron.has(e.n)),
    cuenta: { gastados: llegaron, idas: nuevas },
  };
}
