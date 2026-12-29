/* How bright a variable star is, when the catalogue only knows how bright it
   can be.

   The Bright Star Catalogue lists a variable star at the magnitude it reaches
   at its brightest. T Coronae Borealis is in it at 2.0, and the same
   catalogue's VAR remark says "Nr 2.0 - 10.8v": the star has been sitting near
   magnitude 10 since its 1946 outburst. Read as one number, 2.0 is a claim
   about tonight that the star does not keep, and the page was making it in
   three places at once -- it drew the star at magnitude 2, offered it in the
   "up now" list, and sorted it among the brightest stars in the sky.

   data/variables.json (built by tools/star-chart-variables.mjs from the same
   two V/50 tables) says which stars those are and how far they move. What to
   DO about it is decided here, once, because the list, the drawing and the
   panel all have to agree with each other.

   Two decisions, and both of them are judgement rather than arithmetic:

   A range narrower than one magnitude is not a range this page needs to show.
   Algol goes 2.12 to 3.40 and is a star you can find with your eye at every
   hour of its period; printing "2.1-3.4" against it would spend a reader's
   attention on a difference the eye cannot see. One magnitude is where the
   bright end and the faint end stop being the same object to look at.

   The chart draws a wide variable at the FAINT end of its range, because that
   is where it is at almost all of the time. The bright end would be the same
   lie told the other way round, and this tool has no ephemeris for the
   hundred-odd long-period variables in the catalogue -- the honest static
   statement is the floor, not the ceiling. The "up now" list keeps the star,
   since it does come up and can reach magnitude 2, but prints the range there
   instead of a single number. */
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
    return !!(v && v.lo != null && v.hi != null && v.hi - v.lo >= WIDE);
  }

  /* The magnitude the chart draws and filters by. */
  function plotted(mag, v) {
    return wide(v) ? Math.max(mag, v.hi) : mag;
  }

  /* The brightest the star gets. This is what the "up now" list judges a star
     by, because a star that reaches magnitude 2 is worth going outside for on
     the night it does -- with the range printed beside it so the reader knows
     which nights those are. */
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
