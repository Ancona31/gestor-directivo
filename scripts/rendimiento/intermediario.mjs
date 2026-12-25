// Intermediario entre Argus (o el navegador) y el Supabase LOCAL: anota cada viaje y le agrega
// latencia. Lo arranca montar.sh. Archivos en .salida/:
//   latencia        ms que agrega a cada viaje (lo escribe latencia() de comun.mjs)
//   grabar          si existe, anota también el cuerpo de cada consulta (carga/grabar.mjs)
//   viajes.jsonl    un renglón por viaje
// Nunca anota la autorización, las claves ni lo que pasa por /auth/.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";

const PUERTO = 55001;
const DESTINO = { host: "127.0.0.1", port: 54321 };
const SALIDA = new URL("./.salida/", import.meta.url).pathname;

const latencia = () => {
  try {
    return Number(readFileSync(`${SALIDA}latencia`, "utf8")) || 0;
  } catch {
    return 0;
  }
};

const agente = new http.Agent({ keepAlive: true, maxSockets: 200 });

const servidor = http.createServer((peticion, respuesta) => {
  const inicio = Date.now();
  const espera = latencia();
  const c = peticion.headers;
  const delNavegador = c.origin || c.referer;
  const trozos = [];
  peticion.on("data", (d) => trozos.push(d));
  peticion.on("end", () =>
    setTimeout(() => {
      const cuerpo = Buffer.concat(trozos);
      const salida = Date.now();
      const alla = http.request(
        {
          ...DESTINO,
          agent: agente,
          method: peticion.method,
          path: peticion.url,
          headers: { ...c, host: `${DESTINO.host}:${DESTINO.port}` },
        },
        (r) => {
          let baja = 0;
          respuesta.writeHead(r.statusCode, r.headers);
          r.on("data", (d) => {
            baja += d.length;
            respuesta.write(d);
          });
          r.on("end", () => {
            respuesta.end();
            const fin = Date.now();
            const viaje = {
              inicio,
              fin,
              base: fin - salida,
              // De quién es: la dirección ficticia de su sesión (sesion() de comun.mjs), que la app reenvía.
              quien: c["x-dispositivo-ip"] ?? c["x-forwarded-for"] ?? null,
              de: delNavegador ? "navegador" : "servidor",
              metodo: peticion.method,
              ruta: peticion.url.split("?")[0],
              estado: r.statusCode,
              sube: cuerpo.length,
              baja,
            };
            if (existsSync(`${SALIDA}grabar`) && peticion.url.startsWith("/rest/")) {
              Object.assign(viaje, {
                rutaCompleta: peticion.url,
                cuerpo: cuerpo.length && cuerpo.length < 20000 ? cuerpo.toString() : null,
                esquemaLee: c["accept-profile"],
                esquemaEscribe: c["content-profile"],
                acepta: c.accept,
                prefiere: c.prefer,
              });
            }
            appendFileSync(`${SALIDA}viajes.jsonl`, `${JSON.stringify(viaje)}\n`);
          });
        },
      );
      alla.on("error", (e) => {
        if (!respuesta.headersSent) respuesta.writeHead(502);
        respuesta.end(String(e));
      });
      alla.end(cuerpo);
    }, espera),
  );
});

// Avisos en vivo (WebSocket): pasan sin latencia ni anotación.
servidor.on("upgrade", (peticion, navegador, cabeza) => {
  const alla = net.connect(DESTINO.port, DESTINO.host, () => {
    const renglones = [`${peticion.method} ${peticion.url} HTTP/1.1`];
    for (let i = 0; i < peticion.rawHeaders.length; i += 2)
      renglones.push(`${peticion.rawHeaders[i]}: ${peticion.rawHeaders[i + 1]}`);
    alla.write(`${renglones.join("\r\n")}\r\n\r\n`);
    alla.write(cabeza);
    alla.pipe(navegador);
    navegador.pipe(alla);
  });
  alla.on("error", () => navegador.destroy());
  navegador.on("error", () => alla.destroy());
});

servidor.keepAliveTimeout = 60000;
servidor.listen(PUERTO, "127.0.0.1");
