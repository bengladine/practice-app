// The falling snow of the temporary Christmas theme (xmas.css, core/xmas.js). A small script of its own, so it already
// snows while the app opens. It stands outside #app: the same snow goes on from the opening screen to the home screen.
// Three depths: far (small, faint, slow), middle, and near (big crystals, faster). Every flake falls at its own speed and
// floats from side to side in an arc, tilting along. Only transforms are animated, so it costs the phone very little.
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
  window.__snow = function () {
    if (document.querySelector(".snow") || !document.body) return;
    var box = document.createElement("div"), more = Math.min(2.5, Math.max(1, innerWidth / 390));   // more on a wide screen
    box.className = "snow"; box.setAttribute("aria-hidden", "true");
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
  };
  if (document.documentElement.hasAttribute("data-xmas")) window.__snow();
})();
