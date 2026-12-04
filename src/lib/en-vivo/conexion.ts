/**
 * Una sola conexión en vivo por pestaña (u4). Quien la usa se suscribe; al irse el último, se
 * cierra (con un respiro, para que un remontaje no la tire y la vuelva a abrir).
 *
 * El transporte se puede sustituir (pruebas, o `NEXT_PUBLIC_EN_VIVO=sondeo` para quedarse solo con
 * el sondeo de respaldo). El de siempre es Supabase Realtime con un canal PRIVADO de broadcast:
 * la base lo autoriza con la sesión de quien mira (RLS de realtime.messages, 0590), así que otra
 * unidad o un dispositivo sin sesión no puede unirse aunque adivine el tema.
 */
import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { entornoPublicoSupabase } from "@/lib/datos/entorno";
import { fetchSinCabecerasDeServidor } from "@/lib/datos/navegador";
import { leerAviso, type AvisoEnVivo, type CanalEnVivo } from "./tipos";

export interface OyenteEnVivo {
  alAviso: (a: AvisoEnVivo) => void;
  /** true: conectado y suscrito; false: sin canal (vale el sondeo). */
  alEstado: (vivo: boolean) => void;
}

export interface TransporteEnVivo {
  /** Abre el canal y devuelve cómo cerrarlo. Reintenta solo. */
  abrir: (o: OyenteEnVivo) => () => void;
}

/** Sin canal: la pantalla vive del sondeo. */
export const transporteSoloSondeo: TransporteEnVivo = {
  abrir: (o) => {
    o.alEstado(false);
    return () => undefined;
  },
};

/** Margen para pedir un token nuevo antes de que venza el que tiene el canal. */
const MARGEN_TOKEN = 45_000;
const ESPERA_MIN = 1_000;
const ESPERA_MAX = 30_000;

/**
 * Supabase Realtime, canal privado `en-vivo:<servicio>`. Con `accessToken` el cliente no arranca
 * su propio manejo de sesión (no compite con el proxy que renueva las cookies): solo pregunta el
 * token, y realtime-js lo vuelve a pedir en cada latido, así que el canal sigue autorizado.
 */
export function transporteSupabase(
  pedirCanal: () => Promise<CanalEnVivo | null>,
): TransporteEnVivo {
  return {
    abrir(o) {
      let cerrado = false;
      let actual: CanalEnVivo | null = null;
      let cliente: SupabaseClient | null = null;
      let canal: RealtimeChannel | null = null;
      let reintento: ReturnType<typeof setTimeout> | null = null;
      let espera = ESPERA_MIN;
      let vivo = false;

      const estado = (v: boolean) => {
        if (v === vivo) return;
        vivo = v;
        o.alEstado(v);
      };
      const pedir = async () => {
        const c = await pedirCanal().catch(() => null);
        if (c) actual = c;
        return c;
      };
      const token = async () => {
        if (!actual || actual.expira - Date.now() < MARGEN_TOKEN) await pedir();
        return actual?.token ?? null;
      };
      // Se suelta y se ESPERA: un canal nuevo con el mismo tema antes de que el viejo se vaya
      // sería el mismo objeto, y la salida del viejo lo cerraría.
      const soltar = async () => {
        const viejo = canal;
        canal = null;
        if (viejo && cliente) await cliente.removeChannel(viejo).catch(() => undefined);
      };
      const programar = () => {
        if (cerrado || reintento) return;
        reintento = setTimeout(() => {
          reintento = null;
          void arrancar();
        }, espera);
        espera = Math.min(ESPERA_MAX, espera * 2);
      };
      const arrancar = async () => {
        await soltar();
        const c = await pedir();
        if (cerrado) return;
        if (!c) return programar();
        if (!cliente) {
          const { url, clavePublica } = entornoPublicoSupabase();
          cliente = createClient(url, clavePublica, {
            accessToken: token,
            global: { fetch: fetchSinCabecerasDeServidor },
          });
        }
        // El token va antes de unirse: un canal privado sin él se rechaza.
        await cliente.realtime.setAuth().catch(() => undefined);
        if (cerrado) return;
        const este = cliente.channel(c.topico, { config: { private: true } });
        canal = este;
        este
          .on("broadcast", { event: "cambio" }, (m: { payload?: unknown }) => {
            if (canal === este) o.alAviso(leerAviso(m.payload));
          })
          .subscribe((s) => {
            if (cerrado || canal !== este) return;
            if (s === "SUBSCRIBED") {
              espera = ESPERA_MIN;
              estado(true);
              return;
            }
            // Error, tiempo agotado o cerrado: al sondeo mientras se reconecta con token fresco.
            estado(false);
            actual = null;
            programar();
          });
      };
      // Volvió la red: se reintenta ya, sin esperar el turno.
      const alVolverRed = () => {
        if (vivo || cerrado) return;
        if (reintento) clearTimeout(reintento);
        reintento = null;
        espera = ESPERA_MIN;
        void arrancar();
      };
      window.addEventListener("online", alVolverRed);
      void arrancar();
      return () => {
        cerrado = true;
        window.removeEventListener("online", alVolverRed);
        if (reintento) clearTimeout(reintento);
        const c = cliente;
        cliente = null;
        canal = null;
        if (c) void c.removeAllChannels().finally(() => c.realtime.disconnect());
      };
    },
  };
}

// ── Una por pestaña ─────────────────────────────────────────────────────────────
let fabrica: (() => TransporteEnVivo) | null = null;

/** Para pruebas: otro transporte (null regresa al de siempre). */
export function fijarTransporteEnVivo(f: (() => TransporteEnVivo) | null): void {
  fabrica = f;
}

const oyentes = new Set<OyenteEnVivo>();
let cerrar: (() => void) | null = null;
let cierrePendiente: ReturnType<typeof setTimeout> | null = null;
let vivoAhora = false;

export function suscribirEnVivo(o: OyenteEnVivo, transporte: () => TransporteEnVivo): () => void {
  oyentes.add(o);
  if (cierrePendiente) {
    clearTimeout(cierrePendiente);
    cierrePendiente = null;
  }
  if (cerrar) o.alEstado(vivoAhora);
  else {
    vivoAhora = false;
    cerrar = (fabrica ?? transporte)().abrir({
      alAviso: (a) => oyentes.forEach((x) => x.alAviso(a)),
      alEstado: (v) => {
        vivoAhora = v;
        oyentes.forEach((x) => x.alEstado(v));
      },
    });
  }
  return () => {
    oyentes.delete(o);
    if (oyentes.size || cierrePendiente) return;
    cierrePendiente = setTimeout(() => {
      cierrePendiente = null;
      if (oyentes.size) return;
      cerrar?.();
      cerrar = null;
      vivoAhora = false;
    }, 1_000);
  };
}
