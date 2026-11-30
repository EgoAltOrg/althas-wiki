#!/usr/bin/env python3
"""Unit tests for check-spoiler-leak.py's scanner.
Run: python3 scripts/test-check-spoiler-leak.py"""
import importlib.util
import re
from pathlib import Path

spec = importlib.util.spec_from_file_location(
    "check_spoiler_leak", Path(__file__).resolve().parent / "check-spoiler-leak.py"
)
csl = importlib.util.module_from_spec(spec)
spec.loader.exec_module(csl)


def test_catches_the_real_leak():
    # The shape of the 2026-07-18 leak must be caught (Tier 1).
    leak = "said to grant its bearer a long life (the truth is otherwise, and is GM-only)."
    t1, t2 = csl.scan_text(leak)
    phrases = {p for _, p in t1}
    assert "gm-only" in phrases, "must catch 'GM-only' author terminology"
    assert "the truth is otherwise" in phrases, "must catch 'the truth is otherwise'"


def test_tier1_gm_terms():
    for s in ["This is GM-only.", "> [!gm-notes]", "a note for the GM here", "GM notes below"]:
        t1, _ = csl.scan_text(s)
        assert t1, f"expected a Tier 1 hit in: {s!r}"


def test_tier2_secret_signals():
    for s in ["He is secretly a traitor.", "not yet public knowledge", "posing as a merchant"]:
        _, t2 = csl.scan_text(s)
        assert t2, f"expected a Tier 2 hit in: {s!r}"


def test_perception_framing_is_tier2():
    # The shape of the 2026-09-27 leak must be caught (Tier 2).
    leak = "his manner is quiet and patient, and most read the scars on him as the marks of an honest trade."
    _, t2 = csl.scan_text(leak)
    assert t2, "must catch perception framing ('most read ... as')"
    for s in ["The old man passes for a hermit.", "By all appearances she is a widow."]:
        _, t2 = csl.scan_text(s)
        assert t2, f"expected a Tier 2 hit in: {s!r}"


def test_clean_public_prose_passes():
    clean = (
        "The Holy See governs the faith from Hilltop and fields the Parish of "
        "Inquisition as its investigative arm. House Voldis rules Voldaen."
    )
    t1, t2 = csl.scan_text(clean)
    assert not t1 and not t2, f"clean prose should not flag: {t1} {t2}"


def test_in_reality_is_tier2_not_tier1():
    # 'a hole in reality' is legit and only Tier 2 (allowlistable), never Tier 1.
    t1, t2 = csl.scan_text("Codex tears a small hole in reality.")
    assert not t1, "'in reality' must not be Tier 1"
    assert any(p == "in reality" for _, p in t2), "'in reality' should be a Tier 2 hit"


def test_perception_framing_any_subject():
    # The shapes of six lines that were live on a wiki (found 2026-09-30) and
    # slipped past a perception pattern that only knew seven hard-coded subjects.
    leaks = [
        "The villagers read it as a sign of good harvests.",
        "a match the city reads as its two richest families making peace",
        "which he passes off as a riding accident",
        "drowned, as the village believes, in the spring flood",
        "a hero in the eyes of the townsfolk",
        "Appearance only; the rest is held.",
    ]
    for s in leaks:
        t1, t2 = csl.scan_text(s)
        assert t2 and not t1, f"expected a Tier 2 (not Tier 1) hit in: {s!r} (got {t1} {t2})"


def test_secret_existence_phrases_are_tier2():
    for s in [
        "The city reads the treaty as a surrender.",
        "They take him for a god.",
        "the stranger mistook the old man for a beggar",
        "a quiet man who reads as harmless",
        "a scar, as most believe, from a hunting trip",
        "the war, as the crown presents it, was just",
        "She is taken to be of that house.",
        "It is publicly known as a hunting lodge.",
        "He never said otherwise.",
        "A homebrew subclass.",
        "a placeholder name",
    ]:
        t1, t2 = csl.scan_text(s)
        assert t2 and not t1, f"expected a Tier 2 (not Tier 1) hit in: {s!r} (got {t1} {t2})"


def test_perception_framing_with_hyphenated_or_such_complement():
    # "as well-earned" / "as such a man" are perception framing; only the bare
    # "reads as well" / "reads as such" / "reads as follows" forms are prose.
    for s in [
        "most read the scars on him as well-earned",
        "Most see him as well-meaning.",
        "Everyone took him as well-born",
        "most see him as such a man",
    ]:
        t1, t2 = csl.scan_text(s)
        assert t2 and not t1, f"expected a Tier 2 (not Tier 1) hit in: {s!r} (got {t1} {t2})"


def test_subject_anchored_for_granted_still_caught():
    # The "granted" idiom is skipped only for the any-subject "take it for";
    # with a perceiver subject it is the cover-story shape and stays flagged.
    for s in [
        "Most took it for granted that the bridge would hold",
        "Everyone took it for granted.",
        "Most took him for granted",
    ]:
        t1, t2 = csl.scan_text(s)
        assert t2 and not t1, f"expected a Tier 2 (not Tier 1) hit in: {s!r} (got {t1} {t2})"


def test_spaced_character_and_fiction_are_tier2_not_tier1():
    # Ordinary English, so allowlistable Tier 2; only the hyphenated jargon is Tier 1.
    for s in ["It was out of character for the duke.", "a tale that lives only in fiction"]:
        t1, t2 = csl.scan_text(s)
        assert not t1, f"must not be Tier 1: {s!r} -> {t1}"
        assert t2, f"expected a Tier 2 hit in: {s!r}"


