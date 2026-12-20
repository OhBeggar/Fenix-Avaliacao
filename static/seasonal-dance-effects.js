/*! Fênix · efeitos sazonais — JS puro, sem dependências.
    Uso: <section class="hero hero-seasonal" data-season="natal"> … </section>
    Trocar o data-season troca o efeito na hora. */

// @bloco base
(function (win, doc) {
  'use strict';
  if (win.FenixSeason) return;

  var seasons = {};
  var heroes = [];
  var TAU = Math.PI * 2;
  var reduceMq = win.matchMedia
    ? win.matchMedia('(prefers-reduced-motion: reduce)')
    : { matches: false };

  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(list) { return list[(Math.random() * list.length) | 0]; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function isDark(el) {
    return doc.documentElement.getAttribute('data-theme') === 'dark'
      || Boolean(el && el.classList.contains('journey-hero'));
  }

  function Hero(el) {
    var self = this;
    this.el = el;
    this.cfg = null;
    this.canvas = null;
    this.decor = [];
    this.raf = 0;
    this.last = 0;
    this.visible = true;
    this.fx = {
      w: 0, h: 0, time: 0, dark: false, ctx: null, items: [], state: {},
      pointer: { x: 0, y: 0, active: false },
      rand: rand, pick: pick, clamp: clamp, TAU: TAU
    };

    this.tick = function (now) {
      var fx = self.fx;
      var dt = Math.min((now - self.last) / 1000, 0.05);
      self.last = now;
      fx.time += dt;
      self.clear();
      self.cfg.frame(fx, dt);
      self.raf = win.requestAnimationFrame(self.tick);
    };

    // Troca de tema sazonal ou pausa de movimento
    new MutationObserver(function () { self.apply(); })
      .observe(el, { attributes: true, attributeFilter: ['data-season'] });
    new MutationObserver(function () { self.sync(); })
      .observe(el, { attributes: true, attributeFilter: ['data-season-motion'] });
    // Claro/escuro: redesenha o quadro parado
    new MutationObserver(function () { self.sync(); })
      .observe(doc.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    // Só anima enquanto o topo está na tela
    if ('IntersectionObserver' in win) {
      new IntersectionObserver(function (entries) {
        var entry = entries[0];
        if (entry) { self.visible = entry.isIntersecting; self.sync(); }
      }).observe(el);
    }
    if ('ResizeObserver' in win) {
      new ResizeObserver(function () { self.resize(); }).observe(el);
    }

    el.addEventListener('pointermove', function (e) {
      var r = el.getBoundingClientRect();
      self.fx.pointer.x = e.clientX - r.left;
      self.fx.pointer.y = e.clientY - r.top;
      self.fx.pointer.active = true;
    });
    el.addEventListener('pointerleave', function () { self.fx.pointer.active = false; });
    el.addEventListener('pointerdown', function (e) {
      if (!self.cfg || !self.cfg.burst || self.motionOff()) return;
      if (e.target.closest && e.target.closest('.season-replay, [data-season-replay]')) return;
      var r = el.getBoundingClientRect();
      self.cfg.burst(self.fx, e.clientX - r.left, e.clientY - r.top);
    });
    el.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('.season-replay, [data-season-replay]')) self.replay();
    });

    this.apply();
  }

  Hero.prototype.motionOff = function () {
    return reduceMq.matches || this.el.getAttribute('data-season-motion') === 'off';
  };

  Hero.prototype.clear = function () {
    var fx = this.fx;
    fx.dark = isDark(this.el);
    fx.ctx.globalCompositeOperation = 'source-over';
    fx.ctx.globalAlpha = 1;
    fx.ctx.clearRect(0, 0, fx.w, fx.h);
  };

  Hero.prototype.teardown = function () {
    win.cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (this.canvas) this.canvas.remove();
    this.decor.forEach(function (node) { node.remove(); });
    this.canvas = null;
    this.decor = [];
    this.cfg = null;
    this.ready = false;
  };

  Hero.prototype.apply = function () {
    var self = this;
    this.teardown();
    var cfg = seasons[this.el.getAttribute('data-season') || ''];
    if (!cfg) return;
    this.cfg = cfg;

    var canvas = doc.createElement('canvas');
    canvas.className = 'season-fx';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.setAttribute('data-layer', cfg.layer || 'back');
    this.el.appendChild(canvas);
    this.canvas = canvas;
    this.fx.ctx = canvas.getContext('2d');

    // Enfeites em HTML (bandeirinhas, neve na foto…), sempre aria-hidden
    if (cfg.decor) {
      cfg.decor(function (selector, html) {
        var host = selector ? self.el.querySelector(selector) : self.el;
        if (!host) return;
        var box = doc.createElement('div');
        box.className = 'season-decor';
        box.setAttribute('aria-hidden', 'true');
        box.innerHTML = html;
        host.appendChild(box);
        self.decor.push(box);
      });
    }

    this.fx.items = [];
    this.fx.state = {};
    this.fx.time = 0;
    this.resize();
    if (cfg.init) cfg.init(this.fx);
    this.ready = true;
    this.sync();
  };

  Hero.prototype.resize = function () {
    if (!this.canvas) return;
    var fx = this.fx;
    var dpr = Math.min(win.devicePixelRatio || 1, 2);
    fx.w = this.el.clientWidth;
    fx.h = this.el.clientHeight;
    this.canvas.width = Math.round(fx.w * dpr);
    this.canvas.height = Math.round(fx.h * dpr);
    fx.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.ready && !this.raf) this.drawStill();
  };

  Hero.prototype.drawStill = function () {
    this.clear();
    if (this.cfg.still) this.cfg.still(this.fx);
  };

  // Liga, pausa ou congela conforme a situação
  Hero.prototype.sync = function () {
    if (!this.ready) return;
    var run = !this.motionOff() && this.visible && !doc.hidden;
    if (run && !this.raf) {
      this.last = win.performance.now();
      this.raf = win.requestAnimationFrame(this.tick);
    } else if (!run) {
      win.cancelAnimationFrame(this.raf);
      this.raf = 0;
      if (this.motionOff()) this.drawStill(); // movimento reduzido: um quadro parado
    }
  };

  Hero.prototype.replay = function () {
    if (!this.cfg || !this.cfg.burst || this.motionOff()) return;
    var fx = this.fx;
    var self = this;
    [0, 180, 360].forEach(function (delay) {
      win.setTimeout(function () {
        if (self.cfg && self.cfg.burst) {
          self.cfg.burst(fx, rand(0.3, 0.9) * fx.w, rand(0.2, 0.6) * fx.h);
        }
      }, delay);
    });
  };

  function syncAll() { heroes.forEach(function (hero) { hero.sync(); }); }
  doc.addEventListener('visibilitychange', syncAll);
  if (reduceMq.addEventListener) reduceMq.addEventListener('change', syncAll);

  win.FenixSeason = {
    register: function (name, cfg) {
      seasons[name] = cfg;
      heroes.forEach(function (hero) {
        if (hero.el.getAttribute('data-season') === name) hero.apply();
      });
    },
    start: function (root) {
      var scope = root || doc;
      var list = [];
      if (scope.matches && scope.matches('.hero-seasonal')) list.push(scope);
      Array.prototype.push.apply(list, scope.querySelectorAll('.hero-seasonal'));
      Array.prototype.forEach.call(list, function (el) {
        if (el.__fenixSeason) return;
        el.__fenixSeason = new Hero(el);
        heroes.push(el.__fenixSeason);
      });
    },
    replay: function () { heroes.forEach(function (hero) { hero.replay(); }); }
  };

  function startAndWatch() {
    win.FenixSeason.start();
    if (!doc.documentElement) return;
    new MutationObserver(function (records) {
      records.forEach(function (record) {
        record.addedNodes.forEach(function (node) {
          if (node.nodeType === 1) win.FenixSeason.start(node);
        });
      });
    }).observe(doc.documentElement, { childList: true, subtree: true });
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', startAndWatch);
  else win.setTimeout(startAndWatch, 0);
})(window, document);

