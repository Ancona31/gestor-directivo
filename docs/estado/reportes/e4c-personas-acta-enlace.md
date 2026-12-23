# E4C · Personas, acta y enlace de la colegiada (16 dic 2026)

Rama `e4c-personas-acta-enlace` desde `origin/etapa4` (`8ee8e579`). Portado y revisado el avance a
medias de `origin/q4c-personas-acta-enlace` (misma numeración, adaptado a hoy). Migraciones 0990–0993
(0994 sin usar). Stack propio `argus-e4c` (56410/56411), base simple `gestor_e4c`.

## Base de datos

| Nº | Contenido |
|---|---|
| 0990 | `colegiada_personas` (ficha de Quirófano encima de Acceso: cargo, servicio del hospital, correo, @Telegram, envío del enlace, baja). Reemplaza **con la misma firma** `app.colegiada_servicio_de_persona` (ficha; sin ficha, el «servicio de origen» de Acceso si coincide por nombre o abreviatura) y `app.personas_de_servicio_hospital` |
| 0991 | `directorio_colegiada()`, `fn_agregar_personas_colegiada(jsonb)` (llama a `fn_alta_colegiada_en_bloque`), `fn_guardar_persona_colegiada(uuid, jsonb, int)` (nombre y grupo por `fn_cambiar_datos_colegiada`), `fn_quitar_persona_colegiada(uuid)` (`fn_baja_colegiada`); interna `colegiada_destinatarios_enlace(p_unidad)` |
| 0992 | `colegiada_actas` (acta y anexos, contenido congelado; solo cambia la foto). El acta nace sola por disparador al poner `cerrada_en` (quien cierre). `actas_colegiada()`, `acta_colegiada(uuid, text)` (anota lectura), `fn_generar_anexo(uuid, uuid)`, foto: `fn_reservar_foto_acta`, `fn_poner_foto_acta`, `fn_quitar_foto_acta`, `foto_acta` (almacén `evidencia`, tipo `otro` del anfitrión, reglas de 0018 sin tocar) |
| 0993 | `privado.colegiada_enlaces` (solo sha256 del token, uno vigente por ciclo, caduca 00:00 tras el último día), `quirofano_unidad.enlace_envio_automatico`; `enlace_publico_de(uuid)`, `fn_enlace_publico(text, uuid, uuid, bytea, int)`, `fn_enlace_envio_automatico(boolean)`; `programacion_publica(bytea, text)` **solo service_role** |

RLS forzada; lectura directa solo del moderador de su unidad (personas, actas); el enlace, nadie.
Ninguna función de sesión recibe unidad ni servicio. Guarda 12 al día; vaciar: personas
«conservar», actas y enlaces «vaciar». Prueba `990_colegiada_personas_acta_enlace.sql`: dos unidades;
jefe anfitrión, jefa de otro servicio, moderador nombrado sin jefatura, médico de base, médico y
asistente de la colegiada, proveedor, sin sesión, vecina; anónimo con enlace válido, viejo, apagado,
caducado, ajeno e inventado; freno.

## Qué expone la página pública (`/programacion/<token>`)

Sin sesión. El servidor valida la forma del token (43 base64url) y solo entonces, con la clave,
pregunta por su hash. Antes del cierre: solo «aún no está autorizada». Apagado, caducado, ajeno o
inventado: igual («ya no está activo»). Freno por origen: 120/min y 20 fallidos/10 min. Publicada:
unidad, semana, autorizada (cuándo y quién), salas (nombres), turnos y por cirugía: **clave opaca
del enlace**, paciente, NSS, agregado, edad, diagnóstico y CIE-10, operación y CIE-9, cirujano,
sangre, servicio (abreviatura, nombre, color), sala, fecha, turno, horas, duración, cancelada tras el
cierre; cambios posteriores (tipo, cuándo, motivo, antes/después, paciente, servicio). **Ningún id
interno**, ni cama, material, teléfonos ni quién cambió. `no-store`, `X-Robots-Tag: noindex`,
`Referrer-Policy: no-referrer` (proxy) y metadatos `noindex`. Copiar por dato, «Copiar todo», «Ya lo
capturé» en `localStorage`. Ningún envío a PHEDS ni al IMSS.

Token: HMAC(pimienta del servidor, id aleatorio) → el moderador puede volver a copiarlo; la base no
lo conoce (solo su hash).

## Aplicación

