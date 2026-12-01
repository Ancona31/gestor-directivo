# Varias unidades en una sola base (multitenant) — EN DISCUSIÓN, sin decidir (30 nov)

> Ángel pidió no construir ni asignar nada todavía: se está viendo qué conviene. Lo de abajo es lo conversado hasta ahora, no una decisión cerrada.

Ángel tiene dos unidades médicas candidatas para probar la plataforma terminada y quiere poder sumar más (tres, diez) sin pagar un proyecto de Supabase por cada una.

## Preferencia expresada por Ángel

- **Una sola base y un solo despliegue para todas las unidades** (multitenant). No se crea un proyecto por unidad. Se hace así desde ahora, no se empieza separado para unificar después.
- Cada unidad tiene sus propios jefes, médicos de base, residentes, camas, configuración y pacientes, **aislados** de las demás.
- **Ángel, como dueño de la plataforma, entra a cualquier unidad** para dar de alta, capacitar, monitorear y corregir problemas.
- Los trámites legales y de privacidad de cada unidad los lleva Ángel por fuera del proyecto; no condicionan la construcción.
- Sigue vigente la frontera con PHEDS y los sistemas del IMSS: sin integración, scraping ni envío automático, en ninguna unidad.

## Lo que implicaría (sin asignar)

1. Alta de una unidad nueva sin tocar la base a mano (hoy `/instalar` solo sirve para la primera cuenta).
2. Papel de dueño de la plataforma por encima de las unidades, con su consola: lista de unidades, estado y uso de cada una, y entrada a cada unidad dejando rastro en la bitácora.
3. Pruebas adversarias de aislamiento entre unidades en todas las tablas, funciones y archivos.
4. Lo que hoy asuma "un solo hospital" (configuración, catálogos, semilla, límites de intentos, almacenamiento) revisado para varias.
