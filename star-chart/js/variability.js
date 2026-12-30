/* For a wide visual range, use the faint end for drawing and the bright
   end for list eligibility. Neither estimates the current magnitude. */
var Variability = (function () {
  'use strict';

  var WIDE = 1.0;          /* magnitudes; narrower than this reads as one number */

  /* The shipped table, keyed by HR, as data/variables.json holds it. */
  function table(data) {
    return (data && data.vars) || {};
  }

  /* {id, lo, hi} for one HR, or null for a star the catalogue does not call
     variable. id is the variable star's own name where it has one: most of
     these are NSV numbers or the star's Bayer letter, neither of which is a
     name worth printing. */
  function of(vars, hr) {
    var e = vars && vars[hr];
    if (!e) return null;
    return { id: e[0] || null, lo: e[1], hi: e[2] };
  }

  function wide(v) {
    return !!(v && v.lo != null && v.hi != null && v.hi >= v.lo + WIDE);
  }

  /* The magnitude the chart draws and filters by. */
  function plotted(mag, v) {
    return wide(v) ? Math.max(mag, v.hi) : mag;
  }

  function reachable(mag, v) {
    return wide(v) ? Math.min(mag, v.lo) : mag;
  }

  /* "2.0-10.8" for a wide variable, null when one number is still the truth.
     One decimal and a real minus sign, the same as the page's other
     magnitudes. */
  function range(v) {
    if (!wide(v)) return null;
    return one(v.lo) + '\u2013' + one(v.hi);
  }

  function one(mag) {
    var s = mag.toFixed(1);
    return (s === '-0.0' ? '0.0' : s).replace('-', '\u2212');
  }

  return {
    WIDE: WIDE, table: table, of: of, wide: wide,
    plotted: plotted, reachable: reachable, range: range
  };
})();
if (typeof module !== 'undefined') module.exports = Variability;