// @bloco natal
// Neve em três profundidades. O mouse vira vento; clique sopra os flocos.
FenixSeason.register('natal', (function () {
  function flake(fx, anywhere) {
    var z = Math.random();
    return {
      x: fx.rand(0, fx.w), y: anywhere ? fx.rand(0, fx.h) : -12, z: z,
      r: 0.8 + z * z * 3.2, vy: 16 + z * 46,
      ph: fx.rand(0, fx.TAU), sw: fx.rand(0.4, 1.2), rot: fx.rand(0, fx.TAU),
      ix: 0, iy: 0
    };
  }
  function draw(fx) {
    var ctx = fx.ctx;
    ctx.lineCap = 'round';
    fx.items.forEach(function (p) {
      var a = 0.35 + p.z * 0.6;
      var edge = fx.dark ? 'rgba(255,255,255,' + a + ')' : 'rgba(64,98,88,' + a * 0.75 + ')';
      if (p.r > 2.9) {
        // flocos próximos ganham forma de estrela
        ctx.strokeStyle = edge;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        for (var k = 0; k < 3; k++) {
          var ang = p.rot + fx.time * 0.3 + k * (fx.TAU / 6);
          var dx = Math.cos(ang) * p.r * 1.9, dy = Math.sin(ang) * p.r * 1.9;
          ctx.moveTo(p.x - dx, p.y - dy);
          ctx.lineTo(p.x + dx, p.y + dy);
        }
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(255,255,255,' + a + ')';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, fx.TAU);
        ctx.fill();
        if (!fx.dark) { // no papel claro, um contorno fino deixa o floco visível
          ctx.strokeStyle = edge;
          ctx.lineWidth = 0.7;
          ctx.stroke();
        }
      }
    });
  }
  return {
    layer: 'front',
    decor: function (add) {
      add('.hero-image, .journey-hero-photo, .topo-photo', '<span class="season-snowcap"></span>');
    },
    init: function (fx) {
      var total = fx.clamp(Math.round(fx.w * fx.h / 9000), 40, 150);
      for (var i = 0; i < total; i++) fx.items.push(flake(fx, true));
      fx.state.wind = 10;
    },
    frame: function (fx, dt) {
      var st = fx.state;
      var target = fx.pointer.active ? (fx.pointer.x / fx.w - 0.5) * 90 : 10;
      st.wind += (target - st.wind) * Math.min(1, dt * 1.5);
      fx.items.forEach(function (p, i) {
        p.x += (st.wind * (0.3 + p.z) + Math.sin(fx.time * p.sw + p.ph) * 12 * p.z + p.ix) * dt;
        p.y += (p.vy + p.iy) * dt;
        p.ix *= 1 - Math.min(1, dt * 2.5);
        p.iy *= 1 - Math.min(1, dt * 2.5);
        if (p.y > fx.h + 12) fx.items[i] = flake(fx, false);
        else if (p.x < -12) p.x = fx.w + 12;
        else if (p.x > fx.w + 12) p.x = -12;
      });
      draw(fx);
    },
    still: draw,
    burst: function (fx, x, y) {
      fx.items.forEach(function (p) {
        var dx = p.x - x, dy = p.y - y;
        var d = Math.sqrt(dx * dx + dy * dy) || 1;
        if (d > 180) return;
        var force = (1 - d / 180) * 320;
        p.ix += dx / d * force;
        p.iy += dy / d * force;
      });
    }
  };
})());

