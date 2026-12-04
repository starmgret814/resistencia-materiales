import { beamIcons } from './beam-icons'

export const beamTemplate = String.raw`
<div class="contenedor">
<div class="encabezado-bloque">
  <h2 class="bloque">Datos del problema</h2>
  <div class="acciones">
    <button type="button" id="btnReset">${beamIcons.reset} Restablecer</button>
    <button type="button" id="btnPrint">${beamIcons.print} Imprimir / PDF</button>
  </div>
</div>

<div class="tarjeta">
  <h3>¿Quieres partir de un problema del capítulo?</h3>
  <select id="preset" aria-label="Problema del cap?tulo">
    <option value="">— No, ingresar mis propios datos —</option>
    <optgroup label="Viga con cargas (sección inclinada)">
      <option value="p1">Problema 8.1 · Viga de madera con la sección inclinada</option>
      <option value="p2">Problema 8.2 · Correa de techo (carga admisible)</option>
      <option value="ej">Ejemplo · Viga con voladizo y cuatro cargas</option>
    </optgroup>
    <optgroup label="Momento conocido">
      <option value="p3">Problema 8.3 · Canal UPN 160</option>
      <option value="p4">Problema 8.4 · Ángulo L 150 × 150 × 14</option>
      <option value="p7">Problema 8.7 · Columna rectangular (momento admisible)</option>
      <option value="p8">Problema 8.8 · Viga W250 × 45 con desalineación</option>
      <option value="p9">Problema 8.9 · Ángulo 4 × 4 × ½ in</option>
      <option value="p10">Problema 8.10 · Sección Z de aluminio</option>
      <option value="p11">Problema 8.11 · Ángulo de alas desiguales</option>
    </optgroup>
  </select>
  <p class="nota">Se cargan los datos del enunciado; después puedes cambiar cualquier valor.</p>
</div>

<div class="tarjeta">
  <h3><span class="paso">1</span> Tipo de problema</h3>
  <p class="sub">¿Cómo conoces el momento flector que actúa en la sección?</p>
  <input type="hidden" id="modoCarga" value="directo">
  <div class="seg" id="segModo">
    <button type="button" data-m="directo"><b>Momento conocido</b><span class="d">Te dan $M$ y el ángulo $\theta$ de su vector respecto al eje $z$.</span></button>
    <button type="button" data-m="viga"><b>Viga con cargas</b><span class="d">Te dan la viga, sus apoyos y las cargas; el momento se calcula.</span></button>
  </div>
</div>

<div class="tarjeta">
  <h3><span class="paso">2</span> Sección transversal</h3>
  <p class="sub">Forma, dimensiones y posición de la sección.</p>
  <div class="fila">
    <div><label for="unidades">Sistema de unidades</label>
      <select id="unidades"><option value="SI">Internacional (mm, kN·m, MPa)</option><option value="US">Inglés (in, kip·in, ksi)</option></select></div>
    <div><label for="tipo">Tipo de sección</label>
      <select id="tipo">
        <optgroup label="Secciones simples">
          <option value="rect">Rectangular</option>
          <option value="circ">Circular</option>
          <option value="tubo">Tubo circular (hueco)</option>
          <option value="rhueca">Rectangular hueca</option>
          <option value="T">Sección T</option>
          <option value="Z">Sección Z</option>
          <option value="custom">Compuesta por rectángulos</option>
        </optgroup>
        <optgroup label="Perfiles de las tablas (subtema 8.7)">
          <option value="W">Perfil W</option>
          <option value="HE">Perfil HE</option>
          <option value="IPN">Perfil IPN</option>
          <option value="UPN">Canal UPN</option>
          <option value="L4">Ángulo de alas iguales</option>
          <option value="L5">Ángulo de alas desiguales</option>
          <option value="Lin">Ángulo de lados iguales (pulgadas)</option>
        </optgroup>
      </select></div>
  </div>
  <div id="camposSeccion"></div>
  <div id="cajaAlfa">
    <label for="alfa">Inclinación de la sección $\alpha$ (°)</label>
    <input type="number" id="alfa" value="0" step="any">
    <div class="explica">
      <svg width="104" height="86" viewBox="0 0 104 86" aria-hidden="true">
        <defs><marker id="ea" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,1 L10,5 L0,9 z" fill="#c0152a"/></marker></defs>
        <line x1="6" y1="76" x2="100" y2="40" stroke="#1f2328" stroke-width="2"/><line x1="6" y1="76" x2="60" y2="76" stroke="#1f2328" stroke-width="1"/>
        <path d="M 40 76 A 34 34 0 0 0 37.8 64.2" fill="none" stroke="#1f2328"/><text x="44" y="73" font-size="12" font-style="italic">α</text>
        <g transform="translate(58 56.1) rotate(-21)"><rect x="-13" y="-36" width="26" height="36" fill="#e8c48f" stroke="#7a5a2e" stroke-width="1.4"/></g>
        <circle cx="51.6" cy="39.3" r="2" fill="#1f2328"/><line x1="51.6" y1="39.3" x2="51.6" y2="66" stroke="#c0152a" stroke-width="2.2" marker-end="url(#ea)"/>
      </svg>
      <p>$\alpha$ es el giro de la <b>sección transversal</b> alrededor del eje $x$ de la viga: el ángulo entre el eje $y$ de la sección y la vertical. La viga no se inclina. Con $\alpha = 0$ el eje $y$ es vertical y el eje $z$ horizontal. Ejemplo: una correa apoyada sobre un techo inclinado (problemas 8.1 y 8.2). Sirve en los dos tipos de problema.</p>
    </div>
  </div>
</div>

<div class="tarjeta">
  <h3><span class="paso">3</span> <span id="tituloCarga">Momento flector</span></h3>
  <p class="sub" id="subCarga">Valor del momento y dirección de su vector.</p>
  <div id="camposCarga"></div>
</div>

<div class="tarjeta">
  <h3><span class="paso">4</span> Material y fuerza axial <span class="subtitulo">(opcional)</span></h3>
  <p class="sub">Para calcular la carga admisible o combinar la flexión con una fuerza axial.</p>
  <div class="fila3">
    <div><label for="sadmT">Admisible a tracción <span class="uS"></span></label><input type="number" id="sadmT" step="any" placeholder="—"></div>
    <div><label for="sadmC">Admisible a compresión <span class="uS"></span></label><input type="number" id="sadmC" step="any" placeholder="igual a tracción"></div>
    <div><label for="axial">Fuerza axial $N$ <span class="uF"></span></label><input type="number" id="axial" value="0" step="any"></div>
  </div>
  <p class="nota">Admisible: esfuerzo normal admisible del material. $N$ positiva es tracción y actúa en el centroide. Si dejas vacío el admisible a compresión, se usa el mismo de tracción.</p>
</div>

<h2 class="bloque" id="resultados">Resultados</h2>
<div id="avisos" role="status"></div>

<div class="figura oculto" id="figViga">
  <h4>Viga: diagrama de cuerpo libre, fuerza cortante y momento flector <span>vista lateral</span></h4>
  <svg id="viga" viewBox="0 0 760 526" width="100%" role="img" aria-label="Diagrama de cuerpo libre, de fuerza cortante y de momento flector de la viga"></svg>
</div>

<div class="dos">
  <div class="figura seccion-analizada">
    <h4>Sección analizada <span>corte transversal</span></h4>
    <svg id="dibujo" viewBox="0 0 560 470" width="100%" role="img" aria-label="Sección con eje neutro y esfuerzos"></svg>
    <div class="leyenda">
      <span style="--c:rgba(192,21,42,.55)">Tracción</span>
      <span style="--c:rgba(47,98,176,.55)">Compresión</span>
      <span style="--c:#1a8a4a">Eje neutro n</span>
    </div>
  </div>
  <div class="diagramas-secundarios">
    <div class="figura oculto" id="figMomento">
      <h4>Vector momento</h4>
      <svg id="momento" viewBox="0 0 188 188" width="100%" role="img" aria-label="Vector momento y sus componentes sobre los ejes z e y"></svg>
    </div>
    <div class="figura">
      <h4>Círculo de Mohr <span>inercias</span></h4>
      <svg id="mohr" viewBox="0 0 340 230" width="100%" role="img" aria-label="Círculo de Mohr de inercias"></svg>
      <dl id="mohrValores" class="mohr-valores" aria-label="Valores del círculo de Mohr"></dl>
      <p id="mohrEjes" class="nota mohr-ejes"></p>
      <p class="nota" style="padding:0 8px 6px">$A=({I}_z,\,{I}_{yz})$ representa al eje $z$ y $B=({I}_y,\,-{I}_{yz})$ al eje $y$. Los extremos del diámetro horizontal son los momentos principales $I_1$ e $I_2$; el arco verde es $2\theta_p$ (los ejes giran $\theta_p$ en el mismo sentido, de $z$ hacia $y$).</p>
    </div>
  </div>
  <div class="tarjeta" id="tarjetaTheta">
    <h3>Gira y observa</h3>
    <div class="deslizador">
      <label for="alfaR">Inclinación de la sección $\alpha$</label>
      <input type="range" id="alfaR" min="-180" max="180" step="0.5" value="0">
      <span class="angulo-manual"><input type="number" id="alfaV" aria-label="Inclinación de la sección en grados" step="any" value="0"><span aria-hidden="true">°</span></span>
      <button id="animarA" type="button">${beamIcons.play} Animar</button>
    </div>
    <div class="deslizador">
      <label for="thetaR" id="thetaLbl">Dirección del momento $\theta$</label>
      <input type="range" id="thetaR" min="-180" max="180" step="0.5" value="0">
      <span class="angulo-manual"><input type="number" id="thetaV" aria-label="Dirección del momento en grados" step="any" value="0"><span aria-hidden="true">°</span></span>
      <button id="animar" type="button">${beamIcons.play} Animar</button>
    </div>
    <p class="nota">El eje neutro solo es paralelo a $M$ cuando el momento coincide con un eje principal. Si $I_z \gg I_y$, un giro pequeño del momento puede girar mucho el eje neutro.</p>
  </div>
</div>

<div id="resumen"></div>

<details class="plegable" id="detVert">
  <summary>${beamIcons.chevron} Esfuerzo en cada vértice de la sección</summary>
  <div class="solucion" id="vertices"></div>
</details>

<details class="plegable" id="detSol">
  <summary>${beamIcons.chevron} Solución paso a paso</summary>
  <div class="solucion" id="solucion"></div>
</details>
</div>
`
