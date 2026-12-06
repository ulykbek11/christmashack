import { describe, expect, it } from "vitest";
import { canonicalDrawInput, drawResponseForActor, drawSecretSanta, seededRng } from "../shared/draw";

const people = (n: number) => Array.from({ length: n }, (_, i) => `u${i + 1}`);

function assertValid(
  participants: string[],
  exclusions: [string, string][],
  pairs: { giver: string; recipient: string }[],
) {
  expect(pairs).toHaveLength(participants.length);
  const givers = new Set(pairs.map((pair) => pair.giver));
  const recipients = new Set(pairs.map((pair) => pair.recipient));
  expect(givers).toEqual(new Set(participants));
  expect(recipients).toEqual(new Set(participants));
  for (const pair of pairs) {
    expect(pair.giver).not.toBe(pair.recipient);
  }
  for (const [a, b] of exclusions) {
    expect(pairs.some((pair) => pair.giver === a && pair.recipient === b)).toBe(false);
    expect(pairs.some((pair) => pair.giver === b && pair.recipient === a)).toBe(false);
  }
}

describe("drawSecretSanta", () => {
  it("rejects fewer than two people", () => {
    const empty = drawSecretSanta([]);
    const solo = drawSecretSanta(["solo"]);
    expect(empty.ok).toBe(false);
    expect(solo.ok).toBe(false);
    if (!empty.ok) expect(empty.code).toBe("TOO_FEW");
    if (!solo.ok) expect(solo.code).toBe("TOO_FEW");
  });

  it("rejects duplicates and unknown exclusions", () => {
    const dup = drawSecretSanta(["a", "a", "b"]);
    const unknown = drawSecretSanta(["a", "b"], [["a", "ghost"]]);
    expect(dup.ok).toBe(false);
    expect(unknown.ok).toBe(false);
    if (!dup.ok) expect(dup.code).toBe("DUPLICATES");
    if (!unknown.ok) expect(unknown.code).toBe("UNKNOWN_PERSON");
  });

  it("builds a derangement for 2, 3 and 6 people", () => {
    for (const size of [2, 3, 6]) {
      const ids = people(size);
      const result = drawSecretSanta(ids, [], () => 0.42);
      expect(result.ok).toBe(true);
      if (result.ok) assertValid(ids, [], result.pairs);
    }
  });

  it("is impossible for three people when one pair is excluded", () => {
    const result = drawSecretSanta(["a", "b", "c"], [["a", "b"]]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("IMPOSSIBLE");
      expect(result.message).toMatch(/невозможна/);
    }
  });

  it("is impossible when someone is excluded from everybody else", () => {
    const result = drawSecretSanta(
      ["a", "b", "c", "d"],
      [
        ["a", "b"],
        ["a", "c"],
        ["a", "d"],
      ],
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("IMPOSSIBLE");
  });

  it("keeps an excluded couple apart in a group of four", () => {
    const ids = ["a", "b", "c", "d"];
    const exclusions: [string, string][] = [["a", "b"]];
    for (let seed = 1; seed <= 12; seed += 1) {
      const result = drawSecretSanta(ids, exclusions, () => ((seed * 17) % 100) / 100);
      expect(result.ok).toBe(true);
      if (result.ok) assertValid(ids, exclusions, result.pairs);
    }
  });

  it("treats exclusions as mutual regardless of order", () => {
    const forward = drawSecretSanta(["a", "b", "c"], [["a", "b"]]);
    const backward = drawSecretSanta(["a", "b", "c"], [["b", "a"]]);
    expect(forward.ok).toBe(false);
    expect(backward.ok).toBe(false);
  });

  it("produces more than one distinct draw for five people", () => {
    const ids = people(5);
    const seen = new Set<string>();
    for (let i = 0; i < 30; i += 1) {
      let n = i + 1;
      const rng = () => {
        n = (n * 48271) % 2147483647;
        return n / 2147483647;
      };
      const result = drawSecretSanta(ids, [], rng);
      expect(result.ok).toBe(true);
      if (result.ok) {
        assertValid(ids, [], result.pairs);
        seen.add(
          result.pairs
            .slice()
            .sort((x, y) => x.giver.localeCompare(y.giver))
            .map((pair) => `${pair.giver}>${pair.recipient}`)
            .join("|"),
        );
      }
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  it("rejects groups above the safety cap", () => {
    const result = drawSecretSanta(people(201));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("TOO_MANY");
  });

  it("returns only the actor's recipient", () => {
    const response = drawResponseForActor(
      "org",
      [
        { giver: "org", recipient: "a" },
        { giver: "a", recipient: "b" },
        { giver: "b", recipient: "org" },
      ],
      { org: "Организатор", a: "Айгерим", b: "Данияр" },
    );
    expect(response.recipient).toEqual({ id: "a", display_name: "Айгерим" });
    const json = JSON.stringify(response);
    expect(json).not.toContain("Данияр");
    expect(json).not.toContain("\"b\"");
  });

  it("finishes a 40 person draw quickly", () => {
    const started = Date.now();
    const result = drawSecretSanta(people(40));
    expect(result.ok).toBe(true);
    expect(Date.now() - started).toBeLessThan(500);
    if (result.ok) assertValid(people(40), [], result.pairs);
  });

  it("reproduces identical pairs from the same seed and canonical input (provably-fair)", () => {
    const seed = "9f4c1234abcd56789f4c1234abcd5678";
    const c1 = canonicalDrawInput(["u3", "u1", "u4", "u2"], [["u2", "u1"]]);
    const c2 = canonicalDrawInput(["u1", "u2", "u3", "u4"], [["u1", "u2"]]);
    const r1 = drawSecretSanta(c1.participants, c1.exclusions, seededRng(seed));
    const r2 = drawSecretSanta(c2.participants, c2.exclusions, seededRng(seed));
    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    if (r1.ok && r2.ok) {
      assertValid(c1.participants, c1.exclusions, r1.pairs);
      expect(r1.pairs).toEqual(r2.pairs);
    }
  });
});