// @bloco ano-novo
// Fogos de artifício atrás do texto. Clique em qualquer ponto para soltar um.
FenixSeason.register('ano-novo', (function () {
  var LIGHT = ['#b8862f', '#a51f3d', '#3f5fa8', '#8a5a1a'];
  var DARK = ['#ffd98a', '#f7b1c3', '#a9c7ff', '#fff3d6'];

  function explode(fx, x, y) {
    var palette = fx.dark ? DARK : LIGHT;
    var main = fx.pick(palette), second = fx.pick(palette);
    var total = Math.round(fx.rand(40, 64));
    var power = fx.rand(120, 210);
    var ring = Math.random() < 0.3;
    for (var i = 0; i < total; i++) {
      var ang = fx.rand(0, fx.TAU);
      var speed = power * (ring ? 0.95 : fx.rand(0.45, 1));
      var max = fx.rand(1.1, 1.8);
      fx.items.push({
        kind: 's', x: x, y: y,
        vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed,
        life: max, max: max, w: fx.rand(1.2, 2.2),
        color: Math.random() < 0.3 ? second : main
      });
    }
  }
  function launch(fx, x, y) {
    fx.items.push({ kind: 'r', x: x, y: fx.h, sy: fx.h, ty: y, t: 0 });
  }
  return {
    layer: 'back',
    decor: function (add) {
      var now = new Date();
      var year = now.getFullYear() + (now.getMonth() >= 6 ? 1 : 0);
      add('', '<span class="season-year">' + year + '</span>');
    },
    init: function (fx) { fx.state.next = 0.4; },
    frame: function (fx, dt) {
      var ctx = fx.ctx, st = fx.state;
      st.next -= dt;
      if (st.next <= 0 && fx.items.length < 420) {
        launch(fx, fx.rand(0.34, 0.96) * fx.w, fx.rand(0.12, 0.5) * fx.h);
        st.next = fx.rand(0.7, 2.1);
      }
      ctx.globalCompositeOperation = fx.dark ? 'lighter' : 'source-over';
      ctx.lineCap = 'round';
      var drag = 1 - Math.min(1, dt * 1.6);
      for (var i = fx.items.length - 1; i >= 0; i--) {
        var p = fx.items[i];
        if (p.kind === 'r') {
          p.t += dt / 0.9;
          var ease = 1 - Math.pow(1 - Math.min(p.t, 1), 3);
          var y = p.sy - (p.sy - p.ty) * ease;
          ctx.globalAlpha = 0.8;
          ctx.strokeStyle = fx.dark ? '#fff3d6' : '#8a5a1a';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(p.x, y + 16 * (1 - ease) + 3);
          ctx.lineTo(p.x, y);
          ctx.stroke();
          if (p.t >= 1) { fx.items.splice(i, 1); explode(fx, p.x, p.ty); }
          continue;
        }
        p.vx *= drag; p.vy = p.vy * drag + 70 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.life -= dt;
        if (p.life <= 0) { fx.items.splice(i, 1); continue; }
        var alpha = fx.clamp(p.life / p.max * 1.4, 0, 1);
        if (p.life < 0.35 && Math.random() < 0.4) alpha *= 0.3; // cintila no fim
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.w;
        ctx.beginPath();
        ctx.moveTo(p.x - p.vx * 0.06, p.y - p.vy * 0.06);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
    },
    still: function (fx) {
      var ctx = fx.ctx, palette = fx.dark ? DARK : LIGHT;
      [[0.6, 0.24, 62], [0.86, 0.4, 46], [0.42, 0.14, 34]].forEach(function (b, n) {
        ctx.strokeStyle = palette[n % palette.length];
        ctx.lineWidth = 1.6; ctx.lineCap = 'round'; ctx.globalAlpha = 0.7;
        ctx.beginPath();
        for (var k = 0; k < 26; k++) {
          var ang = k / 26 * fx.TAU;
          ctx.moveTo(b[0] * fx.w + Math.cos(ang) * b[2] * 0.45, b[1] * fx.h + Math.sin(ang) * b[2] * 0.45);
          ctx.lineTo(b[0] * fx.w + Math.cos(ang) * b[2], b[1] * fx.h + Math.sin(ang) * b[2]);
        }
        ctx.stroke();
      });
    },
    burst: explode
  };
})());

// @bloco carnaval
// Confete que gira ao cair e serpentinas. Clique solta uma explosão de confete.
FenixSeason.register('carnaval', (function () {
  var COLORS = ['#e23d80', '#f2a93b', '#2bb6a3', '#7a4fd0', '#f25c3b'];

  function piece(fx, x, y, once) {
    return {
      x: x, y: y, once: once,
      vx: fx.rand(-12, 12), vy: fx.rand(28, 70),
      rot: fx.rand(0, fx.TAU), vr: fx.rand(-2, 2),
      fl: fx.rand(0, fx.TAU), vfl: fx.rand(2, 7), ph: fx.rand(0, fx.TAU),
      w: fx.rand(6, 11), h: fx.rand(4, 8),
      color: fx.pick(COLORS), round: Math.random() < 0.3
    };
  }
  function streamer(fx, anywhere) {
    return {
      x: fx.rand(0, fx.w), y: anywhere ? fx.rand(0, fx.h) : -20,
      vy: fx.rand(26, 48), ph: fx.rand(0, fx.TAU), color: fx.pick(COLORS)
    };
  }
  function draw(fx) {
    var ctx = fx.ctx;
    ctx.lineCap = 'round';
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.8;
    fx.state.streamers.forEach(function (s) {
      ctx.strokeStyle = s.color;
      ctx.beginPath();
      for (var k = 0; k < 17; k++) {
        var px = s.x + Math.sin(s.ph + k * 0.55 + fx.time * 2) * 10;
        if (k === 0) ctx.moveTo(px, s.y); else ctx.lineTo(px, s.y - k * 7);
      }
      ctx.stroke();
    });
    ctx.globalAlpha = 0.92;
    fx.items.forEach(function (p) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.scale(1, Math.cos(p.fl)); // o "giro" do papelzinho
      ctx.fillStyle = p.color;
      if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.h * 0.7, 0, fx.TAU); ctx.fill(); }
      else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    });
  }
  return {
    layer: 'front',
    decor: function (add) {
      add('', '<i class="season-beam season-beam-1"></i><i class="season-beam season-beam-2"></i>');
    },
    init: function (fx) {
      var total = fx.clamp(Math.round(fx.w * fx.h / 14000), 30, 100);
      for (var i = 0; i < total; i++) fx.items.push(piece(fx, fx.rand(0, fx.w), fx.rand(0, fx.h), false));
      fx.state.streamers = [];
      for (var k = 0; k < 5; k++) fx.state.streamers.push(streamer(fx, true));
    },
    frame: function (fx, dt) {
      for (var i = fx.items.length - 1; i >= 0; i--) {
        var p = fx.items[i];
        if (p.once) {
          p.vy = Math.min(p.vy + 420 * dt, 150);
          p.vx *= 1 - Math.min(1, dt * 1.4);
        }
        p.x += (p.vx + Math.sin(fx.time * 1.3 + p.ph) * 16) * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        p.fl += p.vfl * dt;
        if (p.y > fx.h + 20) {
          if (p.once) fx.items.splice(i, 1);
          else fx.items[i] = piece(fx, fx.rand(0, fx.w), -12, false);
        }
      }
      fx.state.streamers.forEach(function (s, n) {
        s.y += s.vy * dt;
        if (s.y - 120 > fx.h) fx.state.streamers[n] = streamer(fx, false);
      });
      draw(fx);
    },
    still: draw,
    burst: function (fx, x, y) {
      if (fx.items.length > 420) return;
      for (var i = 0; i < 70; i++) {
        var p = piece(fx, x, y, true);
        var ang = fx.rand(0, fx.TAU), speed = fx.rand(90, 380);
        p.vx = Math.cos(ang) * speed;
        p.vy = Math.sin(ang) * speed - 160;
        fx.items.push(p);
      }
    }
  };
})());

