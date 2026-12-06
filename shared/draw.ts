export type DrawFailureCode = "TOO_FEW" | "TOO_MANY" | "DUPLICATES" | "UNKNOWN_PERSON" | "IMPOSSIBLE";

export type DrawSuccess = {
  ok: true;
  pairs: { giver: string; recipient: string }[];
};

export type DrawFailure = {
  ok: false;
  code: DrawFailureCode;
  message: string;
};

export type DrawOutcome = DrawSuccess | DrawFailure;

const MESSAGES: Record<DrawFailureCode, string> = {
  TOO_FEW: "Нужно минимум два участника.",
  TOO_MANY: "Слишком много участников для одной жеребьёвки.",
  DUPLICATES: "В списке участников есть повторы.",
  UNKNOWN_PERSON: "Исключение ссылается на человека, которого нет в группе.",
  IMPOSSIBLE:
    "С такими исключениями жеребьёвка невозможна: нельзя сделать так, чтобы каждый дарил ровно одному, получал ровно один подарок и никто не дарил себе. Уберите часть исключений или пригласите ещё людей.",
};

function fail(code: DrawFailureCode): DrawFailure {
  return { ok: false, code, message: MESSAGES[code] };
}

function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}\0${b}` : `${b}\0${a}`;
}

/**
 * Secret Santa draw: a random derangement (perfect matching in the bipartite
 * graph of people → allowed recipients) that honours mutual exclusion pairs.
 * Exclusions mean "these two do not give to each other".
 * Kuhn's algorithm finds a perfect matching in polynomial time; edge order is
 * shuffled so successive draws differ.
 */
export function drawSecretSanta(
  participants: readonly string[],
  exclusions: readonly (readonly [string, string])[] = [],
  rng: () => number = Math.random,
): DrawOutcome {
  if (participants.length < 2) return fail("TOO_FEW");
  if (participants.length > 200) return fail("TOO_MANY");
  if (new Set(participants).size !== participants.length) return fail("DUPLICATES");

  const people = new Set(participants);
  const forbidden = new Set<string>();
  for (const [rawA, rawB] of exclusions) {
    const a = rawA;
    const b = rawB;
    if (a === b) continue;
    if (!people.has(a) || !people.has(b)) return fail("UNKNOWN_PERSON");
    forbidden.add(pairKey(a, b));
  }

  const adj = new Map<string, string[]>();
  for (const giver of participants) {
    const options = shuffle(
      participants.filter((recipient) => recipient !== giver && !forbidden.has(pairKey(giver, recipient))),
      rng,
    );
    if (options.length === 0) return fail("IMPOSSIBLE");
    adj.set(giver, options);
  }

  const matchTo = new Map<string, string>();

  const dfs = (giver: string, seen: Set<string>): boolean => {
    const options = adj.get(giver);
    if (!options) return false;
    for (const recipient of options) {
      if (seen.has(recipient)) continue;
      seen.add(recipient);
      const current = matchTo.get(recipient);
      if (!current || dfs(current, seen)) {
        matchTo.set(recipient, giver);
        return true;
      }
    }
    return false;
  };

  for (const giver of shuffle(participants, rng)) {
    if (!dfs(giver, new Set())) return fail("IMPOSSIBLE");
  }

  if (matchTo.size !== participants.length) return fail("IMPOSSIBLE");

  const pairs = [...matchTo.entries()].map(([recipient, giver]) => ({ giver, recipient }));
  if (!isValidAssignment(participants, pairs, forbidden)) return fail("IMPOSSIBLE");
  return { ok: true, pairs };
}

/** What the draw endpoint is allowed to show the person who pressed the button. */
export function seededRng(seedHex: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedHex.length; i += 1) {
    h ^= seedHex.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let state = h || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function canonicalDrawInput(
  participants: readonly string[],
  exclusions: readonly (readonly [string, string])[] = [],
): { participants: string[]; exclusions: [string, string][] } {
  const sortedParticipants = [...participants].sort((a, b) => a.localeCompare(b));
  const sortedExclusions = exclusions
    .map(([a, b]): [string, string] => (a < b ? [a, b] : [b, a]))
    .sort(([a1, b1], [a2, b2]) => a1.localeCompare(a2) || b1.localeCompare(b2));
  return { participants: sortedParticipants, exclusions: sortedExclusions };
}

export function drawResponseForActor(
  actorId: string,
  pairs: readonly { giver: string; recipient: string }[],
  names: Readonly<Record<string, string>>,
): { recipient: { id: string; display_name: string } | null } {
  const mine = pairs.find((pair) => pair.giver === actorId);
  if (!mine) return { recipient: null };
  return {
    recipient: {
      id: mine.recipient,
      display_name: names[mine.recipient] ?? "Участник",
    },
  };
}

function isValidAssignment(
  participants: readonly string[],
  pairs: { giver: string; recipient: string }[],
  forbidden: Set<string>,
): boolean {
  if (pairs.length !== participants.length) return false;
  const givers = new Set<string>();
  const recipients = new Set<string>();
  const allowed = new Set(participants);
  for (const pair of pairs) {
    if (!allowed.has(pair.giver) || !allowed.has(pair.recipient)) return false;
    if (pair.giver === pair.recipient) return false;
    if (forbidden.has(pairKey(pair.giver, pair.recipient))) return false;
    if (givers.has(pair.giver) || recipients.has(pair.recipient)) return false;
    givers.add(pair.giver);
    recipients.add(pair.recipient);
  }
  return givers.size === participants.length && recipients.size === participants.length;
}
