/**
 * Qué cliente de Supabase tuvo una lectura fallida en esta petición. Las pantallas siguen en pie con
 * un respaldo cuando algo falla (`.catch(() => null)`), sin decirlo; aquí queda anotado, por debajo de
 * todas ellas, para que su huella en vivo no las dé por al día (`huellaDeLoLeido`).
 *
 * Cuenta lo pasajero: sin red, el servidor falló (5xx), tardó, puso un límite, la sesión venció o la
 * función aún no estaba (404 de la API, en un despliegue). No cuenta lo que daría lo mismo al repetir
 * con los mismos datos (sin permiso, pedido no válido): si los datos cambian, la huella se mueve.
 */
const conFallas = new WeakSet<object>();

const esPasajera = (estado: number, url: string) =>
  estado >= 500 ||
  estado === 401 ||
  estado === 408 ||
  estado === 429 ||
  (estado === 404 && url.includes("/rest/v1/"));

/** Un `fetch` para un solo cliente, que recuerda si algo falló. */
export function fetchVigilado(): { fetch: typeof fetch; vigilar: (cliente: object) => void } {
  let cliente: object | null = null;
  let fallo = false;
  const anotar = () => {
    fallo = true;
    if (cliente) conFallas.add(cliente);
  };
  return {
    fetch: async (entrada, opciones) => {
      try {
        const r = await fetch(entrada, opciones);
        const url = entrada instanceof Request ? entrada.url : String(entrada);
        if (esPasajera(r.status, url)) anotar();
        return r;
      } catch (e) {
        anotar();
        throw e;
      }
    },
    vigilar(c) {
      cliente = c;
      if (fallo) conFallas.add(c);
    },
  };
}

/** ¿Falló alguna lectura de este cliente (el de la petición) hasta ahora? */
export const huboLecturaFallida = (cliente: object): boolean => conFallas.has(cliente);