// @bloco sao-joao
// Fagulhas de fogueira subindo, bandeirinhas e balão. Clique solta um rojão.
FenixSeason.register('sao-joao', (function () {
  function tone(fx, k) {
    if (fx.dark) return k > 0.6 ? '#ffd27a' : k > 0.3 ? '#ff9a3c' : '#e2502a';
    return k > 0.6 ? '#e89a1f' : k > 0.3 ? '#e0661f' : '#b83a1a';
  }
  function ember(fx, anywhere) {
    var max = fx.rand(2, 4.2);
    return {
      x: Math.pow(Math.random(), 1.8) * fx.w * 0.9, // mais fagulhas perto da fogueira
      y: anywhere ? fx.rand(0.25, 1) * fx.h : fx.h + 6,
      vx: fx.rand(-10, 24), vy: fx.rand(-95, -35),
      r: fx.rand(0.8, 2.4), ph: fx.rand(0, fx.TAU),
      life: anywhere ? fx.rand(0.3, max) : max, max: max, g: 0
    };
  }
  function draw(fx) {
    var ctx = fx.ctx;
    fx.items.forEach(function (p) {
      var k = fx.clamp(p.life / p.max, 0, 1);
      var alpha = Math.min(1, k * 1.6) * (0.65 + 0.35 * Math.sin(fx.time * 9 + p.ph));
      ctx.fillStyle = tone(fx, k);
      if (fx.dark) { // brilho em volta, só no escuro
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha * 0.16;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 3.4, 0, fx.TAU); ctx.fill();
      }
      ctx.globalAlpha = alpha;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (0.6 + k * 0.6), 0, fx.TAU); ctx.fill();
    });
  }
  function bunting(flags, name) {
    var html = '<div class="season-bunting ' + name + '">' +
      '<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M0 0Q50 200 100 0"/></svg>';
    for (var i = 0; i < flags; i++) {
      var t = (i + 0.5) / flags;
      var sag = 1 - Math.pow(2 * t - 1, 2); // acompanha a curva do cordão
      html += '<i style="--x:' + (t * 100).toFixed(2) + '%;--sag:' + sag.toFixed(3) + ';--i:' + i + '"></i>';
    }
    return html + '</div>';
  }
  var BALAO = '<svg class="season-balao" viewBox="0 0 40 62"><path d="M20 2 36 22 26 46H14L4 22Z" fill="#e0661f"/>' +
    '<path d="M20 2 26 22 22 46h-4l-4-24Z" fill="#f2c14e"/><path d="M4 22h32" stroke="#7b2d1a" stroke-width="1.5"/>' +
    '<path d="M14 46h12l-2 7h-8Z" fill="#7b2d1a"/><circle cx="20" cy="56" r="3.5" fill="#ffd27a"/></svg>';
  return {
    layer: 'back',
    decor: function (add) {
      add('', '<span class="season-fogueira"></span>' + bunting(16, 'season-bunting-1') +
        bunting(11, 'season-bunting-2') + BALAO);
    },
    init: function (fx) {
      fx.state.acc = 0;
      for (var i = 0; i < 50; i++) fx.items.push(ember(fx, true));
    },
    frame: function (fx, dt) {
      fx.state.acc += dt * 26;
      while (fx.state.acc > 1 && fx.items.length < 260) {
        fx.state.acc -= 1;
        fx.items.push(ember(fx, false));
      }
      for (var i = fx.items.length - 1; i >= 0; i--) {
        var p = fx.items[i];
        p.vy += p.g * dt;
        p.x += (p.vx + Math.sin(fx.time * 2 + p.ph) * 14) * dt;
        p.y += p.vy * dt;
        p.life -= dt;
        if (p.life <= 0) fx.items.splice(i, 1);
      }
      draw(fx);
    },
    still: draw,
    burst: function (fx, x, y) {
      for (var i = 0; i < 36; i++) {
        var ang = fx.rand(0, fx.TAU), speed = fx.rand(60, 210), max = fx.rand(0.6, 1.2);
        fx.items.push({
          x: x, y: y, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed,
          r: fx.rand(1, 2.2), ph: fx.rand(0, fx.TAU), life: max, max: max, g: 160
        });
      }
    }
  };
})());

