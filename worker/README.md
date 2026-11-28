# Worker de mensajería

Proceso siempre encendido (Railway) que entrega los recados que la app deja en la base:

- **Outbox:** toma lotes de `mensajes_salientes` con `app.tomar_mensajes` (`for update skip locked`), los envía por Telegram o correo (Resend) y marca el resultado con `app.marcar_enviado` / `app.marcar_fallido`.
- **Telegram entrante:** long polling (`getUpdates`) para vincular chats del personal con `/start <código>`.

Solo habla con tres destinos: **la base propia, `api.telegram.org` y `api.resend.com`**. La lista blanca está fija en el código (`src/lista-blanca.ts`), además reemplaza `fetch` global y prohíbe redirecciones; cualquier otro destino lanza `DestinoNoPermitido`. Nunca habla con PHEDS ni con otro sistema del IMSS.

## Cómo funciona

```
app / pg_cron ──fn_encolar_mensaje──▶ mensajes_salientes (pendiente)
                                          │ app.tomar_mensajes(lote)  → 'enviando' (+ texto ya armado)
                                          ▼
                                       worker ──▶ Telegram / Resend / simulado
                                          │
            app.marcar_enviado ◀──────────┴──────────▶ app.marcar_fallido
              'enviado'                                  'pendiente' con espera 1, 2, 4, 8… min (tope 1 h)
                                                         'fallido' al 5.º intento o si el error es definitivo
```

- **Texto:** lo arma la base a partir del catálogo cerrado `app.plantillas_mensaje()`. Las variables son tipadas (fecha, hora, turno, folio, enlace https…), así que un mensaje no puede llevar texto libre ni diagnósticos. El worker no compone texto.
- **Rescate:** un mensaje que lleva más de 5 min en `enviando` (el worker murió a medio envío) vuelve a tomarse. Puede producir un duplicado en Telegram en ese caso raro; en correo, Resend lo evita con `Idempotency-Key = mensaje-<id>`.
- **Toma:** cada lote lleva un `toma_id`; si un mensaje fue rescatado por otra instancia, la instancia vieja ya no puede marcarlo.
- **Sin chat vinculado:** el mensaje no se entrega al worker; cuenta como intento `sin_destino` y se reintenta con espera (por si el médico se vincula pronto).
- **Errores definitivos:** Telegram 400/403/404 (chat inexistente, bot bloqueado) y Resend 4xx (salvo 408/409/429) no se reintentan.
- **Logs:** una línea JSON por evento, solo con id del mensaje, canal, resultado y código de error. Nunca chat_id, correo, texto, nombres ni token (tipo cerrado en `src/registro.ts`).

### Vinculación del personal por Telegram

1. El jefe pide, desde la app, un código para un médico o residente. El servidor llama `app.generar_codigo_vinculo_telegram(personal_id)` (solo `service_role`). Devuelve un código de 10 caracteres (alfabeto de 32 sin I, O, 0, 1; 50 bits), vigente 72 h, de un solo uso. En la base solo queda su SHA-256 (`privado.codigos_vinculo_telegram`); generar otro invalida el anterior.
2. La app muestra un enlace `https://t.me/<usuario_del_bot>?start=<código>` (o un QR de ese enlace). El médico lo abre y Telegram manda `/start <código>`.
3. El worker llama `app.vincular_telegram_personal(chat_id, código)`: si el código vale, crea o reactiva la fila en `telegram_vinculos`, marca el código consumido y revoca cualquier otro chat que esa persona tuviera. Responde con un texto fijo.
4. Límite: 5 códigos inválidos por chat por hora; después responde "demasiados intentos" sin revisar el código. Un `/start` repetido con el mismo código desde el mismo chat responde "ya vinculado" (Telegram reentrega lo no confirmado tras un reinicio).

Abrir el enlace y mandar `/start` es el acto de consentimiento del personal (`consentimiento_en`).

**Pacientes (pendiente, B-18):** el vínculo con afiliación + CURP no está implementado. Todo texto que no sea `/start` o `/ayuda` pasa por `ManejadorPacientes` (`src/telegram-entrada.ts`), que hoy responde un mensaje neutro y no revela nada. En `telegram_entrantes` solo se guarda el tipo de comando, nunca el texto.

## Desarrollo local

```bash
cd worker
npm install
npm run tipos
npm run pruebas      # requiere Postgres local en localhost:5432 (postgres/postgres)
```

Las pruebas recrean la base `gestor_worker` con `scripts/bd-local.sh reiniciar` (cámbiala con `BD_LOCAL`) y se conectan con un usuario que solo es miembro de `trabajador_mensajes`, igual que en producción. Desde la raíz: `npm run pruebas:worker`.

Para correrlo a mano en modo simulado (sin claves, nada sale a la red):

```bash
npm run build
DATABASE_URL=postgres://usuario_worker:...@localhost:5432/gestor_worker node dist/principal.js
```

## Despliegue en Railway

1. **Usuario de base para el worker.** En el SQL editor de Supabase (una vez, la contraseña nunca va al repo):
   ```sql
   create role worker_railway login password '<genera-una-larga>';
   grant trabajador_mensajes to worker_railway;
   ```
   Ese usuario no puede leer ninguna tabla; solo ejecuta `tomar_mensajes`, `marcar_enviado`, `marcar_fallido`, `vincular_telegram_personal` y `registrar_entrante_telegram`. No uses la clave de servicio ni el usuario `postgres`.
2. **Servicio nuevo en Railway** desde este repositorio, con *Root Directory* = `worker`.
   - Build: `npm ci && npm run build` · Start: `npm start` (Node ≥ 22).
   - Sin puerto ni dominio público: es un proceso de fondo, no un servidor web.
3. **Variables** (pestaña *Variables*), según `.env.example`:
   - `DATABASE_URL` con `worker_railway`, el host de Supabase y `sslmode=require`. Usa la conexión directa o el pooler en modo sesión.
   - `TELEGRAM_BOT_TOKEN` (de BotFather), `RESEND_API_KEY` y `CORREO_REMITENTE` (dominio verificado en Resend). Si falta alguna, ese canal queda en simulado y el log de `inicio` lo dice.
   - En staging conviene `MODO_SIMULADO=1`.
4. **Una sola réplica.** Telegram solo admite un `getUpdates` por bot. Si algún día hay más de una instancia, deja `RECIBIR_TELEGRAM=1` solo en una; el outbox sí puede correr en varias (skip locked).
5. **Apagado:** Railway manda `SIGTERM` al redesplegar. El worker deja de tomar lotes, termina el que está enviando, cierra la conexión y sale con 0 (límite de 20 s). Lo que quede en `enviando` se rescata a los 5 min.
6. **Reinicio:** configura la política de reinicio *On failure*. Si la configuración es inválida o un bucle muere por un defecto (por ejemplo, un destino bloqueado), el proceso sale con 1.

## Qué no cubre todavía

- Envío real a Telegram y Resend: probado solo con `fetch` falso y transporte simulado.
- Vinculación de pacientes (B-18) y autoconsulta.
- Respaldo nocturno y PDF del snapshot (C-18): se agregarán como otros bucles de este mismo proceso.
