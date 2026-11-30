# Analítica y recursos

Implementación local del 29 de noviembre de 2026. Ruta privada: `/workspace-mc361/management/analytics`. No se han contratado servicios ni publicado cambios en producción. Las conexiones con cuentas reales requieren configuración y comprobación posterior.

## Activación y validación, segunda etapa

Se revisaron las variables locales, los identificadores públicos del proyecto y las sesiones de CLI. Se reutilizaron los identificadores existentes y se preparó `.env.local`, ignorado por Git. Cloudinary ya respondió correctamente a una consulta autenticada de solo lectura; las cifras privadas quedan únicamente en el agregado local ignorado `.tmp/analytics-validation/live.json`, nunca en esta documentación. Firebase/GA4 y Vercel requieren completar los accesos que indique `pnpm check:analytics`.

Se completó la prueba de reglas con un Java 21 portátil verificado, sin modificar la instalación del sistema. También se comprobó la persistencia REST contra un proyecto de demostración: precondiciones de creación y actualización, bloqueo entre dos instancias y reutilización de caché. Las escrituras ahora usan `documents:commit` con la precondición dentro del cuerpo, evitando diferencias de interpretación de timestamps en parámetros URL; `FAILED_PRECONDITION` se trata como conflicto, nunca como guardado exitoso.

La revisión automatizada de Chromium usa el componente real y la instantánea auténtica de API, mantiene desconocidas las métricas todavía no conectadas y no envía escrituras a producción. Recorre cinco módulos a 1280, 768 y 390 px, teclado, controles y ausencia de desbordamiento. Las capturas permitieron corregir la anchura de fechas en móvil y mostrar bytes en unidades legibles. Cuando Cloudinary solo informa una fecha, se conserva sin inventar hora o zona horaria. La recopilación se bloquea también en localhost aunque el build sea de producción.

El fallo de separación de guías quedó corregido: se retiraron de la guía pública las instrucciones exclusivas de aprobación y se conservan en la guía privada. Se añaden pruebas de caché al cambiar credenciales y validación estricta de números: una respuesta inválida no se convierte en cero.

### Accesos necesarios