// @bloco dia-dos-namorados
// Corações subindo devagar; o mouse deixa um rastro e o clique espalha corações.
FenixSeason.register('dia-dos-namorados', (function () {
  var LIGHT = ['#c9486e', '#a51f3d', '#d98aa3'];
  var DARK = ['#f4acc5', '#ff8fb0', '#f2d0a0'];

  function heart(fx, anywhere) {
    return {
      x: fx.rand(0, fx.w), y: anywhere ? fx.rand(0, fx.h) : fx.h + 24,
      s: fx.rand(5, 15), vx: 0, vy: fx.rand(-40, -14),
      ph: fx.rand(0, fx.TAU), rot: fx.rand(-0.4, 0.4),
      a: fx.rand(0.22, 0.6), tone: (Math.random() * 3) | 0, life: 0, max: 0
    };
  }
  function draw(fx) {
    var ctx = fx.ctx, palette = fx.dark ? DARK : LIGHT;
    fx.items.forEach(function (p) {
      var fade = p.max ? fx.clamp(p.life / p.max * 1.5, 0, 1) : fx.clamp(p.y / (fx.h * 0.3), 0, 1);
      var s = p.s;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot + Math.sin(fx.time + p.ph) * 0.18);
      ctx.globalAlpha = p.a * fade;
      ctx.fillStyle = palette[p.tone] || palette[0];
      ctx.beginPath();
      ctx.moveTo(0, s);
      ctx.bezierCurveTo(-s * 1.5, -s * 0.1, -s * 0.75, -s * 1.15, 0, -s * 0.4);
      ctx.bezierCurveTo(s * 0.75, -s * 1.15, s * 1.5, -s * 0.1, 0, s);
      ctx.fill();
      ctx.restore();
    });
  }
  function spark(fx, x, y, speed) {
    var p = heart(fx, true), ang = fx.rand(0, fx.TAU);
    p.x = x; p.y = y; p.s = fx.rand(4, 9); p.a = 0.8;
    p.vx = Math.cos(ang) * speed; p.vy = Math.sin(ang) * speed - 30;
    p.max = p.life = fx.rand(0.9, 1.5);
    fx.items.push(p);
  }
  return {
    layer: 'back',
    decor: function (add) {
      add('.hero-image, .journey-hero-photo, .topo-photo', '<span class="season-pulse"></span><span class="season-pulse season-pulse-2"></span>');
    },
    init: function (fx) {
      var total = fx.clamp(Math.round(fx.w * fx.h / 26000), 14, 44);
      for (var i = 0; i < total; i++) fx.items.push(heart(fx, true));
      fx.state.lx = 0; fx.state.ly = 0;
    },
    frame: function (fx, dt) {
      var st = fx.state, ptr = fx.pointer;
      if (ptr.active && Math.abs(ptr.x - st.lx) + Math.abs(ptr.y - st.ly) > 46 && fx.items.length < 160) {
        st.lx = ptr.x; st.ly = ptr.y;
        spark(fx, ptr.x, ptr.y, 14);
      }
      for (var i = fx.items.length - 1; i >= 0; i--) {
        var p = fx.items[i];
        p.x += (p.vx + Math.sin(fx.time * 0.8 + p.ph) * 12) * dt;
        p.y += p.vy * dt;
        if (p.max) {
          p.vx *= 1 - Math.min(1, dt * 2);
          p.life -= dt;
          if (p.life <= 0) fx.items.splice(i, 1);
        } else if (p.y < -30) {
          fx.items[i] = heart(fx, false);
        }
      }
      draw(fx);
    },
    still: draw,
    burst: function (fx, x, y) {
      for (var i = 0; i < 16; i++) spark(fx, x, y, fx.rand(50, 170));
    }
  };
})());

