import type { TipoPendiente } from "@/lib/dominio/censo";
import {
  desenlaceDe,
  identidad,
  quedoSinRespuesta,
  type PedidoDeAccion,
} from "@/lib/navegacion/acciones";

/**
 * Los pendientes que se acaban de agregar y la base todavía no confirma. Su hoja ya se cerró y su
 * renglón se pinta marcado «Guardando»; viven fuera de la pantalla, así que siguen aunque se cambie
 * de paciente o de módulo. No son pendientes: no se palomean, no se imprimen y no se cuentan.
 *
 * El envío es el de siempre (`desenlaceDe`: misma clave mientras no se sepa que se guardó):
 *  - guardado: el renglón se queda hasta que llega el de verdad y entonces desaparece;
 *  - rechazado o sin red: el renglón se retira y lo escrito regresa a su hoja, si se puede sin
 *    estorbar, o a un aviso que no se quita solo;
 *  - sin respuesta: igual, y el aviso «No sabemos si se guardó» lo reintenta con la misma clave.
 *
 * Todo en memoria: nada del paciente se guarda en el navegador.
 */
export interface PendienteEnCamino {
  id: string;
  estanciaId: string;
  paciente: string;
  tipo: TipoPendiente;
  descripcion: string;
  prioritario: boolean;
  estado: "guardando" | "guardado" | "no-guardado";
  /** El de la base, cuando lo dijo. */
  pendienteId: string | null;
  /** El de verdad ya se vio (por la acción o por el en vivo): este no se vuelve a pintar. */
  llego: boolean;
  /** Por qué no se guardó. */
  motivo: string | null;
  /** Lo escrito está otra vez en su hoja: ahí se dice. */
  enHoja: boolean;
  /** Los que el paciente ya tenía al agregarlo: el suyo es otro. */
  antes: ReadonlySet<string>;
}

export interface NuevoEnCamino<A extends unknown[], R> extends Pick<
  PendienteEnCamino,
  "estanciaId" | "paciente" | "tipo" | "descripcion" | "prioritario" | "antes"
> {
  pedido: PedidoDeAccion<A, R>;
  /** Ya existe. Dice su id si la base lo dio. */
  alGuardar: (r: R) => string | null;
  /** La sesión terminó y otros rechazos que la pantalla trata aparte. */
  alRechazar?: (r: R) => void;
  /** Regresa lo escrito a su hoja. Dice si pudo. */
  regresar: (id: string, motivo: string | null) => boolean;
  /** Se está mandando otra vez: la hoja que había regresado se cierra. */
  alReintentar?: () => void;
}

export const SIN_CONEXION = "Sin conexión: no se guardó. Reintenta cuando vuelva la señal.";
const OTRA_VERSION = "No se guardó: hay una versión nueva de Argus. Cópialo y actualiza.";
const RECHAZADO = "No se pudo guardar.";
/** Cuánto se espera el renglón de verdad si la base ya confirmó y ninguna lectura lo trae. */
const ESPERA_REAL_MS = 15_000;

export interface Entorno {
  enLinea: () => boolean;
  /** Empieza o deja de haber algo escrito que no está guardado. */
  alHaberPendientes: (hay: boolean) => void;
  /** Corre el envío sin retener lo demás. */
  iniciar: (f: () => Promise<void>) => void;
}