- Quirófano › Configuración › **Personas** (pestaña nueva): lista angosta + editor ancho (opción A),
  resumen, buscador, filtros servicio/papel, iconos con burbuja (correo, Telegram, acceso), agregar
  una o pegando una lista, guardar al soltar, quitar; «Dar código» y la hoja de códigos son las piezas
  de Acceso (`MandarCodigo`, `ImprimirHojaCodigos`). Teléfono: persona con «Atrás».
- Configuración › Colegiada: enlace público (copiar, activo, cambiar, envío al cerrar) y actas
  (imprimir acta/anexo con `HojaImprimirPDF`, generar anexo, foto).
- `/colegiada/personas` y `/colegiada/actas` (moderador sin jefatura; actas también la gente de la
  colegiada), con accesos en la vista del moderador de `/colegiada`.
- Impreso `acta` en `api/quirofano/pdf` (estética del censo, `hojas.tsx`); firmas en blanco si no hay
  asistentes registrados.
- `cerrarColegiadaAccion` crea el enlace y llama al punto de enganche del envío.

## Interfaz que necesito de E4B

Recrear (misma firma y forma) **`app.colegiada_acta_datos(p_ciclo uuid) → jsonb`**:
`{tablero, asistentes:[{nombre,cargo,servicio}], revision:[{texto,responsable,para_fecha,cirugia,
resultado}], compromisos:[{responsable,servicio,texto,para_fecha,cirugia}], suspendidas:[{paciente,
operacion,servicio,fecha,causa,que_paso,a_mano}]}` conservando `tablero` =
`app.colegiada_tablero_semana(...)`. Opcional: ampliar `app.colegiada_cambios_posteriores` con
solicitó/decidió. Si E4B recrea `fn_cerrar_colegiada`, el acta sigue naciendo por el disparador.

## Encargo para la sesión «Telegram»

`src/lib/servidor/quirofano/envio-enlace.ts::encargarEnvioEnlace` (hoy no envía): plantilla
`enlace_colegiada` (telegram y correo; `fecha`, `enlace`), canal correo a `colegiada_personas.correo`,
encolar en `mensajes_salientes` leyendo `app.colegiada_destinatarios_enlace(p_unidad)` con clave
`enlace_colegiada:<ciclo>:<persona>:<canal>`; Telegram por `telegram_vinculos`, no por el @usuario.

## Verificación

lint, tipos y formato sin errores · `npm run pruebas` una vez: 222 archivos, 2 348 pruebas; 2 fallas
mías (guardas `funciones-concedidas` y `sin-errores-mudos`) corregidas y re-corridas solas en verde ·
`BD_LOCAL=gestor_e4c npm run bd:todo` 197 de 198: la 981 de Q4A afirmaba el stub nulo de
`colegiada_servicio_de_persona`; ajustada (el médico de la colegiada ya carga lo de su servicio) y
re-corrida sola en verde · `tipos:bd` regenerado · `BASE_REF=origin/develop npm run verificar` en verde
· `npm run build` en verde · e2e `quirofano-colegiada-personas` 3 de 3 (una corrida con la máquina
cargada se pasó del tiempo; cada prueba re-corrida sola pasa) y `encabezados-sin-colisiones` 6 de 6.
Disco compartido lleno durante la obra: dos builds se hicieron con `turbopackFileSystemCacheForBuild:
false` temporal (revertido). No corrí `probar-vaciar.sh`.

Cambio a una prueba ajena: `supabase/tests/981_colegiada_ciclo.sql` (dos aserciones del stub).

## Dudas

1. `/colegiada` (Acceso) conserva su propia lista de personas: Ángel pidió una sola. Propongo que el
   integrador quite la de Acceso y deje el enlace a Personas (no toqué Acceso salvo dos renglones de
   accesos en `/colegiada/page.tsx`, dentro del bloque de Quirófano que puso E4A).
2. Nombrar moderador sigue en la pantalla de Acceso; en Personas solo se ve.
3. Logos del acta: los de la sesión si la ve (jefe); el moderador sin jefatura imprime con el nombre
   de la unidad.
4. Buscadores CIE para el moderador sin jefatura: no tocados (son de la captura de E4B).
5. Con seis pestañas, la barra de Configuración en 390 px queda apretada (se desplaza de lado); el
   e2e no marca colisión, pero conviene revisarla a ojo.
6. Dejé corriendo `dockerd` porque sostiene los stacks de E4B y E4D; mi stack quedó detenido y sin
   volúmenes.