// @bloco outras-ocasioes
// Motivos contínuos e discretos para as datas restantes do calendário.
// A mesma base reduz o custo do canvas, mas cada ocasião recebe linguagem própria.
(function () {
  var TAU = Math.PI * 2;
  var themes = {
    'dia-da-mulher': { mode: 'petal', colors: ['#f2a7bd', '#d88bb1', '#f4d28b'], count: 30, speed: 18 },
    'dia-internacional-da-danca': { mode: 'ribbon', colors: ['#f1c879', '#e98ba4', '#83d1c1'], count: 26, speed: 22 },
    'dia-das-maes': { mode: 'heart', colors: ['#e69bb2', '#f2c6cf', '#e5b875'], count: 24, speed: 15 },
    pascoa: { mode: 'bloom', colors: ['#a8c8a6', '#d7a4c7', '#f0d18b'], count: 28, speed: 14 },
    'dia-dos-pais': { mode: 'steps', colors: ['#c9a56c', '#8eb8b2', '#d9d0ba'], count: 18, speed: 16 },
    'consciencia-negra': { mode: 'rhythm', colors: ['#d49b45', '#8b4d36', '#d9d0ba'], count: 32, speed: 19 },
    'dia-das-bruxas': { mode: 'night', colors: ['#c6a5ec', '#e3b66f', '#8e81bb'], count: 24, speed: 13 },
    'dia-do-samba': { mode: 'notes', colors: ['#e5bb6c', '#db8d68', '#8dc2a8'], count: 28, speed: 21 },
    'dia-do-tango': { mode: 'tango', colors: ['#c95864', '#e2ae6c', '#eee0ce'], count: 22, speed: 17 },
    'dia-do-forro': { mode: 'arraial', colors: ['#efb64c', '#73b9aa', '#e77e56', '#8ca8d2'], count: 30, speed: 20 },
    'dia-dos-professores': { mode: 'ribbon', colors: ['#86aeb0', '#d4b477', '#e3d9c7'], count: 24, speed: 14 },
    'dia-da-musica': { mode: 'notes', colors: ['#e3b866', '#d47d86', '#83bcb1'], count: 34, speed: 23 },
    'aniversario-fenix': { mode: 'night', colors: ['#e5ba72', '#d77883', '#f0dfc3'], count: 36, speed: 18 }
  };

  function make(fx, theme, burst) {
    var angle = fx.rand(0, fx.TAU);
    var x = burst ? burst.x : fx.rand(0, fx.w);
    var y = burst ? burst.y : fx.rand(0, fx.h);
    return {
      x: x, y: y,
      vx: burst ? Math.cos(angle) * fx.rand(20, 75) : fx.rand(-theme.speed, theme.speed),
      vy: burst ? Math.sin(angle) * fx.rand(20, 75) : fx.rand(-theme.speed * .55, theme.speed * .55),
      size: fx.rand(3.5, theme.mode === 'steps' ? 11 : 8),
      phase: fx.rand(0, fx.TAU),
      rotation: fx.rand(-Math.PI, Math.PI),
      spin: fx.rand(-.55, .55),
      color: fx.pick(theme.colors),
      alpha: fx.rand(.2, .48),
      life: burst ? fx.rand(.65, 1.25) : 0,
      maxLife: burst ? 1.25 : 0,
      glyph: fx.pick(theme.mode === 'notes' ? ['♪', '♫', '·'] : ['✦', '·', '✧'])
    };
  }

  function paintMark(ctx, p, mode, time) {
    var s = p.size;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rotation + Math.sin(time + p.phase) * .12);
    ctx.fillStyle = p.color;
    ctx.strokeStyle = p.color;
    ctx.lineWidth = Math.max(1, s * .16);
    if (mode === 'petal') {
      ctx.beginPath(); ctx.ellipse(0, 0, s * .55, s * .26, .5, 0, TAU); ctx.fill();
    } else if (mode === 'heart') {
      ctx.beginPath(); ctx.moveTo(0, s * .48);
      ctx.bezierCurveTo(-s * .95, -s * .05, -s * .35, -s * .78, 0, -s * .28);
      ctx.bezierCurveTo(s * .35, -s * .78, s * .95, -s * .05, 0, s * .48); ctx.fill();
    } else if (mode === 'bloom') {
      for (var i = 0; i < 5; i++) {
        ctx.rotate(TAU / 5); ctx.beginPath(); ctx.ellipse(0, -s * .42, s * .22, s * .42, 0, 0, TAU); ctx.fill();
      }
      ctx.beginPath(); ctx.arc(0, 0, s * .15, 0, TAU); ctx.fill();
    } else if (mode === 'steps') {
      ctx.beginPath(); ctx.ellipse(0, 0, s * .32, s * .64, -.25, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(s * .35, -s * .46, s * .12, 0, TAU); ctx.fill();
    } else if (mode === 'ribbon' || mode === 'rhythm') {
      ctx.globalAlpha *= .8; ctx.beginPath(); ctx.moveTo(-s * 1.6, 0);
      ctx.quadraticCurveTo(-s * .4, -s * .75, s * .25, 0);
      ctx.quadraticCurveTo(s * .9, s * .75, s * 1.6, 0); ctx.stroke();
    } else if (mode === 'night') {
      ctx.beginPath();
      for (var j = 0; j < 8; j++) { var rr = j % 2 ? s * .25 : s; var aa = -Math.PI / 2 + j * Math.PI / 4; ctx.lineTo(Math.cos(aa) * rr, Math.sin(aa) * rr); }
      ctx.closePath(); ctx.fill();
    } else if (mode === 'notes') {
      ctx.font = Math.round(s * 1.8) + 'px Georgia'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(p.glyph, 0, 0);
    } else if (mode === 'tango') {
      ctx.beginPath(); ctx.moveTo(-s, s); ctx.lineTo(0, -s); ctx.lineTo(s, s); ctx.stroke();
    } else if (mode === 'arraial') {
      ctx.beginPath(); ctx.moveTo(-s * .6, -s * .35); ctx.lineTo(s * .6, -s * .35); ctx.lineTo(0, s * .55); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  function draw(fx, theme) {
    var ctx = fx.ctx;
    fx.items.forEach(function (p) {
      var alpha = p.maxLife ? p.alpha * fx.clamp(p.life / p.maxLife, 0, 1) : p.alpha;
      ctx.globalAlpha = alpha;
      paintMark(ctx, p, theme.mode, fx.time);
    });
    ctx.globalAlpha = 1;
  }

  Object.keys(themes).forEach(function (name) {
    var theme = themes[name];
    FenixSeason.register(name, {
      layer: 'back',
      init: function (fx) {
        var count = fx.clamp(Math.round(theme.count * Math.sqrt(fx.w * fx.h / (1200 * 700))), 12, 38);
        for (var i = 0; i < count; i++) fx.items.push(make(fx, theme));
        fx.state.pointerX = -999; fx.state.pointerY = -999;
      },
      frame: function (fx, dt) {
        var ptr = fx.pointer;
        if (ptr.active && Math.hypot(ptr.x - fx.state.pointerX, ptr.y - fx.state.pointerY) > 42) {
          fx.state.pointerX = ptr.x; fx.state.pointerY = ptr.y;
          if (fx.items.length < 64 && Math.random() < .45) fx.items.push(make(fx, theme, ptr));
        }
        for (var i = fx.items.length - 1; i >= 0; i--) {
          var p = fx.items[i];
          p.x += (p.vx + Math.sin(fx.time * .7 + p.phase) * theme.speed * .35) * dt;
          p.y += (p.vy + Math.cos(fx.time * .55 + p.phase) * theme.speed * .22) * dt;
          p.rotation += p.spin * dt;
          if (p.maxLife) {
            p.life -= dt;
            if (p.life <= 0) fx.items.splice(i, 1);
          } else if (p.x < -24 || p.x > fx.w + 24 || p.y < -24 || p.y > fx.h + 24) {
            fx.items[i] = make(fx, theme);
          }
        }
        draw(fx, theme);
      },
      still: function (fx) { draw(fx, theme); },
      burst: function (fx, x, y) {
        for (var i = 0; i < 9; i++) fx.items.push(make(fx, theme, { x: x, y: y }));
      }
    });
  });
})();
