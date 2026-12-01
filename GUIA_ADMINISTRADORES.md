# Guía de administración

Instrucciones y novedades para las cuentas administradoras de MC361. Para escribir fórmulas, problemas, tablas y otros bloques, consulta la [guía de formato de contenidos](/guia-colaboradores). Esta guía no cambia los permisos de ninguna cuenta.

<a id="novedades"></a>

## Novedades de administración

### 30 de noviembre de 2026 · Recursos compactos y actualización de Tiempo real

- **Corrección visual:** las tarjetas de Recursos tienen alturas independientes. Se muestran las métricas principales y el resto se consulta en **Más métricas y detalles**. Analytics muestra inicialmente las cuotas diarias de Core y Realtime; se conserva el engranaje individual de cada proveedor. CPU activa se expresa en CPU-h y memoria provisionada en GB-h. [Interpretar Recursos](#guia-recursos-compactos).
- **Corrección:** Tiempo real muestra una cuenta regresiva que termina, señala la carga solo durante una petición y permite reintentar tras errores. La última lectura exitosa pertenece al propio informe en tiempo real. [Actualizar Tiempo real](#guia-recursos-compactos).
- **Diagnóstico nuevo, pendiente de publicación:** consulta administrativa de solo lectura para comprobar OIDC de producción, acceso directo a Monitoring y existencia, permiso de ejecución, versión y consulta del binario Vercel dentro de la función. Los errores conservan códigos seguros en los logs, sin tokens ni sesiones personales. La asignación IAM mínima ya se comprobó; aún falta verificar las consultas autenticadas dentro de producción. [Comprobación publicada](#guia-diagnostico-publicado).
- **Estado:** cambios desarrollados y comprobados localmente, con capturas de escritorio y móvil. No se ha realizado push ni despliegue de esta corrección.

### 30 de noviembre de 2026 · Preparación del consumo autónomo en producción

- **Ampliación:** la consulta reciente de Vercel se puede ejecutar dentro de la función publicada con el token API del servidor, sin la computadora del administrador ni archivos de sesión personales de CLI. El binario oficial se incluye al compilar; los recursos conservan sus intervalos y no representan cuota mensual. [Preparar producción](#guia-consumo-produccion).
- **Acceso mínimo pendiente:** Firestore prepara la lectura directa OIDC → Google STS para el subject de producción. Se necesita únicamente `monitoring.timeSeries.list` sobre el proyecto, mediante un rol personalizado. No se requieren Owner, Editor, Firebase Admin, claves JSON ni tokens personales de Google. La lectura real debe comprobarse después de asignar el permiso. [Permiso y comprobación](#guia-consumo-produccion).
- **Estado:** ejecución del lector Vercel sin sesión personal y empaquetado comprobados localmente; no se aplicó IAM ni se desplegaron estos cambios. Se mantienen las funciones y fuentes locales anteriores.

### 30 de noviembre de 2026 · Consumo gratuito automático y corrección de cuotas GA4

- **Función nueva, en desarrollo local:** Firebase consulta el consumo real de cuota de lecturas y escrituras y el almacenamiento con la sesión Firebase CLI existente, sin activar facturación. Se prioriza el contador de cuota: las operaciones de documentos pueden contar menos lecturas. Una serie ausente permanece desconocida. [Consultar consumo gratuito](#guia-consumo-gratuito).
- **Función nueva, en desarrollo local:** Vercel Hobby permite obtener solicitudes CDN, invocaciones, CPU y transferencia al origen en una ventana reciente mediante su CLI oficial. Se indica el intervalo y no se confunde con la cuota mensual del equipo. Fast Data Transfer y el consumo mensual completo siguen pendientes. [Interpretar cobertura](#guia-consumo-gratuito).
- **Corrección:** los tokens cobrados por una solicitud de Analytics ya no se presentan como consumo acumulado. Core y Realtime tienen saldos separados. Cuando no se puede verificar el nivel Estándar/360 de la propiedad, se muestra el saldo real y se omiten el porcentaje y acumulado desconocidos. [Cuotas de Analytics](#guia-cuotas-analytics).
- **Alcance:** se conserva el diseño del dashboard. Las sesiones locales no se trasladan a producción; esta etapa no publica la web ni cambia planes o facturación.

### 30 de noviembre de 2026 · Tiempo real en Tráfico, medición sin cookies y selectores personalizados

- **Vista en tiempo real integrada:** dentro de la pestaña **Tráfico** ahora hay dos sub-vistas: **Panorámico** (histórico) y **Tiempo real** (actividad de los últimos 30 minutos mediante `runRealtimeReport` de GA4, con usuarios activos, actividad por minuto, páginas, eventos y países). Solo consulta automáticamente cada 60 segundos mientras la vista está abierta y visible. [Consultar actividad](#guia-tiempo-real).
- **Aviso de medición discreto y único:** se eliminó el botón flotante permanente y se sustituyó la ventana emergente por una barra inferior compacta de una sola línea que aparece únicamente la primera vez. Al aceptar o rechazar, la preferencia se guarda en el navegador para toda la plataforma y no vuelve a mostrarse. Al aceptar se activa `analytics_storage: 'granted'` (manteniendo `ad_storage`, `ad_user_data` y `ad_personalization` en `'denied'`).
- **Registro de capítulos en navegación interna:** se corrigió el envío de `page_view` en `lib/analytics/consent.ts` para no reinicializar `gtag('config')` en cada transición SPA de Astro y enviar siempre `page_location`, `page_title` y `workspace_audience` actualizados.
- **Selectores y calendario personalizados:** se reemplazaron los controles nativos `<select>` y `<input type="date">` del dashboard por los componentes reutilizables `DateRangePicker` (con presets Hoy, Ayer, 7/30/90 días, Personalizado, navegación por meses/años y zona horaria de Lima) y `Select` accesible con teclado.
- **Guía de consistencia visual:** se documentaron los tokens, tipografía y reglas de componentes en `docs/design-system.md`.

### 30 de noviembre de 2026 · Rediseño de Analítica y recursos

- **Mejora visual y de tráfico:** se renovó la composición de **Analítica y recursos** en tres pestañas (**Tráfico**, **Recursos** y **Proyecciones**), incorporando selector de evolución **diaria, semanal y mensual** y una distinción más clara entre cero visitas registradas, ausencia de medición y errores de conexión. [Usar Analítica y recursos](#guia-analitica).
- **Diagnóstico bajo demanda:** la actividad en tiempo real se retiró de la vista principal de Tráfico y se conserva como herramienta de diagnóstico manual dentro del panel de **Configuración**, sin consultas automáticas permanentes. [Consultar actividad](#guia-tiempo-real).
- **Recursos y métricas reales:** Firebase muestra sus cuotas documentadas sin barras vacías cuando no hay medición automática; Vercel incorpora tiempo acumulado de build y estado del último despliegue de producción; las barras de progreso se muestran únicamente cuando existen datos suficientes. [Interpretar los datos](#guia-analitica).
- **Corrección técnica:** se resolvió el error de tipos en el adaptador de proveedores y se limpió la compilación de Astro sin advertencias en el módulo.

### 30 de noviembre de 2026 · Caché privada activada y comprobada

- **Corrección:** se publicó únicamente la regla que faltaba para los agregados de analítica, manteniendo las demás reglas de producción. Se comprobó el acceso desde una petición autenticada del navegador con rol administrador, la persistencia real y la reutilización de la caché. Los accesos anónimos siguen bloqueados. [Usar Analítica y recursos](#guia-analitica).
- **Verificación:** la API general y la de tiempo real respondieron correctamente con la misma sesión válida. No se necesita proporcionar otra credencial para esta reparación. La web no se desplegó en Vercel. [Consultar actividad](#guia-tiempo-real).
### 30 de noviembre de 2026 · Corrección de OIDC en el servidor local

- **Corrección:** Astro carga las variables privadas de forma distinta al comprobador de consola. Ahora el servidor local configura al iniciar la ubicación del token temporal para que la biblioteca oficial pueda leerlo. Si el archivo vence o falta, se renueva con Vercel CLI usando el acceso existente, sin claves JSON ni cambios de producción. [Consultar actividad](#guia-tiempo-real).
- **Diagnóstico de caché:** un rechazo de Firestore registra únicamente su código HTTP en el servidor. Para revisar o publicar las reglas se necesita una sesión Firebase CLI autorizada; la cuenta Google de analítica conserva sus permisos de lectura. [Revisar fuentes](#guia-analitica).
### 30 de noviembre de 2026 · Actividad en tiempo real

- **Función nueva:** Vista general incorpora usuarios activos, vistas y eventos registrados por GA4 en los últimos treinta minutos. Las páginas se identifican por título; la API no admite sus rutas ni la separación público/colaboradores de ámbito evento. [Usar actividad en tiempo real](#guia-tiempo-real).
- **Precisión:** las consultas fallidas permanecen desconocidas y las lecturas anteriores se identifican como conservadas. Los metadatos de Firebase muestran elegibilidad gratuita, facturación y región sin confundirlos con consumo. [Revisar las fuentes](#guia-analitica).

### 30 de noviembre de 2026 · Conexión Google sin claves permanentes

- **Función nueva:** lectura de GA4 y metadatos de Firebase mediante identidad temporal de Vercel. No se necesitan claves JSON. [Revisar la conexión y los avisos](#guia-analitica).
- **Diagnóstico comprobado:** GA4 responde sin vistas registradas; el sitio publicado aún no contiene el nuevo etiquetado. Firestore confirma elegibilidad gratuita y facturación deshabilitada; Monitoring rechaza sus consultas porque exige habilitarla. El sistema muestra esa limitación y conserva el consumo como desconocido. No se habilita facturación. [Interpretar las fuentes](#guia-analitica).
- **Corrección visual:** un límite confirmado sin lectura de consumo indica «Sin consumo medido»; una serie completamente en cero se explica sin una gráfica vacía. El motivo del bloqueo de Monitoring queda visible junto al estado. [Revisar servicios](#guia-analitica).

### 30 de noviembre de 2026 · Activación con acceso limitado en Vercel

- **Corrección:** el descubrimiento puede obtener el equipo desde el proyecto autorizado, aunque el token no permita listar equipos. Se conservan el despliegue y los datos disponibles cuando falta permiso para consultar el plan; consumos y costos sin acceso siguen identificados como desconocidos. No se modifica el alcance del token ni se contratan servicios. [Revisar las fuentes](#guia-analitica).
- **Diagnóstico de cargos:** «FOCUS no encontró cargos» significa que la API no tiene cargos para ese intervalo; no confirma que el consumo sea cero. Se distingue de un fallo de permisos. [Interpretar los datos](#guia-analitica).
- **Corrección móvil:** los dos campos de fecha reservan espacio suficiente para mostrar su valor completo y el botón de aplicar pasa a otra fila cuando hace falta. [Usar los filtros](#guia-analitica).

### 29 de noviembre de 2026 · Analítica y recursos

- **Activación y validación:** se puede comprobar la configuración sin mostrar credenciales y consultar las APIs en modo de lectura. Se reutilizan identificadores existentes; los nuevos permisos se guardan en el entorno privado. Se corrigieron fechas en móvil, unidades de almacenamiento y fechas de proveedor sin hora. La caché se renueva al cambiar credenciales. [Uso de la sección](#guia-analitica).

- **Función nueva:** sección privada para revisar tráfico, consumo, costos registrados, proyecciones y alertas. Los datos desconocidos permanecen pendientes y los registros manuales se distinguen de las API. [Cómo utilizarla](#guia-analitica).

### 22 de noviembre de 2026 · Revisión y documentación por rol

- **Novedades de contenido para todo el equipo:** subida de imágenes para obtener solo su enlace, imágenes sin borde y títulos de tablas que conservan las mayúsculas y minúsculas escritas. Sus instrucciones están en [Novedades para colaboradores](/guia-colaboradores#novedades).
- **Revisión antes de aprobar:** compara la publicación con la propuesta en una vista de ancho completo, con cambios resaltados y vista de la página. [Cómo revisar](#guia-revision-cambios).
- **Desplazamiento y líneas:** los dos paneles pueden desplazarse juntos o por separado; «Ajustar líneas» se aplica a ambos. Los controles se pueden utilizar con teclado.
- **Publicación independiente:** puedes publicar desde la comparación o directamente desde el editor. Abrir la revisión no guarda ni publica. Si alguien modifica el documento, actualiza la comparación antes de aprobar.
- **Guías separadas:** la guía de colaboradores reúne las instrucciones de redacción y envío a revisión. Las novedades de aprobación, gestión y exámenes están aquí, con acceso de administrador.

### 18 de noviembre de 2026 · Capítulos administrables

- Puedes crear, renombrar, ordenar, archivar y restaurar capítulos sin limitarte a los 13 iniciales. Las asignaciones y las direcciones existentes se conservan. [Gestionar capítulos](#guia-gestion-capitulos).
- Las operaciones de estructura se aplican sobre el catálogo actual para conservar cambios de otras personas; si fallan, se conserva el estado anterior.

### 15 de noviembre de 2026 · Editor de exámenes

- Las evaluaciones se redactan como páginas web, con importación de Markdown, componentes, vista previa, respaldo local y descarga de una copia. [Publicar evaluaciones](#guia-examenes).

<a id="guia-analitica"></a>

## Analítica y recursos

Entra en **Analítica y recursos** desde la navegación de administración. El selector de fechas filtra el tráfico; las cuotas siguen el periodo de cada proveedor. **Actualizar vista** consulta la caché: tráfico cada 15 minutos y recursos cada hora, al abrir la sección. Revisa la fecha de cada lectura y los avisos de datos conservados.

Una respuesta exitosa de GA4 con cero vistas significa que no hay vistas registradas en ese intervalo, no que se hayan contado todos los visitantes. La recopilación necesita el etiquetado publicado y consentimiento. Un rechazo de Monitoring con la cuenta de servicio no demuestra que todas las identidades estén bloqueadas: en desarrollo local se comprobó la lectura con la sesión existente de Firebase CLI. En producción se conserva desconocido lo que esa identidad no permite consultar. No habilites facturación para eliminar el aviso. Sin una base real comparable, las proyecciones permanecen pendientes.

<a id="guia-consumo-gratuito"></a>

### Consumo gratuito y cobertura de las lecturas

En el dashboard local, abre **Servicios externos** y actualiza los recursos. Firebase utiliza automáticamente la sesión Firebase CLI que ya existe en el equipo. No necesitas copiar credenciales al formulario. Los contadores diarios se agregan desde medianoche del Pacífico hasta la hora de corte; los minutos todavía en procesamiento quedan fuera. El almacenamiento conserva la hora de su muestra. Si no hay una serie de eliminaciones, se muestra pendiente, no cero.

Cuando está disponible, se usa el contador de **cuota diaria consumida** de Firestore. Si solo se obtiene el conteo operativo de documentos, se advierte que puede subestimar la cuota y no se calcula un saldo exacto ni una proyección de agotamiento. Las métricas de Authentication, otras bases y transferencia no se deducen de las lecturas de Firestore.

En Vercel, las cifras con **intervalo reciente** son telemetría del proyecto, incluyendo sus entornos. Mira las fechas de inicio y final que aparecen junto a la lectura: no equivalen al consumo mensual de todo el equipo ni permiten calcular cuánto resta del límite Hobby. La actualización horaria puede dejar huecos entre estas ventanas; no representa vigilancia continua. Si la CLI deja de permitir una métrica, se mantiene desconocida y no se intenta contratar otro plan. Para las cuotas mensuales que aún no tienen una lectura automática completa, consulta **Vercel Usage** y, si necesitas conservarlas en el dashboard, registra una observación con fecha y fuente.

Las fuentes locales anteriores siguen disponibles. La preparación de producción descrita a continuación utiliza identidad temporal directa para Google y el token API ya configurado para la CLI oficial de Vercel; no traslada sesiones personales. No se han configurado tareas periódicas: los recursos se consultan al abrir o actualizar el dashboard y respetan su caché.

<a id="guia-consumo-produccion"></a>

### Preparar y comprobar el consumo en producción

El propietario del proyecto Google debe crear el rol personalizado **MC361 analytics series reader**, con el único permiso `monitoring.timeSeries.list`, y asignarlo exclusivamente al subject OIDC de este proyecto Vercel en el entorno **production**. No se asigna al equipo completo, a todos los entornos ni a una cuenta personal. La persona que configure IAM necesita permisos para crear el rol y modificar la política del proyecto; esos permisos de configuración no se conceden a la aplicación.

El desarrollo prepara un archivo de configuración para Cloud Shell con los identificadores del proyecto. Revísalo y ejecútalo como propietario del proyecto; no contiene credenciales ni comandos de facturación. Después, publica el código mediante el build Linux normal de Vercel, abre **Servicios externos** como administrador y pulsa **Actualizar recursos** tras el intervalo de enfriamiento.

En Firebase debe aparecer una lectura de Monitoring mediante identidad temporal de producción. Si se conservan cifras antiguas, su existencia no demuestra que el nuevo acceso funcione: revisa estado, hora de corte y avisos. El permiso aún no se ha aplicado ni se ha probado una lectura con el subject real de producción. Si aparece otro rechazo, conserva el dato pendiente y consulta el diagnóstico; no actives facturación ni concedas roles generales para ocultarlo.

Vercel utiliza el token API que ya está configurado como variable sensible del servidor. La identidad OIDC de la función no sustituye ese token para la API de Vercel. El token conserva las capacidades de su cuenta y ámbito; ejecutar solo comandos de lectura no lo convierte en un token de solo lectura. No se han creado tokens ni ampliado permisos en esta etapa. Si vence o se revoca, las lecturas quedarán pendientes hasta sustituirlo en las variables privadas.

No se deben copiar `auth.json`, refresh tokens, `VERCEL_OIDC_TOKEN_FILE` ni carpetas de sesiones al despliegue. La CLI recibe el token API para la ejecución concreta y usa una carpeta temporal vacía que se elimina al finalizar. El paquete local contiene un ejecutable para Windows: deja que Vercel compile desde el repositorio en Linux; no publiques como producción la salida de build generada en Windows.

<a id="guia-cuotas-analytics"></a>

### Cuotas de Google Analytics Data API

**Core** corresponde a los informes históricos y **Realtime** a los informes de tiempo real: no comparten su contador. Dentro de cada categoría existen cuotas por día, por hora y por proyecto/hora. El cargo de una solicitud se descuenta de esos tres límites a la vez; no sumes los cargos entre límites ni los confundas con visitas.

**Cargo de esta solicitud** es lo que costó esa consulta. **Disponibles** es el saldo informado por Google después de consultar. El consumo acumulado y su porcentaje se calculan únicamente cuando se verificó el nivel de la propiedad: límite documentado menos saldo disponible. Sin esa confirmación, el saldo sigue siendo útil y el acumulado se mantiene pendiente. Las instantáneas tienen fecha de lectura y pueden quedar desactualizadas hasta la próxima sincronización.

Si aparece el aviso de nivel sin verificar, el propietario del proyecto Google debe habilitar **Google Analytics Admin API** en la biblioteca de APIs del proyecto configurado y volver a actualizar los recursos. Esta API se usa solo para leer el nivel Estándar/360; no requiere contratar Analytics 360 ni cambiar Spark. Si el proceso solicita vincular facturación, detente y conserva los saldos disponibles.

<a id="guia-tiempo-real"></a>

### Actividad en tiempo real

En **Vista general**, revisa **Actividad en tiempo real**. Su ventana móvil de treinta minutos es independiente del selector de fechas. **Actualizar actividad** reutiliza una caché de sesenta segundos; durante ese intervalo el botón permanece deshabilitado. Puedes activar **Actualizar cada minuto mientras esté visible**: se detiene al ocultar la pestaña o salir de Vista general. Está desactivado inicialmente para reducir consultas.

Los usuarios activos son únicos de la ventana, no personas conectadas en ese instante. Las páginas se agrupan por título y los eventos por nombre; dos páginas con el mismo título se agrupan juntas. No sumes usuarios de filas para obtener el total. La dimensión de evento público/colaboradores solo se consulta en los informes históricos. Las consultas pueden tener retraso de procesamiento y no incluyen visitas sin consentimiento.

**Sin lectura confirmada** y **Medición no disponible** significan que falta una consulta válida, no actividad cero. Si se conserva una lectura anterior tras un error, revisa su hora. El apartado no escribe en Firestore; puede consultarse también cuando falla la caché del resto del dashboard. Para historial, configuración y caché general sí deben estar publicadas las reglas privadas de analítica.

La fuente **franquicia documentada · elegibilidad API** indica que Firestore confirmó que la base puede usar la cuota gratuita. Ese umbral sirve para anticipar gastos, no garantiza que el servicio se detenga al superarlo. Si un proveedor solo devuelve una fecha, la tabla indica que no se informó una hora. Los tamaños pueden mostrarse en KiB, MiB o GiB; los formularios de cuotas conservan la unidad original de la API.

1. **Vista general:** únicos, visitas (sesiones), usuarios activos de GA4, vistas, duración media y comparación con un periodo anterior de igual duración. El costo mensual requiere confirmar los tres proveedores.
2. **Contenido:** rutas, secciones, capítulos, dispositivos, navegador, país, fuentes y actividad por día y hora. Los capítulos se agrupan a partir de las 100 rutas más vistas y pueden ser parciales. La segmentación público/colaborador necesita una dimensión configurada y no identifica personas.
3. **Servicios externos:** cuota, disponible, origen, periodo, renovación y última sincronización. Una API conectada no demuestra disponibilidad continua. Vercel consulta consumos y cargos de las filas atribuidas al proyecto; si la API no los ofrece, registra cifras desde Usage. Las cuotas y otras familias de Firebase pueden requerir registro.
4. **Proyecciones:** modifica visitantes diarios y crecimiento mensual para comparar 7, 30, 90, 180 y 365 días. El consumo por visitante exige mediciones del mismo intervalo y zona horaria. La capacidad y cuello de botella consideran solo cuotas modelables. El almacenamiento no se extrapola por visitante y las cuotas mensuales necesitan un calendario adicional para predecir su agotamiento.
5. **Alertas:** umbrales de 50, 75, 90 y 100 % e incrementos inusuales. Se evalúan al consultar, sin correos ni vigilancia continua.

En **Conexiones, planes y registros**, confirma plan, costo en USD, fecha y fuente. Cero solo significa gratuito si está confirmado; deja vacío lo desconocido. Para una cuota usa su identificador y la misma unidad de la API. **Registrar consumo observado** incorpora cifras oficiales con procedencia manual. Indica inicio y renovación en periodos diarios y mensuales; el almacenamiento no se reinicia y una ventana móvil libera continuamente el uso antiguo.

El consumo de la **base de proyección** es opcional: copia el total del intervalo exacto mostrado debajo del formulario, en su unidad y zona horaria. Déjalo vacío si no puedes verificarlo. El registro avanzado conserva fechas antiguas y tarifas de referencia para planes de pago. No pegues claves, correos ni datos de visitantes. Si alguien cambia la configuración, recarga antes de guardar.

La recopilación nueva requiere consentimiento en páginas públicas. Rechazarla desde **Medición de visitas** reduce la cobertura de las estadísticas. La agrupación público/colaborador usa un contexto reciente de acceso, sin identidad; no equivale al total de personas que usaron la plataforma.

Las conexiones y reglas deben configurarse antes de obtener datos reales. Variables, formatos, tarifas y límites: `docs/analitica-recursos.md` en el repositorio. Ninguna acción contrata un plan ni modifica una suscripción.

<a id="guia-revision-cambios"></a>

## Revisar cambios antes de publicar

1. Abre una solicitud de revisión o entra al subtema y pulsa **Revisar cambios**. La comparación sustituye la vista de edición y ocupa todo su ancho, sin ventana flotante. Si hay una copia local pendiente, primero decide si recuperarla o descartarla.
2. En **Cambios resaltados**, compara **Publicado · antes** con **Propuesta · después**. Rojo indica texto eliminado y verde texto añadido. **Ajustar líneas** actúa sobre ambos lados: activado, ambos adaptan las líneas a su columna; desactivado, ambos permiten desplazamiento horizontal. En dos columnas, **Sincronizar desplazamiento** está activado por defecto; desactívalo para mover cada panel por separado conservando los resaltados. Al activarlo de nuevo, se retoma la zona del último panel desplazado. En pantallas estrechas se utiliza una vista unificada, sin este control de sincronización.
3. Abre **Vista de la página** para comprobar cómo se presentan las fórmulas, figuras y bloques en cada versión. Si antes no había publicación, el lado anterior lo indica y toda la propuesta es nueva.
4. Para corregir la propuesta, pulsa **Volver al editor**. Entrar o salir de la comparación no guarda en la plataforma ni publica; el editor conserva su historial de Deshacer.
5. Cuando estés conforme, pulsa **Aprobar y publicar** dentro de la revisión. Se publica el texto de la propuesta revisada, incluidos los cambios aún no guardados que tuviera el editor al abrirla.
6. Si aparece un aviso de otra edición, pulsa **Actualizar comparación**. Cuando corresponda, utiliza **Cargar borrador actual** y vuelve a revisarlo. Esta acción reemplaza el texto abierto por el actual del servidor; el anterior se puede recuperar con **Deshacer**. Un documento eliminado debe comprobarse desde el panel.

Esta función compara cada sección con su publicación actual. No es un historial de versiones anteriores ni una aprobación de todo el capítulo a la vez. Los cambios de archivos de imagen que mantienen la misma dirección no tienen comparación visual histórica.

Si no necesitas comparar, el administrador puede pulsar **Publicar** directamente en el editor. Publica el texto abierto sin entrar a la revisión, conservando la comprobación de permisos y de la versión actual antes de la escritura.

<a id="guia-gestion-capitulos"></a>

## Gestionar los capítulos del curso

Los administradores encuentran **Nuevo capítulo** en el panel de contenido. Al crear uno, escribe su título; el identificador se asigna automáticamente. Junto a cada encabezado puedes renombrar y ordenar los capítulos. Los identificadores, las asignaciones de los colaboradores y las direcciones existentes se conservan.

**Archivar** retira el capítulo de la navegación pública y conserva sus secciones, borradores y publicaciones. Usa **Ver archivados → Restaurar** para recuperarlo. Los editores gestionan las secciones de sus capítulos asignados; eliminar una sección publicada requiere un administrador.

La estructura se guarda en Firestore. No necesitas editar el catálogo inicial ni volver a desplegar la web cada vez que cambias los capítulos. Los menús y las opciones de asignación consultan esa misma lista.

**Configuración inicial:** publica el archivo `firestore.rules` actualizado para habilitar la validación de estructuras de tamaño variable. El despliegue del código web no publica las reglas automáticamente.

Ctrl + Z revierte texto en el editor. Las publicaciones y los cambios guardados en la estructura son operaciones independientes. El historial se conserva mientras la instancia del editor permanezca abierta.

<a id="guia-colaboradores-acceso"></a>

## Gestionar colaboradores y accesos

En la pestaña **Colaboradores** puedes registrar cuentas autorizadas, cambiar su rol y asignarles capítulos. El rol **editor** permite trabajar en los capítulos asignados y solicitar revisión; el rol **admin** permite además aprobar y publicar, gestionar la estructura, las evaluaciones y las cuentas autorizadas.

Comprueba el correo y las asignaciones antes de guardar. Las cuentas editoras no necesitan acceso al repositorio ni permisos de administración de Firebase para redactar. Los cambios de permisos se verifican con la sesión vigente; no basta con modificar la interfaz o conocer la dirección de una pantalla.

<a id="guia-examenes"></a>

## Publicar exámenes como páginas web

El editor está en `/workspace-mc361/management/exams`, en la pestaña **Exámenes** del panel administrativo. Si tienes una sesión de administrador activa, también aparece **Editor de exámenes** en `/examenes`. La gestión y publicación están reservadas a administradores.

1. Pulsa **Nueva evaluación** y completa el periodo (`2026-1`, `2026-2`, etc.), tipo y título.
2. Escribe el contenido o usa **Importar Markdown** para cargar un archivo `.md`, `.mdx` o `.markdown`. La importación reemplaza únicamente el contenido, pide confirmación y se puede deshacer con Ctrl + Z. No publica el archivo automáticamente.
3. Usa **Insertar** para añadir problemas con soluciones, fórmulas, imágenes o tablas. Son los mismos componentes de los capítulos. Las imágenes necesitan una URL o una ruta de `public/`, por ejemplo `/imagenes/figura.png`.
4. Revisa **Vista previa** y pulsa **Publicar evaluación**. Aparecerá en el archivo público bajo su periodo y tipo. Para modificarla, selecciónala en la lista de evaluaciones publicadas.

**Descargar copia** guarda el contenido como Markdown en un archivo independiente, incluso antes de publicarlo. El respaldo automático solo permanece en el mismo navegador; descargarlo permite conservarlo aunque borres sus datos. El límite es de 200 000 caracteres por evaluación.

<a id="guia-examenes-permisos"></a>

### Si Firestore rechaza el acceso a los exámenes

El código `permission-denied` indica un rechazo de permisos. Tener `firestore.rules` en el proyecto no publica sus reglas en Firebase. Un administrador del proyecto Firebase debe revisar la colección `exams` en **Firestore Database → Reglas**.

Para publicar las reglas del proyecto desde la terminal, usa una cuenta con permisos en Firebase:

```powershell
npx firebase-tools login
npx firebase-tools deploy --only firestore:rules --project resistencia-materiales
```

Este despliegue reemplaza las reglas publicadas por el archivo local: revisa sus diferencias si también se editaron desde la consola. No habilites escrituras públicas. El archivo del proyecto permite consultar los exámenes y reserva su publicación y eliminación a administradores registrados. Vuelve al editor y pulsa **Reintentar carga** tras aplicar las reglas.

<a id="guia-mantenimiento"></a>

## Mantenimiento y presentación del proyecto

La página pública es `/acerca-de`. Sus textos y el equipo se configuran en `lib/project-info.ts`. Los créditos distinguen la **Autoría del material académico**, el **Desarrollo de la plataforma** y la **Adaptación de contenidos a la web**. Las presentaciones originales son del **Ing. Eden Angel Molina Capcha**; el equipo adapta ese material al formato web. Esta presentación no concede acceso al editor: los permisos se administran en el panel privado. El proyecto no se presenta como código abierto ni se enlaza su repositorio desde la página pública. Añade un objeto a `projectMembers` por persona:

```ts
{
  name: 'Nombre completo',
  role: 'Desarrollo frontend',
  area: 'development',
  description: 'Contribuciones de esta persona.',
}
```

`area` acepta `development` (desarrollo), `content` (adaptación a la web) o `academic` (autoría del material académico). `description` y `url` son opcionales. Para vincular contribuciones a capítulos, usa `chapterIds: ['01']`: el título se obtiene del catálogo actual y refleja sus cambios de nombre. Una persona puede aparecer en más de un área si tiene varias contribuciones. Añade solo nombres y enlaces que deban mostrarse públicamente; no se exponen las cuentas ni los correos del panel de colaboradores.

<a id="guia-recursos-compactos"></a>

### Leer Recursos y actualizar Tiempo real

En **Recursos**, cada proveedor ocupa su propia altura. Abre **Más métricas y detalles** para consultar las cuotas secundarias, los despliegues y las aclaraciones de las fuentes. El engranaje de cada proveedor conserva sus contratos, cuotas, tarifas e importaciones. Analytics muestra primero los tokens diarios de Core y Realtime; las cuotas por hora, proyecto, errores, concurrencia y consultas con umbral están en los detalles.

El valor utilizado, el límite y el saldo disponible son conceptos diferentes. **Consumo desconocido** nunca significa cero. Un saldo de Analytics puede conocerse aunque su límite y su consumo acumulado no estén verificados. CPU activa usa **CPU-h** y memoria provisionada **GB-h**; no son GB de almacenamiento. Las lecturas recientes de Vercel conservan su intervalo y no se comparan con límites mensuales del equipo.

En **Tráfico → Tiempo real**, el botón indica los segundos pendientes hasta poder consultar de nuevo. La carga aparece solo durante la petición; al terminar, la espera se cuenta con un reloj. Tras una consulta exitosa, la actualización automática se programa como mínimo a los 65 segundos, dejando cinco segundos después de la caché para poder actualizar manualmente. En pestañas ocultas no se consulta. Una petición fallida conserva la última lectura y permite reintentar tras una espera breve; la actualización automática mantiene su intervalo para evitar insistir continuamente. La hora **Última lectura exitosa** corresponde a este informe y no al panorámico. El diagnóstico manual de Configuración usa el mismo control y no se inicia automáticamente.

<a id="guia-diagnostico-publicado"></a>

### Comprobar las integraciones dentro de producción

Esta herramienta requiere publicar primero esta corrección y tener una sesión administradora válida en el mismo navegador. Abre `/api/analytics-diagnostics` en el dominio publicado. Es una lectura sin cambios de reglas, documentos, IAM, planes ni facturación. No solicita ni devuelve claves, cookies o tokens. Tiene deduplicación de peticiones y caché en memoria de un minuto por instancia.

La respuesta comprueba el entorno y las coincidencias de issuer, audience, equipo, proyecto y subject de producción, intercambia la identidad por acceso directo WIF y consulta los contadores de cuota, operaciones y almacenamiento de Monitoring. Separadamente comprueba el sistema operativo, arquitectura, archivo ejecutable, versión real del binario y la consulta de métricas recientes de Vercel. Revisa los resultados internos: una identidad válida no implica que Monitoring haya aceptado sus consultas, ni un binario existente implica que sus consultas tengan permiso.

Para diagnosticar un fallo, comparte únicamente el JSON de esta herramienta, nunca tokens ni archivos de sesión. Consulta los logs de Vercel inmediatamente después, buscando `analytics.provider_error`, `analytics.cli_error`, `analytics.oidc_rejected` o `analytics.production_diagnostics`. El script local `node scripts/diagnose-analytics-deployment.mjs --live` inspecciona el despliegue activo, los eventos recientes y el IAM existente con las credenciales locales, sin modificarlos. No reemplaza la prueba dentro de la función. Si los logs no contienen eventos, eso no demuestra éxito. Hobby rechazó la consulta de 24 horas por retención; usa los últimos 30 minutos.

### Diferencia entre administrar contenidos y mantener la plataforma

Las funciones del panel actúan sobre contenidos, estructura y accesos. Modificar el diseño, añadir una herramienta o cambiar la configuración técnica requiere trabajar en el código del proyecto. El rol de administrador de la web no concede por sí mismo permisos en GitHub o Firebase. Los cambios de reglas deben publicarse desde una cuenta autorizada en Firebase; guardar este documento o desplegar la web no los publica automáticamente.

La autoría del material académico original corresponde al **Ing. Eden Angel Molina Capcha**. La adaptación de los contenidos a la web y el desarrollo de la plataforma son contribuciones diferentes.
