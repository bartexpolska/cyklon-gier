const Burza = (() => {
  const SZ = 0.42;
  const WY = 0.63;
  const PODGLAD = 24;
  const OSTRZENIE = 1.6;
  const spokojnie = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const plotnoNieba = document.getElementById("niebo");
  const plotnoKart = document.getElementById("karty");
  const gn = plotnoNieba.getContext("webgl2", { antialias: false, alpha: false });
  const gk = plotnoKart.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true });

  const kamera = { x: 0, y: 2.6, z: 16, cel: 3.1, myszX: 0, myszY: 0 };
  const stan = { moc: 0, celMocy: 0, blysk: 0, piorun: 0, ziarno: 1, scisk: 0, czas: 0 };
  let karty = [];
  let poNumerze = [];
  let pojemnosc = 0;
  let zajete = 0;
  let chronione = new Set();
  let losowanie = null;
  let pauza = false;
  let poprzednio = 0;

  const vsNiebo = `#version 300 es
  in vec2 p; out vec2 uv;
  void main(){ uv = p; gl_Position = vec4(p, 0., 1.); }`;

  const fsNiebo = `#version 300 es
  precision highp float;
  in vec2 uv; out vec4 kolor;
  uniform vec3 oko; uniform vec3 os; uniform vec2 kadr;
  uniform float t, obrot, moc, blysk, piorun, ziarno, scisk;
  float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
    return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ float s = 0., a = .5; for(int i=0;i<5;i++){ s += a*n(p); p = mat2(1.6,1.2,-1.2,1.6)*p; a *= .5; } return s; }
  mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c,-s,s,c); }
  float lej(float y){ float q = clamp(y / 9., 0., 1.3); return .35 + 5.4 * pow(q, 1.7) * (1. - .35 * scisk); }
  void main(){
    vec3 prawo = normalize(cross(os, vec3(0,1,0)));
    vec3 gora = cross(prawo, os);
    vec3 d = normalize(os + prawo * uv.x * kadr.x + gora * uv.y * kadr.y);
    vec3 noc = vec3(.055,.098,.115), srodek = vec3(.235,.365,.375), jasny = vec3(.56,.66,.60);
    vec3 zorza = vec3(1.,.71,.42);
    vec3 c;
    float ciemno = 1. - .42 * moc;
    if (d.y > 0.) {
      vec2 q = oko.xz + d.xz * (10.5 - oko.y) / max(d.y, .012);
      float r = length(q);
      vec2 w = rot(obrot * .16 + 7. / (r * .22 + 1.)) * q;
      float a = fbm(w * .16 + 3.);
      float b = fbm(w * .42 + a * 2.6);
      float g = mix(a * .62 + b * .5, .56, smoothstep(22., 75., r));
      c = mix(noc, srodek, smoothstep(.28, .72, g));
      c = mix(c, jasny, smoothstep(.62, .92, g) * .75);
      c *= mix(.62, 1., smoothstep(0., 13., r)) * ciemno;
      float brzeg = exp(-d.y * 8.5);
      c = mix(c, zorza * (.66 + .4 * n(vec2(d.x * 3., t * .05))), brzeg * (.92 - .3 * moc));
      c += zorza * .16 * exp(-d.y * 3.) * smoothstep(.45, .8, g);
      c += vec3(.75,.88,1.) * blysk * (.22 + .8 * smoothstep(.35, .8, g)) * exp(-r * .025);
    } else {
      vec2 q = oko.xz - d.xz * oko.y / min(d.y, -.004);
      float r = length(q);
      float traw = mix(fbm(q * vec2(.5, 1.5)), .5, smoothstep(10., 40., r));
      c = mix(vec3(.045,.07,.072), vec3(.13,.16,.135), traw);
      c = mix(c, zorza * .62, exp(d.y * 34.) * .8);
      c *= ciemno;
      vec2 k = rot(-obrot * .5 + 2.5 / (r + .6)) * q;
      float pyl = fbm(k * .9) * exp(-r * r * .06);
      c = mix(c, vec3(.52,.44,.35) * ciemno, clamp(pyl * 1.25, 0., .8));
      c += vec3(.6,.75,.9) * blysk * .3 * exp(-r * .05);
    }
    float s = -oko.z / d.z;
    vec3 m = oko + d * s;
    if (m.y > -.2 && m.y < 11.) {
      float R = lej(m.y) * .82 + .18;
      float x = m.x / R;
      float kat = asin(clamp(x, -1., 1.));
      float smugi = fbm(vec2(kat * 1.7 - obrot * .7, m.y * 1.5 - kat * .7 + obrot * .25));
      float gest = smoothstep(1.15, .35, abs(x)) * (.25 + .85 * smugi) * smoothstep(11., 6., m.y);
      vec3 dym = mix(vec3(.10,.145,.155), vec3(.55,.52,.44), smoothstep(-.6, 1., x) * .55 * smugi);
      c = mix(c, dym * ciemno, clamp(gest * .88, 0., .9));
      c += vec3(.8,.9,1.) * blysk * gest * .3;
    }
    if (piorun > 0.) {
      float y = d.y;
      float sx = (h(vec2(ziarno, 2.)) - .5) * 1.1;
      float tor = sx + (n(vec2(y * 9., ziarno)) - .5) * .28 + (n(vec2(y * 34., ziarno + 4.)) - .5) * .07;
      float od = abs(d.x - tor);
      float maska = step(-.01, y);
      float gal = sx + (y - .22) * (h(vec2(ziarno, 9.)) > .5 ? 1.1 : -1.1) + (n(vec2(y * 26., ziarno + 8.)) - .5) * .12;
      float og = abs(d.x - gal);
      float swiatlo = .0022 / (od + .0007) + step(y, .22) * .0009 / (og + .0007);
      c += vec3(.86,.93,1.) * min(swiatlo, 3.) * maska * piorun;
    }
    c *= 1. - .28 * dot(uv * .72, uv * .72);
    c += (h(uv * 917. + t) - .5) * .018;
    kolor = vec4(c, 1.);
  }`;

  const vsKart = `#version 300 es
  in vec2 p; in vec3 poz; in vec3 obr; in vec4 dane; in float ostrosc;
  uniform mat4 vp; uniform vec3 oko; uniform vec2 atlas; uniform vec2 pole;
  out vec2 uv; out vec2 lok; out float hd; out vec3 norm; out float dal; out float jas; out float ost;
  void main(){
    ost = ostrosc;
    float s = dane.x;
    vec3 v = vec3(p * vec2(${SZ}, ${WY}) * s, 0.);
    float c = cos(obr.z), n = sin(obr.z);
    v.xy = mat2(c, n, -n, c) * v.xy;
    c = cos(obr.y); n = sin(obr.y);
    v = vec3(v.x, c * v.y - n * v.z, n * v.y + c * v.z);
    vec3 m = vec3(0., -n, c);
    c = cos(obr.x); n = sin(obr.x);
    v = vec3(c * v.x + n * v.z, v.y, -n * v.x + c * v.z);
    norm = vec3(c * m.x + n * m.z, m.y, -n * m.x + c * m.z);
    vec3 w = v + poz;
    lok = p + .5;
    vec2 u = vec2(lok.x, 1. - lok.y);
    if (dot(norm, oko - w) < 0.) { u.x = 1. - u.x; norm = -norm; }
    hd = dane.z;
    if (hd >= 0.) uv = (vec2(mod(hd, 4.), floor(hd / 4.)) + u) / vec2(4., 2.);
    else {
      float kol = floor(1. / pole.x + .5);
      uv = (vec2(mod(dane.y, kol), floor(dane.y / kol)) + mix(vec2(.012), vec2(.988), u)) * pole;
    }
    dal = distance(oko, w);
    jas = dane.w;
    gl_Position = vp * vec4(w, 1.);
  }`;

  const fsKart = `#version 300 es
  precision highp float;
  in vec2 uv; in vec2 lok; in float hd; in vec3 norm; in float dal; in float jas; in float ost;
  uniform sampler2D male, duze, podglad; uniform float blysk, moc;
  out vec4 kolor;
  void main(){
    vec2 b = abs(lok - .5) * vec2(${SZ}, ${WY}) - vec2(${SZ}, ${WY}) * .5 + .022;
    if (length(max(b, 0.)) > .022) discard;
    vec3 mala = mix(texture(podglad, uv).rgb, texture(male, uv).rgb, ost);
    vec3 c = hd >= 0. ? texture(duze, uv).rgb : mala;
    float cieplo = max(dot(norm, normalize(vec3(.8, .15, -.25))), 0.);
    float przod = max(dot(norm, normalize(vec3(-.25, .35, 1.))), 0.);
    vec3 sw = vec3(.34,.42,.44) + vec3(.78,.84,.84) * przod + vec3(1.,.66,.36) * cieplo * .9;
    sw *= 1. - .3 * moc;
    sw += vec3(.9,.97,1.) * blysk * 1.1;
    c = c * mix(sw, vec3(1.04), jas);
    float mgla = (1. - jas) * smoothstep(13., 27., dal) * .55;
    c = mix(c, vec3(.17,.25,.265), mgla);
    kolor = vec4(c, 1.);
  }`;

  function program(gl, vs, fs) {
    const pr = gl.createProgram();
    for (const [typ, kod] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(typ);
      gl.shaderSource(s, kod);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(pr, s);
    }
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
    gl.useProgram(pr);
    return { pr, u: new Proxy({}, { get: (o, k) => (o[k] ??= gl.getUniformLocation(pr, k)) }) };
  }

  const niebo = program(gn, vsNiebo, fsNiebo);
  gn.bindBuffer(gn.ARRAY_BUFFER, gn.createBuffer());
  gn.bufferData(gn.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gn.STATIC_DRAW);
  gn.enableVertexAttribArray(gn.getAttribLocation(niebo.pr, "p"));
  gn.vertexAttribPointer(gn.getAttribLocation(niebo.pr, "p"), 2, gn.FLOAT, false, 0, 0);

  const talia = program(gk, vsKart, fsKart);
  gk.bindBuffer(gk.ARRAY_BUFFER, gk.createBuffer());
  gk.bufferData(gk.ARRAY_BUFFER, new Float32Array([-.5, -.5, .5, -.5, -.5, .5, .5, .5]), gk.STATIC_DRAW);
  const ap = gk.getAttribLocation(talia.pr, "p");
  gk.enableVertexAttribArray(ap);
  gk.vertexAttribPointer(ap, 2, gk.FLOAT, false, 0, 0);
  const buforKart = gk.createBuffer();
  gk.enable(gk.DEPTH_TEST);

  let bufor;
  let kolumny;
  let komorka;
  let odswiezMipy = false;
  let texMale;
  let texDuze;
  let texPodglad;
  let petla = false;

  function ustawTeksture(jednostka, tex, w, h, poziomy) {
    gk.activeTexture(gk.TEXTURE0 + jednostka);
    gk.bindTexture(gk.TEXTURE_2D, tex);
    gk.texStorage2D(gk.TEXTURE_2D, poziomy, gk.RGBA8, w, h);
    gk.texParameteri(gk.TEXTURE_2D, gk.TEXTURE_MIN_FILTER, gk.LINEAR_MIPMAP_LINEAR);
    gk.texParameteri(gk.TEXTURE_2D, gk.TEXTURE_WRAP_S, gk.CLAMP_TO_EDGE);
    gk.texParameteri(gk.TEXTURE_2D, gk.TEXTURE_WRAP_T, gk.CLAMP_TO_EDGE);
    const af = gk.getExtension("EXT_texture_filter_anisotropic");
    if (af) gk.texParameterf(gk.TEXTURE_2D, af.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  }

  function przygotuj(gry, najwiecej = gry.length) {
    pojemnosc = Math.min(gry.length, najwiecej + 8);
    zajete = 0;
    chronione = new Set();
    const maks = Math.min(gk.getParameter(gk.MAX_TEXTURE_SIZE), 8192);
    let wiersze;
    for (const w of [128, 96, 64, 48]) {
      komorka = w;
      kolumny = Math.floor(maks / w);
      wiersze = Math.ceil(pojemnosc / kolumny);
      if (wiersze * w * 1.5 <= maks) break;
    }
    const szer = kolumny * komorka;
    const wys = Math.max(wiersze, 1) * komorka * 1.5;
    gk.deleteTexture(texMale);
    gk.deleteTexture(texDuze);
    gk.deleteTexture(texPodglad);
    texPodglad = gk.createTexture();
    texMale = gk.createTexture();
    texDuze = gk.createTexture();
    ustawTeksture(0, texMale, szer, wys, 4);
    ustawTeksture(1, texDuze, 2048, 1536, 6);
    ustawTeksture(2, texPodglad, kolumny * PODGLAD, Math.max(wiersze, 1) * PODGLAD * 1.5, 1);
    gk.uniform1i(talia.u.male, 0);
    gk.uniform1i(talia.u.duze, 1);
    gk.uniform1i(talia.u.podglad, 2);
    gk.uniform2f(talia.u.pole, komorka / szer, komorka * 1.5 / wys);
    bufor = new Float32Array(pojemnosc * 11);
    gk.bindBuffer(gk.ARRAY_BUFFER, buforKart);
    gk.bufferData(gk.ARRAY_BUFFER, bufor.byteLength, gk.DYNAMIC_DRAW);
    [["poz", 3, 0], ["obr", 3, 12], ["dane", 4, 24], ["ostrosc", 1, 40]].forEach(([nazwa, ile, od]) => {
      const a = gk.getAttribLocation(talia.pr, nazwa);
      gk.enableVertexAttribArray(a);
      gk.vertexAttribPointer(a, ile, gk.FLOAT, false, 44, od);
      gk.vertexAttribDivisor(a, 1);
    });
    karty = gry.map((gra, i) => ({
      gra, pole: -1, gotowa: false, pelna: false, ostrosc: 0, wPuli: true, p: 0, h: Math.random(), celH: 0.5,
      kat: Math.random() * 6.283, tempo: 0.8 + Math.random() * 0.4,
      rozrzut: (Math.random() - 0.35) * 1.1, przechyl: (Math.random() - 0.5) * 0.7,
      faza: Math.random() * 6.283, odrzut: null, final: 0, hd: -1, celW: 0, wyr: 0,
    }));
    poNumerze = karty.slice();
    for (let i = karty.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [karty[i], karty[j]] = [karty[j], karty[i]];
    }
    ustawPule(() => true);
    pauza = false;
    if (!petla) requestAnimationFrame(klatka);
    petla = true;
  }

  function wolnePole() {
    if (zajete < pojemnosc) return zajete++;
    const oddaje = karty.find((k) => k.gotowa && !k.wPuli && !chronione.has(k)) ?? karty.find((k) => k.gotowa && !chronione.has(k));
    const { pole } = oddaje;
    Object.assign(oddaje, { pole: -1, gotowa: false, pelna: false, ostrosc: 0, p: 0 });
    return pole;
  }

  function wstaw(k, jednostka, tex, szer, obraz) {
    if (k.pole < 0) k.pole = wolnePole();
    gk.activeTexture(gk.TEXTURE0 + jednostka);
    gk.bindTexture(gk.TEXTURE_2D, tex);
    gk.texSubImage2D(gk.TEXTURE_2D, 0, (k.pole % kolumny) * szer, Math.floor(k.pole / kolumny) * szer * 1.5, gk.RGBA, gk.UNSIGNED_BYTE, obraz);
  }

  function wgrajPodglad(nr, obraz) {
    const k = poNumerze[nr];
    if (k.gotowa) return;
    wstaw(k, 2, texPodglad, PODGLAD, obraz);
    k.gotowa = true;
  }

  function wgraj(nr, obraz) {
    const k = poNumerze[nr];
    wstaw(k, 0, texMale, komorka, obraz);
    if (!k.gotowa) k.ostrosc = 1;
    k.gotowa = true;
    k.pelna = true;
    odswiezMipy = true;
  }

  function wgrajDuza(miejsce, obraz) {
    gk.activeTexture(gk.TEXTURE1);
    gk.bindTexture(gk.TEXTURE_2D, texDuze);
    gk.texSubImage2D(gk.TEXTURE_2D, 0, (miejsce % 4) * 512, Math.floor(miejsce / 4) * 768, gk.RGBA, gk.UNSIGNED_BYTE, obraz);
    gk.generateMipmap(gk.TEXTURE_2D);
  }

  function podswietl(warunek) {
    for (const k of karty) k.celW = !warunek || !k.wPuli ? 0 : warunek(k.gra) ? 1 : -1;
  }

  function ustawPule(warunek, zWyrzutem = false) {
    const pula = [];
    for (const k of karty) {
      const byla = k.wPuli;
      k.wPuli = warunek(k.gra);
      if (zWyrzutem && !spokojnie && byla && !k.wPuli && k.gotowa) wyrzuc(k);
      else if (k.wPuli && k.odrzut) Object.assign(k, { odrzut: null, p: 0 });
      if (k.wPuli) pula.push(k);
    }
    pula.forEach((k, i) => { k.celH = Math.pow((i + 0.5) / pula.length, 0.62); });
    stan.skala = Math.min(2.3, Math.max(1, Math.pow(850 / Math.max(Math.min(pula.length, pojemnosc), 1), 0.36)));
    return pula.length;
  }

  function uderz(moc = 1) {
    stan.blysk = moc;
    stan.piorun = moc;
    stan.ziarno = 1 + Math.random() * 90;
    Dzwiek.grzmot(moc);
  }

  function wyrzuc(k) {
    const m = miejsceWLeju(k);
    const sila = 5 + Math.random() * 7;
    k.odrzut = {
      x: k.x ?? m.x, y: k.y ?? m.y, z: k.z ?? m.z,
      vx: Math.sin(k.kat + 1.1) * sila, vy: 2 + Math.random() * 6, vz: Math.cos(k.kat + 1.1) * sila,
      a: 0, w: (Math.random() - 0.5) * 14,
    };
  }

  function rozwiej() {
    for (const k of karty) if (!k.odrzut) wyrzuc(k);
    uderz(0.9);
  }

  const plynnie = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  function miejsceWLeju(k) {
    const r = (0.42 + 5.4 * Math.pow(k.h, 1.7)) * (1 - 0.35 * stan.scisk) + k.rozrzut * (0.25 + k.h);
    return {
      x: Math.sin(k.kat) * r,
      y: 0.35 + k.h * 8.4 + Math.sin(stan.czas * 0.7 + k.faza) * 0.16,
      z: Math.cos(k.kat) * r,
    };
  }

  function losuj(pula, zwyciezca, naLicznik) {
    const wybrane = karty.filter((k) => k.wPuli);
    const karta = wybrane.find((k) => k.gra.id === zwyciezca.id);
    const reszta = wybrane.filter((k) => k !== karta).sort(() => Math.random() - 0.5);
    const finalisci = [karta, ...reszta.slice(0, 7)];
    chronione = new Set(finalisci);
    const startowy = reszta.length > 7 ? 0 : 3;
    return {
      finalisci: finalisci.map((k) => k.gra),
      start() {
        return new Promise((koniec) => {
          finalisci.forEach((k, i) => { k.miejsce = i; k.hd = -1; });
          const kolejnosc = finalisci.slice().sort(() => Math.random() - 0.5);
          kolejnosc.forEach((k, i) => { k.pozycja = i / kolejnosc.length; });
          losowanie = {
            t: startowy, n: wybrane.length, zywe: wybrane.length, reszta: reszta.slice(7), finalisci, karta,
            etapy: [1.3, 2.4, 3.4, 4.4].filter((e) => e > startowy), ciecia: [[5.9, 4], [6.9, 2], [7.8, 1]], obrot: 0, koniec, naLicznik,
          };
          naLicznik(wybrane.length);
        });
      },
    };
  }

  function duzaGotowa(nrFinalisty) {
    const k = losowanie?.finalisci[nrFinalisty];
    if (k) k.hd = nrFinalisty;
  }

  function krokLosowania(dt) {
    const l = losowanie;
    l.t += dt;
    stan.celMocy = l.t < 7.8 ? 1 : 0.35;
    while (l.etapy.length && l.t > l.etapy[0]) { l.etapy.shift(); uderz(0.8); }
    if (l.reszta.length && l.t > 1.3) {
      const u = plynnie(1.3, 4.5, l.t);
      const ma = Math.round(Math.pow(l.n, 1 - u) * Math.pow(8, u)) - 8;
      while (l.reszta.length > ma) wyrzuc(l.reszta.pop());
      const zywe = l.reszta.length + l.finalisci.length;
      if (zywe !== l.zywe) l.naLicznik(l.zywe = zywe);
    }
    while (l.ciecia.length && l.t > l.ciecia[0][0]) {
      const [, ile] = l.ciecia.shift();
      const odpada = l.finalisci.slice(ile).filter((k) => !k.odrzut);
      if (odpada.length) {
        odpada.forEach(wyrzuc);
        uderz(1);
        l.naLicznik(l.zywe = ile);
      }
    }
    const pierscien = plynnie(4.3, 5.4, l.t);
    l.obrot += dt * (2.6 - 1.7 * plynnie(4.5, 7.8, l.t));
    for (const k of l.finalisci) k.final = pierscien;
    l.przylot = plynnie(7.9, 9.1, l.t);
    if (l.t > 9.15) zakoncz();
  }

  function zakoncz() {
    if (!losowanie) return;
    const { koniec } = losowanie;
    losowanie = null;
    pauza = true;
    stan.celMocy = 0;
    koniec();
  }

  function wznow() {
    for (const k of karty) { k.odrzut = null; k.final = 0; k.p = 0; k.hd = -1; }
    stan.moc = stan.celMocy = stan.scisk = stan.blysk = stan.piorun = 0;
    pauza = false;
  }

  function macierz(oko, os, fx, fy) {
    const dl = Math.hypot(os[0], os[2]);
    const r = [-os[2] / dl, 0, os[0] / dl];
    const g = [r[1] * os[2] - r[2] * os[1], r[2] * os[0] - r[0] * os[2], r[0] * os[1] - r[1] * os[0]];
    const kropka = (a) => a[0] * oko[0] + a[1] * oko[1] + a[2] * oko[2];
    const bl = 0.1, da = 80, A = (da + bl) / (bl - da), B = 2 * da * bl / (bl - da);
    const dr = -kropka(r), dg = -kropka(g), dz = kropka(os);
    return new Float32Array([
      r[0] / fx, g[0] / fy, -os[0] * A, os[0],
      r[1] / fx, g[1] / fy, -os[1] * A, os[1],
      r[2] / fx, g[2] / fy, -os[2] * A, os[2],
      dr / fx, dg / fy, dz * A + B, -dz,
    ]);
  }

  function rozmiar() {
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    const w = innerWidth, h = innerHeight;
    plotnoKart.width = w * dpr;
    plotnoKart.height = h * dpr;
    const ogr = Math.min(1, 1000 / Math.max(w, h));
    plotnoNieba.width = w * ogr;
    plotnoNieba.height = h * ogr;
    gk.viewport(0, 0, plotnoKart.width, plotnoKart.height);
    gn.viewport(0, 0, plotnoNieba.width, plotnoNieba.height);
  }

  function klatka(teraz) {
    requestAnimationFrame(klatka);
    const minelo = (teraz - poprzednio) / 1000 || 0.016;
    const dt = Math.min(0.05, minelo);
    poprzednio = teraz;
    if (pauza) return;
    const ruch = spokojnie ? 0 : 1;
    stan.czas += dt * ruch;
    if (losowanie) krokLosowania(Math.min(0.25, minelo));
    if (pauza) return;
    stan.moc += (stan.celMocy - stan.moc) * (1 - Math.exp(-dt * 1.8));
    stan.scisk += ((losowanie ? 1 : 0) - stan.scisk) * (1 - Math.exp(-dt * 0.9));
    stan.blysk *= Math.exp(-dt * 5);
    stan.piorun = stan.piorun < 0.03 ? 0 : stan.piorun * Math.exp(-dt * 7);
    stan.obrot = (stan.obrot || 0) + dt * ruch * (0.55 + stan.moc * 3.2);
    Dzwiek.sila(losowanie ? stan.moc : 0);

    const prop = innerWidth / innerHeight;
    const odl = (16 - 3.6 * stan.moc) * Math.max(1, 0.95 / prop);
    const drzenie = stan.moc * 0.035 * ruch;
    kamera.x += (kamera.myszX * 1.6 + Math.sin(stan.czas * 0.13) * 0.8 - kamera.x) * dt * 2;
    kamera.y += (2.6 + kamera.myszY * 0.9 - 0.4 * stan.moc - kamera.y) * dt * 2;
    const oko = [kamera.x + (Math.random() - 0.5) * drzenie, kamera.y + (Math.random() - 0.5) * drzenie, odl];
    const cel = losowanie ? 3.1 + 0.2 * stan.moc : 3.1;
    const dl = Math.hypot(oko[0], cel - oko[1], oko[2]);
    const os = [-oko[0] / dl, (cel - oko[1]) / dl, -oko[2] / dl];
    const fy = Math.tan(0.4);
    const fx = fy * prop;

    gn.uniform3fv(niebo.u.oko, oko);
    gn.uniform3fv(niebo.u.os, os);
    gn.uniform2f(niebo.u.kadr, fx, fy);
    for (const [nazwa, w] of [["t", stan.czas], ["obrot", stan.obrot], ["moc", stan.moc], ["blysk", stan.blysk], ["piorun", stan.piorun], ["ziarno", stan.ziarno], ["scisk", stan.scisk]]) gn.uniform1f(niebo.u[nazwa], w);
    gn.drawArrays(gn.TRIANGLES, 0, 3);

    let n = 0;
    for (const k of karty) {
      const celP = k.gotowa && (k.wPuli || k.odrzut) ? 1 : 0;
      k.wyr += (k.celW - k.wyr) * (1 - Math.exp(-dt * 7));
      k.p += (celP - k.p) * (1 - Math.exp(-dt * (celP ? 2.4 : 5)));
      k.h += (k.celH - k.h) * (1 - Math.exp(-dt * 1.6));
      k.kat += dt * ruch * k.tempo * (0.16 + 0.34 * (1 - k.h)) * (1 + stan.moc * 6.5);
      if (k.pelna && k.ostrosc < 1) k.ostrosc = Math.min(1, k.ostrosc + dt / OSTRZENIE);
      if (k.p < 0.01) continue;
      let x, y, z, rx, ry, rz, s = k.p * stan.skala * (1 + (k.wyr > 0 ? 0.3 : 0.6) * k.wyr), jas = Math.max(0, k.wyr) * 0.55;
      if (k.odrzut) {
        const o = k.odrzut;
        o.vy -= 11 * dt;
        o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; o.a += o.w * dt;
        if (o.y < -1.2) continue;
        ({ x, y, z } = o);
        rx = k.kat + o.a; ry = o.a * 0.7; rz = o.a * 0.4;
        s *= 1 + k.final * 1.2;
      } else {
        ({ x, y, z } = miejsceWLeju(k));
        rx = k.kat; ry = 0.12 + k.h * 0.4; rz = k.przechyl * (0.5 + stan.moc * 0.6);
        if (k.final > 0) {
          const f = k.final, a = k.pozycja * 6.2832 + losowanie.obrot;
          const R = 3.9;
          x += (Math.sin(a) * R - x) * f;
          y += (3.75 + Math.sin(stan.czas * 1.4 + k.faza) * 0.12 - y) * f;
          z += (Math.cos(a) * R + 2.4 - z) * f;
          const roznica = Math.atan2(Math.sin(a - rx), Math.cos(a - rx));
          rx += roznica * f; ry *= 1 - f; rz *= 1 - f * 0.85;
          s += (3.7 - s) * f;
          jas = f * 0.7;
          if (k === losowanie.karta && losowanie.przylot > 0) {
            const g = losowanie.przylot;
            x += (oko[0] + os[0] * 3.1 - x) * g;
            y += (oko[1] + os[1] * 3.1 - y) * g;
            z += (oko[2] + os[2] * 3.1 - z) * g;
            const prosto = Math.atan2(oko[0] - x, oko[2] - z);
            rx = rx + (Math.atan2(Math.sin(prosto - rx), Math.cos(prosto - rx)) + 12.566) * g;
            jas += (1 - jas) * g;
            rz *= 1 - g;
          }
        }
        k.x = x; k.y = y; k.z = z;
      }
      bufor.set([x, y, z, rx, ry, rz, s, k.pole, k.hd, jas, plynnie(0, 1, k.ostrosc)], n * 11);
      n++;
    }

    gk.clearColor(0, 0, 0, 0);
    gk.clear(gk.COLOR_BUFFER_BIT | gk.DEPTH_BUFFER_BIT);
    if (odswiezMipy) {
      gk.activeTexture(gk.TEXTURE0);
      gk.bindTexture(gk.TEXTURE_2D, texMale);
      gk.generateMipmap(gk.TEXTURE_2D);
      odswiezMipy = false;
    }
    gk.uniformMatrix4fv(talia.u.vp, false, macierz(oko, os, fx, fy));
    gk.uniform3fv(talia.u.oko, oko);
    gk.uniform1f(talia.u.blysk, stan.blysk);
    gk.uniform1f(talia.u.moc, stan.moc);
    gk.bufferSubData(gk.ARRAY_BUFFER, 0, bufor, 0, n * 11);
    gk.drawArraysInstanced(gk.TRIANGLE_STRIP, 0, 4, n);
  }

  addEventListener("resize", rozmiar);
  addEventListener("pointermove", (e) => {
    kamera.myszX = e.clientX / innerWidth * 2 - 1;
    kamera.myszY = 1 - e.clientY / innerHeight * 2;
  });
  rozmiar();

  return {
    przygotuj, rozwiej, wgraj, wgrajPodglad, wgrajDuza, duzaGotowa, ustawPule, podswietl, uderz, losuj, zakoncz, wznow, spokojnie,
    napiecie(moc) { stan.celMocy = moc; },
    zatrzymaj() { pauza = true; Dzwiek.sila(0); },
    czyGotowa: (nr) => poNumerze[nr].gotowa,
    czyPelna: (nr) => poNumerze[nr].pelna,
    podglad: PODGLAD,
    get komorka() { return komorka; },
  };
})();
