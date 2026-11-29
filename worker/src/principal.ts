import { leerConfig } from "./config.js";
import { codigoDeError, crearRegistro } from "./registro.js";
import { iniciarTrabajador } from "./trabajador.js";

const registro = crearRegistro();
const LIMITE_APAGADO_MS = 20_000;

let trabajador: ReturnType<typeof iniciarTrabajador>;
try {
  trabajador = iniciarTrabajador(leerConfig(), registro);
} catch (e) {
  // ConfigInvalida trae un mensaje sin secretos; cualquier otra cosa solo su nombre.
  const detalle = e instanceof Error && e.name === "ConfigInvalida" ? e.message : codigoDeError(e);
  registro("error", "arranque", { error: detalle });
  process.exit(1);
}

let apagando = false;
async function apagar(senal: string) {
  if (apagando) return;
  apagando = true;
  registro("info", "senal", { resultado: senal });
  const forzar = setTimeout(() => {
    registro("error", "apagado_forzado");
    process.exit(1);
  }, LIMITE_APAGADO_MS);
  forzar.unref();
  await trabajador.apagar();
  process.exit(0);
}

process.on("SIGTERM", () => void apagar("SIGTERM"));
process.on("SIGINT", () => void apagar("SIGINT"));

// Si un bucle muere por un defecto (p. ej. destino bloqueado), el proceso sale con error
// y Railway lo reinicia.
trabajador.terminado.catch((e: unknown) => {
  registro("error", "bucle_terminado", { error: codigoDeError(e) });
  void trabajador.apagar().finally(() => process.exit(1));
});
