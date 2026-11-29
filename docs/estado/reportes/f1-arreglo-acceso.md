# F1 · Arreglo: una precarga tardía cerraba la sesión al reabrir el enlace

Rama `f1-arreglo-acceso`, desde `foundation`. Cambia solo `src/proxy.ts` y agrega una e2e. Commit local, sin push.

## Síntoma

`e2e/acceso.spec.ts` "volver a abrir el enlace en el mismo dispositivo reemplaza la sesión" fallaba de forma intermitente, hasta 2 de cada 3 veces con el contenedor cargado: después de reabrir el enlace, la siguiente página caía en `/sin-acceso`. Es un defecto real. Una persona que reabre su enlace con "Hoy en el piso" abierto podía quedarse fuera.

## Causa raíz

1. "Hoy en el piso" deja precargas de Next (peticiones RSC) en vuelo, con las cookies de la sesión A.
2. Al reabrir el enlace, `/e/[token]` crea la sesión B, pone sus cookies y cierra A en la base: el canje reemplaza la sesión anterior.
3. Una precarga que el proxy procesa después de eso ve A como `cerrada`. El proxy hacía entonces `auth.signOut({ scope: "local" })`: la respuesta llevaba `Set-Cookie` que borraban `sb-…-auth-token`.
4. El navegador aplica cualquier `Set-Cookie` que le llega, aunque venga de una petición que salió antes. Esa respuesta tardía borraba las cookies de B, y la siguiente página llegaba sin sesión, así que caía en `/sin-acceso`.

Hay una variante más rara con el mismo mecanismo. Si la precarga tardía renovaba el token de A, escribía las cookies de A encima de las de B.

## Arreglo (`src/proxy.ts`)

Lo que Supabase SSR quiere escribir (cookies renovadas y sus cabeceras anti-caché) ya no sale directo a la respuesta. Se guarda aparte; la petición sí lo ve, para que las páginas lean la sesión vigente. Solo se adjunta a la respuesta cuando la base confirma, en esa misma petición, que la sesión sigue siendo usable. Si no, la respuesta sale sin tocar ninguna cookie.

| Caso | Cookies en la respuesta |
|---|---|
| Rutas del personal: dispositivo vigente o bloqueado, o jefe vigente | se devuelven las renovadas |
| Rutas del personal: dispositivo cerrado, reemplazado o inexistente | ninguna; redirige a `/sin-acceso` |
| Jefatura: jefe vigente, o cuenta con contraseña pendiente de segundo factor | se devuelven |
| Jefatura: sin cuenta | ninguna |
| Rutas públicas: cuenta con contraseña | se devuelven |
| Rutas públicas: sesión anónima de dispositivo | ninguna (se renueva en su siguiente pantalla del personal) |

- **El proxy ya no borra la sesión.** Unas cookies de una sesión cerrada no sirven de nada: la base no la reconoce. Borrarlas era justo lo que pisaba la sesión nueva.
- **Por qué así y no versionar la sesión.** El navegador no deja condicionar un `Set-Cookie` a la cookie que ya tiene. Versionar solo sirve para rechazar al leer, cuando la sesión nueva ya se perdió. Lo correcto con Supabase SSR es que una respuesta no escriba cookies de una sesión que ya no es la del navegador.
- **Por qué no apagar las precargas o sacarlas del proxy.** Las precargas con datos de ejecución (PPR) también leen la sesión. Si el proxy no las renueva, el refresco ocurriría al renderizar y el token renovado se perdería. Además Supabase rota los refresh tokens, y ese token perdido podría cerrar la sesión más tarde.
- **Margen que queda.** Una precarga cuyo proxy termina antes del canje, con A todavía vigente, y que justo en ese instante renueva el token de A (cosa que solo pasa cerca de su vencimiento), puede devolver cookies de A después. Hace falta que coincidan el reabrir el enlace y el vencimiento del token en milisegundos. Si pasa, el efecto es el mismo síntoma: abrir el enlace otra vez lo arregla. No encontré una forma de cerrarlo del todo sin dejar de renovar la sesión en el proxy.

## Prueba

`e2e/acceso.spec.ts`, "una precarga tardía con la sesión anterior no pisa la sesión nueva al reabrir el enlace". Es determinista:

1. Retiene una petición RSC de precarga que sale con las cookies de A.
2. Reabre el enlace desde la misma página viva (sesión B).
3. Espera a que la base tenga las dos sesiones y suelta la precarga, que llega después.
4. La siguiente página debe seguir en `/hoy` con el nombre de la persona.

- Sin el arreglo falla: cae en `/sin-acceso`, como en el reporte.
- Con el arreglo pasa.

## Verificación

- `npm run lint` y `npm run tipos` sin errores; 448 pruebas unitarias.
- `BASE_REF=foundation npm run verificar` limpio.
- `e2e/acceso.spec.ts` repetido 10 veces con un worker (`--repeat-each=10`): 130 de 130 en verde.
- e2e completo con un worker: 78 pasan y 5 se omiten (las de capturas, como siempre).
- Build de producción compila. No se tocó SQL, así que `bd:todo` no aplica.
