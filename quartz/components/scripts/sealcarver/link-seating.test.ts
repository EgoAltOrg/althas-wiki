import assert from "node:assert/strict"
import { test } from "node:test"
import { composeCompound, compoundGlyphBoxes } from "./compose"
import { SIGILS } from "./sigils.gen"
import { int, pick, randomSeal, rng } from "./fuzz"
import {
  AUX_PLACEMENTS,
  CirclePlacement,
  CompoundSeal,
  LINK_TYPES,
  MAX_CIRCLES,
  Seal,
  defaultSeal,
  isValidCompound,
} from "./types"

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
  const rings: Ring[] = [
    ...svg.matchAll(/<circle cx="([-\d.e]+)" cy="([-\d.e]+)" r="([\d.e]+)"/g),
  ].map((m) => ({ cx: +m[1], cy: +m[2], r: +m[3] }))
  // Only the core is drawn as arcs, and the core sits at the origin.
  for (const m of svg.matchAll(/ A([\d.]+),\1 /g)) rings.push({ cx: 0, cy: 0, r: +m[1] })
  return rings
}

// The nearest and farthest distance from (ox, oy) that a glyph's drawn box reaches,
// sampled along the box edges.
function span(
  key: string,
  cx: number,
  cy: number,
  target: number,
  rot: number,
  fit: "w" | "h",
  ox: number,
  oy: number,
) {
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
  // Every link is drawn wholly inside the viewBox, or the canvas clips it.
  const [x0, y0, side] = composeCompound(c)
    .match(/viewBox="([^"]+)"/)![1]
    .split(" ")
    .map(Number)
  for (const b of links) {
    const a = SIGILS[b.key]
    const s = b.target / (b.fit === "w" ? a.w : a.h)
    const hw = (a.w * s) / 2
    const hh = (a.h * s) / 2
    const r = (b.rot * Math.PI) / 180
    for (const [x, y] of [
      [-hw, -hh],
      [hw, -hh],
      [hw, hh],
      [-hw, hh],
    ]) {
      const px = b.cx + x * Math.cos(r) - y * Math.sin(r)
      const py = b.cy + x * Math.sin(r) + y * Math.cos(r)
      assert.ok(
        px >= x0 && px <= x0 + side && py >= y0 && py <= y0 + side,
        `${b.key} at (${b.cx.toFixed(0)},${b.cy.toFixed(0)}) leaves the viewBox\n${JSON.stringify(c)}`,
      )
    }
  }
  // A satellite link sits on its own spoke, within 30 deg of its satellite's
  // angle seen from the core; slid further it reads as a link to another
  // satellite. Satellites are spaced evenly from the top, in circle order.
  const sats = c.circles.flatMap((n, i) => (n.placement === "beside" ? [i] : []))
  c.links.forEach((e, k) => {
    const sat = c.circles[e.from].placement === "beside" ? e.from : e.to
    if (c.circles[sat].placement !== "beside") return
    const want = (sats.indexOf(sat) * 360) / sats.length
    const b = links.find((l) => l.unit === `lnk${k}`)!
    const got = (Math.atan2(b.cx, -b.cy) * 180) / Math.PI
    const off = Math.abs(((got - want + 540) % 360) - 180)
    assert.ok(
      off <= 30.5,
      `link ${k} sits ${off.toFixed(0)} deg off its satellite's spoke\n${JSON.stringify(c)}`,
    )
  })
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
  ring: {
    plain: false,
    targets: ["sensed", "close"],
    qualifiers: ["mind"],
    trigger: "casters-will",
  },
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
          circles: [
            { seal, placement: "core" },
            ...placements.map((placement) => ({ seal, placement })),
          ],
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
          circles: [
            { seal, placement: "core" },
            ...placements.map((placement) => ({ seal, placement })),
          ],
          links: placements.map((_, i) => ({ type, from: i + 1, to: 0 })),
        })
      }
    }
  }
})

// A satellite (beside) link sits on the spoke between the core and the satellite.
// When a glyph blocks that spot, the resolver slides the link to a nearby radius
// or angle; the new spot must still clear every ring line, the satellite's own
// ring included (debugger #79: a Disperse sigil pushed out to 1.1x the spoke
// radius sat on the third satellite's ring). Found by a seeded fuzz; this is the
// smallest case kept from it.
test("a satellite link pushed off its spoke still crosses no ring", () => {
  const core: Seal = {
    heart: { element: "nature-water", mode: "create", wrap: "loop" },
    daggers: [
      { dagger: "movement-directional", mod: "shape-sphere", count: 2, placement: "directional" },
      { dagger: "movement-directional", mod: "senses", count: 5, placement: "directional" },
      { dagger: "movement-directional", mod: "delay", count: 7, placement: "directional" },
    ],
    ring: {
      plain: false,
      targets: ["thought", "sensed"],
      qualifiers: ["nature-blank"],
      trigger: "casters-will",
    },
  }
  const third: Seal = {
    heart: { element: "nature-light", mode: "create", wrap: "reset" },
    daggers: [
      { dagger: "disperse", mod: "shape-teardrop", count: 6, placement: "directional" },
      { dagger: "grasp", mod: "none", count: 3, placement: "symmetric" },
      { dagger: "seek", mod: "shape-teardrop", count: 7, placement: "directional" },
    ],
    ring: {
      plain: false,
      targets: ["thought"],
      qualifiers: ["nature-air"],
      trigger: "casters-will",
    },
  }
  assertLinksClearRings({
    circles: [
      { seal: core, placement: "core" },
      { seal: defaultSeal(), placement: "beside" },
      { seal: defaultSeal(), placement: "beside" },
      { seal: third, placement: "beside" },
    ],
    links: [
      { type: "transfer", from: 1, to: 0 },
      { type: "transfer", from: 2, to: 0 },
      { type: "disperse", from: 3, to: 0 },
    ],
  })
})

// Random seals in editor-built compounds (every auxiliary linked to the core),
// every placement mixed: no link ever crosses a ring line.
test("fuzz: 3000 editor-built compounds, no link crosses a ring", () => {
  const r = rng(53)
  let checked = 0
  while (checked < 3000) {
    const n = int(r, 2, MAX_CIRCLES)
    const circles = Array.from({ length: n }, (_, i) => ({
      seal: randomSeal(r),
      placement: i === 0 ? ("core" as const) : pick(r, AUX_PLACEMENTS),
    }))
    const links = circles
      .slice(1)
      .map((_, i) => ({ type: pick(r, LINK_TYPES), from: i + 1, to: 0 }))
    const c: CompoundSeal = { circles, links }
    if (!isValidCompound(c)) continue
    assertLinksClearRings(c)
    checked++
  }
  assert.equal(checked, 3000)
})
