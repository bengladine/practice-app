// The falling snow of the temporary Christmas theme (xmas.css, core/xmas.js). A small script of its own, so it already
// snows while the app opens. It stands outside #app: the same snow goes on from the opening screen to the home screen.
// Three depths: far (small, faint, slow), middle, and near (big crystals, faster). Every flake falls at its own speed and
// floats from side to side in an arc, tilting along. Only transforms are animated, so it costs the phone very little.
// Behind the snow: slow clouds, a twinkle now and then, and the moon in the dark. Every few minutes Santa flies by.
(function () {
  var LAYERS = [   // how many on a phone, size (px), seconds to fall, sway (px), seconds per sway, opacity
    { n: 13, size: [3, 5], fall: [26, 38], sway: [6, 14], beat: [3.5, 6], op: [.45, .7] },
    { n: 9, size: [11, 15], fall: [17, 24], sway: [14, 28], beat: [3, 4.6], op: [.6, .85] },
    { n: 4, size: [20, 27], fall: [10, 14], sway: [24, 44], beat: [2.6, 3.8], op: [.8, 1] }
  ];
  var NS = "http://www.w3.org/2000/svg";
  var rnd = function (r) { return r[0] + Math.random() * (r[1] - r[0]); };
  // one arm of a crystal, pointing up from the middle (0,0); three kinds
  var ARMS = ["M0 0V-10M0-5.5L-3-8.2M0-5.5L3-8.2", "M0 0V-10M0-3.5L-2.6-6M0-3.5L2.6-6M0-6.8L-2-8.8M0-6.8L2-8.8", "M0 0V-9M0-4L-3.4-5.8M0-4L3.4-5.8M-1.4-9H1.4"];
  function crystal(size) {
    var svg = document.createElementNS(NS, "svg"), arm = ARMS[Math.floor(Math.random() * ARMS.length)];
    svg.setAttribute("viewBox", "-11 -11 22 22"); svg.setAttribute("width", size); svg.setAttribute("height", size);
    for (var k = 0; k < 6; k++) {
      var p = document.createElementNS(NS, "path");
      p.setAttribute("d", arm); p.setAttribute("transform", "rotate(" + k * 60 + ")"); svg.appendChild(p);
    }
    return svg;
  }
  function add(parent, cls, css, html) { var n = document.createElement("i"); n.className = cls; if (css) n.style.cssText = css; if (html) n.innerHTML = html; parent.appendChild(n); return n; }
  var CLOUD = '<svg viewBox="0 0 200 80"><path d="M30 76a24 24 0 0 1-2-48A38 38 0 0 1 98 20a30 30 0 0 1 50 14 22 22 0 0 1 24 42Z"/></svg>';
  var STAR = '<svg viewBox="-10 -10 20 20"><path d="M0-10Q1.2-1.2 10 0 1.2 1.2 0 10-1.2 1.2-10 0-1.2-1.2 0-10Z"/></svg>';
  function sky(box, more) {
    [[9, 150, 150, .2], [34, 210, 210, .7], [68, 170, 180, .45]].forEach(function (c) {   // top %, width px, seconds to cross, where it starts
      add(box, "cloud", "top:" + c[0] + "%;width:" + c[1] + "px;animation-duration:" + c[2] + "s;animation-delay:-" + (c[3] * c[2]) + "s;--at:" + c[3], CLOUD);
    });
    add(box, "moon", "", '<svg viewBox="0 0 40 40"><path d="M23 3A17.5 17.5 0 1 0 37 25 14.5 14.5 0 0 1 23 3Z"/></svg>');
    for (var i = 0, n = Math.round(16 * more); i < n; i++) {
      var t = rnd([5, 11]);
      add(box, "twinkle", "left:" + ((i + Math.random()) / n * 100).toFixed(1) + "%;top:" + rnd([2, 92]).toFixed(1) + "%;width:" + rnd([7, 14]).toFixed(0) +
        "px;animation-duration:" + t.toFixed(1) + "s;animation-delay:-" + (Math.random() * t).toFixed(1) + "s", STAR);
    }
  }
  // Santa: a small silhouette, drawn facing right: sleigh, sack, Santa, two reindeer, and a bit of glitter behind him
  // (each leg hangs from its own hinge, so xmas.css can make them gallop)
  var leg = function (x, cls, d) { return '<g transform="translate(' + x + ' 14.5)"><path class="leg ' + cls + '" d="' + d + '" stroke-width="1.6"/></g>'; };
  var DEER = '<g class="deer">' + leg(13, "front far", "M0 0 1.8 4.2.6 8.2") + leg(5.5, "hind far", "M0 0-1.6 4-.2 8.2") +
    '<path d="M4 13H14" stroke-width="6"/><path d="M15 12 19 6 23 7.5" stroke-width="3"/><path d="M19 4.5 17 0M18 2 20.5-.5M19.5 4.5 21.5 1M1 12-1 10" stroke-width="1.1"/>' +
    leg(14.5, "front", "M0 0 1.8 4.2.6 8.2") + leg(4, "hind", "M0 0-1.6 4-.2 8.2") + '</g>';
  var SANTA = '<svg viewBox="-34 -2 152 52"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">' +
    '<g transform="translate(50 15)">' + DEER + '</g><g transform="translate(88 10)" class="lead">' + DEER + '</g>' +
    '<path d="M20 25Q38 30 60 26T100 21" stroke-width=".8"/><path d="M0 45H28C33 45 35 42 34 39M8 40V45M22 40V45" stroke-width="1.6"/></g>' +
    '<g fill="currentColor"><path d="M0 26C1 24 4 25 5 28 7 33 12 33 18 32 24 31 28 28 30 23 32 28 31 38 24 40H8C2 40 1 32 0 26Z"/><circle cx="5" cy="22" r="6"/><circle cx="15" cy="25" r="6.5"/><circle cx="16.5" cy="16" r="3.6"/><path d="M12.6 15.2 20.4 13.6C19.4 8.6 14.5 6.8 9 9.6 11.6 10.4 12.4 12.4 12.6 15.2Z"/><circle cx="8.6" cy="10.8" r="1.7"/></g>' +
    '<g class="glitter"><circle cx="-8" cy="38" r="1.3"/><circle cx="-15" cy="32" r="1"/><circle cx="-20" cy="41" r="1.2"/><circle cx="-28" cy="35" r=".9"/></g></svg>';
  var still = function () { return window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches; };
  function santa() {
    var box = document.querySelector(".snow");
    if (!box || document.hidden || still() || document.querySelector(".santa") || getComputedStyle(box).display === "none") return false;   // not while practising, or with the theme off
    var s = add(document.body, "santa", "top:" + rnd([5, 22]).toFixed(0) + "%", "<b>" + SANTA + "</b>");
    s.setAttribute("aria-hidden", "true");
    setTimeout(function () { s.remove(); }, 11500);
    return true;
  }
  // the first time after 25-70 seconds on the screen, then every 3 to 6 minutes
  function wait(range) { setTimeout(function () { wait(santa() ? [180, 360] : [20, 40]); }, rnd(range) * 1000); }

  window.__snow = function () {
    if (document.querySelector(".snow") || !document.body) return;
    var box = document.createElement("div"), more = Math.min(2.5, Math.max(1, innerWidth / 390));   // more on a wide screen
    box.className = "snow"; box.setAttribute("aria-hidden", "true");
    sky(box, more);
    LAYERS.forEach(function (l, i) {
      var n = Math.round(l.n * more);
      for (var j = 0; j < n; j++) {
        var f = document.createElement("i"), s = document.createElement("b"), size = rnd(l.size), fall = rnd(l.fall), beat = rnd(l.beat), at = Math.random();
        // spread over the width (one per strip, somewhere in it); "at": how far down it already is
        f.style.cssText = "left:" + ((j + Math.random()) / n * 100).toFixed(1) + "%;opacity:" + rnd(l.op).toFixed(2) + ";--at:" + at.toFixed(3) +
          ";animation-duration:" + fall.toFixed(1) + "s;animation-delay:-" + (at * fall).toFixed(1) + "s";
        s.style.cssText = "--sway:" + rnd(l.sway).toFixed(0) + "px;--tilt:" + rnd([12, 40]).toFixed(0) + "deg;animation-duration:" + beat.toFixed(1) + "s;animation-delay:-" + (Math.random() * beat * 2).toFixed(1) + "s";
        if (i) s.appendChild(crystal(size.toFixed(0))); else { s.className = "speck"; s.style.width = s.style.height = size.toFixed(1) + "px"; }
        f.appendChild(s); box.appendChild(f);
      }
    });
    document.body.appendChild(box);
    wait([25, 70]);
  };
  window.__santa = santa;   // to see him right away: __santa() in the console
  if (document.documentElement.hasAttribute("data-xmas")) window.__snow();
})();
