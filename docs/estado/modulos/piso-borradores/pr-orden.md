# Piso: el historial del paciente trae siempre el mismo orden

La prueba 1486 fallaba a veces en `historial_de_estancia`. Una captura con hemoglobina y creatinina guarda dos renglones con la misma hora de toma, y `app.entradas_de_estancia` no los desempataba: el orden dependía de cómo los buscara la base. No era una fuga entre hospitales.

## Qué cambia

Migración 1421. Solo se agrega el desempate; mismos renglones, filtros y permisos.

- `app.entradas_de_estancia`: los valores de la toma y quién la capturó, por `secuencia` (orden de captura), como ya hacen el histórico de laboratorios y el censo.
- Dos funciones del mismo historial tenían el mismo empate: `app.pendiente_historial_json` (fotos, por id) y `app.resultado_de_pendiente` (valoraciones por `secuencia`, solicitud por id).

## Qué veía la persona

- En una captura normal, nada: la pantalla ordena los estudios por su cuenta.
- Si la misma toma trae el mismo estudio escrito de dos formas («Ácido úrico» y «Acido urico»), la pantalla enseña uno solo, y cuál de los dos podía cambiar entre una carga y otra. Ahora es siempre el primero que se capturó. Que solo enseñe uno no se corrige aquí.
- Fotos, valoraciones y solicitud: cada una se guarda por separado, así que casi nunca comparten hora. El empate se provocó en la prueba; no se vio en el uso.

## Comprobado

- `1421_piso_orden_del_historial.sql`, con dos hospitales: falla antes en los seis datos y pasa después, con siete formas de buscar. El vecino no abre el historial.
- En verde con develop al día (hasta el 350): 1307, 1421, 1486, 1487, 1488, 999 y `npm run verificar`. Con el 319: además 1001, 1486 tres veces seguidas, tipos y lint sin errores.
- Sin correr: `bd:todo` completo, unitarias completas, build y e2e. No se tocó TypeScript.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01SFKuRTpUWrqjzvWLP2onoG
