import assert from "node:assert/strict"
import { test } from "node:test"
import { composeCompound, compoundGlyphBoxes } from "./compose"
import { SIGILS } from "./sigils.gen"
import { CirclePlacement, CompoundSeal, LINK_TYPES, Seal, defaultSeal, isValidCompound } from "./types"

// A link between two circles that share a center (core, concentric, inside) sits in
// an empty ring gap. It must lie wholly inside that gap, so it crosses no ring line:
// a player saw link daggers "through the seal" when an inside circle was linked to
// the core (debugger #53). Ring lines are strokes, not glyphs, so the no-overlap
// suite never sees this; this suite checks every link against every ring line.

interface Ring {
  cx: number
  cy: number
  r: number
}

// Every ring line drawn: full circles, plus the core's arcs when satellites cut it.
function ringLines(c: CompoundSeal): Ring[] {
  const svg = composeCompound(c)
  const rings: Ring[] = [...svg.matchAll(/<circle cx="([-\d.e]+)" cy="([-\d.e]+)" r="([\d.e]+)"/g)].map(
    (m) => ({ cx: +m[1], cy: +m[2], r: +m[3] }),
  )
  // Only the core is drawn as arcs, and the core sits at the origin.
  for (const m of svg.matchAll(/ A([\d.]+),\1 /g)) rings.push({ cx: 0, cy: 0, r: +m[1] })
  return rings
}

// The nearest and farthest distance from (ox, oy) that a glyph's drawn box reaches,
// sampled along the box edges.
function span(key: string, cx: number, cy: number, target: number, rot: number, fit: "w" | "h", ox: number, oy: number) {
  const a = SIGILS[key]
  const s = target / (fit === "w" ? a.w : a.h)
  const hw = (a.w * s) / 2
  const hh = (a.h * s) / 2
  const r = (rot * Math.PI) / 180
  const c = Math.cos(r)
  const sn = Math.sin(r)
  let lo = Infinity
  let hi = 0
  const N = 40
  for (let i = 0; i <= N; i++) {
    for (const [x, y] of [
      [-hw + (2 * hw * i) / N, -hh],
      [-hw + (2 * hw * i) / N, hh],
      [-hw, -hh + (2 * hh * i) / N],
      [hw, -hh + (2 * hh * i) / N],
    ]) {
      const d = Math.hypot(cx + x * c - y * sn - ox, cy + x * sn + y * c - oy)
      lo = Math.min(lo, d)
      hi = Math.max(hi, d)
    }
  }
  return { lo, hi }
}

// A ring line is 4-5 wide, so a link must clear it by more than half a stroke.
const CLEAR = 8

function assertLinksClearRings(c: CompoundSeal): void {
  assert.ok(isValidCompound(c), JSON.stringify(c))
  const rings = ringLines(c)
  const links = compoundGlyphBoxes(c).filter((b) => b.unit.startsWith("lnk"))
  assert.equal(links.length, c.links.length)
  for (const b of links) {
    for (const g of rings) {
      const { lo, hi } = span(b.key, b.cx, b.cy, b.target, b.rot, b.fit, g.cx, g.cy)
      assert.ok(
        g.r <= lo - CLEAR || g.r >= hi + CLEAR,
        `${b.key} spans ${lo.toFixed(0)}..${hi.toFixed(0)} from (${g.cx.toFixed(0)},${g.cy.toFixed(0)}), ` +
          `within ${CLEAR} of ring r=${g.r.toFixed(0)}\n${JSON.stringify(c)}`,
      )
    }
  }
}

const dense: Seal = {
  heart: { element: "magic", mode: "manipulate", wrap: "loop" },
  daggers: [{ dagger: "grasp", mod: "senses", count: 8, placement: "symmetric" }],
  ring: { plain: false, targets: ["sensed", "close"], qualifiers: ["mind"], trigger: "casters-will" },
}

const SHARED: CirclePlacement[] = ["inside", "concentric"]

test("a link to one shared-center circle sits in the gap, crossing no ring", () => {
  for (const placement of SHARED) {
    for (const seal of [defaultSeal(), dense]) {
      for (const type of LINK_TYPES) {
        for (const [from, to] of [
          [1, 0],
          [0, 1],
        ]) {
          assertLinksClearRings({
            circles: [
              { seal, placement: "core" },
              { seal, placement },
            ],
            links: [{ type, from, to }],
          })
        }
      }
    }
  }
})

// The editor links every auxiliary circle to the core (a new circle gets
// {from: new, to: 0}), so an outer circle's link spans the bands of every
// shared-center circle between it and the core.
test("each auxiliary linked to the core, as the editor builds it, crosses no ring", () => {
  for (const seal of [defaultSeal(), dense]) {
    for (const type of LINK_TYPES) {
      for (const placements of [
        ["inside", "inside"],
        ["concentric", "concentric"],
        ["inside", "concentric"],
        ["concentric", "inside", "concentric"],
        ["inside", "inside", "inside", "inside"],
      ] as CirclePlacement[][]) {
        assertLinksClearRings({
          circles: [{ seal, placement: "core" }, ...placements.map((placement) => ({ seal, placement }))],
          links: placements.map((_, i) => ({ type, from: i + 1, to: 0 })),
        })
      }
    }
  }
})

test("with a satellite beside the core, shared-center links still cross no ring", () => {
  for (const seal of [defaultSeal(), dense]) {
    for (const type of LINK_TYPES) {
      for (const placements of [
        ["beside", "inside"],
        ["inside", "beside", "concentric"],
        ["beside", "beside", "concentric", "inside"],
      ] as CirclePlacement[][]) {
        assertLinksClearRings({
          circles: [{ seal, placement: "core" }, ...placements.map((placement) => ({ seal, placement }))],
          links: placements.map((_, i) => ({ type, from: i + 1, to: 0 })),
        })
      }
    }
  }
})
