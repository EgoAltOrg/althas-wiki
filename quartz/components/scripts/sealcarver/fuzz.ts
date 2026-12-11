import {
  AUX_PLACEMENTS,
  CompoundSeal,
  DAGGERS,
  DAGGER_MODS,
  DaggerId,
  DaggerMod,
  ELEMENTS,
  ElementId,
  HeartMode,
  HeartWrap,
  LINK_TYPES,
  MAX_CIRCLES,
  MAX_DAGGER_GROUPS,
  MAX_RING_QUALIFIERS,
  MAX_RING_TARGETS,
  Placement,
  Seal,
  TARGETS,
  TargetId,
  TriggerId,
} from "./types"

// Seeded random seals and compounds for the fuzz suites (no-overlap, link seating).

export const WRAPS: HeartWrap[] = ["none", "loop", "reset"]

// Small seeded PRNG so a failure is reproducible.
export function rng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 0x100000000
  }
}
export const pick = <T>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]
export const int = (r: () => number, lo: number, hi: number): number =>
  lo + Math.floor(r() * (hi - lo + 1))

const NON_CASTER = ELEMENTS.filter((e) => e !== "caster-self") as ElementId[]

export function randomSeal(r: () => number): Seal {
  const groups = int(r, 1, MAX_DAGGER_GROUPS)
  const daggers = Array.from({ length: groups }, () => ({
    dagger: pick(r, DAGGERS) as DaggerId,
    mod: pick(r, DAGGER_MODS) as DaggerMod,
    count: int(r, 1, 8),
    placement: pick(r, ["symmetric", "directional"] as Placement[]),
  }))
  const plain = r() < 0.35
  let ring
  if (plain) {
    ring = {
      plain: true,
      targets: [] as TargetId[],
      qualifiers: [] as ElementId[],
      trigger: "none" as TriggerId,
    }
  } else {
    const nt = int(r, 1, MAX_RING_TARGETS)
    const nq = int(r, 0, MAX_RING_QUALIFIERS)
    const targets: TargetId[] = []
    while (targets.length < nt) {
      const t = pick(r, TARGETS) as TargetId
      if (!targets.includes(t)) targets.push(t)
    }
    const qualifiers: ElementId[] = []
    while (qualifiers.length < nq) {
      const q = pick(r, NON_CASTER)
      if (!qualifiers.includes(q)) qualifiers.push(q)
    }
    ring = {
      plain: false,
      targets,
      qualifiers,
      trigger: pick(r, ["none", "casters-will", "targets-will"] as TriggerId[]),
    }
  }
  return {
    heart: {
      element: pick(r, ELEMENTS) as ElementId,
      mode: pick(r, ["create", "manipulate"] as HeartMode[]),
      wrap: pick(r, WRAPS),
    },
    daggers,
    ring,
  }
}

export function randomCompound(r: () => number): CompoundSeal {
  const n = int(r, 1, MAX_CIRCLES)
  const circles = Array.from({ length: n }, (_, i) => ({
    seal: randomSeal(r),
    placement: i === 0 ? ("core" as const) : pick(r, AUX_PLACEMENTS),
  }))
  const links =
    n === 1
      ? []
      : Array.from({ length: int(r, 0, n - 1) }, () => {
          let from = int(r, 0, n - 1)
          let to = int(r, 0, n - 1)
          while (to === from) to = int(r, 0, n - 1)
          return { type: pick(r, LINK_TYPES), from, to }
        })
  return { circles, links }
}
