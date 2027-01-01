# Seguridad · actualizado 1-ene-2027

Sesión de Seguridad de Argus. Blinda la app contra ataques: adivinar datos, abuso y saturación.
Trabaja solo sobre una copia local con datos ficticios.

Por regla del dueño, aquí no se escribe ningún hallazgo, guion de ataque ni detalle de cómo se
aprovecha algo. Todo eso va por mensaje al Project Manager, nunca al repositorio (es público).
Este archivo solo dice que la sesión existe y qué áreas ya revisó.

## Qué funciona hoy
- La sesión existe y toma pedidos del Project Manager.

## Áreas ya revisadas (pedido 2026-12-31-159)
- Entrada de pacientes y familias: enlaces, códigos QR, folios, quejas, turnos y comprobantes.
- Entradas del personal: PIN, llaves, códigos, enlaces personales y sesiones en equipos compartidos.
- Separación entre hospitales y servicios, permisos por papel y archivos.

## Qué falta o falla
- La prueba para tumbar la app (saturación) queda para antes del piloto; no se ha hecho.
- El detalle de lo revisado, lo hallado y lo comprobado está con el Project Manager, no aquí.

## Archivos y tablas que son suyos
- Ninguno. Esta sesión no corrige código ni abre PR; solo revisa y reporta por mensaje.

## Qué usa de otros módulos y qué usan de él
- Revisa el trabajo de todos los módulos. Los arreglos los hace la sesión dueña de cada parte.