| Variable o permiso | Para qué se usa | Dónde obtenerlo |
| --- | --- | --- |
| `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | `GET /usage`: plan, créditos y recursos; solo servidor | Console → Settings → API Keys del entorno que ya utiliza la plataforma. El nombre del entorno se reutiliza, no crear otro. |
| `ANALYTICS_VERCEL_TOKEN` | Consultar proyectos, despliegue, plan y cargos FOCUS | Account Settings → Tokens. Nombre descriptivo, alcance del equipo propietario y caducidad corta durante la validación. El código solo llama GET; el nombre del token no limita sus permisos. |
| `ANALYTICS_VERCEL_PROJECT_ID`, `ANALYTICS_VERCEL_TEAM_ID` | Atribuir datos al proyecto y equipo correctos | Se intentan descubrir automáticamente por la vinculación exacta con el repositorio. Si hay varias coincidencias, seleccionar el ID en Project Settings → General y Team Settings. |
| `ANALYTICS_GOOGLE_CLIENT_EMAIL`, `ANALYTICS_GOOGLE_PRIVATE_KEY` | OAuth de cuenta de servicio, sin acceso de escritura | Google Cloud → IAM y administración → Cuentas de servicio. Reutilizar una adecuada si existe; si se crea una, otorgar solo permisos de lectura y generar una clave JSON para copiar `client_email` y `private_key` al entorno privado. No adjuntar la clave al chat ni al repositorio. |
| `roles/monitoring.viewer` | Leer contadores y almacenamiento de Firestore | IAM del proyecto; asignar a la misma cuenta de servicio. |
| `datastore.databases.getMetadata`, `datastore.databases.get`, `resourcemanager.projects.get` | Leer elegibilidad `freeTier`, región y estado de facturación, sin documentos | Rol personalizado de lectura de metadatos del proyecto. No se requieren Firebase Admin ni permisos de lectura/escritura de entidades. |
| Viewer en la propiedad GA4 | Consultar tráfico agregado | Google Analytics → Administrar → Gestión de accesos a la propiedad; añadir el email de la misma cuenta de servicio. |
| `ANALYTICS_GA4_PROPERTY_ID` | Identificar la propiedad numérica de GA4 | Administrar → Detalles de la propiedad. Se intenta descubrir por el código de medición existente si Analytics Admin API está habilitada. |

Habilitar Google Analytics Data API, Cloud Monitoring API y Cloud Billing API para las consultas correspondientes. Analytics Admin API solo es necesaria para descubrir automáticamente el Property ID. Habilitar una API no implica contratar un plan; si la consola exige asociar facturación o presenta una contratación, detener ese paso y revisarlo. No se cambia facturación desde el código.

Las claves se guardan solo en `.env.local` durante las pruebas. La clave privada puede escribirse entre comillas con `\n`; no anteponer `PUBLIC_`. `PUBLIC_ANALYTICS_MEASUREMENT_ID` reutiliza el identificador público existente y no es el Property ID numérico. La dimensión de evento `workspace_audience` sigue requiriendo registro en la propiedad.

### Comandos de comprobación

- `pnpm check:analytics`: informa únicamente qué variables faltan, sin imprimir valores.
- `pnpm check:analytics -- --live --discover`: consultas de lectura a APIs reales, descubrimiento acotado de IDs y agregado privado local. Solo completa IDs vacíos si la coincidencia es única; conserva credenciales y selecciones existentes.
- `pnpm test:analytics-integration`: requiere Java y ejecuta el emulador `demo-mc361-permissions`; no se conecta a la base real.
- `pnpm test:analytics-browser`: requiere una instantánea local del comando anterior y navegador Chromium instalado; no necesita la sesión personal del navegador.

No se han publicado reglas, cambiado variables de producción, desplegado la web ni contratado servicios. La validación con una sesión administrativa real en la ruta integrada sigue separada de las pruebas del componente y requiere que estén disponibles los permisos de almacenamiento privado; no se omite esa comprobación.

## Arquitectura y permisos

El proyecto es Astro 4 con islas React y adaptación a Vercel, no una aplicación Next.js. No existe `node_modules/next/dist/docs/` en esta instalación. La sección reutiliza `WorkspaceHeader`, Inter, los controles y la paleta granate del workspace.

El middleware valida el token firmado de Firebase y consulta el rol vigente para la página y `/api/analytics`. Ambas rutas vuelven a exigir administrador; responden sin caché pública y con `noindex`. Un editor no puede consultar ni modificar datos aunque conozca la dirección. El POST exige origen coincidente y una revisión SHA-256 de la configuración para evitar sobrescrituras concurrentes. Los cuerpos se limitan a 40 KB y los campos se validan expresamente.

`lib/analytics/types.ts` define el contrato de proveedores. `model.ts` contiene los cálculos; `validation.ts`, los registros; `server/traffic.ts`, GA4; `server/providers.ts`, los adaptadores; `server/google.ts`, OAuth; `server/store.ts`, la persistencia. El navegador recibe agregados, configuración económica y estados; nunca claves de servicio, tokens de proveedores, correos ni identificadores de visitantes.

## Activación

1. Publicar las reglas de Firestore incluidas en el cambio antes de utilizar la sección en producción. La colección privada `platformAnalytics` solo admite administradores vigentes. No flexibilizar otras colecciones ni hacer públicos los agregados.
2. Añadir las variables necesarias de [`.env.analytics.example`](../.env.analytics.example) al entorno privado del servidor. En desarrollo usar `.env.local`, excluido de Git. No copiar credenciales a documentos ni variables `PUBLIC_`.
3. Habilitar Google Analytics Data API y Cloud Monitoring API. Crear una cuenta de servicio con **Monitoring Viewer** en el proyecto y **Viewer** en la propiedad GA4. No necesita privilegios IAM para escribir Firestore: la caché usa el token del administrador y las reglas existentes. La clave privada admite saltos reales o `\n`.
4. `ANALYTICS_GA4_PROPERTY_ID` es el identificador numérico de la propiedad. El código `G-…` del flujo web es distinto. El identificador en la configuración Firebase no demuestra que ya se recopilen visitas.
5. Para comenzar una recopilación nueva, establecer `PUBLIC_ANALYTICS_MEASUREMENT_ID`. Solo se carga en producción y después de pulsar **Permitir**. Desactivar la medición mejorada y las vistas automáticas por cambios de historial en ese flujo: esta integración envía vistas de navegación de Astro explícitas, sin parámetros de consulta. Evitar otra etiqueta que duplique eventos. Si ya existe otra instrumentación, comprobar su política de privacidad y deduplicación antes de habilitar esta recopilación.
6. Crear una dimensión personalizada **de evento** con el parámetro `workspace_audience`; establecer `ANALYTICS_GA4_AUDIENCE_DIMENSION=customEvent:workspace_audience`. No es una dimensión de usuario. Su disponibilidad puede demorarse y no reconstruye periodos anteriores.
7. Configurar Cloudinary con nombre del entorno, clave y secreto para Admin API; Vercel con token de alcance mínimo, proyecto y, si corresponde, equipo. El token de Vercel solo se usa en peticiones GET. No se exponen secretos en formularios del dashboard.
8. Confirmar planes, cuotas, costos y fecha en **Conexiones, planes y registros**. No se presupone un plan gratuito. Compilar para publicación con Node 22, como exige package.json; el Node 24 de este equipo hace que el adaptador antiguo emita una advertencia y seleccione Node 18 para el artefacto local. Ese artefacto no se ha publicado.

## Procedencia y cobertura

| Fuente | Datos obtenidos | Límites y alternativa |
| --- | --- | --- |
| GA4 Data API | Únicos del periodo, sesiones, usuarios activos, vistas, duración, evolución, rutas, dispositivos, navegador, país, canales, días, horas y contexto de acceso | Cobertura parcial por consentimiento y bloqueadores. Se avisan muestreo, umbrales y agrupación de Google. No es tiempo real. Rutas: top 100; capítulos: suma parcial de ellas. Los únicos del periodo se consultan directamente. |
| Cloud Monitoring y metadatos | Firestore predeterminado: operaciones, datos e índices almacenados, región, `freeTier` y estado de facturación cuando los permisos lo permiten | Las otras familias de Firebase, transferencia, autenticación y backups requieren adaptadores específicos. La franquicia gratuita documentada solo se asigna si la API confirma elegibilidad. No equivale a capacidad técnica ni impide cargos con facturación habilitada. |
| Cloudinary `/usage` | Plan, consumo y límites que incluya la respuesta para créditos, almacenamiento, transferencia y transformaciones | Un campo ausente es desconocido. Los créditos y recursos no son porcentajes independientes sumables. Las ventanas móviles no tienen reinicio mensual; los complementos pueden tener otros ciclos. |
| Vercel REST API y FOCUS Billing | Plan, último despliegue y cantidades/cargos de 30 días cerrados en UTC, por SKU y unidad | Requiere equipo y rol permitido. Solo se agregan filas cuyo `Tags.ProjectId` coincide con el proyecto; se excluyen cargos sin proyecto y otras monedas. La atribución estimada se señala. No representa cuotas contratadas ni un costo mensual total. Ante falta de acceso o atribución, registrar **Usage** o `vercel usage`. |

**Real** es una lectura de API. **Declarado** es una observación manual con fuente y fecha. **Estimado** es un cálculo a partir de observaciones. **Proyectado** es un escenario futuro. Una conexión correcta indica acceso a la API, no disponibilidad continua; esta requiere un monitor de uptime o una política de Monitoring.

## Caché e historial

- No se escriben eventos de visitantes en Firebase, no se añaden listeners al dashboard ni hay sondeo periódico del navegador. Actualizar la vista respeta la caché.
- Tráfico: 15 minutos. Tres ranuras para rangos de 7, 30 y 90 días y una personalizada. Cambiar a otro rango en la ranura personalizada durante su pausa muestra un aviso; nunca se presenta el rango anterior como si fuera el nuevo.
- Recursos: una hora, sincronizados al consultar tras el vencimiento. Una precondición `updateTime` evita trabajos simultáneos entre instancias; el bloqueo vence a los dos minutos. Los fallos aplican una pausa de 15 minutos y conservan las lecturas anteriores con aviso.
- GA4 usa dos lotes de cinco informes y un informe de audiencia opcional. Las lecturas de proveedores son acotadas. FOCUS se procesa como JSONL con máximo 2 MB, 20 000 filas y 30 grupos. Su intervalo cerrado se etiqueta como informe, sin presentarlo como una cuota móvil. El adaptador Vercel permite hasta 60 segundos para una sincronización fría; no se alarga deliberadamente ninguna petición pública.
- La base cerrada de operaciones de Firestore se reutiliza durante el día; los contadores actuales usan bloques cerrados con margen de cinco minutos para el retraso del proveedor. Los intervalos devueltos se verifican antes de sumarlos. Se mantiene la comprobación de permisos vigentes en cada solicitud administrativa.
- Historial automático: una observación diaria, máximo 60 días con actividad del dashboard. No se inventan puntos cuando nadie lo abre. Registros manuales: hasta 180 observaciones entre los tres proveedores, con sus fechas originales. No se reconstruye un historial anterior a la instalación.
- Los agregados se limitan a 800 KB y cada historial a 500 KB; si crece demasiado, se retiran las observaciones más antiguas antes de alcanzar el límite. No se crea un documento por evento, página o visitante ni se contrata otra base de datos.

## Periodos y sostenibilidad

El selector filtra el tráfico; las cuotas conservan su propio periodo. GA4 comunica su zona horaria. Firestore renueva las cuotas diarias a medianoche de `America/Los_Angeles`, incluidos cambios de horario. Los registros mensuales guardan comienzo y renovación explícitos. El almacenamiento es una existencia sin reinicio.

La base proporcional usa 30 días cerrados, terminados dos fechas antes de la consulta para evitar días incompletos entre zonas horarias. Se suman únicos **de cada día** para formar visitantes-día; una persona en varios días cuenta una vez en cada día. Se exigen al menos siete fechas observadas, consumo positivo y coincidencia exacta de rango y zona horaria. Consentimiento parcial y procesos de administración limitan la interpretación: no se atribuyen causalmente operaciones a una persona.

`consumo por visitante-día = consumo del intervalo / visitantes-día del mismo intervalo`.

Capacidad diaria: `límite / consumo por visitante-día`, dividida además entre 30 para ventanas móviles. La menor capacidad entre recursos modelables es el cuello de botella **parcial**, no una garantía de capacidad global. El mes de 30 días es una normalización.

El simulador acepta visitantes diarios y crecimiento compuesto cada 30 días, entre −95 % y 500 %. Proyecta consumo total a 7, 30, 90, 180 y 365 días y evalúa por separado las ventanas de cuota. Las cuotas diarias no acumulan un año; las móviles descartan consumos antiguos. Los días previos a la simulación se aproximan con la media medida, una hipótesis explícita.

No se extrapola almacenamiento por visitante: requiere creación y eliminación netas de archivos. Las cuotas mensuales se muestran y alertan en su periodo vigente; su consumo se proyecta si hay base comparable, pero no se calcula agotamiento ni capacidad anual sin calendario de renovaciones. La alternativa es ampliar el adaptador con dicho calendario; no sustituir una cuota mensual por una móvil ficticia.

El costo actual solo se totaliza con importes confirmados en USD para los tres proveedores, incluso si son cero. Para pago se registran nombre, costo base, unidades mensuales incluidas y precio por unidad. El cálculo a 30 días exige tarifa y proyección para todos los recursos del contrato. Es un subtotal estimado, sin impuestos, descuentos ni partidas omitidas; no modifica suscripciones.

## Registros avanzados

Los formularios permiten confirmar planes, cuotas y consumo observado ahora. El editor avanzado conserva fechas antiguas y tarifas. Estructura mínima: `{"contracts":[],"imports":[]}`. Partir del contenido vigente del panel, conservando los otros proveedores.

Contrato: `provider` (`firebase`, `cloudinary`, `vercel`), `plan`, `confirmedAt` (ISO), `monthlyCost` (número o `null`), `currency` (`USD`), `costNote` y `limits`. Cada límite contiene `resource`, `limit` y `period` (`day`, `month`, `rolling30`, `stock`). Identificadores nativos: `read`, `write`, `delete` en Firebase y `credits`, `bandwidth`, `transformations`, `storage` en Cloudinary. Las cuotas usan la misma unidad que el recurso; bytes y GB son distintos.

Registro: `id` del proveedor, `plan` opcional, `observedAt`, `sourceNote` y `resources`. Cada recurso contiene `id`, `label`, `unit`, `used`, `limit` (número o `null`), `period`, `start` y `end` (ISO). `stock` usa fechas nulas; `rolling30`, inicio y fin nulo; `day` y `month`, fechas que contienen la observación. Puede incluir `observedAt` y `sourceNote` propios para conservar su procedencia al actualizar otro recurso.

La base opcional es `baseline: {amount, range: {start, end}, timezone}`: el total **medido** del intervalo exacto indicado en el simulador. El contrato admite `paid: {name, monthlyBase, rates: [{resource, included, perUnit}]}` para tarifas de referencia. Identificar fecha, región y alcance de la cotización en `costNote`.

La API con consumo disponible tiene prioridad sobre registros del mismo recurso. Un valor cero exige observación confirmada; un dato ausente sigue desconocido.

## Privacidad

La etiqueta opcional solo carga tras consentimiento. **Medición de visitas** permite rechazar o revocar; se eliminan cookies `_ga` accesibles y se recarga para retirar listeners. Con almacenamiento bloqueado no se inicia. La preferencia se guarda localmente.

Se envían ruta sin consulta ni fragmento, título público y origen del referente sin su ruta. No se envían búsquedas, nombre, correo, UID, token ni formularios. No se miden páginas del workspace. Se desactivan personalización publicitaria y Google Signals. Google procesa datos de conexión y puede usar un identificador de navegador de hasta siete días; el dashboard recibe agregados. No se promete anonimato absoluto.

`workspace_audience` es una cookie de contexto sin identidad, de una hora, creada al validar una cuenta y eliminada al salir. **Colaborador** incluye administradores. Es una segmentación aproximada del acceso reciente, no una autorización ni una lista de personas; quien no la tenga se agrupa como público. Manipularla no concede acceso. Cada evento conserva su contexto, sin reescribir el historial mediante una propiedad de usuario.

## Alertas y verificación

Se muestra el mayor umbral alcanzado entre 50, 75, 90 y 100 %. Una cuota vencida se identifica como periodo cerrado. Tráfico: último día frente a la media de siete anteriores, con mínimo diez vistas de media y factor 2,5. Consumos no diarios: nivel actual frente a siete observaciones de días distintos de igual recurso, periodo, unidad y origen. No se presentan como prueba de una caída. Las recomendaciones de optimización requieren consumo elevado, sin prometer ahorros.

Se evalúan al abrir el dashboard, sin cron ni correos. Para detección continua se pueden configurar avisos nativos del proveedor o políticas de Monitoring; este cambio no programa tareas ni envía mensajes.

Verificación: `pnpm test:analytics`, `pnpm test:auth`, `pnpm exec tsc --noEmit`, `pnpm build` y reglas con `pnpm test:rules` (pendiente: el equipo no tiene Java disponible para iniciar el emulador). Las fuentes externas se sustituyen en pruebas aisladas; no se escriben cifras ficticias en producción. La comprobación con cuentas reales queda pendiente de conexión. La revisión visual en navegador también queda pendiente: el servicio nativo de control devolvió «native pipe is unavailable». Los cinco módulos sí se renderizaron en pruebas aisladas, sin métricas de ejemplo en la aplicación. La guía pública ya contenía instrucciones de profesor que hacen fallar la prueba de separación de guías; esta mejora no las añade ni elimina.

Referencias oficiales: [GA4 Data API](https://developers.google.com/analytics/devguides/reporting/data/v1/basics), [esquema GA4](https://developers.google.com/analytics/devguides/reporting/data/v1/api-schema), [cuotas de Firestore](https://firebase.google.com/docs/firestore/quotas), [métricas de Monitoring](https://docs.cloud.google.com/monitoring/api/metrics_gcp_d_h), [Cloudinary Admin API](https://cloudinary.com/documentation/admin_api#usage), [periodos de Cloudinary](https://cloudinary.com/documentation/developer_onboarding_faq_usage_limits), [Vercel FOCUS Billing](https://vercel.com/docs/rest-api/billing/list-focus-billing-charges), [Vercel REST API](https://vercel.com/docs/rest-api), [Vercel Usage](https://vercel.com/docs/cli/usage).
