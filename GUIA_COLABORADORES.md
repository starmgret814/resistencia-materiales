# Guía para Colaboradores — Resistencia de Materiales (MC361)

> **Nota importante:** No necesitas instalar ningún programa ni conocer Git, GitHub o programación. Todo el contenido se escribe directamente desde la plataforma en tu navegador web.

¡Bienvenido al equipo de redacción y desarrollo de contenido interactivo del curso **Resistencia de Materiales (MC361)** de la **Universidad Nacional de Ingeniería (UNI)**!

Esta guía rápida contiene todo lo necesario para redactar, estructurar y enviar temas teóricos, fórmulas y problemas resueltos en la plataforma.

## Novedades para colaboradores

### 30 de noviembre de 2026 · Corrección de la medición al volver a una página pública

Con consentimiento, volver desde el workspace a una página pública vuelve a registrar esa visita una sola vez. Las páginas privadas continúan excluidas. No necesitas cambiar tu elección. [Medición y privacidad](#guia-privacidad-analitica).

### 29 de noviembre de 2026 · Validación y ajustes de analítica

Se corrigen filtros de fecha en móvil, unidades legibles y fechas de proveedor sin hora. Las pruebas locales no generan visitas reales; las instrucciones de aprobación se conservan en la guía privada. [Medición y privacidad](#guia-privacidad-analitica).

### 29 de noviembre de 2026 · Nueva analítica de crecimiento y recursos

La administración dispone de una nueva sección de crecimiento y consumo. La medición opcional solicita permiso y permite rechazarlo o cambiar la elección; las estadísticas se presentan agregadas, sin nombres ni correos. [Medición y privacidad](#guia-privacidad-analitica).

¿Ya conoces la guía? Revisa los cambios recientes y abre solo las instrucciones que necesites. [Ir a la guía completa](#guia-completa).

<!-- Añadir las próximas actualizaciones arriba, con fecha y enlaces a las instrucciones. Conservar las entradas anteriores y actualizar también la guía web. -->

### 22 de noviembre de 2026 · Subir imágenes e insertar su enlace

- **Subir imagen e insertar enlace:** nueva opción junto a **Imagen** en la barra del editor de capítulos. Coloca el cursor, selecciona el archivo y su URL quedará insertada en el documento, sin un panel ni una acción de copia. [Ver cómo usarla](#guia-imagen-enlace).

### 22 de noviembre de 2026 · Imágenes sin borde y títulos de tablas

- **Imágenes sin borde:** añade `border="false"` a `Image` para dibujos transparentes que no necesitan marco. Para la imagen lateral de un problema, usa `imageBorder="false"`. [Ver opciones de imágenes](#guia-imagenes).
- **Títulos tal como los escribes:** las cabeceras y el título de cada tabla conservan las mayúsculas y minúsculas originales. Puedes escribir «Tipo de carga», «TIPO DE CARGA» o usar estilos distintos en cada columna.
- **Tipografía académica uniforme:** las celdas, cabeceras, títulos y leyendas de imágenes dentro de tablas usan la misma fuente y tamaño del texto del capítulo. No necesitas agregar una opción para igualarlos.

### 22 de noviembre de 2026 · Tablas con imágenes y fórmulas editables

- **Tabla con imágenes:** disponible en **Insertar componente**. Combina dibujos, texto y LaTeX en celdas nativas; puedes ajustar las dimensiones de las imágenes y el ancho mínimo sin convertir toda la tabla en una captura. [Ver ejemplo y opciones](#guia-tablas-imagenes).

### 18 de noviembre de 2026 · Historial del editor y gestión de subtemas

- **Deshacer y rehacer:** el editor conserva su historial al ampliar la vista previa. Las inserciones e importaciones son pasos deshacibles. Usa Ctrl + Z para deshacer y Ctrl + Y o Ctrl + Shift + Z para rehacer; en Mac, Command + Z y Command + Shift + Z.
- **Ediciones simultáneas:** al añadir, renombrar u ordenar subtemas de tus capítulos asignados, se conserva el trabajo de otras personas y las direcciones existentes. Si la operación falla, se conserva el estado anterior.

### 15 de noviembre de 2026 · Puesta al día del editor y los contenidos

- **Respaldo local del trabajo:** los editores conservan una copia mientras escribes, sin servicios adicionales. Al volver puedes revisar y recuperar el texto pendiente. [Cómo funciona la recuperación](#guia-respaldo).
- **Ejemplos para copiar y probar:** cada bloque de código de la guía web tiene **Copiar** y **Ver resultado**, usando los mismos componentes de los capítulos. [Abrir los ejemplos de la guía web](/guia-colaboradores#guia-ejemplos).
- **Edición en pantallas pequeñas:** alterna entre **Editar** y **Vista previa** para aprovechar el espacio. Los simuladores tienen controles más cómodos de tocar.
- **Ecuaciones y referencias:** usa `Formula` con `number`, `boxed="true"` y `bold="true"`. Puedes enlazar ecuaciones y figuras desde el texto. [Ver formato de ecuaciones](#guia-formulas).
- **Términos con explicación:** usa `Term definition="..."` para mostrar una definición al pasar el cursor, enfocar o tocar el término. [Copiar ejemplos de términos y referencias](#guia-referencias).
- **Problemas con imágenes:** la numeración es automática por capítulo. Usa `imageLayout="auto"`, `"wrap"` o `"stacked"` para acomodar la figura sin estrechar demasiado el enunciado. [Ver opciones de problemas](#guia-problemas).
- **Tablas personalizables:** define alineación, ancho y tamaños de columna. Usa `TableGrid` para colocar varias tablas en una fila. [Ver ejemplos de tablas](#guia-tablas).
- **Herramientas interactivas:** inserta los simuladores de Mohr, esfuerzo normal o deformación axial desde **Insertar componente**. [Ver herramientas disponibles](#guia-herramientas).

Puedes incorporar estas opciones al adaptar tu capítulo; no necesitas reescribir todo el material. La autoría de las presentaciones originales corresponde al **Ing. Eden Angel Molina Capcha**.

---

<a id="guia-privacidad-analitica"></a>

## Medición de visitas y privacidad

Cuando la medición esté habilitada, puedes permitirla o rechazarla y cambiar la elección desde **Medición de visitas** en las páginas públicas. Puedes seguir leyendo y colaborando si la rechazas. Google Analytics solo carga tras el permiso; revocarlo elimina sus cookies accesibles y recarga la página.

Al volver desde el workspace, la medición opcional se reanuda solo en la página pública y conserva tu elección anterior.

Se consultan estadísticas agregadas de rutas, dispositivos, fuentes y ubicación aproximada. No se envían nombre, correo, búsquedas, formularios ni direcciones con parámetros. Google puede procesar datos de conexión y un identificador de navegador de hasta siete días. Se desactiva la personalización publicitaria y no se miden páginas del workspace. Un contexto temporal de acceso agrupa visitas públicas y de colaboradores sin identificar personas; las cifras no se utilizan para evaluar individualmente al equipo.

<a id="guia-completa"></a>

## 1. Bienvenida

### ¿Qué es la plataforma?
Es un espacio digital de estudio diseñado para los estudiantes de Resistencia de Materiales. Su propósito es brindar una experiencia de aprendizaje moderna y accesible que combine explicaciones claras, fórmulas matemáticas nítidas, figuras técnicas y ejercicios prácticos resueltos paso a paso.

### ¿Qué debe hacer el colaborador?
- Redactar y actualizar los temas teóricos de los capítulos asignados.
- Incorporar fórmulas matemáticas y figuras explicativas claras.
- Proponer ejemplos prácticos resueltos y preguntas de autoevaluación.
- Asegurar que la notación, unidades y rigor correspondan al estándar académico de la UNI.

---

## 2. Acceso y editor

1. **Cómo entrar:**
   - Ingresa a la plataforma, pulsa **Continuar con Google** y utiliza la cuenta autorizada en la plataforma.
2. **Cómo abrir un capítulo:**
   - Una vez que inicies sesión, verás la lista de capítulos del curso.
   - Haz clic sobre el capítulo o subtema que deseas editar para ingresar al editor.
3. **Cómo escribir:**
   - En el lado izquierdo tienes el **Editor**, donde escribirás tu texto con formato Markdown.
   - En la parte superior dispones de una barra de herramientas con botones de acceso rápido para títulos, negrita, cursiva, fórmulas matemáticas y bloques didácticos.
4. **Vista previa:**
   - En el lado derecho verás la **Vista Previa en tiempo real**. Todo lo que escribas se reflejará al instante tal como lo verá el estudiante en la página final.
5. **Guardar:**
   - Haz clic en el botón **Guardar Avance** en la barra superior del editor para respaldar tu avance en cualquier momento.
6. **Enviar a revisión:**
   - Cuando hayas concluido el tema y verificado que todo se ve correctamente en la vista previa, pulsa **Solicitar Revisión**. El equipo docente o administrador revisará tu contenido para publicarlo en la web del curso.

---

<a id="guia-subtemas"></a>

### Organizar los subtemas asignados

Puedes añadir, renombrar y ordenar subtemas dentro de tus capítulos asignados. Revisa el título antes de guardar. La eliminación de un subtema ya publicado requiere solicitar ayuda al responsable de la publicación.

Ctrl + Z revierte texto mientras el editor permanece abierto. No deshace cambios ya guardados en la estructura del curso ni publicaciones.

<a id="guia-respaldo"></a>

### Respaldo local y recuperación

El editor de capítulos guarda una copia local después de una pausa al escribir. Cada copia corresponde a tu cuenta y documento. Este respaldo no envía el texto a Firestore ni publica cambios.

Al volver al mismo documento, si hay una copia distinta de la versión cargada, verás un aviso. Puedes consultar su texto y pulsar **Recuperar copia**. Después, usa **Guardar Avance**, solicita revisión cuando esté listo.

La copia está solo en **ese navegador y dispositivo**. Puede perderse al borrar sus datos o salir de una sesión privada. No reemplaza el guardado en la plataforma. Para conservar un archivo independiente, usa **Exportar MD** en el editor. Si el navegador bloquea el almacenamiento o se queda sin espacio, el editor lo indica para que puedas descargar el texto o guardarlo manualmente.

## 3. Markdown básico

El editor utiliza un formato muy simple para estructurar el texto:

| Elemento | Cómo se escribe | Ejemplo / Uso |
| :--- | :--- | :--- |
| **Título principal** | `# Título` | `# Esfuerzo Axial` |
| **Subtítulo** | `## Subtítulo` | `## Fundamento Teórico` |
| **Sección menor** | `### Sección` | `### Hipótesis de cálculo` |
| **Negrita** | `**texto en negrita**` | **texto en negrita** |
| **Cursiva** | `*texto en cursiva*` | *texto en cursiva* |
| **Lista numerada** | `1. Paso uno`<br>`2. Paso dos` | Pasos ordenados de un cálculo |
| **Lista con viñetas** | `- Punto A`<br>`- Punto B` | Características o propiedades |
| **Enlaces** | `[Texto del enlace](https://...)` | Enlace a una referencia |
| **Separador** | `---` | Línea horizontal divisoria |
| **Tablas** | `| Col 1 | Col 2 |`<br>`|---|---|` | Organizar datos, propiedades y comparativas |

La numeración de títulos del curso es automática: en la segunda sección del capítulo 5, `# Título` se muestra como **5.2 Título**, `## Subtítulo` como **5.2.1 Subtítulo** y `### Detalle` como **5.2.1.1 Detalle**. Los siguientes H2 y H3 se numeran por orden y los niveles inferiores se reinician al cambiar de subtítulo. Escribe los títulos sin números; la vista previa y el índice usan la misma jerarquía. Si se reordenan las secciones del capítulo, su numeración se actualiza.

> **Consejos:** 
> - Deja siempre un renglón en blanco entre párrafos y entre bloques para que el texto respire y se visualice ordenado.
> - **Regla de oro para tablas:** En Markdown es **obligatorio dejar una línea en blanco** antes y después de la tabla; de lo contrario el sistema no la detectará como tabla.

---

## 4. Matemáticas con LaTeX

Para escribir fórmulas y símbolos matemáticos se utiliza una notación estándar muy fácil de aprender.

### Fórmulas en línea vs. en bloque
- **En línea** (dentro de una oración): enciérrala entre signos de dólar simples `$ ... $`.
  ```markdown
  El esfuerzo de fluencia del material es $\sigma_y = 250\text{ MPa}$.
  ```
- **En bloque** (centrada en su propia línea): enciérrala entre signos de dólar dobles `$$ ... $$`.
  ```markdown
  $$
  \sigma = \frac{P}{A}
  $$
  ```

### Operaciones y expresiones frecuentes
- **Fracciones:** `\frac{numerador}{denominador}` $\rightarrow \frac{a}{b}$
- **Subíndices y potencias:** `\sigma_{adm}`, `I_{xx}`, `x^2`, `L_0`
- **Raíz cuadrada:** `\sqrt{x}` o raíz enésima `\sqrt[3]{V}`
- **Multiplicación:** `\cdot` $\rightarrow \cdot$
- **Aproximación:** `\approx` $\rightarrow \approx$
- **Grados:** `45^\circ` $\rightarrow 45^\circ$

### Símbolos frecuentes en Resistencia de Materiales
- Esfuerzo normal: `\sigma` ($\sigma$)
- Esfuerzo cortante: `\tau` ($\tau$)
- Deformación unitaria normal: `\varepsilon` ($\varepsilon$)
- Deformación angular (cortante): `\gamma` ($\gamma$)
- Módulo de elasticidad (Young): `$E$`
- Módulo de corte: `$G$`
- Coeficiente de Poisson: `\nu` ($\nu$)
- Alargamiento / desplazamiento: `\delta` ($\delta$)

### Ejemplos aplicados al curso
- **Ley de Hooke:**
  ```markdown
  $$
  \sigma = E \cdot \varepsilon
  $$
  ```
- **Deformación axial en barras:**
  ```markdown
  $$
  \delta = \frac{P \cdot L}{E \cdot A}
  $$
  ```
- **Fórmula de flexión (Navier):**
  ```markdown
  $$
  \sigma = -\frac{M \cdot y}{I}
  $$
  ```
- **Esfuerzo cortante en vigas:**
  ```markdown
  $$
  \tau = \frac{V \cdot Q}{I \cdot t}
  $$
  ```
- **Torsión en ejes circulares:**
  ```markdown
  $$
  \tau = \frac{T \cdot \rho}{J}
  $$
  ```

---

### Calidad visual de las ecuaciones

Usa `$I_z + I_y$` para matemáticas dentro del texto. Para ecuaciones centradas, deja `$$` en líneas independientes antes y después de la expresión. También se admiten los delimitadores LaTeX `\(...\)` y `\[...\]` al pegar contenido.

Escribe funciones como `\sin\theta` y `\cos\theta`, y palabras o unidades con `\text{máx}` o `\mathrm{MPa}`. Así no aparecen como variables en cursiva. Por ejemplo: `$\tau_{\text{máx}} = 25\,\mathrm{MPa}$`. Los subíndices, las fracciones y los límites conservan sus proporciones matemáticas; no necesitas asignarles un tamaño de letra manual.

## 5. Componentes del contenido

<a id="guia-herramientas"></a>

### Herramientas interactivas

Puedes insertar un simulador en cualquier parte del tema, dejando una línea en blanco antes y después. No necesitas escribir código JavaScript ni adjuntar archivos HTML.

```mdx
<Tool id="mohr-esfuerzos" />

<Tool id="mohr-deformaciones" />
```

También puedes usar la sintaxis de directiva `::tool{id="mohr-esfuerzos"}`.

| Identificador | Herramienta |
| --- | --- |
| `mohr-esfuerzos` | Transformación de esfuerzos planos: σx, σy, τxy y ángulo θ. Incluye círculo, estado rotado, valores principales y cortante máximo en el plano. |
| `mohr-deformaciones` | Transformación de deformaciones: εx, εy, γxy ingenieril y ángulo θ. Entradas en µε; el eje vertical del círculo representa γ/2. |
| `esfuerzo-normal` | Calculadora de esfuerzo promedio σ = P/A, con P en kN y A en mm². |
| `deformacion-axial` | Calculadora δ = PL/AE, con L en mm y E en GPa. |

Para cambiar el título que verá el estudiante:

```mdx
<Tool id="mohr-esfuerzos" title="Explora el estado de esfuerzos de este problema" />
```

Los círculos respetan el ancho habitual del tema. El elemento girado y el círculo se muestran juntos cuando hay espacio; los controles y los resultados quedan debajo, agrupados en dos columnas. Se conservan todas las variables de esfuerzo o deformación, los valores principales y las componentes del plano girado. En móvil se apilan.

Cada deslizador está junto a un campo de valor libre: admite negativos, decimales con punto o coma y notación científica. El rango no es un límite físico. Al escribir un valor exterior se amplía automáticamente; al soltar un deslizador cerca de un extremo también se amplía, conservando el valor elegido. Los botones **×2** y **÷2** cambian el rango sin modificar las variables; no se reduce por debajo de los valores actuales. Los ángulos también admiten valores escritos fuera de ±180°. Si falta un dato o no es válido se muestra un aviso y se conserva el último gráfico válido. El botón de restablecer recupera los valores y los rangos iniciales.

El cuadrado rota con θ y sus flechas representan las componentes giradas que ya calcula la herramienta. Las flechas normales distinguen tracción y compresión; las cortantes cambian de sentido con su signo. Sus longitudes comparten la escala visual indicada junto al diagrama. Para deformaciones, las flechas ilustran deformaciones, no fuerzas.

El panel incluye el radio R (igual a τmáx para esfuerzos), el promedio, los dos valores principales y sus direcciones θp₁ y θp₂. θp₁ corresponde al valor principal mayor, θp₂ al menor, y difieren 90° (con orientaciones equivalentes cada 180°). El gráfico identifica A y B con sus componentes, el promedio, los valores principales, el nivel de cortante máximo y el sector 2θp₁. Los resultados del plano girado siguen disponibles debajo de las propiedades principales.

El gráfico amplía el círculo alrededor de su centro C y conserva la misma escala en ambos ejes. El cero horizontal puede quedar fuera de esa vista. El giro físico θ es antihorario; el círculo representa 2θ y usa el eje vertical positivo hacia abajo. En deformaciones, γmáx = 2R; en esfuerzos, τmáx en el plano = R. Cuando el radio es cero, todas las orientaciones son principales. La convención y la ecuación pueden consultarse dentro de cada herramienta.

Puedes insertar varias herramientas en una página: cada una mantiene su propio estado. Los cambios del estudiante son locales a su navegador y no modifican el tema publicado. Las fórmulas de transformación se contrastaron con [Applied Mechanics · Jönköping University](https://mechanics.ju.se/SolidMechanics/MohrsCircle.html); el modelo axial usa las relaciones de [Introductory Solid Mechanics · University of Illinois](https://mechref.engr.illinois.edu/sol/axial.html).

Para desarrollar otra herramienta, agrega su modelo y componente al catálogo de `lib/interactive-tools.ts` o `lib/mohr-circle.ts` y regístralo en `components/interactive-tools.tsx`. El Markdown solo selecciona herramientas registradas mediante su identificador.

Para hacer el libro interactivo y visualmente atractivo, dispones de componentes especiales. Se escriben siempre con la **primera letra en mayúscula**.

### 1. `<Definition>`
Recuadro destacado para conceptos fundamentales, hipótesis o definiciones formales.
```markdown
<Definition title="Esfuerzo Normal">
El esfuerzo normal $\sigma$ representa la intensidad de las fuerzas internas que actúan perpendicularmente a la sección transversal por unidad de área.
</Definition>
```

<a id="guia-formulas"></a>

### 2. `<Formula>`
Bloque central para ecuaciones. Usa `number` para alinear el número a la derecha, `boxed="true"` para destacar un resultado y `bold="true"` para una ecuación en negrita.
```markdown
<Formula number="8.3.1">
$$
N(x) = \int_{A(x)} \sigma\,dA
$$
</Formula>

<Formula number="8.3.2" boxed="true" bold="true">
$$
\sigma = \frac{N}{A}
$$
</Formula>
```

<a id="guia-referencias"></a>

### Referencias y términos explicados

El capítulo 1 incluye estas ayudas escritas directamente en sus archivos MDX: ecuaciones numeradas, figuras enlazables y términos con explicación. Puedes copiarlas o modificarlas desde el editor; no hay una transformación automática especial para ese capítulo.

El editor carga el borrador de Firestore. Para cargar la versión de los archivos del proyecto, usa **Importar del proyecto**. Esta acción reemplaza el texto visible, pide confirmación y puede deshacerse con Ctrl + Z. No guarda ni publica automáticamente: revisa la vista previa y luego guarda el borrador y solicita revisión cuando esté listo. Una sección sin archivo local mostrará un aviso y conservará su contenido actual.

Para citar una ecuación numerada, escribe `[ecuación (8.3.2)](#eq-8.3.2)`. Al pulsar el enlace, se muestra y destaca la ecuación correspondiente. Si prefieres un identificador que no cambie al renumerar, agrega `id="eq-esfuerzo-normal"` a `<Formula>` y enlaza a `#eq-esfuerzo-normal`.

Las figuras también admiten números y enlaces:

```mdx
Como se muestra en la [Figura 8.3.3](#fig-8.3.3), la barra está sometida a tracción.

<Image src="barra.png" alt="Barra sometida a una carga axial"
  number="8.3.3" caption="Carga y sección transversal de la barra" />
```

Con `number="8.3.3"` se genera el destino `#fig-8.3.3` y el pie comienza por “Figura 8.3.3”. No repitas ese número en `caption`. Puedes agregar un `id` propio como `id="fig-barra"` y usar `[figura de la barra](#fig-barra)`.

Para enlazar a otra sección, usa `[resistencia y seguridad](/curso/01-esfuerzos-falla/resistencia-y-seguridad)`. Para citar una ecuación o figura de esa sección, añade su destino al final de la ruta, por ejemplo `#eq-1.2.1`. Copia la ruta real del tema; los números del texto del enlace no generan destinos por sí solos.

Un término con explicación breve se escribe dentro de un párrafo:

```mdx
El <Term definition="Fuerza interna perpendicular a una sección, por unidad de área.">esfuerzo normal</Term> se representa por $\sigma$.
```

El subrayado punteado indica que hay una explicación. Se abre con el cursor, con el foco del teclado o tocando el término; Escape o un toque fuera la cierra. `definition` admite notación matemática entre dólares. Usa una explicación breve y evita poner componentes o enlaces dentro del nombre del término.

El menú **Insertar componente** incluye **Término con explicación**, **Referencia a ecuación** y **Figura numerada**. Reemplaza los números de ejemplo por los de tu tema. Los números de ecuaciones y figuras se asignan manualmente y sus destinos deben ser únicos en cada página.

### 3. `<Example>`
Bloque para presentar un ejercicio resuelto completo.
```markdown
<Example number={1} title="Barra sometida a tracción">
Una varilla de acero de $20\text{ mm}$ de diámetro y $2\text{ m}$ de longitud soporta una carga axial de $40\text{ kN}$. Si $E = 200\text{ GPa}$, calcule el esfuerzo normal y el alargamiento.

<Solution>
1. **Área transversal:**
   $$
   A = \frac{\pi}{4}(0.02)^2 = 3.1416 \times 10^{-4}\text{ m}^2
   $$

2. **Esfuerzo normal:**
   $$
   \sigma = \frac{40 \times 10^3\text{ N}}{3.1416 \times 10^{-4}\text{ m}^2} = 127.32\text{ MPa}
   $$

3. **Alargamiento total:**
   $$
   \delta = \frac{(40 \times 10^3)(2)}{(200 \times 10^9)(3.1416 \times 10^{-4})} = 1.27\text{ mm}
   $$
</Solution>
</Example>
```

<a id="guia-problemas"></a>

### 4. `<Problem>`
Recuadro con borde punteado para proponer problemas de práctica al estudiante.
```markdown
<Problem title="Diseño por cortante">
Un pasador de acero debe resistir una fuerza cortante de $30\text{ kN}$. Si el esfuerzo cortante admisible es $\tau_{adm} = 90\text{ MPa}$, determine el diámetro mínimo requerido.

<Solution>
Aplicando la condición $\tau \le \tau_{adm}$:
$$
A \ge \frac{V}{\tau_{adm}} \implies d \ge \sqrt{\frac{4 \cdot V}{\pi \cdot \tau_{adm}}} = 20.6\text{ mm}
$$
Se adopta un diámetro comercial de $22\text{ mm}$.
</Solution>
</Problem>
```

Los problemas se numeran automáticamente por capítulo, siguiendo el orden de sus secciones. En el capítulo 5, el primer problema será **5.1** aunque aparezca en la sección 2, y el siguiente será **5.2** aunque esté en la sección 4. No escribas `number`: los valores antiguos se ignoran dentro del curso. Se cuentan las versiones publicadas de las secciones anteriores; sus borradores no afectan a la web pública.

Para colocar una imagen junto al enunciado:

```mdx
<Problem title="Área de un enlace para un factor de seguridad de 3.20"
  image="enlace.png"
  imageAlt="Geometría y cargas del enlace"
  imageCaption="Figura del enlace"
  imageWidth="38%"
  imagePosition="right">

Determina el área requerida del enlace usando las cargas de la figura.

<Solution>

Escribe aquí la solución paso a paso.

</Solution>

</Problem>
```

`imagePosition` acepta `right` o `left`. `imageWidth` acepta un porcentaje o un ancho como `240px`.

Si quieres numerar la figura incluida en el problema, agrega `imageNumber="1.4.1"`; su destino será `#fig-1.4.1`.

La distribución es automática: las imágenes que piden un 50% o más del ancho se colocan debajo del enunciado, centradas. Las más pequeñas pueden ir al costado cuando el bloque tiene suficiente espacio; el texto recupera el ancho completo al superar la imagen. En bloques estrechos, incluso en un monitor grande, la imagen pasa debajo. Al costado se reserva espacio suficiente para leer el texto y la imagen no supera el 45% del bloque.

Puedes elegir `imageLayout="stacked"` para colocar siempre el diagrama debajo o `imageLayout="wrap"` para permitirlo al costado cuando haya espacio. Si no escribes `imageLayout`, se usa `auto`. En todos los casos la solución queda debajo del enunciado y la imagen, a ancho completo. No hace falta modificar los problemas existentes para que reciban estos ajustes.

Usa una URL completa o una imagen de la carpeta del tema, igual que en `<Image>`. El menú de componentes incluye **Problema con imagen al costado**.

### 5. `<Solution>`
**Aclaración clave:** Se utiliza **dentro** de `<Example>` o `<Problem>` para mostrar el desarrollo de la solución. Genera un botón interactivo desplegable (*"Mostrar Solución"*) para que el estudiante piense el problema antes de ver la respuesta.
```markdown
<Solution>
1. Dibujar el diagrama de cuerpo libre (DCL).
2. Aplicar las ecuaciones de equilibrio estático $\sum F_y = 0$.
3. Despejar la incógnita y verificar las unidades.
</Solution>
```

### 6. `<Summary>`
Recuadro de cierre al final de la lección para resumir los puntos o fórmulas aprendidas.
```markdown
<Summary title="Resumen de la Lección">
- La fórmula $\sigma = P/A$ presupone una carga centrada y un material homogéneo.
- La deformación unitaria $\varepsilon$ es una cantidad adimensional.
- En el rango elástico lineal rige la Ley de Hooke.
</Summary>
```

### 7. `<Image>`
Inserta una imagen técnica con pie de foto estilizado y ajuste automático.
```markdown
<Image 
  src="https://..." 
  alt="Diagrama de cuerpo libre de la barra" 
  caption="Figura 1.1: Diagrama de cuerpo libre y reacciones en los apoyos."
/>
```

### 8. `<ImageGrid>`
Permite colocar dos o más imágenes lado a lado en columnas para comparar esquemas.
```markdown
<ImageGrid columns={2}>
  <Image 
    src="https://..." 
    alt="Distribución de cargas" 
    caption="Figura 1.2a: Viga con carga distribuida" 
  />
  <Image 
    src="https://..." 
    alt="Diagrama de momentos flectores" 
    caption="Figura 1.2b: Diagrama de momento flector" 
  />
</ImageGrid>
```

### 9. `<Quiz>`
Crea una pregunta interactiva de autoevaluación rápida con respuesta oculta.
```markdown
<Quiz question="¿Por qué la fórmula \sigma = P/A no es exacta en los puntos de aplicación de la carga?">
Por el principio de Saint-Venant: cerca de cargas concentradas se generan concentraciones de esfuerzo locales que distorsionan la distribución uniforme.
</Quiz>
```

### 10. `<Table>` y Tablas Markdown
Muestra tablas ordenadas con tipografía clara y barras de desplazamiento responsivas para móviles. Puedes escribir la tabla directamente o dentro de `<Table title="...">` para darle un encabezado elegante.

```markdown
<Table title="Componentes del estado tridimensional de esfuerzos">

| Cara perpendicular al eje | Esfuerzo normal | Esfuerzos cortantes |
| :--- | :--- | :--- |
| $x$ | $\sigma_x$ | $\tau_{xy}$, $\tau_{xz}$ |
| $y$ | $\sigma_y$ | $\tau_{yx}$, $\tau_{yz}$ |
| $z$ | $\sigma_z$ | $\tau_{zx}$, $\tau_{zy}$ |

</Table>
```

> **Consejos para tablas:**
> - **Línea en blanco obligatoria:** Deja siempre un renglón vacío antes y después de la tabla (incluso dentro de `<Table>` o `<Definition>`).
> - **Fórmulas dentro de celdas:** Puedes incluir fórmulas como `$\sigma_x$` y `$\tau_{xy}$`. Si necesitas valor absoluto o barras verticales en una fórmula, usa `\vert x \vert` en lugar de `|` para no romper la celda.
> - **Botón en la barra del editor:** Puedes usar el botón **Tabla** de la barra superior para insertar la plantilla al instante.

---

<a id="guia-imagenes"></a>

## 6. Imágenes

<a id="guia-imagen-enlace"></a>

### Subir una imagen e insertar solo el enlace

1. Coloca el cursor en el punto del documento donde debe aparecer la dirección.
2. Pulsa **Subir imagen e insertar enlace**, al lado de **Imagen**, y selecciona el archivo.
3. La URL se inserta en la posición del cursor. Si había texto seleccionado, se reemplaza por la URL. No aparece un panel ni hace falta copiar nada.
4. Usa la dirección insertada, por ejemplo, dentro de `![Descripción](ENLACE)` en una celda de tabla o en el atributo `src="..."` de una imagen existente, conservando sus otros atributos. Mantén toda la fila de la tabla en una misma línea.

El botón habitual **Imagen** sigue subiendo e insertando el bloque completo. La inserción del enlace forma parte del historial de Deshacer. Esta opción no guarda ni publica el documento.

### Subir e insertar el bloque completo

1. **Cómo utilizar el botón de imagen del editor:**
   - Coloca el cursor en el editor en la línea donde deseas que aparezca la figura.
   - Haz clic en el botón con ícono de **Imagen** en la barra superior.
2. **Cómo insertar la imagen:**
   - Selecciona el archivo gráfico desde tu computadora (`.png`, `.jpg`, `.svg`).
   - La plataforma subirá automáticamente la imagen a la nube e insertará la etiqueta lista en la posición de tu cursor.
3. **Atributos disponibles:**
   - **`alt`**: Breve descripción técnica de lo que se ve en la imagen (para accesibilidad).
   - **`caption`**: Leyenda que se mostrará debajo de la figura (ejemplo: *Figura 2.1: Diagrama de esfuerzos cortantes*).
   - **`width`**: Controla el ancho máximo de la imagen (ejemplos: `width="400px"`, `width="60%"`).
   - **`height`**: Limita la altura máxima sin deformar la imagen (ejemplo: `height="300px"`).
   - **`size`**: Tamaños predeterminados: `"small"` (384px), `"medium"` (672px), `"large"` (896px), o `"full"` (100% de ancho).
   - **`align`**: Alineación horizontal: `"center"` (por defecto), `"left"` o `"right"`.
   - **`border`**: Usa `border="false"` para quitar el borde de esa imagen; también se admite `border={false}`. Si lo omites o usas `border="true"`, se conserva el borde habitual. La transparencia, el tamaño, el pie y la numeración no cambian. Las imágenes dentro de tablas ya se muestran sin borde.

   Para la figura lateral de un problema, añade `imageBorder="false"` a `<Problem image="esquema.png" ...>`. Esto quita únicamente el borde de la imagen, no el recuadro del problema.

   *Ejemplo con dimensiones y alineación:*
   ```markdown
   <Image 
     src="https://..." 
     alt="Diagrama de esfuerzo" 
     caption="Figura 1.2: Distribución de esfuerzos en el centro de la barra."
     width="450px"
     align="center"
   />
   ```

---

## 7. Plantilla para crear un tema

Puedes copiar este bloque y comenzar a rellenarlo en el editor:

```markdown
# Título del Subtema

Escribe aquí una breve introducción conceptual del tema y su importancia en la ingeniería.

<Definition title="Concepto Principal">
Escribe aquí la definición formal del concepto estudiado.
</Definition>

## Fundamento Teórico

Desarrolla aquí la teoría, hipótesis o deducción matemática.

<Formula label="Ecuación Principal">
$$
\sigma = \frac{P}{A}
$$
</Formula>

Donde:
- $\sigma$ es el esfuerzo normal ($\text{MPa}$).
- $P$ es la fuerza interna normal ($\text{N}$).
- $A$ es el área transversal ($\text{m}^2$).

<Image 
  src="https://..." 
  alt="Esquema del elemento estructural" 
  caption="Figura 1.1: Esquema representativo del elemento bajo carga."
/>

## Ejemplo Resuelto

<Example number={1} title="Nombre del Ejemplo">
Enunciado claro del problema con datos numéricos en el Sistema Internacional.

<Solution>
1. **Planteamiento:**
   Detalle del primer paso o diagrama de cuerpo libre.

2. **Cálculo:**
   $$
   \sigma = \frac{50 \times 10^3}{2.5 \times 10^{-4}} = 200\text{ MPa}
   $$

3. **Conclusión:**
   Interpretación física del resultado obtenido.
</Solution>
</Example>

## Ejercicio de Autoevaluación

<Quiz question="¿Pregunta conceptual rápida para el estudiante?">
Explicación concisa de la respuesta correcta.
</Quiz>

<Summary title="Resumen">
- Conclusión o regla práctica número uno.
- Conclusión o regla práctica número dos.
</Summary>
```

---

## 8. Qué evitar

- 🚫 **No cambiar los nombres de los componentes:** Escríbelos exactamente como se indican (`<Definition>`, `<Formula>`, `<Example>`, etc.).
- 🚫 **No usar rutas locales para imágenes:** Nunca pegues rutas de tu computadora como `C:\Users\mi-carpeta\imagen.png`. Usa siempre el botón de subir imagen de la plataforma.
- 🚫 **No dejar componentes sin cerrar:** Si abres `<Definition>`, debes cerrarlo con `</Definition>`.
- 🚫 **No enviar sin revisar la vista previa:** Siempre asegúrate de que el contenido en el panel derecho se vea exactamente como deseas antes de enviar.

---

## 9. Errores frecuentes

1. **Escribir componentes con minúscula:**
   - ❌ `<definition>` o `<example>`
   - ✅ `<Definition>` o `<Example>` (Siempre con mayúscula inicial).
2. **Olvidar cerrar etiquetas:**
   - ❌ `<Example> ...` sin cerrar.
   - ✅ `<Example> ... </Example>`
3. **No dejar renglones en blanco:**
   - Deja siempre un espacio en blanco entre el texto regular y las etiquetas de componentes `<...>` para evitar fallos de lectura visual.
4. **Fórmulas de bloque sin doble signo:**
   - ❌ `$\sigma = P/A$` en una línea suelta.
   - ✅ `$$\sigma = \frac{P}{A}$$`

---

## 10. Reglas de contenido

- **Escribir de forma clara:** Utiliza un lenguaje didáctico, ordenado y directo, acorde al nivel universitario.
- **Usar unidades correctamente:** Utiliza siempre el Sistema Internacional (SI):
  - Fuerzas en $\text{N}$ o $\text{kN}$.
  - Dimensiones en $\text{m}$ o $\text{mm}$.
  - Esfuerzos en $\text{Pa}$, $\text{MPa}$ o $\text{GPa}$ ($1\text{ MPa} = 1\text{ N/mm}^2$).
  - Momentos en $\text{N}\cdot\text{m}$ o $\text{kN}\cdot\text{m}$.
- **Explicar los pasos de los problemas:** No saltes pasos algebraicos clave; indica el DCL, las ecuaciones de equilibrio y la sustitución de valores.
- **No llenar de enlaces innecesarios:** Mantén el contenido autocontenido para que el estudiante aprenda sin distracciones.
- **Revisar la vista previa antes de enviar:** Comprueba que todas las fórmulas e imágenes carguen sin errores.

---

## ✅ Checklist antes de enviar a revisión

Antes de pulsar el botón de envío, verifica estos 5 puntos:

- [ ] **1. Revisé la vista previa:** El diseño se ve ordenado y sin bloques rotos.
- [ ] **2. Las fórmulas funcionan:** Todas las expresiones matemáticas en KaTeX se leen claramente.
- [ ] **3. Las imágenes se ven:** Todas las figuras cargan correctamente con su pie de foto.
- [ ] **4. No hay errores de escritura:** Ortografía, redacción y unidades correctas.
- [ ] **5. El contenido está listo para revisión:** La explicación y ejemplos están completos.

---

### ¿Terminaste? Guarda el contenido y envíalo a revisión.


<a id="guia-tablas"></a>

### Personalizar la alineación y el ancho de las tablas

El título y las cabeceras respetan las mayúsculas y minúsculas que escribas; no hay conversión automática a mayúsculas.
La tabla hereda la fuente, el tamaño y el interlineado del contenido académico, incluidos su título y las leyendas de las imágenes.

```mdx
<Table title="Propiedades" align="center" width="80%" columnWidths="40%, 30%, 30%">

| Material | Módulo E | Unidad |
| --- | --- | --- |
| Acero | 200 | GPa |
| Aluminio | 70 | GPa |

</Table>
```

- `align="center"` centra el contenido de todas las celdas, incluidos los encabezados. También acepta `left` y `right`.
- `width="80%"` define el ancho total. Puedes usar `100%`, `600px` o `40rem`. En pantallas pequeñas habrá desplazamiento horizontal si hace falta.
- `columnWidths="40%, 30%, 30%"` asigna un ancho a cada columna, en orden. También acepta píxeles: `240px, 160px, 160px`. Para anchos fijos, define un ancho total coherente, por ejemplo `width="560px"`.
- Para alinear una columna de forma independiente usa `:---` (izquierda), `:---:` (centro) o `---:` (derecha) en la fila separadora. Esa alineación tiene prioridad sobre `align`. Usa `---` para heredar `align`.

Las opciones también funcionan con la directiva `::::table{align="center" width="80%" columnWidths="40%, 30%, 30%"}` y su cierre `::::`.


### Centrar la tabla completa y poner varias en una fila

Las tablas se centran por defecto. Para cambiar la ubicación del bloque completo (incluido el título), usa `position="left"`, `position="center"` o `position="right"`. Por ejemplo: `<Table width="70%" position="center" align="center">`. `align` controla el contenido de las celdas; `position` controla la tabla completa.

Para mostrar dos o más tablas una al lado de otra, usa:

```mdx
<TableGrid columns="2">

<Table title="Acero" align="center">

| Propiedad | Valor |
| --- | --- |
| E | 200 GPa |

</Table>

<Table title="Aluminio" align="center">

| Propiedad | Valor |
| --- | --- |
| E | 70 GPa |

</Table>

</TableGrid>
```

`columns` acepta `2`, `3` o `4`. Agrega tantas tablas como necesites: las siguientes pasan a otra fila. Las tablas se alinean por arriba y en pantallas pequeñas se apilan. Dentro de la cuadrícula cada tabla ocupa su columna; puedes seguir usando `columnWidths` y `align` en cada una.

El menú de componentes del editor incluye **Tablas en una fila** para insertar esta plantilla.

<a id="guia-tablas-imagenes"></a>

### Tablas con imágenes y fórmulas editables

Usa **Insertar componente → Tabla con imágenes**. El texto y las fórmulas siguen siendo seleccionables y editables; solo el dibujo es una imagen. Las imágenes se ajustan a la celda, sin el marco ni los márgenes de una figura independiente.

```mdx
<Table title="Tabla de cargas" align="center" columnWidths="34%, 22%, 22%, 22%" minWidth="44rem" imageWidth="260px" imageHeight="140px">

| Tipo de carga | Función de carga $w(x)$ | Fuerza cortante $V$ | Momento flector $M$ |
| --- | --- | --- | --- |
| ![Fuerza concentrada P aplicada a una distancia a](https://res.cloudinary.com/dtjpmhekb/image/upload/v1795396514/azazmev0ea8exhfa8qxy.svg "Fuerza concentrada") | $w = P\langle x-a\rangle^{-1}$ | $V = P\langle x-a\rangle^0$ | $M = P\langle x-a\rangle^1$ |

</Table>
```

- `imageWidth="260px"` define el ancho de las imágenes; `imageHeight="140px"` limita su altura. Se conserva la proporción y no se recortan. También se admiten porcentajes o rem. Sin opciones se usan 240 px de ancho y un máximo de 160 px de alto.
- Para un tamaño individual, escribe dentro de la celda, en una sola línea: `<Image src="esquema.png" alt="Descripción del esquema" width="180px" height="120px" />`. Puedes añadir `caption="..."` para una explicación debajo del dibujo. El tamaño individual tiene prioridad sobre el de la tabla.
- `minWidth="44rem"` evita comprimir demasiado las columnas. En pantallas pequeñas se desplaza la tabla horizontalmente; también se puede enfocar con Tab y desplazar con las flechas.
- Las rutas relativas, como `esquema.png`, corresponden a la sección actual. También puedes usar rutas públicas como `/imagenes/esquema.svg` y direcciones HTTPS. En exámenes, usa una ruta pública o una URL.
- Escribe cada fila en una sola línea y las fórmulas entre `$...$`; usa `\displaystyle` dentro de la fórmula si necesitas una integral o fracción en estilo de ecuación. Para barras verticales matemáticas usa `\vert`.
- Si pulsas Enter después de la imagen y continúas las fórmulas en otra línea que empieza con `|`, Markdown crea otra fila. Mantén la imagen y las demás celdas en la misma línea. El ajuste visual automático del editor puede mostrarlas en varios renglones sin crear un salto real.

Una tabla que ya es una captura debe reconstruirse en filas y columnas, conservando sus textos, ecuaciones y dibujos por separado. Esta función no extrae automáticamente datos de una imagen. Al adaptar una tabla, conserva el convenio de signos de su material original.

# Enlaces a ecuaciones

Las fórmulas con `number` tienen un enlace directo. Por ejemplo, para citar una fórmula con `number="8.3.1"`, escribe `[ecuación (8.3.1)](#eq-8.3.1)` en el mismo tema. También puedes enlazarla desde otro tema usando `/curso/ruta-del-tema#eq-8.3.1`. Usa un número único para cada fórmula dentro de una página.