export function crearEnCamino(entorno: Entorno) {
  let lista: readonly PendienteEnCamino[] = [];
  const envios = new Map<string, { identidad: string; mandar: () => void }>();
  const relojes = new Map<string, ReturnType<typeof setTimeout>>();
  const oyentes = new Set<() => void>();
  let habia = false;

  const poner = (nueva: readonly PendienteEnCamino[]) => {
    lista = nueva;
    const hay = lista.some((x) => x.estado !== "guardado");
    if (hay !== habia) entorno.alHaberPendientes((habia = hay));
    for (const f of oyentes) f();
  };
  const ver = (id: string) => lista.find((x) => x.id === id);
  const cambiar = (id: string, c: Partial<PendienteEnCamino>) =>
    poner(lista.map((x) => (x.id === id ? { ...x, ...c } : x)));
  const quitar = (id: string) => {
    clearTimeout(relojes.get(id));
    relojes.delete(id);
    envios.delete(id);
    if (ver(id)) poner(lista.filter((x) => x.id !== id));
  };

  /** Dice por qué no salió (sin red), o null: salió. */
  function mandar<A extends unknown[], R>(n: NuevoEnCamino<A, R>): string | null {
    // Sin red no sale nada: se sabe que no se guardó, salvo que un intento anterior sí haya salido.
    const seQuedo = () => !entorno.enLinea() && !quedoSinRespuesta(n.pedido);
    if (seQuedo()) return SIN_CONEXION;
    const suya = identidad(n.pedido);
    for (const [id, e] of envios) {
      if (e.identidad !== suya) continue;
      // Lo mismo, otra vez, mientras se guarda: un doble toque. La base tampoco lo repetiría.
      if (ver(id)?.estado === "guardando") return null;
      if (ver(id)?.estado === "no-guardado") quitar(id);
    }
    const { pedido, alGuardar, alRechazar, regresar, alReintentar, ...datos } = n;
    const id = crypto.randomUUID();
    const sigue = () => envios.has(id);

    const correr = async (): Promise<void> => {
      const enCurso: PendienteEnCamino = {
        ...datos,
        id,
        estado: "guardando",
        pendienteId: null,
        llego: false,
        motivo: null,
        enHoja: false,
      };
      envios.set(id, { identidad: suya, mandar: otra });
      poner([...lista.filter((x) => x.id !== id), enCurso]);
      const falla = (motivo: string) => {
        if (!sigue()) return;
        cambiar(id, { estado: "no-guardado", motivo });
        if (regresar(id, motivo)) cambiar(id, { enHoja: true });
      };
      if (seQuedo()) return falla(SIN_CONEXION);
      const d = await desenlaceDe(pedido, otra);
      // Cambió la sesión a media espera: ya no es de quien mira.
      if (!sigue()) return;
      if (d.estado === "guardado") {
        const real = alGuardar(d.respuesta);
        if (ver(id)?.llego) return quitar(id);
        cambiar(id, { estado: "guardado", pendienteId: real });
        relojes.set(
          id,
          setTimeout(() => quitar(id), ESPERA_REAL_MS),
        );
      } else if (d.estado === "rechazado") {
        alRechazar?.(d.respuesta);
        falla(d.motivo ?? RECHAZADO);
      } else if (d.estado === "otra-version") falla(OTRA_VERSION);
      else {
        // El aviso «No sabemos si se guardó» ya quedó puesto, con lo escrito y su reintento.
        quitar(id);
        regresar(id, null);
      }
    };
    const otra = () => {
      alReintentar?.();
      entorno.iniciar(correr);
    };
    entorno.iniciar(correr);
    return null;
  }

  return {
    lista: () => lista,
    alCambiar(f: () => void) {
      oyentes.add(f);
      return () => void oyentes.delete(f);
    },
    mandar,
    reintentar: (id: string) => {
      if (ver(id)?.estado === "no-guardado") envios.get(id)?.mandar();
    },
    /** La persona ya no lo quiere (o cerró la hoja a la que había regresado). */
    descartar(id: string) {
      if (ver(id)?.estado === "no-guardado") quitar(id);
    },
    /** Llegaron datos del servidor: lo que ya viene en ellos deja de pintarse aquí. */
    llegaron(pacientes: readonly ConPendientes[]) {
      if (lista.length === 0) return;
      for (const p of pacientes) {
        const faltan = new Set(enCaminoDe(lista, p.estancia_id, p.pendientes).map((x) => x.id));
        for (const x of lista) {
          if (x.estanciaId !== p.estancia_id || x.estado === "no-guardado" || x.llego) continue;
          if (faltan.has(x.id)) continue;
          if (x.estado === "guardado") quitar(x.id);
          else cambiar(x.id, { llego: true });
        }
      }
    },
    /** Cambió la sesión o la persona. Dice si algo quedó sin guardar. */
    soltarTodo(): boolean {
      const quedaba = habia;
      for (const x of [...lista]) quitar(x.id);
      return quedaba;
    },
  };
}

interface ConPendientes {
  estancia_id: string;
  pendientes: readonly { id: string; tipo: TipoPendiente; descripcion: string | null }[];
}

const normal = (t: string | null) => (t ?? "").trim().replace(/\s+/g, " ").toLocaleLowerCase("es");

/**
 * Los renglones «Guardando» que se pintan con estos pendientes a la vista. El que ya llegó de verdad
 * (por la acción o por el en vivo, aunque su respuesta venga en camino) no se pinta dos veces: es el
 * suyo si trae su id o, sin id todavía, si es nuevo desde que se agregó y dice lo mismo.
 */
export function enCaminoDe(
  lista: readonly PendienteEnCamino[],
  estanciaId: string,
  pendientes: ConPendientes["pendientes"],
): PendienteEnCamino[] {
  const suyos = lista.filter(
    (x) => x.estanciaId === estanciaId && x.estado !== "no-guardado" && !x.llego,
  );
  if (suyos.length === 0) return [];
  const tomados = new Set(suyos.flatMap((x) => (x.pendienteId ? [x.pendienteId] : [])));
  return suyos.filter((x) => {
    if (x.pendienteId) return !pendientes.some((p) => p.id === x.pendienteId);
    const real = pendientes.find(
      (p) =>
        !x.antes.has(p.id) &&
        !tomados.has(p.id) &&
        p.tipo === x.tipo &&
        normal(p.descripcion) === normal(x.descripcion),
    );
    if (real) tomados.add(real.id);
    return !real;
  });
}
