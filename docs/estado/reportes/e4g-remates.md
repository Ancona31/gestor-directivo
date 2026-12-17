# E4G · Remates de la etapa 4 de Quirófano (17 dic 2026)

Rama `e4g-remates` desde `origin/develop` (`c9c03c7d`). Cuatro cambios decididos por Ángel el 17-dic.

1. **«Colegiada» en el teléfono del jefe.** Botón en «Mi servicio», flotando abajo junto a «Por
   programar» y «Urgencias» (mismo renglón a 390). Solo jefe y suplente (`quien.esJefe`, la misma
   regla que la pantalla) y solo en teléfono: en la computadora la barra lateral ya lo tiene. Sin
   tocar `BarraPestanas`.
2. **Compartir el enlace.** `BotonesEnlace` (Copiar · Compartir) en Configuración › Colegiada:
   `navigator.share` con título y dirección; sin hoja (computadora) o si falla, copia con su aviso.
   Al cerrar (desde el encabezado del ciclo o desde la junta) sale «Colegiada cerrada» con las
   autorizadas y, si el enlace está encendido, «Copiar enlace» y «Compartir». El cierre desde la
   junta (`cerrarJuntaAccion`) no creaba el enlace: ahora llama a `trasCerrarColegiada` como el
   del encabezado. `encargarEnvioEnlace` sin cambios (Telegram, después).
3. **Solicitar «agregar» de la cola de consulta externa.** Tras el cierre, el hueco de una sala
   colegiada (de mañana en adelante) ya se puede tocar sin ser moderador (antes quedaba de solo
   lectura: tampoco el médico de la colegiada podía solicitar). El jefe o su suplente de un servicio
   de Argus eligen de su cola de consulta externa (los de piso no se piden) y `HojaSolicitarAgregar`
   pide hora, duración y motivo → `fn_solicitar_cambio('agregar', …, {sala_id, inicio, cirugia_id,
   duracion_min})` de 0988. El moderador aprueba o rechaza en la junta, como las demás. Sin SQL.
4. **Logos del acta heredados.** Migración `1002_colegiada_identidad_del_acta.sql`:
   `app.identidad_de_la_colegiada()` (security definer, sin argumentos; unidad de
   `app.colegiada_unidad_que_ve()`): la identidad del servicio anfitrión, solo lectura, para quien
   ve la colegiada. `privilegiado/logos-colegiada.ts` pregunta con la sesión y solo entonces
   descarga esas rutas con la clave. El acta y su anexo salen con los logos de la unidad, sea quien
   sea el que imprime. Prueba `1002_…sql` con dos unidades. Jefatura y Acceso sin cambios.

## Dudas

- Una cirugía de la cola ya pedida puede pedirse otra vez mientras la primera sigue pendiente (la
  base no lo impide para «agregar»); la lista no la marca.
- Con tres botones a 320 px los flotantes pasan a dos renglones (sin encimarse).