def test_new_author_terms_are_tier1():
    for s in ["In-fiction, she is a priest.", "an out-of-character aside", "pending a design pass"]:
        t1, _ = csl.scan_text(s)
        assert t1, f"expected a Tier 1 hit in: {s!r}"


def test_extra_author_terms_join_tier1():
    # A wiki's own internal names (its allowlist's extra_author_terms) are Tier 1
    # for that wiki only; clean prose with the same words stays clean.
    res = csl.tier1_for({"extra_author_terms": [r"\bwinter recess\b"]})
    t1, _ = csl.scan_text("during the Winter Recess", res)
    assert t1, "a per-wiki author term must be Tier 1"
    t1, t2 = csl.scan_text("the recess of a long winter", res)
    assert not t1 and not t2, f"clean prose should not flag: {t1} {t2}"
    t1, _ = csl.scan_text("during the Winter Recess")
    assert not t1, "a per-wiki term must not leak into the default set"


def test_perception_framing_stays_tight():
    # Ordinary prose the subject-agnostic patterns must not flag.
    for s in [
        "In their absence the council took up authority as steward.",
        "a lens that makes what comes through read as fire",
        "The inscription reads as follows.",
        "the great houses took the regency for themselves",
        "see that page for how the spell works",
        "a surveyor read the ground for a colony",
        "a weapon that takes a different form for each generation",
        "The house takes as its sigil a wolf.",
        "They took it for granted.",
        "He took the throne as regent.",
        "she took her place as head of the house",
    ]:
        t1, t2 = csl.scan_text(s)
        assert not t1 and not t2, f"clean prose should not flag: {s!r} -> {t1} {t2}"


def test_strict_default_flags_gm_role():
    # No tier1_res passed -> strict set (author markers + GM role), i.e. the
    # pre-config default a single-GM wiki relies on. Bare 'GM' is Tier 1.
    t1, _ = csl.scan_text("the GM decides the outcome")
    assert any(p == "gm" for _, p in t1), "strict default must flag the GM role term"


def test_gm_role_opt_out_still_blocks_author_markers():
    # An open table opts the GM ROLE words out of Tier 1 (author markers only).
    role_off = csl.TIER1_AUTHOR_RE
    t1, _ = csl.scan_text("each session has a different GM", role_off)
    assert not t1, "with role opt-out, the bare role word must be allowed"
    t1, _ = csl.scan_text("the GM decides", role_off)
    assert not t1, "with role opt-out, 'the GM' must be allowed"
    # The real leak vectors stay Tier 1 no matter what the flag says.
    for marker in ["> [!gm-only] hidden", "this is GM-only", "the truth is otherwise"]:
        t1, _ = csl.scan_text(marker, role_off)
        assert t1, f"author marker must stay Tier 1 under role opt-out: {marker!r}"


def test_session_citations_fail_the_gate():
    # Debugger #81: an author-side citation of a session recap reached public
    # prose on 12 pages (2026-11-29). Both shapes must fail the gate: the
    # linked form, and the form check-broken-links --fix leaves after it
    # de-links the citation.
    for s in [
        "Caz sent his body back (session four, [[../sessions/session-04-recap|the recap]]).",
        "Caz sent his body back (session four, the recap).",
        "He swore the oath (session 12).",
        "see [[sessions/session-07-recap]]",
    ]:
        t1, t2 = csl.scan_text(s)
        assert t1 or t2, f"a session citation must fail the gate: {s!r}"


def test_each_session_citation_pattern_is_pinned():
    # One sample per pattern that only that pattern catches, so deleting
    # either pattern turns this test red.
    path_only = [
        "see [[../sessions/session-07-prep|the prep]]",
        # The form an unaliased citation link de-links to (its target).
        "Caz sent his body back (../sessions/session-04-recap).",
    ]
    paren_only = ["He swore the oath (session 12).", "It burned (session four, the recap)."]
    path_rx = re.compile(r"\bsessions/session-\d+", re.IGNORECASE)
    for s in path_only + paren_only:
        _, t2 = csl.scan_text(s)
        assert t2, f"a session citation must fail the gate: {s!r}"
    for s in path_only:
        assert all(path_rx.search(p) for _, p in csl.scan_text(s)[1]), s
    for s in paren_only:
        assert all(p.startswith("(") for _, p in csl.scan_text(s)[1]), s


def test_ordinary_session_vocabulary_passes():
    # Player-facing pages on the open-table wiki use 'session' as table
    # vocabulary, and the Althas index uses it once; none of these is a citation.
    for s in [
        "## Big Questions (keep in mind every session)",
        "one short rest a session; a long rest happens only at a sanctuary",
        "A short Session 0 gets you one in an evening.",
        "Sessions start and end at a safe sanctuary.",
        "everyone plans the assault together out of session",
        "Each session opens with a short recap of last week.",
        "Grab the Session-0 walkthrough.",
        "(Session 0 is optional for returning players.)",
    ]:
        t1, t2 = csl.scan_text(s)
        assert not t1 and not t2, f"clean prose should not flag: {s!r} -> {t1} {t2}"


if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            print(f"  PASS {name}")
    print("All check-spoiler-leak tests passed.")
