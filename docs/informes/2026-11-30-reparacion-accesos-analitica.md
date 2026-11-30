# Reparación de accesos de Analítica y recursos

**Fecha:** 30 de noviembre de 2026. **Estado:** corrección OIDC verificada y reglas privadas publicadas; caché real comprobada.

## Cierre tras iniciar sesión en Firebase CLI

Se compararon las reglas locales y las activas. Producción no incluía la regla de los agregados de analítica, por lo que rechazaba acceder a la caché. Se publicó únicamente ese bloque, después de validar la versión exacta en el emulador. El resto de las reglas de producción se conservó sin cambios y la API confirmó el contenido publicado.

El servidor recibió una petición del navegador real, verificó su rol administrador y devolvió HTTP 200 con tráfico y recursos vigentes. Los agregados quedaron guardados en Firestore; las siguientes lecturas reutilizaron las mismas versiones sin volver a escribirlos. Las peticiones anónimas a esos documentos devolvieron 403. La API de tiempo real también respondió HTTP 200 con datos vigentes usando la misma sesión válida.

No se modificaron usuarios ni sus permisos. Las sondas temporales se retiraron y no registraron credenciales. No queda otra intervención necesaria para esta reparación. La web sigue sin desplegar en Vercel, sin push ni cambios de facturación.

Los apartados siguientes conservan el diagnóstico de la primera revisión, anterior a disponer de esa sesión autorizada.

## Causas y solución

**Google Analytics:** el comprobador de consola encontraba las credenciales, pero el servidor Astro activo no entregaba a la biblioteca oficial la ubicación del archivo OIDC. La variable estaba en el entorno privado de Astro, mientras la biblioteca la buscaba en el entorno del proceso. El token era válido y la cuenta tenía acceso a GA4; no era un problema de cuota.

Se corrigió esa inicialización exclusivamente en desarrollo. Además, el servidor puede renovar un archivo vencido o ausente con Vercel CLI, usando el acceso ya configurado. La renovación se comparte entre consultas simultáneas, sustituye el archivo de forma atómica y evita reiniciar Astro cuando su ubicación no cambia. La herramienta local queda excluida de la compilación de producción. No se crean claves privadas.

**Caché de Firestore:** no se declara resuelta. Las reglas locales restringen los agregados a administradores y superaron las pruebas de seguridad. No fue posible compararlas con las activas: Firebase CLI no tiene una sesión iniciada, no hay otras credenciales Google locales reutilizables y la cuenta de lectura recibió HTTP 403 por falta de permiso para inspeccionar reglas. No se le concedieron privilegios adicionales. Por ello todavía no puede afirmarse si el rechazo de caché corresponde a una diferencia de reglas o a otra condición de la sesión real.

Se añadió al servidor un registro limitado al código HTTP cuando Firestore rechaza leer la caché. No incluye tokens, nombres de documentos ni contenido.

## Verificaciones realizadas

- Se identificó el servidor Astro activo en localhost:4321 y se comparó su configuración con la consola, sin mostrar secretos.
- Antes del ajuste faltaba la ubicación OIDC en el proceso; después quedó disponible. Una sonda temporal dentro de ese mismo servidor completó tanto los informes históricos como `runRealtimeReport`. La sonda se retiró y no se crearon accesos alternativos a las APIs privadas.
- El comando de renovación obtuvo una nueva identidad temporal con el acceso existente.
- Una renovación real adicional conservó intacto `.env.local`, obtuvo una identidad válida y no necesitó reiniciar el servidor.
- Las solicitudes HTTP sin sesión al servidor real siguieron devolviendo 401; no se eliminaron controles de administrador.
- Aprobaron las pruebas de inicialización local, aislamiento de producción, renovación concurrente, espera tras errores, autenticación y cálculos de analítica. Las reglas aprobaron en el emulador de demostración, incluidos colaboradores, anónimos y revocación de permisos.
- La compilación aprobó y se comprobó que la CLI de renovación no se copia a la función de producción. La revisión de recursos públicos no encontró credenciales. Chromium recorrió los cinco módulos a 1280, 768 y 390 píxeles con una instantánea real; esta prueba aislada no utiliza la sesión administrativa personal.

La comprobación con el navegador administrativo real quedó pendiente: el control del navegador informó que su conexión nativa no estaba disponible. Las pruebas aisladas no sustituyen esa comprobación ni confirman el rol de la cuenta abierta.

## Intervención necesaria

En una terminal del proyecto, ejecutar `pnpm exec firebase login` e iniciar sesión con una cuenta que ya tenga permiso para administrar las reglas de este proyecto. No crear claves JSON ni compartir tokens. Esta sesión permitirá leer y comparar las reglas activas, conservar sus protecciones, publicar únicamente el cambio necesario y verificar después la caché con la cuenta administradora.

La publicación de esas reglas ya está autorizada por el usuario y sigue pendiente de disponer del acceso. No se modificó el rol de ningún usuario. No hubo push, despliegue en Vercel, activación de facturación ni contratación de servicios.
