import katex from "katex";
import { TABLAS } from "./beam-profiles.js";
import { beamIcons } from "./beam-icons";

// The calculation and SVG rendering use the chapter's y–z sign convention.
// Mount into an isolated tool instance for editing, reading and comparison.
export function mountBeamFlexion(root) {
  const stopAnimations = [];
  const $ = id => root.getElementById(id);

  const rad = g => g * Math.PI / 180, deg = r => r * 180 / Math.PI;

  const val = id => {
    const v = parseFloat(String($(id)?.value ?? "").replace(",", "."));
    return isFinite(v) ? v : 0;
  };

  function f(x, cifras = 4) {
    if (!isFinite(x)) return "—";
    if (x === 0) return "0";
    const a = Math.abs(x);
    if (a >= 1e5 || a < .001) {
      const e = Math.floor(Math.log10(a)), m = x / 10 ** e;
      return `${+m.toFixed(cifras - 1)}\\times 10^{${e}}`;
    }
    return String(+x.toPrecision(cifras));
  }

  const SUP = {
    "-": "⁻",
    0: "⁰",
    1: "¹",
    2: "²",
    3: "³",
    4: "⁴",
    5: "⁵",
    6: "⁶",
    7: "⁷",
    8: "⁸",
    9: "⁹"
  };

  const ft = (x, c) => f(x, c).replace(/\\times 10\^\{(-?\d+)\}/, (m, e) => "×10" + [ ...e ].map(d => SUP[d]).join(""));

  function tex(s, display = false) {
    try {
      return katex.renderToString(s, {
        displayMode: display,
        throwOnError: false,
        strict: false
      });
    } catch (e) {
      return s;
    }
  }

  function conMates(s) {
    return s.replace(/\$([^$]+)\$/g, (m, t) => tex(t.replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&")));
  }

  const UNI = {
    SI: {
      L: "mm",
      M: "kN·m",
      S: "MPa",
      F: "kN",
      I: "mm^4",
      A: "mm^2",
      Mfac: 1e6,
      Ffac: 1e3,
      Lv: "m",
      q: "kN/m",
      P: "kN"
    },
    US: {
      L: "in",
      M: "kip·in",
      S: "ksi",
      F: "kip",
      I: "in^4",
      A: "in^2",
      Mfac: 1,
      Ffac: 1,
      Lv: "ft",
      q: "kip/ft",
      P: "kip"
    }
  };

  function propsPoligono(P) {
    let A = 0, Sz = 0, Sy = 0, Izz = 0, Iyy = 0, Izy = 0;
    for (let i = 0; i < P.length; i++) {
      const [z0, y0] = P[i], [z1, y1] = P[(i + 1) % P.length];
      const c = z0 * y1 - z1 * y0;
      A += c;
      Sz += (z0 + z1) * c;
      Sy += (y0 + y1) * c;
      Izz += (z0 * z0 + z0 * z1 + z1 * z1) * c;
      Iyy += (y0 * y0 + y0 * y1 + y1 * y1) * c;
      Izy += (z0 * y1 + 2 * z0 * y0 + 2 * z1 * y1 + z1 * y0) * c;
    }
    const s = Math.sign(A) || 1;
    return {
      A: s * A / 2,
      Sz: s * Sz / 6,
      Sy: s * Sy / 6,
      Izz: s * Izz / 12,
      Iyy: s * Iyy / 12,
      Izy: s * Izy / 24
    };
  }

  function propsCompuesta(piezas) {
    let A = 0, Sz = 0, Sy = 0, Izz = 0, Iyy = 0, Izy = 0;
    for (const p of piezas) {
      const q = propsPoligono(p.pts), k = p.signo ?? 1;
      A += k * q.A;
      Sz += k * q.Sz;
      Sy += k * q.Sy;
      Izz += k * q.Izz;
      Iyy += k * q.Iyy;
      Izy += k * q.Izy;
    }
    const zc = Sz / A, yc = Sy / A;
    return {
      A: A,
      zc: zc,
      yc: yc,
      Iy: Izz - A * zc * zc,
      Iz: Iyy - A * yc * yc,
      Iyz: Izy - A * zc * yc
    };
  }

  const rect = (b, h, zc = 0, yc = 0) => [ [ zc + b / 2, yc - h / 2 ], [ zc - b / 2, yc - h / 2 ], [ zc - b / 2, yc + h / 2 ], [ zc + b / 2, yc + h / 2 ] ];

  const mover = (P, dz, dy) => P.map(([z, y]) => [ z + dz, y + dy ]);

  const espejoZ = P => P.map(([z, y]) => [ -z, y ]);

  const espejoY = P => P.map(([z, y]) => [ z, -y ]);

  function girarPuntos(P, phi) {
    const c = Math.cos(phi), s = Math.sin(phi);
    return P.map(([z, y]) => [ z * c - y * s, z * s + y * c ]);
  }

  function girarInercias({Iy: Iy, Iz: Iz, Iyz: Iyz}, phi) {
    const c = Math.cos(phi), s = Math.sin(phi);
    return {
      Iy: c * c * Iy + s * s * Iz - 2 * s * c * Iyz,
      Iz: s * s * Iy + c * c * Iz + 2 * s * c * Iyz,
      Iyz: c * s * Iy - c * s * Iz + (c * c - s * s) * Iyz
    };
  }

  function opcionesTabla(clave) {
    return TABLAS[clave].map((r, i) => `<option value="${i}">${r.Designacion}</option>`).join("");
  }

  const CLAVE = {
    W: "tabla-W-SI.csv",
    HE: "tabla-F1-HE.csv",
    IPN: "tabla-F2-IPN.csv",
    UPN: "tabla-F3-UPN.csv",
    L4: "tabla-F4-angulos-iguales.csv",
    L5: "tabla-F5-angulos-desiguales.csv",
    Lin: "tabla-angulos-iguales-in.csv"
  };

  const ORIENT_L = `<label for="orient">Posición del talón (vértice)</label>\n  <select id="orient"><option value="ai">Abajo a la izquierda</option><option value="ad">Abajo a la derecha</option>\n  <option value="ri">Arriba a la izquierda</option><option value="rd">Arriba a la derecha</option></select>`;

  function asociarEtiquetas(contenedor) {
    for (const etiqueta of contenedor.querySelectorAll("label:not([for])")) {
      const campo = etiqueta.nextElementSibling;
      if (campo?.id) etiqueta.htmlFor = campo.id;
    }
  }

  function camposSeccion() {
    const t = $("tipo").value, u = UNI[$("unidades").value].L;
    let h = "";
    if (t === "rect") h = `<div class="fila"><div><label>Ancho $b$ (en $z$) [${u}]</label><input type="number" id="b" value="80"></div>\n                        <div><label>Alto $h$ (en $y$) [${u}]</label><input type="number" id="h" value="140"></div></div>`;
    if (t === "circ") h = `<label>Diámetro $d$ [${u}]</label><input type="number" id="d" value="100">`;
    if (t === "tubo") h = `<div class="fila"><div><label>Diámetro exterior $D$ [${u}]</label><input type="number" id="D" value="150"></div>\n                        <div><label>Espesor de pared $t$ [${u}]</label><input type="number" id="t" value="10"></div></div>`;
    if (t === "rhueca") h = `<div class="fila3"><div><label>Ancho exterior $B$ (en $z$) [${u}]</label><input type="number" id="B" value="100"></div>\n                        <div><label>Alto exterior $H$ (en $y$) [${u}]</label><input type="number" id="H" value="200"></div>\n                        <div><label>Espesor de pared $t$ [${u}]</label><input type="number" id="t" value="8"></div></div>`;
    if (t === "T") h = `<div class="fila"><div><label>Ancho del ala ${"$"}{b}_f$ [${u}]</label><input type="number" id="bf" value="150"></div>\n                      <div><label>Espesor del ala ${"$"}{t}_f$ [${u}]</label><input type="number" id="tf" value="20"></div>\n                      <div><label>Altura total $h$ [${u}]</label><input type="number" id="h" value="180"></div>\n                      <div><label>Espesor del alma ${"$"}{t}_w$ [${u}]</label><input type="number" id="tw" value="20"></div></div>`;
    if (t === "Z") h = `<div class="fila3"><div><label>Altura $h$ [${u}]</label><input type="number" id="h" value="8"></div>\n                      <div><label>Ala $b$ [${u}]</label><input type="number" id="b" value="4"></div>\n                      <div><label>Espesor $t$ [${u}]</label><input type="number" id="t" value="1"></div></div>\n                      <p class="nota">Ala superior hacia la derecha y ala inferior hacia la izquierda; $b$ se mide desde la cara del alma.</p>`;
    if ([ "W", "HE", "IPN", "UPN", "L4", "L5", "Lin" ].includes(t)) {
      h = `<label for="perfil">Perfil</label><select id="perfil">${opcionesTabla(CLAVE[t])}</select>`;
      if (t === "UPN") h += `<label for="alma">Alma del canal</label><select id="alma"><option value="izq">A la izquierda (z &gt; 0)</option><option value="der">A la derecha</option></select>`;
      if (t === "L5") h += `<label for="larga">Ala larga</label><select id="larga"><option value="v">Vertical</option><option value="h">Horizontal</option></select>`;
      if (t.startsWith("L")) h += ORIENT_L;
      h += `<p class="nota">Inercias tomadas de la tabla; el dibujo es esquemático (sin radios de acuerdo). Esta tabla está en ${t === "Lin" ? "pulgadas: se usa el sistema inglés" : "milímetros: se usa el sistema internacional"}.</p>`;
    }
    if (t === "custom") h = `<p class="nota">Cada rectángulo: ancho $b$ (en $z$), alto $h$ (en $y$) y su centro $({z}_c, {y}_c)$ respecto a cualquier origen ($z$ positivo a la izquierda). Marca "hueco" para restar.</p>\n    <div class="datos-tabulares"><table class="rects"><thead><tr><th>$b$</th><th>$h$</th><th>${"$"}{z}_c$</th><th>${"$"}{y}_c$</th><th>hueco</th><th></th></tr></thead><tbody id="filasR"></tbody></table></div>\n    <button type="button" id="masR" style="margin-top:6px">${beamIcons.plus} Agregar rectángulo</button>`;
    $("camposSeccion").innerHTML = conMates(h);
    asociarEtiquetas($("camposSeccion"));
    const US = $("unidades").value === "US";
    const DEF = US ? {
      rect: {
        b: 3,
        h: 6
      },
      circ: {
        d: 4
      },
      tubo: {
        D: 6,
        t: .25
      },
      rhueca: {
        B: 4,
        H: 8,
        t: .25
      },
      T: {
        bf: 6,
        tf: 1,
        h: 8,
        tw: 1
      },
      Z: {
        h: 8,
        b: 4,
        t: 1
      }
    } : {
      rect: {
        b: 80,
        h: 140
      },
      circ: {
        d: 100
      },
      tubo: {
        D: 150,
        t: 10
      },
      rhueca: {
        B: 100,
        H: 200,
        t: 8
      },
      T: {
        bf: 150,
        tf: 20,
        h: 180,
        tw: 20
      },
      Z: {
        h: 200,
        b: 100,
        t: 20
      }
    };
    for (const [id, v] of Object.entries(DEF[t] || {})) $(id).value = v;
    if (t === "custom") {
      ponerRects(US ? [ [ 7, .75, 0, 0 ], [ .75, 4, 3.125, 2.375 ] ] : [ [ 180, 20, 0, 0 ], [ 20, 100, 80, 60 ] ]);
      $("masR").onclick = () => {
        agregarRect(US ? [ 2, .5, 0, 0 ] : [ 50, 20, 0, 0 ]);
        calcular();
      };
    }
    root.querySelectorAll("#camposSeccion input, #camposSeccion select").forEach(e => e.addEventListener("input", calcular));
  }

  function agregarRect(v, hueco = false) {
    const tr = root.ownerDocument.createElement("tr");
    tr.innerHTML = v.map(x => `<td><input type="number" value="${x}" step="any"></td>`).join("") + `<td><input type="checkbox" ${hueco ? "checked" : ""}></td><td><button type="button" aria-label="Quitar rectángulo" title="Quitar rectángulo">${beamIcons.remove}</button></td>`;
    tr.querySelector("button").onclick = () => {
      tr.remove();
      calcular();
    };
    tr.querySelectorAll("input").forEach(e => e.addEventListener("input", calcular));
    $("filasR").appendChild(tr);
  }

  function ponerRects(lista) {
    $("filasR").innerHTML = "";
    lista.forEach(v => agregarRect(v.slice(0, 4), !!v[4]));
  }

  function camposCarga() {
    const U = UNI[$("unidades").value], m = $("modoCarga").value;
    let h = "";
    if (m === "directo") h = `<div class="fila"><div><label>Momento $M$ [${U.M}]</label><input type="number" id="M" value="2.5" step="any"></div>\n                            <div><label>Ángulo del vector $M$ (°, desde la horizontal)</label><input type="number" id="theta" value="0" step="any"></div></div>\n    <p class="nota">El vector momento sigue la regla de la mano derecha y su ángulo se mide desde la horizontal (hacia la izquierda) girando hacia arriba. Con la sección sin inclinar ($\\alpha = 0$) es directamente el ángulo $\\theta$ respecto al eje $z$ de la sección: $\\theta = 0°$ es un ${"$"}{M}_z$ positivo (comprime la parte superior) y $\\theta = 90°$ es un ${"$"}{M}_y$ positivo (tracciona el lado $z > 0$). Si la sección está inclinada, $\\theta = \\text{ángulo} + \\alpha$.</p>`; else h = `<label for="apoyo">Tipo de viga</label><select id="apoyo">\n      <option value="sa">Simplemente apoyada (articulación en A, rodillo en B)</option>\n      <option value="vo">Voladizo (empotrada en el extremo izquierdo)</option></select>\n    <div class="fila3"><div><label>Longitud $L$ [${U.Lv}]</label><input type="number" id="Lv" value="4" step="any"></div>\n      <div class="soloSA"><label>Apoyo A en $x$</label><input type="number" id="xA" value="0" step="any"></div>\n      <div class="soloSA"><label>Apoyo B en $x$</label><input type="number" id="xB" value="4" step="any"></div></div>\n    <p class="nota">Si un apoyo no está en un extremo, la viga tiene voladizo.</p>\n    <label>Cargas</label>\n    <div class="datos-tabulares"><table class="rects cargas"><colgroup><col style="width:31%"><col style="width:17%"><col style="width:13%"><col style="width:15%"><col style="width:15%"><col style="width:9%"></colgroup>\n      <thead><tr><th>Tipo</th><th>Valor</th><th>Sentido</th><th>$x$</th><th>hasta $x$</th><th></th></tr></thead><tbody id="filasC"></tbody></table></div>\n    <button type="button" id="masC" style="margin-top:6px">${beamIcons.plus} Agregar carga</button>\n    <p class="nota">Puntual: valor en ${U.P} y su posición $x$. Distribuida: valor en ${U.q}, desde $x$ hasta "hasta $x$". La columna de sentido indica si la carga va hacia abajo o hacia arriba.</p>\n    <div class="fila"><div><label for="xsel">Sección que se analiza</label><select id="xsel"><option value="auto">Donde |M| es máximo</option><option value="x">En una posición x</option></select></div>\n      <div id="cX" class="oculto"><label>Posición $x$ [${U.Lv}]</label><input type="number" id="xcorte" value="1" step="any"></div></div>\n    <label for="gamma">Dirección de las cargas $\\gamma$ (° desde la vertical)</label><input type="number" id="gamma" value="0" step="any">\n    <p class="nota">Todas las cargas actúan en la misma dirección y pasan por el centroide. $\\gamma = 0$: cargas verticales, como el peso. $\\gamma \\neq 0$: cargas inclinadas (por ejemplo, $\\gamma = 90°$ es una carga horizontal, como el viento); se gira hacia el lado $z$ positivo. La inclinación de la sección $\\alpha$ se define en el paso 2.</p>`;
    $("camposCarga").innerHTML = conMates(h);
    asociarEtiquetas($("camposCarga"));
    $("tituloCarga").textContent = m === "directo" ? "Momento flector" : "Viga, apoyos y cargas";
    $("subCarga").textContent = m === "directo" ? "Valor del momento y dirección de su vector." : "Las posiciones x se miden desde el extremo izquierdo de la viga.";
    $("thetaLbl").innerHTML = conMates(m === "directo" ? "Dirección del momento (desde la horizontal)" : "Dirección de las cargas $\\gamma$");
    $("thetaV").setAttribute("aria-label", m === "directo" ? "Dirección del momento en grados" : "Dirección de las cargas en grados");
    root.querySelectorAll("#camposCarga input, #camposCarga select").forEach(e => e.addEventListener("input", () => {
      if (e.id === "theta" || e.id === "gamma") sincronizarDeslizador();
      calcular();
    }));
    if (m === "viga") {
      ponerCargas([ [ "F", 10, "abajo", 1.5 ], [ "q", 4, "abajo", 2.5, 4 ] ]);
      $("masC").onclick = () => {
        filaCarga([ "F", 5, "abajo", val("Lv") / 2 ]);
        calcular();
      };
      const ajustar = () => {
        root.querySelectorAll(".soloSA").forEach(e => e.classList.toggle("oculto", $("apoyo").value !== "sa"));
        $("cX").classList.toggle("oculto", $("xsel").value !== "x");
      };
      $("apoyo").addEventListener("change", ajustar);
      $("xsel").addEventListener("change", ajustar);
      ajustar();
    }
    sincronizarDeslizador();
  }

  function filaCarga([t, v, sen, a, b]) {
    const tr = root.ownerDocument.createElement("tr");
    tr.innerHTML = `<td><select><option value="F">Puntual F</option><option value="q">Distribuida q</option></select></td>\n    <td><input type="number" step="any" value="${v}"></td>\n    <td><select><option value="abajo">Abajo</option><option value="arriba">Arriba</option></select></td>\n    <td><input type="number" step="any" value="${a}"></td><td><input type="number" step="any" value="${b ?? ""}"></td>\n    <td><button type="button" aria-label="Quitar carga" title="Quitar carga">${beamIcons.remove}</button></td>`;
    const [s1, s2] = tr.querySelectorAll("select"), hasta = tr.querySelectorAll("input")[2];
    s1.value = t;
    s2.value = sen;
    const ajustar = () => {
      hasta.disabled = s1.value === "F";
      if (s1.value === "F") hasta.value = ""; else if (hasta.value === "") hasta.value = (parseFloat(tr.querySelectorAll("input")[1].value) || 0) + 1;
    };
    s1.addEventListener("change", ajustar);
    ajustar();
    tr.querySelector("button").onclick = () => {
      tr.remove();
      calcular();
    };
    tr.querySelectorAll("input, select").forEach(e => e.addEventListener("input", calcular));
    $("filasC").appendChild(tr);
  }

  function ponerCargas(lista) {
    $("filasC").innerHTML = "";
    lista.forEach(filaCarga);
  }

  function leerCargas() {
    let nF = 0, nq = 0;
    return [ ...$("filasC").querySelectorAll("tr") ].map(tr => {
      const s = tr.querySelectorAll("select"), i = [ ...tr.querySelectorAll("input") ].map(e => parseFloat(e.value));
      const t = s[0].value, sg = s[1].value === "abajo" ? 1 : -1, v = Math.abs(i[0] || 0);
      let a = i[1] || 0, b = isFinite(i[2]) ? i[2] : a;
      if (b < a) [a, b] = [ b, a ];
      const W = t === "F" ? sg * v : sg * v * (b - a), xr = t === "F" ? a : (a + b) / 2;
      return {
        t: t,
        v: v,
        sg: sg,
        a: a,
        b: b,
        W: W,
        xr: xr,
        n: t === "F" ? ++nF : ++nq
      };
    }).filter(c => c.v > 0);
  }

  function anguloPoligono(av, bh, t) {
    return [ [ 0, 0 ], [ -bh, 0 ], [ -bh, t ], [ -t, t ], [ -t, av ], [ 0, av ] ];
  }

  function orientar(P, o) {
    if (o === "ad") P = espejoZ(P);
    if (o === "ri") P = espejoY(P);
    if (o === "rd") P = espejoY(espejoZ(P));
    return P;
  }

  function leerFraccion(s) {
    if (s.includes("/")) {
      const [a, b] = s.split("/");
      return +a / +b;
    }
    return +s;
  }

  function construirSeccion() {
    const t = $("tipo").value, U = $("unidades").value;
    let piezas = [], props = null, fuente = "geom", info = {};
    if (t === "rect") {
      const b = val("b"), h = val("h");
      piezas = [ {
        pts: rect(b, h)
      } ];
      info = {
        b: b,
        h: h
      };
    }
    if (t === "circ") {
      const d = val("d"), r = d / 2, P = [];
      for (let i = 0; i < 360; i++) P.push([ r * Math.cos(rad(i)), r * Math.sin(rad(i)) ]);
      piezas = [ {
        pts: P
      } ];
      info = {
        d: d
      };
      props = {
        A: Math.PI * d * d / 4,
        zc: 0,
        yc: 0,
        Iy: Math.PI * d ** 4 / 64,
        Iz: Math.PI * d ** 4 / 64,
        Iyz: 0
      };
      fuente = "circ";
    }
    if (t === "tubo") {
      const D = val("D"), e = Math.min(val("t"), D / 2), d = D - 2 * e, Pe = [], Pi = [];
      for (let i = 0; i < 360; i++) {
        Pe.push([ D / 2 * Math.cos(rad(i)), D / 2 * Math.sin(rad(i)) ]);
        Pi.push([ d / 2 * Math.cos(rad(i)), d / 2 * Math.sin(rad(i)) ]);
      }
      piezas = [ {
        pts: Pe
      }, {
        pts: Pi,
        signo: -1
      } ];
      info = {
        D: D,
        t: e,
        d: d
      };
      const I = Math.PI * (D ** 4 - d ** 4) / 64;
      props = {
        A: Math.PI * (D * D - d * d) / 4,
        zc: 0,
        yc: 0,
        Iy: I,
        Iz: I,
        Iyz: 0
      };
      fuente = "circ";
    }
    if (t === "rhueca") {
      const B = val("B"), H = val("H"), e = Math.min(val("t"), B / 2, H / 2);
      piezas = [ {
        pts: rect(B, H)
      }, {
        pts: rect(B - 2 * e, H - 2 * e),
        signo: -1
      } ];
      info = {
        B: B,
        H: H,
        t: e
      };
    }
    if (t === "T") {
      const bf = val("bf"), tf = val("tf"), h = val("h"), tw = val("tw");
      piezas = [ {
        pts: rect(bf, tf, 0, h - tf / 2)
      }, {
        pts: rect(tw, h - tf, 0, (h - tf) / 2)
      } ];
      info = {
        bf: bf,
        tf: tf,
        h: h,
        tw: tw
      };
    }
    if (t === "Z") {
      const h = val("h"), b = val("b"), e = val("t");
      piezas = [ {
        pts: rect(e, h, 0, 0)
      }, {
        pts: rect(b, e, -(e / 2 + b / 2), h / 2 - e / 2)
      }, {
        pts: rect(b, e, e / 2 + b / 2, -h / 2 + e / 2)
      } ];
      info = {
        h: h,
        b: b,
        t: e
      };
    }
    if (t === "custom") {
      root.querySelectorAll("#filasR tr").forEach(tr => {
        const v = [ ...tr.querySelectorAll("input[type=number]") ].map(i => parseFloat(i.value) || 0);
        const hueco = tr.querySelector("input[type=checkbox]").checked;
        if (v[0] > 0 && v[1] > 0) piezas.push({
          pts: rect(v[0], v[1], v[2], v[3]),
          signo: hueco ? -1 : 1,
          datos: v
        });
      });
    }
    if ([ "W", "HE", "IPN" ].includes(t)) {
      const r = TABLAS[CLAVE[t]][+$("perfil").value];
      let d, bf, tf, tw, A, Iz, Iy;
      if (t === "W") {
        d = +r.d_mm;
        bf = +r.bf_mm;
        tf = +r.tf_mm;
        tw = +r.tw_mm;
        A = +r.A_mm2;
        Iz = +r.Ix_1e6mm4 * 1e6;
        Iy = +r.Iy_1e6mm4 * 1e6;
      } else {
        d = +r.h_mm;
        bf = +r.b_mm;
        tf = +r.tf_mm;
        tw = +r.tw_mm;
        A = +r.A_cm2 * 100;
        Iz = +r.I1_cm4 * 1e4;
        Iy = +r.I2_cm4 * 1e4;
      }
      piezas = [ {
        pts: [ [ bf / 2, d / 2 ], [ -bf / 2, d / 2 ], [ -bf / 2, d / 2 - tf ], [ -tw / 2, d / 2 - tf ], [ -tw / 2, -d / 2 + tf ], [ -bf / 2, -d / 2 + tf ], [ -bf / 2, -d / 2 ], [ bf / 2, -d / 2 ], [ bf / 2, -d / 2 + tf ], [ tw / 2, -d / 2 + tf ], [ tw / 2, d / 2 - tf ], [ bf / 2, d / 2 - tf ] ]
      } ];
      props = {
        A: A,
        zc: 0,
        yc: 0,
        Iy: Iy,
        Iz: Iz,
        Iyz: 0
      };
      fuente = "tabla";
      info = {
        nombre: r.Designacion,
        d: d,
        bf: bf,
        tf: tf,
        tw: tw,
        Iz: Iz,
        Iy: Iy,
        A: A
      };
    }
    if (t === "UPN") {
      const r = TABLAS[CLAVE.UPN][+$("perfil").value];
      const h = +r.h_mm, b = +r.b_mm, tw = +r.tw_mm, tf = +r.tf_mm, c = +r.c_cm * 10;
      let P = [ [ c, h / 2 ], [ c - b, h / 2 ], [ c - b, h / 2 - tf ], [ c - tw, h / 2 - tf ], [ c - tw, -h / 2 + tf ], [ c - b, -h / 2 + tf ], [ c - b, -h / 2 ], [ c, -h / 2 ] ];
      if ($("alma").value === "der") P = espejoZ(P);
      piezas = [ {
        pts: P
      } ];
      props = {
        A: +r.A_cm2 * 100,
        zc: 0,
        yc: 0,
        Iy: +r.I2_cm4 * 1e4,
        Iz: +r.I1_cm4 * 1e4,
        Iyz: 0
      };
      fuente = "tabla";
      info = {
        nombre: r.Designacion,
        h: h,
        b: b,
        tw: tw,
        tf: tf,
        c: c
      };
    }
    if (t === "L4" || t === "L5" || t === "Lin") {
      const r = TABLAS[CLAVE[t]][+$("perfil").value], o = $("orient").value;
      let av, bh, e, Iv, Ih, Imin, A, dz, dy;
      const nums = r.Designacion.replace("L", "").trim().split("×");
      if (t === "L4") {
        av = bh = +nums[0];
        e = +r.t_mm;
        A = +r.A_cm2 * 100;
        Iv = Ih = +r.I_cm4 * 1e4;
        Imin = +r.Imin_cm4 * 1e4;
        dz = dy = +r.c_cm * 10;
      }
      if (t === "Lin") {
        av = bh = +nums[0];
        e = leerFraccion(nums[2]);
        A = +r.A_in2;
        Iv = +r.Ix_in4;
        Ih = +r.Iy_in4;
        Imin = A * (+r.rz_in) ** 2;
        dy = +r.yc_in;
        dz = +r.xc_in;
      }
      if (t === "L5") {
        const a = +nums[0], bb = +nums[1];
        e = +r.t_mm;
        A = +r.A_cm2 * 100;
        Imin = +r.Imin_cm4 * 1e4;
        if ($("larga").value === "v") {
          av = a;
          bh = bb;
          Iv = +r.I1_cm4 * 1e4;
          Ih = +r.I2_cm4 * 1e4;
          dy = +r.d_cm * 10;
          dz = +r.c_cm * 10;
        } else {
          av = bb;
          bh = a;
          Iv = +r.I2_cm4 * 1e4;
          Ih = +r.I1_cm4 * 1e4;
          dy = +r.c_cm * 10;
          dz = +r.d_cm * 10;
        }
      }
      let P = anguloPoligono(av, bh, e);
      P = mover(P, dz, -dy);
      P = orientar(P, o);
      piezas = [ {
        pts: P
      } ];
      const g = propsCompuesta(piezas);
      const Iyz = Math.sign(g.Iyz) * Math.sqrt(Math.max(0, (Iv - Imin) * (Ih - Imin)));
      props = {
        A: A,
        zc: 0,
        yc: 0,
        Iy: Ih,
        Iz: Iv,
        Iyz: Iyz
      };
      fuente = "angulo";
      info = {
        nombre: r.Designacion,
        Iv: Iv,
        Ih: Ih,
        Imin: Imin,
        A: A,
        av: av,
        bh: bh,
        e: e,
        dz: dz,
        dy: dy
      };
    }
    if (!piezas.length) return null;
    if (!props) props = propsCompuesta(piezas);
    piezas = piezas.map(p => ({
      ...p,
      pts: mover(p.pts, -props.zc, -props.yc)
    }));
    const base = {
      ...props
    };
    const phi = 0;
    if (phi) {
      piezas = piezas.map(p => ({
        ...p,
        pts: girarPuntos(p.pts, phi)
      }));
      Object.assign(props, girarInercias(props, phi));
    }
    return {
      tipo: t,
      piezas: piezas,
      props: props,
      base: base,
      fuente: fuente,
      info: info,
      phi: phi
    };
  }

  function leerCarga() {
    const U = UNI[$("unidades").value];
    const alfa = val("alfa");
    if ($("modoCarga").value === "directo") return {
      M: val("M"),
      thetaG: val("theta"),
      theta: val("theta") + alfa,
      alfa: alfa,
      gamma: 0,
      modo: "directo"
    };
    const tipo = $("apoyo").value, L = Math.max(val("Lv"), 1e-9), gamma = val("gamma");
    const xA = tipo === "sa" ? val("xA") : 0, xB = tipo === "sa" ? val("xB") : L;
    const cs = leerCargas(), sumW = cs.reduce((s, c) => s + c.W, 0);
    let RA, RB = 0, MA = 0;
    if (tipo === "sa") {
      const d = xB - xA || 1e-9;
      RB = cs.reduce((s, c) => s + c.W * (c.xr - xA), 0) / d;
      RA = sumW - RB;
    } else {
      RA = sumW;
      MA = cs.reduce((s, c) => s + c.W * c.xr, 0);
    }
    const izq = x => {
      let V = 0, M = tipo === "vo" ? -MA : 0;
      if (tipo === "sa") {
        if (x > xA) {
          V += RA;
          M += RA * (x - xA);
        }
        if (x > xB) {
          V += RB;
          M += RB * (x - xB);
        }
      } else {
        V += RA;
        M += RA * x;
      }
      for (const c of cs) {
        if (c.t === "F") {
          if (x > c.a) {
            V -= c.W;
            M -= c.W * (x - c.a);
          }
        } else if (x > c.a) {
          const e = Math.min(x, c.b), Wp = c.sg * c.v * (e - c.a);
          V -= Wp;
          M -= Wp * (x - (c.a + e) / 2);
        }
      }
      return {
        V: V,
        M: M
      };
    };
    const claves = [ 0, L, xA, xB, ...cs.flatMap(c => [ c.a, c.b ]) ].filter(x => x >= 0 && x <= L);
    let xs = [];
    for (let i = 0; i <= 600; i++) xs.push(L * i / 600);
    claves.forEach(x => xs.push(Math.max(0, x - 1e-9 * L), Math.min(L, x + 1e-9 * L)));
    xs = [ ...new Set(xs) ].sort((p, q) => p - q);
    const tabla = xs.map(x => ({
      x: x,
      ...izq(x)
    }));
    let crit = tabla.reduce((m, p) => Math.abs(p.M) > Math.abs(m.M) ? p : m, tabla[0]);
    if ($("xsel").value === "x") {
      const x = Math.min(L, Math.max(0, val("xcorte")));
      crit = {
        x: x,
        ...izq(x)
      };
    }
    const Mc = crit.M;
    let M = Math.abs(Mc);
    if (U === UNI.US) M *= 12;
    const thetaG = gamma + (Mc < 0 ? 180 : 0), theta = thetaG + alfa;
    return {
      M: M,
      theta: theta,
      thetaG: thetaG,
      modo: "viga",
      tipo: tipo,
      L: L,
      xA: xA,
      xB: xB,
      cs: cs,
      RA: RA,
      RB: RB,
      MA: MA,
      sumW: sumW,
      izq: izq,
      tabla: tabla,
      xc: crit.x,
      Mc: Mc,
      alfa: alfa,
      gamma: gamma
    };
  }

  let R = null;

  function calcular() {
    const S = construirSeccion();
    if (!S || !Number.isFinite(S.props.A) || S.props.A <= 0 || S.props.Iy <= 0 || S.props.Iz <= 0 || !(S.props.Iy * S.props.Iz > S.props.Iyz ** 2)) {
      $("avisos").textContent = "Revisa las dimensiones de la sección. El área y las inercias deben ser positivas.";
      R = null;
      $("figViga").classList.add("oculto");
      $("figMomento").classList.add("oculto");
      for (const id of ["dibujo", "momento", "mohr", "mohrValores", "mohrEjes", "resumen", "vertices", "solucion"]) $(id).replaceChildren();
      return;
    }
    const U = UNI[$("unidades").value], C = leerCarga();
    const {A: A, Iy: Iy, Iz: Iz, Iyz: Iyz} = S.props;
    const th = rad(C.theta);
    const Mi = C.M * U.Mfac, F = val("axial") * U.Ffac;
    const My = Mi * Math.sin(th), Mz = Mi * Math.cos(th);
    const D = Iy * Iz - Iyz * Iyz;
    const a = (My * Iz + Mz * Iyz) / D, b = (Mz * Iy + My * Iyz) / D;
    let beta = deg(Math.atan2(a, b));
    if (beta > 90) beta -= 180;
    if (beta <= -90) beta += 180;
    const sigma = (z, y) => F / A + a * z - b * y;
    let max = {
      s: -Infinity
    }, min = {
      s: Infinity
    };
    S.piezas.forEach(p => {
      if ((p.signo ?? 1) < 0) return;
      p.pts.forEach(([z, y]) => {
        const s = sigma(z, y);
        if (s > max.s + 1e-9) max = {
          s: s,
          z: z,
          y: y
        };
        if (s < min.s - 1e-9) min = {
          s: s,
          z: z,
          y: y
        };
      });
    });
    const Cm = (Iz + Iy) / 2, Rm = Math.hypot((Iz - Iy) / 2, Iyz);
    let tp = .5 * Math.atan2(-Iyz, (Iz - Iy) / 2);
    const smax = Math.max(Math.abs(max.s), Math.abs(min.s));
    const V = [], tol = 1e-7 * Math.max(...S.piezas.flatMap(p => p.pts.map(q => Math.hypot(...q))));
    S.piezas.forEach(p => {
      if ((p.signo ?? 1) < 0) return;
      p.pts.forEach(([z, y]) => {
        if (!V.some(v => Math.hypot(v.z - z, v.y - y) < tol)) V.push({
          z: z,
          y: y,
          sb: a * z - b * y,
          s: sigma(z, y)
        });
      });
    });
    const sT = parseFloat($("sadmT").value), sCr = parseFloat($("sadmC").value), sC = isFinite(sCr) && sCr > 0 ? sCr : sT;
    let adm = null;
    if (isFinite(sT) && sT > 0) {
      const sN = F / A;
      let k = Infinity, ctrl = null;
      for (const v of V) {
        if (v.sb > 1e-12) {
          const kk = (sT - sN) / v.sb;
          if (kk < k) {
            k = kk;
            ctrl = {
              ...v,
              tipo: "t"
            };
          }
        } else if (v.sb < -1e-12) {
          const kk = (sC + sN) / -v.sb;
          if (kk < k) {
            k = kk;
            ctrl = {
              ...v,
              tipo: "c"
            };
          }
        }
      }
      adm = {
        sT: sT,
        sC: sC,
        sN: sN,
        k: k,
        ctrl: ctrl,
        propio: sN > sT || -sN > sC
      };
    }
    R = {
      S: S,
      C: C,
      U: U,
      A: A,
      Iy: Iy,
      Iz: Iz,
      Iyz: Iyz,
      My: My,
      Mz: Mz,
      F: F,
      a: a,
      b: b,
      beta: beta,
      max: max,
      min: min,
      Cm: Cm,
      Rm: Rm,
      tp: tp,
      D: D,
      smax: smax,
      V: V,
      adm: adm
    };
    const w = revisar(S, C);
    $("avisos").innerHTML = w.map(t => `<div class="aviso">${beamIcons.warning}<span>${conMates(t)}</span></div>`).join("") + (S.fuente === "angulo" ? `<div class="aviso info">${conMates("En los ángulos, los ejes paralelos a las alas no son principales: ${I}_{yz}$ se obtiene de ${I}_{mín}$ con el círculo de Mohr (ver la solución).")}</div>` : "");
    dibujarViga();
    dibujar();
    dibujarMomento();
    dibujarMohr();
    resumen();
    tablaVertices();
    solucion();
  }

  const lin = (p1, p2, est) => `<line x1="${p1[0].toFixed(1)}" y1="${p1[1].toFixed(1)}" x2="${p2[0].toFixed(1)}" y2="${p2[1].toFixed(1)}" ${est}/>`;
  const sub = (t, s, x, y, est = "", anchor = "middle") => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor}" font-style="italic" ${est}>${t}<tspan dy="5" font-size="13">${s}</tspan></text>`;
  const txt = (t, x, y, est = "", anchor = "middle") => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor}" ${est}>${t}</text>`;

  function dibujar() {
    const {S: S, C: C, a: a, b: b, F: F, A: A, max: max, min: min, beta: beta, tp: tp, Iyz: Iyz, Iy: Iy, Iz: Iz} = R;
    const W = 560, H = 470, enViga = C.modo === "viga";
    const psi = -rad(C.alfa), cps = Math.cos(psi), sps = Math.sin(psi);
    const todos = S.piezas.flatMap(p => p.pts);
    const ext = Math.max(...todos.map(([z, y]) => Math.hypot(z, y))) || 1;
    const k = (enViga ? 112 : 125) / ext, cx = W / 2, cy = enViga ? 245 : 250;
    const X = ([z, y]) => {
      const zr = z * cps - y * sps, yr = z * sps + y * cps;
      return [ cx - k * zr, cy - k * yr ];
    };
    const pt = p => X(p).map(v => v.toFixed(1)).join(",");
    const dir = (ang, r) => [ r * Math.cos(ang), r * Math.sin(ang) ];
    const arco = (a1, a2, r) => {
      let p = [];
      for (let i = 0; i <= 40; i++) p.push(pt(dir(a1 + (a2 - a1) * i / 40, r)));
      return p.join(" ");
    };
    let s = `<defs>\n    <marker id="fl" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,1 L10,5 L0,9 z" fill="#1f2328"/></marker>\n    <marker id="flq" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,1 L10,5 L0,9 z" fill="#c0152a"/></marker>\n    <marker id="flc" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0,2 L10,5 L0,8 z" fill="#1f2328"/></marker>`;
    const g = [ a, -b ], gn = Math.hypot(...g) || 1, gu = [ g[0] / gn, g[1] / gn ];
    const q0 = [ -(F / A) * g[0] / (gn * gn), -(F / A) * g[1] / (gn * gn) ];
    const P1 = X([ q0[0] + gu[0] * min.s / gn, q0[1] + gu[1] * min.s / gn ]), P2 = X([ q0[0] + gu[0] * max.s / gn, q0[1] + gu[1] * max.s / gn ]);
    const cero = max.s - min.s > 1e-12 ? Math.min(1, Math.max(0, -min.s / (max.s - min.s))) : .5;
    s += `<linearGradient id="gs" gradientUnits="userSpaceOnUse" x1="${P1[0]}" y1="${P1[1]}" x2="${P2[0]}" y2="${P2[1]}">\n      <stop offset="0" stop-color="${min.s < 0 ? "rgba(47,98,176,.45)" : "#fff"}"/><stop offset="${cero}" stop-color="#fff"/><stop offset="1" stop-color="${max.s > 0 ? "rgba(192,21,42,.45)" : "#fff"}"/></linearGradient></defs>\n    <rect width="${W}" height="${H}" fill="#fff"/>`;
    const o = X([ 0, 0 ]);
    if (Math.abs(Iyz) > 1e-6 * Math.max(Iy, Iz)) for (const [ang, et] of [ [ tp, "1" ], [ tp + Math.PI / 2, "2" ] ]) {
      s += lin(X(dir(ang, -ext * 1.3)), X(dir(ang, ext * 1.3)), 'stroke="#8b6d6d" stroke-width="1" stroke-dasharray="14 4 2 4"');
      const e = X(dir(ang, ext * 1.36));
      s += txt(et, e[0], e[1] + 5, 'font-size="14" fill="#8b6d6d"');
    }
    S.piezas.forEach(p => {
      s += `<polygon points="${p.pts.map(pt).join(" ")}" fill="${(p.signo ?? 1) < 0 ? "#fff" : "url(#gs)"}" stroke="#1f2328" stroke-width="2" stroke-linejoin="round"/>`;
    });
    s += lin(X([ -ext * 1.2, 0 ]), X([ ext * 1.45, 0 ]), 'stroke="#1f2328" stroke-width="1.3" marker-end="url(#fl)"');
    s += lin(X([ 0, -ext * 1.2 ]), X([ 0, ext * 1.45 ]), 'stroke="#1f2328" stroke-width="1.3" marker-end="url(#fl)"');
    {
      const ez = X([ ext * 1.56, 0 ]), ey = X([ 0, ext * 1.56 ]);
      s += txt("z", ez[0], ez[1] + 6, 'font-size="19" font-style="italic"') + txt("y", ey[0], ey[1] + 6, 'font-size="19" font-style="italic"');
    }
    const nb = rad(beta), Ln = ext * 2.4;
    const p0 = q0;
    s += lin(X([ p0[0] - Math.cos(nb) * Ln, p0[1] - Math.sin(nb) * Ln ]), X([ p0[0] + Math.cos(nb) * Ln, p0[1] + Math.sin(nb) * Ln ]), 'stroke="#1a8a4a" stroke-width="2.4" stroke-dasharray="10 6"');
    const cota = (pA, pB, n, d, et) => {
      const A1 = [ pA[0] + n[0] * d, pA[1] + n[1] * d ], B1 = [ pB[0] + n[0] * d, pB[1] + n[1] * d ], e = .06 * ext;
      const m = X([ (A1[0] + B1[0]) / 2 + n[0] * ext * .13, (A1[1] + B1[1]) / 2 + n[1] * ext * .13 ]);
      return lin(X([ pA[0] + n[0] * e * .4, pA[1] + n[1] * e * .4 ]), X([ A1[0] + n[0] * e, A1[1] + n[1] * e ]), 'stroke="#444" stroke-width=".9"') + lin(X([ pB[0] + n[0] * e * .4, pB[1] + n[1] * e * .4 ]), X([ B1[0] + n[0] * e, B1[1] + n[1] * e ]), 'stroke="#444" stroke-width=".9"') + lin(X(A1), X(B1), 'stroke="#444" stroke-width=".9" marker-start="url(#flc)" marker-end="url(#flc)"') + txt(et, m[0], m[1] + 5, 'font-size="15" fill="#333"');
    };
    const Lu = UNI[$("unidades").value].L;
    if (S.tipo === "rect") {
      const {b: bb, h: hh} = S.info;
      s += cota([ bb / 2, hh / 2 ], [ -bb / 2, hh / 2 ], [ 0, 1 ], ext * .16, `b = ${ft(bb)}`);
      s += cota([ -bb / 2, -hh / 2 ], [ -bb / 2, hh / 2 ], [ -1, 0 ], ext * .16, `h = ${ft(hh)}`);
    }
    if (S.tipo === "circ") s += cota([ S.info.d / 2, 0 ], [ -S.info.d / 2, 0 ], [ 0, -1 ], ext * 1.18, `d = ${ft(S.info.d)}`);
    if (S.tipo === "tubo") s += cota([ S.info.D / 2, 0 ], [ -S.info.D / 2, 0 ], [ 0, -1 ], ext * 1.18, `D = ${ft(S.info.D)}, t = ${ft(S.info.t)}`);
    if (S.tipo === "rhueca") {
      const {B: bb, H: hh} = S.info;
      s += cota([ bb / 2, hh / 2 ], [ -bb / 2, hh / 2 ], [ 0, 1 ], ext * .16, `B = ${ft(bb)}`) + cota([ -bb / 2, -hh / 2 ], [ -bb / 2, hh / 2 ], [ -1, 0 ], ext * .16, `H = ${ft(hh)}`);
    }
    if (S.info.nombre) s += txt(S.info.nombre, 16, 26, 'font-size="16" fill="#4b1719" font-weight="bold"', "start");
    if ([ "rect", "circ", "tubo", "rhueca" ].includes(S.tipo)) s += txt(`cotas en ${Lu}`, 16, H - 14, 'font-size="12" fill="#8b6d6d"', "start");
    {
      const ez = X([ ext * 1.56, 0 ]), ey = X([ 0, ext * 1.56 ]), cand = [ 1, -1 ].map(sg => X([ p0[0] + sg * Math.cos(nb) * ext * 1.45, p0[1] + sg * Math.sin(nb) * ext * 1.45 ]));
      const lejos = q => Math.min(Math.hypot(q[0] - ez[0], q[1] - ez[1]), Math.hypot(q[0] - ey[0], q[1] - ey[1]));
      const e = lejos(cand[0]) >= lejos(cand[1]) ? cand[0] : cand[1];
      s += txt("n", e[0] + 10, e[1] - 6, 'font-size="18" font-style="italic" fill="#1a8a4a"');
    }
    if (Math.abs(beta) > 1 && !F) {
      const rb = ext * 1.1;
      s += `<polyline points="${arco(0, nb, rb)}" fill="none" stroke="#1a8a4a" stroke-width="1.4"/>`;
      const e = X(dir(nb / 2, rb + ext * .14));
      s += txt("β", e[0], e[1] + 6, 'font-size="18" font-style="italic" fill="#1a8a4a"');
    }
    if (enViga) {
      const etq = C.cs.length && C.cs.every(c => c.t === "q") ? "q" : C.cs.every(c => c.t === "F") ? "F" : "cargas", ld = k * ext * .62;
      const sq = rad(-90 + C.gamma + C.alfa), pq = X(dir(sq, ext * .62)), pe = X(dir(sq, ext * .74));
      s += lin(o, pq, 'stroke="#c0152a" stroke-width="3" marker-end="url(#flq)"') + txt(etq, pe[0] + 12, pe[1] + 4, 'font-size="19" font-style="italic" fill="#c0152a"', "start");
      const ymin = Math.min(...todos.map(([z, y]) => y)), Lp = ext * 1.35;
      const E1 = X([ Lp, ymin ]), E2 = X([ -Lp, ymin ]);
      s += lin(E1, E2, 'stroke="#1f2328" stroke-width="2.2"');
      if (Math.abs(C.alfa) > .5) {
        const Pv = E1[1] > E2[1] ? E1 : E2, Ot = Pv === E1 ? E2 : E1, sx = Math.sign(Ot[0] - Pv[0]) || 1;
        s += lin(Pv, [ Pv[0] + sx * 110, Pv[1] ], 'stroke="#1f2328" stroke-width="1"');
        const a0 = 0, a1 = Math.atan2(-(Ot[1] - Pv[1]), sx * (Ot[0] - Pv[0])), r = 78, pts = [];
        for (let i = 0; i <= 30; i++) {
          const t = a0 + (a1 - a0) * i / 30;
          pts.push(`${(Pv[0] + sx * r * Math.cos(t)).toFixed(1)},${(Pv[1] - r * Math.sin(t)).toFixed(1)}`);
        }
        s += `<polyline points="${pts.join(" ")}" fill="none" stroke="#1f2328" stroke-width="1.2"/>`;
        const am = a1 / 2;
        s += txt("α", Pv[0] + sx * (r + 16) * Math.cos(am), Pv[1] - (r + 16) * Math.sin(am) + 6, 'font-size="18" font-style="italic"');
      }
    }
    if (!enViga && Math.abs(C.alfa) > .5) {
      const Lr = k * ext * 1.5;
      s += lin([ o[0] - Lr, o[1] ], [ o[0] + Lr, o[1] ], 'stroke="#9a9a9a" stroke-width="1" stroke-dasharray="3 4"') + lin([ o[0], o[1] - Lr ], [ o[0], o[1] + Lr ], 'stroke="#9a9a9a" stroke-width="1" stroke-dasharray="3 4"');
      s += txt("vertical", o[0] + 4, o[1] - Lr + 12, 'font-size="12" fill="#888"', "start");
      const ra = ext * 1.34;
      s += `<polyline points="${arco(Math.PI / 2, Math.PI / 2 + rad(C.alfa), ra)}" fill="none" stroke="#1f2328" stroke-width="1.2"/>`;
      const e = X(dir(Math.PI / 2 + rad(C.alfa) / 2, ra + ext * .13));
      s += txt("α", e[0], e[1] + 6, 'font-size="18" font-style="italic"');
    }
    s += `<circle cx="${o[0]}" cy="${o[1]}" r="4" fill="#1f2328"/>` + txt("C", o[0] - 12, o[1] + 18, 'font-size="16" font-style="italic"');
    const marca = (p, col, t) => {
      const q = X([ p.z, p.y ]), dx = q[0] - o[0], dy = q[1] - o[1], d = Math.hypot(dx, dy) || 1;
      return `<circle cx="${q[0]}" cy="${q[1]}" r="6.5" fill="${col}" stroke="#fff" stroke-width="2"/>` + txt(t, q[0] + 17 * dx / d, q[1] + 17 * dy / d + 6, `font-size="16" fill="${col}" font-weight="bold"`);
    };
    if (max.s > 1e-12) s += marca(max, "#c0152a", "A");
    if (min.s < -1e-12) s += marca(min, "#2f62b0", "B");
    $("dibujo").innerHTML = s;
  }

  function dibujarMomento() {
    const { C, My, Mz } = R;
    $("figMomento").classList.toggle("oculto", !C.M);
    if (!C.M) {
      $("momento").replaceChildren();
      return;
    }
    const psi = -rad(C.alfa);
    let s = `<defs>
      <marker id="flMomento" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,1 L10,5 L0,9 z" fill="#1f2328"/></marker>
      <marker id="flM" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,1 L10,5 L0,9 z" fill="#8B0000"/></marker>
      <marker id="flm" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,1 L10,5 L0,9 z" fill="#b65a5a"/></marker>
    </defs><rect width="188" height="188" fill="#fff"/>`;
    const size = 188, ic = [ size / 2, size / 2 - 3 ], r0 = 62;
    const Y = (ang, r) => {
      const a2 = ang + psi;
      return [ ic[0] - r * Math.cos(a2), ic[1] - r * Math.sin(a2) ];
    };
    const th = rad(C.theta), Mm = Math.hypot(My, Mz) || 1;
    s += lin(Y(Math.PI, r0 * .75), Y(0, r0 * 1.12), 'stroke="#1f2328" stroke-width="1" marker-end="url(#flMomento)"') + lin(Y(-Math.PI / 2, r0 * .75), Y(Math.PI / 2, r0 * 1.12), 'stroke="#1f2328" stroke-width="1" marker-end="url(#flMomento)"');
    {
      const ez = Y(0, r0 * 1.3), ey = Y(Math.PI / 2, r0 * 1.3);
      s += txt("z", ez[0], ez[1] + 5, 'font-size="16" font-style="italic"') + txt("y", ey[0], ey[1] + 5, 'font-size="16" font-style="italic"');
    }
    const dbl = (ang, L, col, w, mk) => lin(ic, Y(ang, L), `stroke="${col}" stroke-width="${w}" marker-end="url(#${mk})"`) + lin(ic, Y(ang, L * .78), `stroke="${col}" stroke-width="${w}" marker-end="url(#${mk})"`);
    const Lz = r0 * Mz / Mm, Ly = r0 * My / Mm, pm = Y(th, r0);
    const Yp = (z, y) => [ ic[0] - (z * Math.cos(psi) - y * Math.sin(psi)), ic[1] - (z * Math.sin(psi) + y * Math.cos(psi)) ];
    const rc = Yp(Lz / 2, Ly / 2);
    const etiq = (ang, L, t) => {
      const m = Y(ang, L * .55), d = Y(ang, L);
      let p = [ -(d[1] - ic[1]), d[0] - ic[0] ];
      const pn = Math.hypot(...p) || 1;
      p = [ p[0] / pn, p[1] / pn ];
      if (p[0] * (rc[0] - m[0]) + p[1] * (rc[1] - m[1]) > 0) p = [ -p[0], -p[1] ];
      return sub("M", t, m[0] + 15 * p[0], m[1] + 15 * p[1] + 5, 'font-size="15" fill="#b65a5a"');
    };
    const az = Lz >= 0 ? 0 : Math.PI, ay = Ly >= 0 ? Math.PI / 2 : -Math.PI / 2;
    const dosComp = Math.abs(Lz) > 4 && Math.abs(Ly) > 4;
    if (dosComp) s += dbl(az, Math.abs(Lz), "#b65a5a", 1.6, "flm") + etiq(az, Math.abs(Lz), "z") + dbl(ay, Math.abs(Ly), "#b65a5a", 1.6, "flm") + etiq(ay, Math.abs(Ly), "y") + lin(Y(az, Math.abs(Lz)), pm, 'stroke="#b65a5a" stroke-width=".8" stroke-dasharray="3 3"') + lin(Y(ay, Math.abs(Ly)), pm, 'stroke="#b65a5a" stroke-width=".8" stroke-dasharray="3 3"');
    s += dbl(th, r0, "#8B0000", 2.6, "flM");
    {
      const dEje = Math.min(...[ 0, 1, 2, 3 ].map(q => {
        let d = Math.abs(((th - q * Math.PI / 2) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
        return d;
      }));
      let e = Y(th, r0 + 17);
      if (dEje < rad(15)) {
        const d = Y(th, r0);
        let p = [ -(d[1] - ic[1]) / r0, (d[0] - ic[0]) / r0 ];
        const ref = dosComp ? rc : [ d[0], d[1] - 1 ];
        if (p[0] * (ref[0] - d[0]) + p[1] * (ref[1] - d[1]) < 0) p = [ -p[0], -p[1] ];
        const t = Y(th, r0 * .8);
        e = [ t[0] + 17 * p[0], t[1] + 17 * p[1] ];
      }
      s += txt("M", e[0], e[1] + 6, 'font-size="18" font-style="italic" font-weight="bold" fill="#8B0000"');
    }
    if (Math.abs(Math.sin(th)) > .02) {
      let a1 = Math.atan2(Math.sin(th), Math.cos(th)), pts = [];
      for (let i = 0; i <= 24; i++) pts.push(Y(a1 * i / 24, 24).map(v => v.toFixed(1)).join(","));
      s += `<polyline points="${pts.join(" ")}" fill="none" stroke="#8B0000" stroke-width="1"/>`;
      const e = Y(a1 / 2, 36);
      s += txt("θ", e[0], e[1] + 5, 'font-size="15" font-style="italic" fill="#8B0000"');
    }
    s += txt(`θ = ${(+C.theta).toFixed(1)}°`, size - 8, size - 8, 'font-size="13" fill="#8B0000"', "end");
    $("momento").innerHTML = s;
  }

  function dibujarViga() {
    const fig = $("figViga"), C = R.C;
    if (C.modo !== "viga") {
      fig.classList.add("oculto");
      return;
    }
    fig.classList.remove("oculto");
    const U = UNI[$("unidades").value], uM = U === UNI.US ? "kip·ft" : "kN·m", {L: L, cs: cs, tipo: tipo, xA: xA, xB: xB, RA: RA, RB: RB, MA: MA, tabla: tabla, xc: xc, Mc: Mc} = C;
    const W = 760, x0 = 178, x1 = 628, yb = 132, X = x => x0 + (x1 - x0) * x / L;
    const ROJO = "#c0152a", AZUL = "#2f62b0";
    const t = (s, x, y, est = "", an = "middle") => `<text x="${(+x).toFixed(1)}" y="${(+y).toFixed(1)}" text-anchor="${an}" ${est}>${s}</text>`;
    const sb = (b, i, x, y, est = "", an = "middle") => `<text x="${(+x).toFixed(1)}" y="${(+y).toFixed(1)}" text-anchor="${an}" ${est}><tspan font-style="italic">${b}</tspan><tspan dy="4" font-size="11">${i}</tspan><tspan dy="-4">`;
    const fl = (xa, ya, xb2, yb2, col, w = 2, mk = "fr") => `<line x1="${xa.toFixed(1)}" y1="${ya}" x2="${xb2.toFixed(1)}" y2="${yb2}" stroke="${col}" stroke-width="${w}" marker-end="url(#${mk})"/>`;
    let s = `<defs><marker id="fr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,1 L10,5 L0,9 z" fill="${ROJO}"/></marker>\n      <marker id="fa" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,1 L10,5 L0,9 z" fill="${AZUL}"/></marker>\n      <marker id="fv" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,1 L10,5 L0,9 z" fill="#333"/></marker>\n      <pattern id="rayas" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" stroke="#555" stroke-width="1.1"/></pattern></defs>\n    <rect width="${W}" height="530" fill="#fff"/>`;
    s += t("(a)", 22, yb + 5, 'font-size="16" font-weight="bold"', "start");
    if (Math.abs(C.gamma) > 1e-9) s += t(`Cargas inclinadas γ = ${ft(C.gamma)}° respecto a la vertical (vista en el plano de las cargas)`, 22, 22, 'font-size="13" fill="#8b6d6d"', "start");
    s += `<rect x="${x0}" y="${yb - 7}" width="${x1 - x0}" height="14" fill="#e8c48f" stroke="#7a5a2e" stroke-width="1.6"/>`;
    cs.filter(c => c.t === "q").forEach(c => {
      const xa = X(c.a), xb_ = X(c.b), arriba = c.sg > 0, n = Math.max(2, Math.round((xb_ - xa) / 30));
      const yt = arriba ? yb - 52 : yb + 52, yp = arriba ? yb - 9 : yb + 9;
      s += `<line x1="${xa}" y1="${yt}" x2="${xb_}" y2="${yt}" stroke="${ROJO}" stroke-width="1.6"/>`;
      for (let i = 0; i <= n; i++) {
        const x = xa + (xb_ - xa) * i / n;
        s += fl(x, yt, x, yp, ROJO, 1.5);
      }
      const xF = cs.filter(d => d.t === "F").map(d => X(d.a)), libre = (p, q) => !xF.some(x => x > p - 6 && x < q + 6);
      const cand = [ [ (xa + xb_) / 2, "middle", (xa + xb_) / 2 - 60, (xa + xb_) / 2 + 60 ], [ xa + 4, "start", xa, xa + 124 ], [ xb_ - 4, "end", xb_ - 124, xb_ ] ];
      const [lx, an] = cand.find(c2 => libre(c2[2], c2[3])) || cand[0];
      s += sb("q", c.n, lx, arriba ? yt - 8 : yt + 20, `font-size="15" fill="${ROJO}"`, an) + ` = ${ft(c.v)} ${U.q}</tspan></text>`;
    });
    cs.filter(c => c.t === "F").forEach((c, i) => {
      const x = X(c.a), arriba = c.sg > 0, yt = arriba ? yb - 92 + i % 2 * 14 : yb + 72;
      s += fl(x, yt, x, arriba ? yb - 9 : yb + 9, ROJO, 2.6);
      s += sb("F", c.n, x + 6, arriba ? yt - 6 : yt - 4, `font-size="15" fill="${ROJO}"`, "start") + ` = ${ft(c.v)} ${U.P}</tspan></text>`;
    });
    const reac = (x, Rv, nom, lado) => {
      if (Math.abs(Rv) < 1e-9) return "";
      const sube = Rv > 0, y1 = sube ? yb + 82 : yb + 40, y2 = sube ? yb + 40 : yb + 82, xr = x + lado * 34;
      return fl(xr, y1, xr, y2, AZUL, 2.6, "fa") + sb(nom, "y", xr + lado * 8, yb + 70, `font-size="15" fill="${AZUL}"`, lado < 0 ? "end" : "start") + ` = ${ft(Math.abs(Rv))} ${U.P}${sube ? "" : " ↓"}</tspan></text>`;
    };
    if (tipo === "sa") {
      const xa = X(xA), xbb = X(xB);
      s += `<polygon points="${xa},${yb + 7} ${xa - 12},${yb + 28} ${xa + 12},${yb + 28}" fill="#fff" stroke="#1f2328" stroke-width="1.5"/><rect x="${xa - 18}" y="${yb + 28}" width="36" height="7" fill="url(#rayas)"/><line x1="${xa - 18}" y1="${yb + 28}" x2="${xa + 18}" y2="${yb + 28}" stroke="#1f2328" stroke-width="1.5"/>\n      <polygon points="${xbb},${yb + 7} ${xbb - 12},${yb + 22} ${xbb + 12},${yb + 22}" fill="#fff" stroke="#1f2328" stroke-width="1.5"/><circle cx="${xbb - 6}" cy="${yb + 25}" r="3" fill="#fff" stroke="#1f2328"/><circle cx="${xbb + 6}" cy="${yb + 25}" r="3" fill="#fff" stroke="#1f2328"/><rect x="${xbb - 18}" y="${yb + 28}" width="36" height="7" fill="url(#rayas)"/><line x1="${xbb - 18}" y1="${yb + 28}" x2="${xbb + 18}" y2="${yb + 28}" stroke="#1f2328" stroke-width="1.5"/>`;
      s += t("A", xa - 16, yb - 12, 'font-size="16" font-style="italic"') + t("B", xbb + 16, yb - 12, 'font-size="16" font-style="italic"');
      s += reac(xa, RA, "A", xa - x0 < 60 ? -1 : -1) + reac(xbb, RB, "B", 1);
    } else {
      s += `<rect x="${x0 - 14}" y="${yb - 42}" width="14" height="84" fill="url(#rayas)"/><line x1="${x0}" y1="${yb - 42}" x2="${x0}" y2="${yb + 42}" stroke="#1f2328" stroke-width="2"/>`;
      s += t("A", x0 + 12, yb - 14, 'font-size="16" font-style="italic"', "start");
      s += fl(x0 + 30, yb + 82, x0 + 30, yb + 40, AZUL, 2.6, "fa") + sb("A", "y", x0 + 38, yb + 70, `font-size="15" fill="${AZUL}"`, "start") + ` = ${ft(Math.abs(RA))} ${U.P}${RA >= 0 ? "" : " ↓"}</tspan></text>`;
      const sent = MA >= 0 ? 1 : -1;
      s += `<path d="M ${x0 - 26} ${yb - 30 * sent} A 32 32 0 0 ${sent > 0 ? 0 : 1} ${x0 - 26} ${yb + 30 * sent}" fill="none" stroke="${AZUL}" stroke-width="2" marker-end="url(#fa)"/>`;
      s += sb("M", "A", x0 - 22, yb + 60, `font-size="15" fill="${AZUL}"`, "end") + ` = ${ft(Math.abs(MA))} ${uM}</tspan></text>`;
    }
    const yc = yb + 124;
    let pts = [ ...new Set([ 0, L, ...tipo === "sa" ? [ xA, xB ] : [], ...cs.flatMap(c => c.t === "F" ? [ c.a ] : [ c.a, c.b ]) ].filter(x => x >= -1e-9 && x <= L + 1e-9).map(x => +x.toFixed(6))) ].sort((p, q) => p - q);
    pts.forEach(x => s += `<line x1="${X(x)}" y1="${yc - 10}" x2="${X(x)}" y2="${yc + 5}" stroke="#555" stroke-width=".9"/>`);
    for (let i = 0; i + 1 < pts.length; i++) {
      const p = X(pts[i]), q = X(pts[i + 1]);
      s += `<line x1="${p}" y1="${yc}" x2="${q}" y2="${yc}" stroke="#555" stroke-width=".9" ${q - p > 18 ? 'marker-start="url(#fv)" marker-end="url(#fv)"' : ""}/>`;
      s += t(ft(pts[i + 1] - pts[i]), (p + q) / 2, yc - 5, `font-size="${q - p > 40 ? 14 : 11}"`);
    }
    s += t(`(${U.Lv})`, x1 + 14, yc + 4, 'font-size="13" fill="#666"', "start");
    const diag = (y0, alto, clave, et, col, abajo) => {
      const vals = tabla.map(p => p[clave]), mx = Math.max(...vals.map(Math.abs)) || 1;
      const Y = v => y0 + (abajo ? 1 : -1) * alto * v / mx;
      let d = `M ${X(0)} ${y0} ` + tabla.map(p => `L ${X(p.x).toFixed(1)} ${Y(p[clave]).toFixed(1)}`).join(" ") + ` L ${X(L)} ${y0} Z`;
      let g = `<path d="${d}" fill="${col}22" stroke="${col}" stroke-width="1.7" stroke-linejoin="round"/>\n      <line x1="${x0 - 12}" y1="${y0}" x2="${x1 + 26}" y2="${y0}" stroke="#1f2328" stroke-width="1.2"/>${t("x", x1 + 32, y0 + 5, 'font-size="15" font-style="italic"', "start")}\n      ${t(et, 22, y0 + 5, 'font-size="16" font-weight="bold"', "start")}`;
      const pmax = tabla.reduce((m, p) => p[clave] > m[clave] ? p : m), pmin = tabla.reduce((m, p) => p[clave] < m[clave] ? p : m);
      for (const p of [ pmax, pmin ]) if (Math.abs(p[clave]) > 1e-6 * mx) {
        const yy = Y(p[clave]), fuera = yy > y0 ? 16 : -7;
        g += `<circle cx="${X(p.x)}" cy="${yy}" r="3" fill="${col}"/>` + t(`${ft(p[clave])}`, Math.min(Math.max(X(p.x), x0 + 20), x1 - 20), yy + fuera, `font-size="13" fill="${col}"`);
      }
      return g;
    };
    s += diag(yb + 186, 38, "V", "(b)", "#6b4fa0", false);
    s += t(`V (${U.P})`, 52, yb + 174, 'font-size="13" fill="#6b4fa0"', "start");
    s += diag(yb + 304, 62, "M", "(c)", "#8B0000", true);
    s += t(`M (${uM})`, 52, yb + 292, 'font-size="13" fill="#8B0000"', "start");
    s += t("dibujado del lado de la tracción", 52, yb + 382, 'font-size="12" fill="#8b6d6d"', "start");
    const xs_ = X(xc);
    s += `<line x1="${xs_}" y1="${yb - 100}" x2="${xs_}" y2="${yb + 374}" stroke="#1a8a4a" stroke-width="1.3" stroke-dasharray="6 4"/>`;
    s += `<text x="${W - 14}" y="${yb + 382}" text-anchor="end" font-size="14" fill="#1a8a4a">sección analizada: x = ${ft(xc)} ${U.Lv}, M = ${ft(Mc)} ${uM}</text>`;
    $("viga").innerHTML = s;
  }

  function dibujarMohr() {
    const {Iz: Iz, Iy: Iy, Iyz: Iyz, Cm: Cm, Rm: Rm, tp: tp} = R, W = 340, H = 230, Ue = UNI[$("unidades").value];
    const span = Math.max(Cm + Rm, 1e-12) * 1.12;
    const k = Math.min((W - 58) / span, 88 / Math.max(Rm, 1e-12)), ox = 32, oy = 118;
    const X = (I, P) => [ ox + k * I, oy - k * P ];
    const [cx0, cy0] = X(Cm, 0), r = k * Rm, A = X(Iz, Iyz), B = X(Iy, -Iyz), P1 = X(Cm + Rm, 0), P2 = X(Cm - Rm, 0);
    const sb = (b, i, x, y, est = "", an = "start") => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${an}" ${est}><tspan font-style="italic">${b}</tspan><tspan dy="4" font-size="10" font-style="italic">${i}</tspan></text>`;
    const principal = Math.abs(Iyz) < 1e-9 * Math.max(Iy, Iz), circulo = Rm > 1e-9 * Cm;
    let s = `<rect width="${W}" height="${H}" fill="#fff"/>\n    <defs><marker id="fm" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,1 L10,5 L0,9 z" fill="#1a8a4a"/></marker></defs>\n    <line x1="${ox - 8}" y1="${oy}" x2="${W - 10}" y2="${oy}" stroke="#1f2328" stroke-width="1.1"/>\n    <line x1="${ox}" y1="${oy + Math.max(r, 30) + 8}" x2="${ox}" y2="${oy - Math.max(r, 30) - 14}" stroke="#1f2328" stroke-width="1.1"/>\n    <text x="${W - 12}" y="${oy - 7}" font-size="14" font-style="italic" text-anchor="end">I</text>\n    ${sb("I", "yz", ox + 6, oy - Math.max(r, 30) - 6, 'font-size="14"')}\n    <text x="${ox - 4}" y="${oy + 16}" font-size="11" text-anchor="end" fill="#8b6d6d">0</text>`;
    if (circulo) s += `<circle cx="${cx0}" cy="${cy0}" r="${r}" fill="rgba(139,0,0,.05)" stroke="#8B0000" stroke-width="1.8"/>\n      <line x1="${A[0]}" y1="${A[1]}" x2="${B[0]}" y2="${B[1]}" stroke="#555" stroke-width="1.1"/>`;
    if (circulo && !principal) {
      const a0 = Math.atan2(-(A[1] - cy0), A[0] - cx0), a1 = a0 + 2 * tp, ra = Math.max(18, r * .32), pts = [];
      for (let i = 0; i <= 30; i++) {
        const t = a0 + (a1 - a0) * i / 30;
        pts.push(`${(cx0 + ra * Math.cos(t)).toFixed(1)},${(cy0 - ra * Math.sin(t)).toFixed(1)}`);
      }
      s += `<polyline points="${pts.join(" ")}" fill="none" stroke="#1a8a4a" stroke-width="1.4" marker-end="url(#fm)"/>`;
      const am = (a0 + a1) / 2;
      s += `<text x="${(cx0 + (ra + 16) * Math.cos(am)).toFixed(1)}" y="${(cy0 - (ra + 16) * Math.sin(am) + 4).toFixed(1)}" font-size="12.5" fill="#1a8a4a" text-anchor="middle">2θ<tspan dy="3" font-size="9">p</tspan></text>`;
    }
    s += `<rect x="${P1[0] - 3.5}" y="${P1[1] - 3.5}" width="7" height="7" fill="#1a8a4a"/><rect x="${P2[0] - 3.5}" y="${P2[1] - 3.5}" width="7" height="7" fill="#1a8a4a"/>`;
    s += sb("I", "1", P1[0] + 5, oy + 17, 'font-size="13" fill="#1a8a4a"') + sb("I", "2", P2[0] - 18, oy + 17, 'font-size="13" fill="#1a8a4a"');
    s += `<circle cx="${cx0}" cy="${cy0}" r="2.6" fill="#1f2328"/><text x="${cx0}" y="${cy0 + (Iyz > 0 ? 16 : -8)}" font-size="12" text-anchor="middle" font-style="italic">C</text>`;
    const etA = A[1] <= oy ? -9 : 17, etB = B[1] <= oy ? -9 : 17;
    s += `<circle cx="${A[0]}" cy="${A[1]}" r="4.5" fill="#8B0000"/><text x="${A[0] + 6}" y="${A[1] + etA}" font-size="12.5" fill="#8B0000"><tspan font-style="italic">A</tspan> (eje z)</text>`;
    s += `<circle cx="${B[0]}" cy="${B[1]}" r="4.5" fill="#2f62b0"/><text x="${B[0] - 6}" y="${B[1] + etB}" font-size="12.5" fill="#2f62b0" text-anchor="end"><tspan font-style="italic">B</tspan> (eje y)</text>`;
    const I4 = Ue.I.replace("^4", "⁴");
    $("mohr").innerHTML = s;
    $("mohrValores").innerHTML = [
      ["Centro $C$", Cm], ["Radio $R$", Rm], ["$I_1$", Cm + Rm], ["$I_2$", Cm - Rm],
    ].map(([label, value]) => `<div><dt>${conMates(label)}</dt><dd>${ft(value)} ${I4}</dd></div>`).join("");
    $("mohrEjes").innerHTML = principal
      ? conMates("$I_{yz} = 0$. Los ejes $y$ y $z$ son principales.")
      : conMates(`$\\theta_p = ${f(deg(tp), 4)}^\\circ$ (eje 1 desde $z$).`);
  }

  function resumen() {
    const {A: A, Iy: Iy, Iz: Iz, Iyz: Iyz, My: My, Mz: Mz, beta: beta, max: max, min: min, Cm: Cm, Rm: Rm, tp: tp, C: C, S: S, F: F, a: a, b: b, adm: adm} = R;
    const Ue = UNI[$("unidades").value];
    const mU = v => v / Ue.Mfac, I4 = Ue.I.replace("^4", "⁴"), A2 = Ue.A.replace("^2", "²");
    const principal = Math.abs(Iyz) < 1e-9 * Math.max(Iy, Iz);
    const tarj = (t, v, c = "", fo = "") => `<div class="dato ${c}"><div class="t">${conMates(t)}</div><div class="v">${v}</div>${fo ? `<div class="fo">${fo.startsWith("<") ? fo : tex(fo)}</div>` : ""}</div>`;
    const grupo = (t, cont) => `<div class="grupo">${t}</div><div class="resumen">${cont}</div>`;
    const fIz = S.tipo === "rect" ? "{I}_z = \\dfrac{b\\,h^3}{12}" : S.fuente === "tabla" || S.fuente === "angulo" ? "\\text{de la tabla del perfil}" : S.tipo === "circ" ? "{I}_z = \\dfrac{\\pi d^4}{64}" : S.tipo === "tubo" ? "{I}_z = \\dfrac{\\pi (D^4 - d^4)}{64}" : S.tipo === "rhueca" ? "{I}_z = \\dfrac{B H^3 - b h^3}{12}" : "{I}_z = \\textstyle\\sum({I}_{z,i} + {A}_i {d}_{y,i}^2)";
    const fIy = S.tipo === "rect" ? "{I}_y = \\dfrac{h\\,b^3}{12}" : S.fuente === "tabla" || S.fuente === "angulo" ? "\\text{de la tabla del perfil}" : S.tipo === "circ" ? "{I}_y = \\dfrac{\\pi d^4}{64}" : S.tipo === "tubo" ? "{I}_y = \\dfrac{\\pi (D^4 - d^4)}{64}" : S.tipo === "rhueca" ? "{I}_y = \\dfrac{H B^3 - h b^3}{12}" : "{I}_y = \\textstyle\\sum({I}_{y,i} + {A}_i {d}_{z,i}^2)";
    const fIyz = principal ? "\\text{ejes principales: } {I}_{yz} = 0" : S.fuente === "angulo" ? "\\lvert{I}_{yz}\\rvert = \\sqrt{({I}_z - {I}_{mín})({I}_y - {I}_{mín})}" : "{I}_{yz} = \\textstyle\\sum {A}_i\\,{d}_{z,i}\\,{d}_{y,i}";
    const fB = principal ? "\\tan\\beta = \\dfrac{{I}_z}{{I}_y}\\tan\\theta" : "\\tan\\beta = \\dfrac{{M}_y {I}_z + {M}_z {I}_{yz}}{{M}_z {I}_y + {M}_y {I}_{yz}}";
    const fS = principal ? "\\sigma = " + (F ? "\\dfrac{N}{A} + " : "") + "\\dfrac{{M}_y\\,z}{{I}_y} - \\dfrac{{M}_z\\,y}{{I}_z}" : "\\sigma = " + (F ? "\\dfrac{N}{A} + " : "") + "\\dfrac{({M}_y {I}_z + {M}_z {I}_{yz})z - ({M}_z {I}_y + {M}_y {I}_{yz})y}{{I}_y {I}_z - {I}_{yz}^2}";
    const pto = p => `en $(z,\\ y) = (${f(p.z, 3)},\\ ${f(p.y, 3)})$ ${Ue.L}`;
    let h = "";
    h += grupo("Propiedades de la sección", tarj("Área $A$", `${ft(A)} ${A2}`) + tarj("Momento de inercia ${I}_z$", `${ft(Iz)} ${I4}`, "", fIz) + tarj("Momento de inercia ${I}_y$", `${ft(Iy)} ${I4}`, "", fIy) + tarj("Producto de inercia ${I}_{yz}$", `${ft(Iyz)} ${I4}`, "", fIyz) + (principal ? "" : tarj("Ejes principales ${I}_1$, ${I}_2$", `${ft(Cm + Rm)} ; ${ft(Cm - Rm)} ${I4}`, "", `{\\theta}_p = ${f(deg(tp), 4)}°\\ \\text{(eje 1 desde } z)`)));
    h += grupo("Momento flector en la sección", tarj("Momento $M$", `${ft(mU(Math.hypot(My, Mz)))} ${Ue.M}`, "", `\\theta = ${f(C.theta, 4)}°\\ \\text{desde el eje } z` + (Math.abs(C.alfa) > 1e-9 ? `\\ (${f(C.thetaG, 4)}° + \\alpha)` : "")) + tarj("Componente ${M}_z$", `${ft(mU(Mz))} ${Ue.M}`, "", "{M}_z = M\\cos\\theta") + tarj("Componente ${M}_y$", `${ft(mU(My))} ${Ue.M}`, "", "{M}_y = M\\sin\\theta"));
    const ecN = F ? `y = ${f(a / b, 4)}\\,z + ${f(F / A / b, 4)}` : `y = z\\tan\\beta = ${f(Math.tan(rad(beta)), 4)}\\,z`;
    h += grupo("Eje neutro", tarj("Ángulo $\\beta$ (desde $z$ hacia $y$)", `${beta.toFixed(2)}°`, "en", fB) + tarj("Ecuación del eje neutro", tex(Math.abs(b) > 1e-15 ? ecN : "z = " + f(-F / A / a, 4)), "en", F ? "\\text{desplazado por } N" : "\\text{pasa por el centroide}"));
    h += grupo("Esfuerzos normales máximos", tarj("Tracción máxima (punto A)", max.s > 1e-12 ? `${ft(max.s)} ${Ue.S}` : "— sin tracción", "tr", max.s > 1e-12 ? `<span>${conMates(pto(max))}</span>` : "") + tarj("Compresión máxima (punto B)", min.s < -1e-12 ? `${ft(min.s)} ${Ue.S}` : "— sin compresión", "co", min.s < -1e-12 ? `<span>${conMates(pto(min))}</span>` : "") + tarj("Fórmula usada", tex(fS)));
    if (adm && isFinite(adm.k) && adm.k > 0) {
      let c = tarj("Factor de carga $k$", `${ft(adm.k)}`, "ad", `<span>${conMates(`controla el punto ${adm.ctrl.tipo === "t" ? "de tracción" : "de compresión"} ${pto(adm.ctrl)}`)}</span>`) + tarj("Momento admisible", `${ft(C.M * adm.k)} ${Ue.M}`, "ad", "{M}_{adm} = k\\,M");
      if (C.modo === "viga") C.cs.forEach(cg => c += tarj(`Carga admisible ${"$"}{${cg.t}}_{${cg.n}}$`, `${ft(cg.v * adm.k)} ${cg.t === "q" ? Ue.q : Ue.P}`, "ad"));
      h += grupo("Carga admisible", c);
    }
    $("resumen").innerHTML = h;
  }

  function tablaVertices() {
    const {V: V, max: max, min: min} = R, Ue = UNI[$("unidades").value];
    if (R.S.tipo === "circ" || R.S.tipo === "tubo") {
      $("vertices").innerHTML = `<p class="nota">${conMates("En la sección circular el esfuerzo máximo está en el punto de la circunferencia más alejado del eje neutro (puntos A y B de la figura).")}</p>`;
      return;
    }
    let h = `<p class="nota">${conMates("Coordenadas respecto al centroide, en los ejes $y$, $z$ de la sección. El esfuerzo varía linealmente entre vértices, así que los extremos siempre están en algún vértice.")}</p>\n    <table class="tablaV"><thead><tr><th>Vértice</th><th>z (${Ue.L})</th><th>y (${Ue.L})</th><th>σ (${Ue.S})</th><th></th></tr></thead><tbody>`;
    V.forEach((v, i) => {
      const esMax = Math.abs(v.z - max.z) < 1e-9 && Math.abs(v.y - max.y) < 1e-9, esMin = Math.abs(v.z - min.z) < 1e-9 && Math.abs(v.y - min.y) < 1e-9;
      h += `<tr class="${esMax ? "mx" : esMin ? "mn" : ""}"><td>${i + 1}</td><td>${ft(v.z, 4)}</td><td>${ft(v.y, 4)}</td><td>${ft(v.s, 4)}</td><td>${esMax ? "A · tracción máx." : esMin ? "B · compresión máx." : v.s > 0 ? "tracción" : v.s < 0 ? "compresión" : ""}</td></tr>`;
    });
    $("vertices").innerHTML = '<div class="datos-tabulares">' + h + "</tbody></table></div>";
  }

  function revisar(S, C) {
    const w = [], Ue = UNI[$("unidades").value];
    if (S.props.A <= 0 || !isFinite(S.props.A)) w.push("La sección no tiene área válida: revisa las dimensiones.");
    if (C.modo === "viga") {
      if (!C.cs.length) w.push("No hay cargas: agrega al menos una carga con valor distinto de cero.");
      if (C.tipo === "sa" && C.xB <= C.xA) w.push("El apoyo B debe estar a la derecha del apoyo A.");
      if (C.tipo === "sa" && (C.xA < 0 || C.xB > C.L + 1e-9)) w.push("Los apoyos deben estar dentro de la viga (entre $x = 0$ y $x = L$).");
      if (C.cs.some(c => c.a < -1e-9 || c.b > C.L + 1e-9)) w.push(`Hay cargas fuera de la viga (la longitud es $L = ${f(C.L)}$ ${Ue.Lv}).`);
      if (C.cs.some(c => c.t === "q" && c.b - c.a <= 0)) w.push('Una carga distribuida tiene longitud cero: revisa sus posiciones "x" y "hasta x".');
    }
    if (R && R.adm && R.adm.propio) w.push("La fuerza axial sola ya supera el esfuerzo admisible: no hay carga de flexión admisible.");
    return w;
  }

  function solucion() {
    const {S: S, C: C, A: A, Iy: Iy, Iz: Iz, Iyz: Iyz, My: My, Mz: Mz, F: F, beta: beta, max: max, min: min, D: D, smax: smax, Cm: Cm, Rm: Rm, tp: tp, adm: adm} = R;
    const Ue = UNI[$("unidades").value], esSI = $("unidades").value === "SI";
    const MuG = esSI ? "\\text{kN}\\cdot\\text{m}" : "\\text{kip}\\cdot\\text{in}";
    const L = Ue.L, Mu = esSI ? "\\text{N}\\cdot\\text{mm}" : "\\text{kip}\\cdot\\text{in}";
    const Su = esSI ? "\\text{MPa}" : "\\text{ksi}", I4 = `\\text{${L}}^4`;
    let h = "", paso = 0;
    const P = (titulo, cuerpo) => {
      paso++;
      h += `<h3>${paso}. ${conMates(titulo)}</h3>${cuerpo}`;
    };
    const E = t => `<div class="eq">${tex(t, true)}</div>`;
    const T = t => `<p>${conMates(t)}</p>`;
    h += `<h3>Datos</h3>`;
    let datos = [];
    const i = S.info;
    if (S.tipo === "rect") datos.push(`Sección rectangular: $b = ${f(i.b)}\\ \\text{${L}}$ (en $z$), $h = ${f(i.h)}\\ \\text{${L}}$ (en $y$).`);
    if (S.tipo === "circ") datos.push(`Sección circular: $d = ${f(i.d)}\\ \\text{${L}}$.`);
    if (S.tipo === "tubo") datos.push(`Tubo circular: diámetro exterior $D = ${f(i.D)}\\ \\text{${L}}$, espesor $t = ${f(i.t)}\\ \\text{${L}}$ (diámetro interior $d = ${f(i.d)}\\ \\text{${L}}$).`);
    if (S.tipo === "rhueca") datos.push(`Sección rectangular hueca: $B = ${f(i.B)}\\ \\text{${L}}$ (en $z$), $H = ${f(i.H)}\\ \\text{${L}}$ (en $y$), espesor $t = ${f(i.t)}\\ \\text{${L}}$.`);
    if (S.tipo === "T") datos.push(`Sección T: ${"$"}{b}_f = ${f(i.bf)}$, ${"$"}{t}_f = ${f(i.tf)}$, $h = ${f(i.h)}$, ${"$"}{t}_w = ${f(i.tw)}$ (${L}).`);
    if (S.tipo === "Z") datos.push(`Sección Z: $h = ${f(i.h)}$, $b = ${f(i.b)}$, $t = ${f(i.t)}$ (${L}).`);
    if (i.nombre) datos.push(`Perfil ${i.nombre} (tablas del subtema 8.7).`);
    if (C.modo === "directo") datos.push(`Momento $M = ${f(C.M)}\\ \\text{${Ue.M.replace("·", "}\\cdot\\text{")}}$, con su vector a ${f(C.thetaG)}° de la horizontal.`); else datos.push(`Viga ${C.tipo === "sa" ? `simplemente apoyada (A en $x = ${f(C.xA)}$, B en $x = ${f(C.xB)}$)` : "en voladizo, empotrada en $x = 0$"}, longitud $L = ${f(C.L)}\\ \\text{${Ue.Lv}}$. Cargas: ` + C.cs.map(c => c.t === "F" ? `${"$"}{F}_{${c.n}} = ${f(c.v)}$ ${Ue.P} ${c.sg > 0 ? "↓" : "↑"} en $x = ${f(c.a)}$` : `${"$"}{q}_{${c.n}} = ${f(c.v)}$ ${Ue.q} ${c.sg > 0 ? "↓" : "↑"} de $x = ${f(c.a)}$ a $${f(c.b)}$`).join("; ") + `. Dirección de las cargas $\\gamma = ${f(C.gamma)}°$ respecto a la vertical.`);
    datos.push(`Inclinación de la sección $\\alpha = ${f(C.alfa)}°$.`);
    if (F) datos.push(`Fuerza axial $N = ${f(F / Ue.Ffac)}\\ \\text{${Ue.F}}$.`);
    if (adm) datos.push(`Esfuerzos admisibles: ${"$"}{\\sigma}_{adm,t} = ${f(adm.sT)}\\ ${Su}$ a tracción y ${"$"}{\\sigma}_{adm,c} = ${f(adm.sC)}\\ ${Su}$ a compresión.`);
    h += "<ul>" + datos.map(d => `<li>${conMates(d)}</li>`).join("") + "</ul>";
    if (C.modo === "viga") {
      const Mtxt = esSI ? "\\text{kN}\\cdot\\text{m}" : "\\text{kip}\\cdot\\text{ft}", Ft = `\\text{${Ue.P}}`, Lv = Ue.Lv;
      const nom = c => c.t === "F" ? `{F}_{${c.n}}` : `{q}_{${c.n}}`;
      const sumar = arr => arr.map((x, k) => (k === 0 ? x[0] < 0 ? "-" : "" : x[0] < 0 ? " - " : " + ") + x[1]).join("") || "0";
      const Wtex = c => c.t === "F" ? f(c.v) : `${f(c.v)}\\,(${f(c.b - c.a)})`;
      let cuerpo = "";
      const qs = C.cs.filter(c => c.t === "q");
      if (qs.length) cuerpo += T("Cada carga distribuida se reemplaza por su resultante (valor por longitud cargada), ubicada en el centro del tramo:") + qs.map(c => E(`{W}_{${c.n}} = ${nom(c)}\\,\\ell = ${f(c.v)}\\,(${f(c.b)} - ${f(c.a)}) = ${f(Math.abs(c.W))}\\ ${Ft}\\quad \\text{en } x = ${f(c.xr)}\\ \\text{${Lv}}`)).join("");
      if (C.tipo === "sa") {
        cuerpo += T(`Suma de momentos respecto al apoyo $A$: el momento de ${"$"}{B}_y$ equilibra el de las cargas (las cargas hacia arriba entran con signo negativo):`) + E(`\\sum {M}_A = 0:\\quad {B}_y\\,(${f(C.xB - C.xA)}) = ${sumar(C.cs.map(c => [ c.sg, `${Wtex(c)}\\,(${f(c.xr - C.xA)})` ]))}`) + E(`{B}_y = ${f(C.RB)}\\ ${Ft}`) + T("Suma de fuerzas verticales:") + E(`\\sum {F}_y = 0:\\quad {A}_y = ${sumar(C.cs.map(c => [ c.sg, Wtex(c) ]))} - {B}_y = ${f(C.RA)}\\ ${Ft}`);
      } else {
        cuerpo += T("En el empotramiento hay una fuerza vertical y un momento de reacción:") + E(`\\sum {F}_y = 0:\\quad {A}_y = ${sumar(C.cs.map(c => [ c.sg, Wtex(c) ]))} = ${f(C.RA)}\\ ${Ft}`) + E(`\\sum {M}_A = 0:\\quad {M}_A = ${sumar(C.cs.map(c => [ c.sg, `${Wtex(c)}\\,(${f(c.xr)})` ]))} = ${f(C.MA)}\\ ${Mtxt}`);
      }
      cuerpo += T("Con las reacciones se trazan los diagramas de fuerza cortante y de momento flector de la figura superior." + (C.RA < 0 || C.RB < 0 ? " Una reacción negativa significa que actúa hacia abajo." : ""));
      P("Diagrama de cuerpo libre y reacciones", cuerpo);
      const x = C.xc, tr = [];
      if (C.tipo === "vo") tr.push([ -Math.sign(C.MA) || 1, f(Math.abs(C.MA)) ]);
      if (C.tipo === "vo") tr.push([ Math.sign(C.RA) || 1, `${f(Math.abs(C.RA))}\\,(${f(x)})` ]); else {
        if (x > C.xA) tr.push([ Math.sign(C.RA) || 1, `${f(Math.abs(C.RA))}\\,(${f(x - C.xA)})` ]);
        if (x > C.xB) tr.push([ Math.sign(C.RB) || 1, `${f(Math.abs(C.RB))}\\,(${f(x - C.xB)})` ]);
      }
      for (const c of C.cs) {
        if (c.t === "F" && x > c.a) tr.push([ -c.sg, `${f(c.v)}\\,(${f(x - c.a)})` ]);
        if (c.t === "q" && x > c.a) {
          const e = Math.min(x, c.b);
          tr.push([ -c.sg, `${f(c.v)}\\,(${f(e - c.a)})\\,(${f(x - (c.a + e) / 2)})` ]);
        }
      }
      P("Momento flector en la sección analizada", T(($("xsel").value === "auto" ? `El momento de mayor valor absoluto está en $x = ${f(x)}$ ${Lv}.` : `Se analiza la sección en $x = ${f(x)}$ ${Lv}.`) + " Se corta la viga ahí y se suman los momentos de las fuerzas que quedan a la izquierda del corte (positivo si tracciona las fibras inferiores):") + E(`M = ${sumar(tr)} = ${f(C.Mc)}\\ ${Mtxt}`) + T(C.Mc >= 0 ? `$M$ es positivo: tracciona las fibras inferiores. El vector $M$ es perpendicular a las cargas, así que forma $\\gamma = ${f(C.gamma)}°$ con la horizontal. Respecto al eje $z$ de la sección, inclinada $\\alpha = ${f(C.alfa)}°$: $\\theta = \\gamma + \\alpha = ${f(C.theta)}°$.` : `$M$ es negativo: tracciona las fibras superiores, así que el vector $M$ apunta al lado contrario: $\\theta = \\gamma + 180° + \\alpha = ${f(C.theta)}°$ respecto al eje $z$ de la sección (con $\\gamma = ${f(C.gamma)}°$, $\\alpha = ${f(C.alfa)}°$). En los cálculos se usa $M = ${f(Math.abs(C.Mc))}\\ ${Mtxt}$.`));
    }
    let cp = "";
    if (S.fuente === "geom") {
      if (S.tipo === "rhueca") {
        const bi = i.B - 2 * i.t, hi = i.H - 2 * i.t;
        cp = T(`Los ejes $y$, $z$ son de simetría, por lo tanto principales. Se resta el hueco interior ($b = B - 2t = ${f(bi)}$, $h = H - 2t = ${f(hi)}$):`) + E(`{I}_z = \\frac{B H^3 - b h^3}{12} = \\frac{${f(i.B)}\\,(${f(i.H)})^3 - ${f(bi)}\\,(${f(hi)})^3}{12} = ${f(S.base.Iz)}\\ ${I4}`) + E(`{I}_y = \\frac{H B^3 - h b^3}{12} = \\frac{${f(i.H)}\\,(${f(i.B)})^3 - ${f(hi)}\\,(${f(bi)})^3}{12} = ${f(S.base.Iy)}\\ ${I4}`);
      } else if (S.tipo === "rect") cp = T("Los ejes $y$, $z$ son de simetría, por lo tanto principales:") + E(`{I}_z = \\frac{b\\,h^3}{12} = \\frac{${f(i.b)}\\,(${f(i.h)})^3}{12} = ${f(S.base.Iz)}\\ ${I4},\\qquad {I}_y = \\frac{h\\,b^3}{12} = ${f(S.base.Iy)}\\ ${I4}`); else cp = T("La sección se divide en rectángulos. Se ubica el centroide y se aplica el teorema de Steiner a cada parte:") + E(`A = \\sum {A}_i = ${f(A)}\\ \\text{${L}}^2`) + T(`Centroide respecto al origen de los datos: $\\bar z = ${f(S.base.zc)}$, $\\bar y = ${f(S.base.yc)}$ (${L}).`) + E(`{I}_z = \\sum\\left({I}_{z,i} + {A}_i\\,{d}_{y,i}^2\\right) = ${f(S.base.Iz)}\\ ${I4},\\qquad {I}_y = ${f(S.base.Iy)}\\ ${I4}`) + E(`{I}_{yz} = \\sum {A}_i\\,{d}_{z,i}\\,{d}_{y,i} = ${f(S.base.Iyz)}\\ ${I4}`);
    }
    if (S.fuente === "circ") cp = S.tipo === "tubo" ? T("En el tubo circular toda dirección centroidal es principal; se resta el hueco interior ($d = D - 2t$):") + E(`{I}_y = {I}_z = \\frac{\\pi\\,(D^4 - d^4)}{64} = \\frac{\\pi\\,(${f(i.D)}^4 - ${f(i.d)}^4)}{64} = ${f(Iz)}\\ ${I4},\\qquad A = \\frac{\\pi\\,(D^2 - d^2)}{4} = ${f(A)}\\ \\text{${L}}^2`) : T("En la sección circular toda dirección centroidal es principal:") + E(`{I}_y = {I}_z = \\frac{\\pi d^4}{64} = ${f(Iz)}\\ ${I4}`);
    if (S.fuente === "tabla") cp = T("El perfil es simétrico respecto a sus dos ejes, así que los ejes de la tabla son principales (${I}_{yz} = 0$):") + E(`{I}_z = ${f(S.base.Iz)}\\ ${I4},\\qquad {I}_y = ${f(S.base.Iy)}\\ ${I4},\\qquad A = ${f(S.base.A)}\\ \\text{${L}}^2`);
    if (S.fuente === "angulo") {
      cp = T("De la tabla se leen las inercias respecto a los ejes paralelos a las alas y la inercia mínima:") + E(`{I}_z = ${f(i.Iv)},\\quad {I}_y = ${f(i.Ih)},\\quad {I}_{mín} = ${f(i.Imin)}\\quad (${I4})`) + T("Esos ejes no son principales. Con el círculo de Mohr, el radio cumple $R = \\frac{{I}_z + {I}_y}{2} - {I}_{mín}$, y de ahí sale el producto de inercia:") + E(`R = ${f((i.Iv + i.Ih) / 2 - i.Imin)},\\qquad \\lvert {I}_{yz} \\rvert = \\sqrt{R^2 - \\left(\\frac{{I}_z - {I}_y}{2}\\right)^2} = ${f(Math.abs(S.base.Iyz))}\\ ${I4}`) + T(`El signo se obtiene de la posición de las alas: ${S.base.Iyz >= 0 ? "las alas quedan en cuadrantes donde $y\\,z > 0$, entonces ${I}_{yz} > 0$" : "las alas quedan en cuadrantes donde $y\\,z < 0$, entonces ${I}_{yz} < 0$"}.`);
    }
    if (Math.abs(Iyz) >= 1e-9 * Math.max(Iy, Iz)) cp += T("Como referencia, los momentos principales de inercia (círculo de Mohr) son:") + E(`{I}_{1,2} = \\frac{{I}_z + {I}_y}{2} \\pm \\sqrt{\\left(\\frac{{I}_z - {I}_y}{2}\\right)^2 + {I}_{yz}^2} = ${f(Cm)} \\pm ${f(Rm)}`) + E(`{I}_1 = ${f(Cm + Rm)}\\ ${I4},\\qquad {I}_2 = ${f(Cm - Rm)}\\ ${I4}`) + E(`\\tan 2{\\theta}_p = \\frac{-{I}_{yz}}{({I}_z - {I}_y)/2} \\;\\Rightarrow\\; {\\theta}_p = ${f(deg(tp), 4)}°`) + T("En esta calculadora se trabaja directamente con los ejes $y$, $z$ y la fórmula general, sin girar a los ejes principales.");
    P("Propiedades de la sección", cp);
    const th = C.theta;
    P("Componentes del momento", (C.modo === "directo" && Math.abs(C.alfa) > 1e-9 ? T(`El ángulo del momento se dio desde la horizontal (${f(C.thetaG)}°). Como la sección está inclinada $\\alpha = ${f(C.alfa)}°$, respecto al eje $z$ de la sección es $\\theta = ${f(C.thetaG)}° + ${f(C.alfa)}° = ${f(C.theta)}°$.`) : "") + T("El vector $M$ se proyecta sobre los ejes $z$ e $y$ de la sección (diagrama «Vector momento»):") + E(`{M}_z = M\\cos\\theta = ${f(C.M)}\\cos ${f(C.theta)}° = ${f(Mz / Ue.Mfac)}\\ ${MuG}`) + E(`{M}_y = M\\sin\\theta = ${f(C.M)}\\sin ${f(C.theta)}° = ${f(My / Ue.Mfac)}\\ ${MuG}`) + T(`En las fórmulas de esfuerzo se usan en ${esSI ? "$\\text{N}\\cdot\\text{mm}$ (multiplicar por $10^6$)" : "$\\text{kip}\\cdot\\text{in}$"}.`));
    const principal = Math.abs(Iyz) < 1e-9 * Math.max(Iy, Iz);
    let cn = principal ? T("Como los ejes $y$, $z$ son principales (${I}_{yz} = 0$), se usa la fórmula del subtema 8.1:") + E(`\\tan\\beta = \\frac{{I}_z}{{I}_y}\\tan\\theta = \\frac{${f(Iz)}}{${f(Iy)}}\\tan ${f(C.theta)}° \\;\\Rightarrow\\; \\beta = ${f(beta)}°`) : T("Los ejes $y$, $z$ no son principales (${I}_{yz} \\neq 0$), así que se usa la fórmula general:") + E(`\\tan\\beta = \\frac{{M}_y {I}_z + {M}_z {I}_{yz}}{{M}_z {I}_y + {M}_y {I}_{yz}} = \\frac{(${f(My)})(${f(Iz)}) + (${f(Mz)})(${f(Iyz)})}{(${f(Mz)})(${f(Iy)}) + (${f(My)})(${f(Iyz)})} \\;\\Rightarrow\\; \\beta = ${f(beta)}°`);
    cn += T(`$\\beta$ se mide desde el eje $z$ hacia el eje $y$. ` + (F ? "Con la fuerza axial, el eje neutro conserva esa inclinación pero ya no pasa por el centroide: es la recta donde $\\sigma = 0$," : "El eje neutro pasa por el centroide; su ecuación es:"));
    cn += F ? E(`\\frac{N}{A} + a\\,z - b\\,y = 0 \\;\\Rightarrow\\; y = ${f(R.a / R.b, 4)}\\,z + ${f(F / A / R.b, 4)}`) : E(`y = z\\tan\\beta = ${f(Math.tan(rad(beta)), 4)}\\,z`);
    const dif = Math.abs(((beta - C.theta) % 180 + 270) % 180 - 90);
    cn += T(dif > .5 ? `Observa que el eje neutro ($\\beta = ${f(beta)}°$) no es paralelo al vector momento ($\\theta = ${f(C.theta)}°$): esa diferencia de ${f(dif, 3)}° es lo que caracteriza a la flexión asimétrica.` : "En este caso el vector momento coincide con un eje principal, así que el eje neutro es paralelo a $M$ (flexión simétrica).");
    P("Orientación del eje neutro", cn);
    const Mz6 = f(Mz), My6 = f(My);
    let ce = T("El esfuerzo normal varía linealmente en la sección y vale cero en el eje neutro. Los valores extremos están en los puntos más alejados del eje neutro, uno a cada lado: el punto A (tracción) y el punto B (compresión), marcados en la figura.");
    if (principal) {
      ce += T("Con ejes principales, el esfuerzo es la suma de dos flexiones simples" + (F ? " más el efecto de la fuerza axial" : "") + ":") + E(`{\\sigma}_x = ${F ? "\\frac{N}{A} " : ""}\\underbrace{- \\frac{{M}_z\\,y}{{I}_z}}_{\\text{por } {M}_z} \\; \\underbrace{+ \\frac{{M}_y\\,z}{{I}_y}}_{\\text{por } {M}_y}`) + T("El signo menos del primer término indica que un ${M}_z$ positivo comprime las fibras con $y > 0$; un ${M}_y$ positivo tracciona las fibras con $z > 0$.");
      const det = (p, nom) => {
        const t1 = -Mz * p.y / Iz, t2 = My * p.z / Iy, tN = F / A;
        return T(`Punto ${nom}: $z = ${f(p.z)}$, $y = ${f(p.y)}$ (${L}).`) + E(`${F ? `\\frac{N}{A} = \\frac{${f(F)}}{${f(A)}} = ${f(tN)},\\quad ` : ""}-\\frac{{M}_z\\,y}{{I}_z} = -\\frac{(${Mz6})(${f(p.y)})}{${f(Iz)}} = ${f(t1)},\\quad \\frac{{M}_y\\,z}{{I}_y} = \\frac{(${My6})(${f(p.z)})}{${f(Iy)}} = ${f(t2)}`) + E(`{\\sigma}_${nom} = ${F ? `${f(tN)} ` : ""}${t1 < 0 && F ? "" : F ? "+ " : ""}${f(t1)} ${t2 < 0 ? "" : "+ "}${f(t2)} = ${f(p.s)}\\ ${Su}`.replace("+ -", "- "));
      };
      if (max.s > 1e-12) ce += det(max, "A");
      if (min.s < -1e-12) ce += det(min, "B");
    } else {
      const ca = My * Iz + Mz * Iyz, cb = Mz * Iy + My * Iyz;
      ce += T("Con ejes no principales se usa la fórmula general del capítulo:") + E(`{\\sigma}_x = ${F ? "\\frac{N}{A} + " : ""}\\frac{({M}_y {I}_z + {M}_z {I}_{yz})\\,z - ({M}_z {I}_y + {M}_y {I}_{yz})\\,y}{{I}_y {I}_z - {I}_{yz}^2}`) + T("Primero se calculan los coeficientes, que son los mismos para todos los puntos:") + E(`{M}_y {I}_z + {M}_z {I}_{yz} = (${f(My)})(${f(Iz)}) + (${f(Mz)})(${f(Iyz)}) = ${f(ca)}`) + E(`{M}_z {I}_y + {M}_y {I}_{yz} = (${f(Mz)})(${f(Iy)}) + (${f(My)})(${f(Iyz)}) = ${f(cb)}`) + E(`{I}_y {I}_z - {I}_{yz}^2 = (${f(Iy)})(${f(Iz)}) - (${f(Iyz)})^2 = ${f(D)}`);
      const det = (p, nom) => T(`Punto ${nom}: $z = ${f(p.z)}$, $y = ${f(p.y)}$ (${L}).`) + E(`{\\sigma}_${nom} = ${F ? `\\frac{${f(F)}}{${f(A)}} + ` : ""}\\frac{(${f(ca)})(${f(p.z)}) - (${f(cb)})(${f(p.y)})}{${f(D)}} = ${f(p.s)}\\ ${Su}`);
      if (max.s > 1e-12) ce += det(max, "A");
      if (min.s < -1e-12) ce += det(min, "B");
    }
    ce += T(`Unidades: momentos en ${esSI ? "$\\text{N}\\cdot\\text{mm}$, longitudes en $\\text{mm}$ y esfuerzos en $\\text{MPa}$" : "$\\text{kip}\\cdot\\text{in}$, longitudes en $\\text{in}$ y esfuerzos en $\\text{ksi}$"}. La tabla «Esfuerzo en cada vértice» muestra el cálculo en todos los vértices.`);
    P("Esfuerzos máximos", ce);
    if (adm && isFinite(adm.k) && adm.k > 0) {
      const sN = adm.sN, c = adm.ctrl, sb = c.sb;
      let ca = T("Si todas las cargas se multiplican por un factor $k$, la parte de flexión de cada esfuerzo también se multiplica por $k$" + (F ? ", mientras que la parte axial $N/A$ no cambia." : ".") + " Se busca el mayor $k$ con el que ningún punto supera el admisible: a tracción " + `${"$"}{\\sigma}_{adm,t} = ${f(adm.sT)}$` + " y a compresión " + `${"$"}{\\sigma}_{adm,c} = ${f(adm.sC)}$ ${esSI ? "MPa" : "ksi"}.`);
      if (!F && Math.abs(adm.sT - adm.sC) < 1e-12) ca += E(`k = \\frac{{\\sigma}_{adm}}{{\\lvert\\sigma\\rvert}_{máx}} = \\frac{${f(adm.sT)}}{${f(smax)}} = ${f(adm.k)}`); else {
        if (max.s > 1e-12 || R.V.some(v => v.sb > 0)) {
          const sbT = Math.max(...R.V.map(v => v.sb));
          if (sbT > 0) ca += E(`\\text{Tracción:}\\quad ${F ? `${f(sN)} + ` : ""}k\\,(${f(sbT)}) \\le ${f(adm.sT)} \\;\\Rightarrow\\; k \\le ${f((adm.sT - sN) / sbT)}`);
        }
        {
          const sbC = Math.min(...R.V.map(v => v.sb));
          if (sbC < 0) ca += E(`\\text{Compresión:}\\quad ${F ? `${f(sN)} + ` : ""}k\\,(${f(sbC)}) \\ge -${f(adm.sC)} \\;\\Rightarrow\\; k \\le ${f((adm.sC + sN) / -sbC)}`);
        }
        ca += T(`Se toma el menor valor: $k = ${f(adm.k)}$; controla el punto de ${c.tipo === "t" ? "tracción" : "compresión"}.`);
      }
      ca += E(`{M}_{adm} = k\\,M = ${f(adm.k)}\\,(${f(C.M)}) = ${f(C.M * adm.k)}\\ \\text{${Ue.M.replace("·", "}\\cdot\\text{")}}`);
      if (C.modo === "viga") ca += T("Como el momento es proporcional a las cargas, cada carga admisible es $k$ veces la carga dada:") + C.cs.map(cg => E(`{${cg.t}}_{${cg.n},adm} = k\\,{${cg.t}}_{${cg.n}} = ${f(adm.k)}\\,(${f(cg.v)}) = ${f(cg.v * adm.k)}\\ \\text{${cg.t === "q" ? Ue.q : Ue.P}}`)).join("");
      P("Carga admisible", ca);
    }
    let rs = `Eje neutro a $\\beta = ${f(beta)}°$ del eje $z$`;
    if (max.s > 1e-12) rs += `; tracción máxima ${"$"}{\\sigma}_t = ${f(max.s)}\\ ${Su}$ en el punto A`;
    if (min.s < -1e-12) rs += `; compresión máxima ${"$"}{\\sigma}_c = ${f(Math.abs(min.s))}\\ ${Su}$ en el punto B`;
    if (adm && isFinite(adm.k) && adm.k > 0) rs += `; momento admisible ${"$"}{M}_{adm} = ${f(C.M * adm.k)}$ ${Ue.M}`;
    h += `<h3>Resultado</h3>` + T(rs + ".");
    $("solucion").innerHTML = h;
  }

  function enlazar(idR, idV, idB, entrada) {
    const r = $(idR), v = $(idV), b = $(idB);
    let anim = null;
    const stop = () => {
      clearInterval(anim);
      anim = null;
      b.innerHTML = `${beamIcons.play} Animar`;
    };
    stopAnimations.push(stop);
    const sinc = () => {
      const e = entrada();
      if (!e) return;
      r.value = e.value || "0";
      v.value = e.value || "0";
    };
    r.addEventListener("input", () => {
      const e = entrada();
      if (!e) return;
      stop();
      e.value = r.value;
      v.value = r.value;
      calcular();
    });
    v.addEventListener("focus", stop);
    v.addEventListener("input", () => {
      const e = entrada();
      if (!e || !Number.isFinite(v.valueAsNumber)) return;
      e.value = v.value;
      r.value = v.value;
      calcular();
    });
    v.addEventListener("blur", sinc);
    b.onclick = () => {
      if (anim) {
        stop();
        return;
      }
      b.innerHTML = `${beamIcons.stop} Detener`;
      anim = setInterval(() => {
        const e = entrada();
        if (!e) return;
        let t = (parseFloat(e.value) || 0) + 1;
        if (t > 180) t -= 360;
        e.value = t;
        sinc();
        calcular();
      }, 40);
    };
    return sinc;
  }

  const sincAlfa = enlazar("alfaR", "alfaV", "animarA", () => $("alfa"));

  const sincTheta = enlazar("thetaR", "thetaV", "animar", () => $("theta") || $("gamma"));

  function sincronizarDeslizador() {
    sincAlfa();
    sincTheta();
  }

  const PRESETS = {
    p1: {
      uni: "SI",
      tipo: "rect",
      sec: {
        b: 80,
        h: 140
      },
      modo: "viga",
      carga: {
        apoyo: "sa",
        Lv: 1.75,
        xA: 0,
        xB: 1.75,
        alfa: 82.5
      },
      cargas: [ [ "q", 7.5, "abajo", 0, 1.75 ] ]
    },
    p2: {
      uni: "SI",
      tipo: "rect",
      sec: {
        b: 100,
        h: 150
      },
      modo: "viga",
      carga: {
        apoyo: "sa",
        Lv: 2,
        xA: 0,
        xB: 2,
        alfa: 27
      },
      cargas: [ [ "q", 1, "abajo", 0, 2 ] ],
      sadm: 14
    },
    ej: {
      uni: "SI",
      tipo: "rect",
      sec: {
        b: 100,
        h: 200
      },
      modo: "viga",
      carga: {
        apoyo: "sa",
        Lv: 6,
        xA: 0,
        xB: 4.5,
        alfa: 15
      },
      cargas: [ [ "q", 5, "abajo", 0, 4.5 ], [ "F", 12, "abajo", 2 ], [ "F", 8, "abajo", 6 ], [ "F", 3, "arriba", 3.5 ] ]
    },
    p3: {
      uni: "SI",
      tipo: "UPN",
      sec: {
        perfil: "UPN 160",
        alma: "izq"
      },
      modo: "directo",
      carga: {
        M: 2.5,
        theta: 18.435
      }
    },
    p4: {
      uni: "SI",
      tipo: "L4",
      sec: {
        perfil: "L 150×150×14",
        orient: "ai"
      },
      modo: "directo",
      carga: {
        M: 2.5,
        theta: 0
      }
    },
    p7: {
      uni: "SI",
      tipo: "rect",
      sec: {
        b: 55,
        h: 40
      },
      modo: "directo",
      carga: {
        M: 1,
        theta: 45
      },
      sadm: 120
    },
    p8: {
      uni: "SI",
      tipo: "W",
      sec: {
        perfil: "W250×45"
      },
      modo: "directo",
      carga: {
        M: 30,
        theta: 2
      }
    },
    p9: {
      uni: "US",
      tipo: "Lin",
      sec: {
        perfil: "L4×4×1/2",
        orient: "ri"
      },
      modo: "directo",
      carga: {
        M: 12,
        theta: 180
      }
    },
    p10: {
      uni: "US",
      tipo: "Z",
      sec: {
        h: 8,
        b: 4,
        t: 1
      },
      modo: "directo",
      carga: {
        M: 1,
        theta: 180
      },
      sadm: 20
    },
    p11: {
      uni: "SI",
      tipo: "custom",
      rects: [ [ 180, 20, -90, -10 ], [ 20, 100, -10, -70 ] ],
      modo: "directo",
      carga: {
        M: 2,
        theta: 160
      }
    }
  };

  function aplicarPreset(k) {
    const p = PRESETS[k];
    if (!p) return;
    $("unidades").value = p.uni;
    $("tipo").value = p.tipo;
    camposSeccion();
    if (p.sec) for (const [id, v] of Object.entries(p.sec)) {
      const e = $(id);
      if (!e) continue;
      if (id === "perfil") {
        const i = [ ...e.options ].findIndex(o => o.text === v);
        if (i >= 0) e.value = i;
      } else e.value = v;
    }
    if (p.rects) ponerRects(p.rects);
    $("alfa").value = 0;
    ponerModo(p.modo, false);
    if (p.carga) for (const [id, v] of Object.entries(p.carga)) {
      const e = $(id);
      if (e) {
        e.value = v;
        e.dispatchEvent(new Event("change"));
      }
    }
    if (p.cargas) ponerCargas(p.cargas);
    $("axial").value = 0;
    $("sadmT").value = p.sadm ?? "";
    $("sadmC").value = "";
    sincronizarDeslizador();
    actualizarUnidades();
    calcular();
  }

  function actualizarUnidades() {
    const U = UNI[$("unidades").value];
    root.querySelectorAll(".uF").forEach(e => e.textContent = `[${U.F}]`);
    root.querySelectorAll(".uS").forEach(e => e.textContent = `[${U.S}]`);
  }

  root.querySelectorAll(".convencion p, label, .nota, .leyenda > span, .seg .d, .explica p, .sub").forEach(e => {
    if (e.innerHTML.includes("$")) e.innerHTML = conMates(e.innerHTML);
  });

  const UNI_TABLA = {
    W: "SI",
    HE: "SI",
    IPN: "SI",
    UPN: "SI",
    L4: "SI",
    L5: "SI",
    Lin: "US"
  };

  $("tipo").addEventListener("change", () => {
    const req = UNI_TABLA[$("tipo").value];
    if (req && $("unidades").value !== req) {
      $("unidades").value = req;
      camposCarga();
      actualizarUnidades();
    }
    camposSeccion();
    calcular();
  });

  $("unidades").addEventListener("change", () => {
    const req = UNI_TABLA[$("tipo").value];
    if (req && req !== $("unidades").value) $("tipo").value = "rect";
    camposSeccion();
    camposCarga();
    actualizarUnidades();
    calcular();
  });

  function ponerModo(m, recalcular = true) {
    $("modoCarga").value = m;
    root.querySelectorAll("#segModo button").forEach(b => {
      const activo = b.dataset.m === m;
      b.classList.toggle("activo", activo);
      b.setAttribute("aria-pressed", String(activo));
    });
    camposCarga();
    if (recalcular) calcular();
  }

  root.querySelectorAll("#segModo button").forEach(b => b.addEventListener("click", () => ponerModo(b.dataset.m)));

  [ "axial", "sadmT", "sadmC" ].forEach(id => $(id).addEventListener("input", calcular));

  $("alfa").addEventListener("input", () => {
    sincronizarDeslizador();
    calcular();
  });

  $("btnReset").onclick = () => {
    for (const stop of stopAnimations) stop();
    $("preset").value = "";
    $("unidades").value = "SI";
    $("tipo").value = "rect";
    $("alfa").value = "0";
    $("axial").value = "0";
    $("sadmT").value = "";
    $("sadmC").value = "";
    $("detSol").open = false;
    $("detVert").open = false;
    camposSeccion();
    ponerModo("directo", false);
    actualizarUnidades();
    calcular();
  };

  $("btnPrint").onclick = () => {
    $("detSol").open = true;
    $("detVert").open = true;
    window.print();
  };

  $("preset").addEventListener("change", e => {
    if (e.target.value) aplicarPreset(e.target.value);
  });

  camposSeccion();

  ponerModo("directo", false);

  actualizarUnidades();

  calcular();

  return () => {
    for (const stop of stopAnimations) stop();
  };
}
