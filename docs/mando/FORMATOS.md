# Formatos

## Pedido (PM a una sesión)

```
PEDIDO [fecha]-[número] · [título]
Ángel dijo: «[palabras literales]»
Cómo lo entiendo: [una o dos frases]
Se da por terminado cuando: [algo que se pueda comprobar]
No tocar: [archivos o módulos de otros]
Necesita maqueta: sí / no
Migraciones apartadas: [del – al] o ninguna
Leer: [solo lo necesario]
```

Si el pedido no viene de Ángel, el segundo renglón dice «Origen: [fase del plan, falla, revisión o ensayo]». Nunca se le atribuye algo que no dijo.

## Reporte (sesión al PM), máximo 15 renglones

```
REPORTE [pedido] · terminado / detenido / necesito respuesta
Qué cambió para quien usa la app:
Qué se comprobó y cómo:
Qué no se comprobó:
A quién más afecta:
PR:
Pregunta (solo si hay), con opciones y recomendación:
```

## Revisión (revisor al PM)

```
REVISIÓN [pedido] · pasa / no pasa
Fallas: [grave / menor] · qué pasa · cómo se repite
Compatible con MCP: sí / no, y qué no cumple (obligatorio; reglas en CLAUDE.md)
Qué no pude revisar:
```

## Estado del módulo (`docs/estado/modulos/<modulo>.md`), máximo 80 renglones

```
# [Módulo] · actualizado [fecha]
Qué funciona hoy:
Qué falta o falla:
Archivos y tablas que son suyos:
Reglas que no se ven en el código y por qué:
Trampas conocidas:
Qué usa de otros módulos y qué usan de él:
```

## Relevo (se agrega al final del estado del módulo)

```
RELEVO [fecha]
Pedido en curso y en qué paso va:
Rama y PR, y qué falta subir:
Decisiones tomadas que aún no están escritas en otro lado:
Lo que se intentó y no sirvió:
Preguntas abiertas y de quién se espera respuesta:
Primer paso de la siguiente sesión:
```

El relevo es para la misma sesión: lo lee después de que se resume su conversación y sigue. Se pone al día cada vez; no se acumulan relevos viejos.
