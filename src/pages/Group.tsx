import { FormEvent, lazy, Suspense, useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { drawSecretSanta, seededRng } from "../../shared/draw";
import { buildGroupNameMap } from "../../shared/names";
import { RecipientDeliveryBox, SantaDeliveryBox } from "../components/Delivery";
import { ElfAsk, ElfInbox, GiftHints, ThanksNote, useLinkPreview } from "../components/Extras";
import { GroupPoolBox } from "../components/GroupPool";
import { Avatar, FestiveProgress, Gift3D, GiftDivider, IconChat, IconCopy, IconShare, Top, useToast } from "../components/ui";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatDay, formatKzt, inviteLinks, pluralize, safeName, statusLabel, todayAlmaty } from "../lib/format";
import { useI18n, type Locale } from "../lib/i18n";
import { supabase, withRetry } from "../lib/supabase";

const Ceremony = lazy(() => import("../components/Ceremony").then((m) => ({ default: m.Ceremony })));

type GroupRow = {
  id: string;
  name: string;
  budget_kzt: number;
  draw_at: string | null;
  gift_date: string;
  revealed_at: string | null;
  early_reveal?: boolean;
  wishlist_deadline: string | null;
  invite_code: string;
  organizer_id: string;
  status: "gathering" | "drawn" | "revealed";
  is_demo: boolean;
};

type Member = {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  is_organizer: boolean;
  is_demo: boolean;
  wishes: number;
  antis: number;
};

type Wish = {
  id: string;
  title: string;
  comment: string | null;
  url: string | null;
  image_url: string | null;
  price_kzt: number | null;
  is_anti: boolean;
  user_id: string;
};

type RecipientCard = {
  assignment_id: string;
  bought: boolean;
  received: boolean;
  recipient: { id: string; display_name: string; avatar_url: string | null };
  excluded_names: string[] | null;
  exclusion_respected: boolean;
};

type SantaThread = { assignment_id: string; bought: boolean; received: boolean } | null;
type Seal = { a: string; b: string; respected: boolean | null };
type DrawnTab = "recipient" | "santa" | "group";

type FairInfo = {
  commitmentHash: string;
  seed: string | null;
  participants: string[];
  exclusions: [string, string][];
  pairs: { giver: string; recipient: string }[] | null;
};

type WishDraft = {
  title: string;
  comment: string;
  url: string;
  anti: boolean;
};

function readDraft(groupId: string): WishDraft {
  try {
    const raw = sessionStorage.getItem(`santa.draft.${groupId}`);
    if (!raw) return { title: "", comment: "", url: "", anti: false };
    const parsed = JSON.parse(raw) as Partial<WishDraft>;
    return {
      title: typeof parsed.title === "string" ? parsed.title : "",
      comment: typeof parsed.comment === "string" ? parsed.comment : "",
      url: typeof parsed.url === "string" ? parsed.url : "",
      anti: Boolean(parsed.anti),
    };
  } catch {
    return { title: "", comment: "", url: "", anti: false };
  }
}

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}

function safeHref(url: string | null): string | null {
  if (!url) return null;
  return /^https?:\/\//i.test(url.trim()) ? url.trim() : null;
}

function statusClass(status: string): string {
  if (status === "drawn") return "status-pill status-drawn";
  if (status === "revealed") return "status-pill status-revealed";
  return "status-pill status-gathering";
}

async function sha256Browser(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await window.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function WishCard({
  wish,
  locale,
  wantLabel,
  antiLabel,
  removeLabel,
  openLabel,
  onDelete,
}: {
  wish: Wish;
  locale: Locale;
  wantLabel: string;
  antiLabel: string;
  removeLabel: string;
  openLabel: string;
  onDelete?: (id: string) => void;
}) {
  const href = safeHref(wish.url);
  return (
    <div className={wish.is_anti ? "wish-card anti" : "wish-card"}>
      {wish.image_url ? <img src={wish.image_url} alt="" className="wish-thumb" /> : null}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="between" style={{ alignItems: "flex-start" }}>
          <div>
            <span className={wish.is_anti ? "wish-tag anti" : "wish-tag want"}>
              {wish.is_anti ? antiLabel : wantLabel}
            </span>
            {wish.price_kzt ? (
              <span className="wish-tag price" style={{ marginLeft: 6 }}>
                {formatKzt(wish.price_kzt, locale)}
              </span>
            ) : null}
            <div style={{ fontWeight: 600, fontSize: 15 }}>{wish.title}</div>
          </div>
          {onDelete ? (
            <button type="button" className="linkish" style={{ padding: "0 4px", flex: "none" }} onClick={() => onDelete(wish.id)}>
              {removeLabel}
            </button>
          ) : null}
        </div>
        {wish.comment ? <div className="muted">{wish.comment}</div> : null}
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer" className="wish-link">
            {openLabel}
          </a>
        ) : null}
      </div>
    </div>
  );
}

export function GroupPage() {
  const { id = "" } = useParams();
  const { session } = useAuth();
  const { locale, t } = useI18n();
  const toast = useToast();
  const me = session?.user.id ?? "";

  const [group, setGroup] = useState<GroupRow | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [wishes, setWishes] = useState<Wish[]>([]);
  const [recipientWishes, setRecipientWishes] = useState<Wish[]>([]);
  const [exclusions, setExclusions] = useState<{ id: string; user_a: string; user_b: string }[]>([]);
  const [recipient, setRecipient] = useState<RecipientCard | null>(null);
  const [santa, setSanta] = useState<SantaThread>(null);
  const [seals, setSeals] = useState<Seal[]>([]);
  const [revealed, setRevealed] = useState<{ giver: string; recipient: string }[] | null>(null);
  const [progress, setProgress] = useState<{ members: number; with_wishlist: number; bought: number; received: number } | null>(null);
  const [fairInfo, setFairInfo] = useState<FairInfo | null>(null);
  const [fairStatus, setFairStatus] = useState<string | null>(null);
  const [scheduleDate, setScheduleDate] = useState("");
  const [scheduleBusy, setScheduleBusy] = useState(false);

  const [thanksText, setThanksText] = useState("");
  const [thanksPhoto, setThanksPhoto] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [drawing, setDrawing] = useState(false);
  const [tab, setTab] = useState<DrawnTab>("recipient");
  const [cardFlipped, setCardFlipped] = useState(true);

  const [userA, setUserA] = useState("");
  const [userB, setUserB] = useState("");
  const [familyPick, setFamilyPick] = useState<string[]>([]);

  const [draft, setDraft] = useState<WishDraft>(() => readDraft(id));
  const [ceremony, setCeremony] = useState<RecipientCard["recipient"] | null>(null);

  useEffect(() => {
    setDraft(readDraft(id));
  }, [id]);

  function updateDraft(patch: Partial<WishDraft>) {
    setDraft((prev) => {
      const next = { ...prev, ...patch };
      try {
        sessionStorage.setItem(`santa.draft.${id}`, JSON.stringify(next));
      } catch {
        // ignore storage limits
      }
      return next;
    });
  }

  const { preview, loading: previewLoading, error: previewError } = useLinkPreview(
    draft.url,
    draft.url.trim().length > 10 && !draft.anti,
  );
  useEffect(() => {
    if (preview?.title) {
      setDraft((prev) => {
        if (prev.title.trim()) return prev;
        const next = { ...prev, title: preview.title || prev.title };
        try {
          sessionStorage.setItem(`santa.draft.${id}`, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
    }
  }, [preview, id]);

  const load = useCallback(async (): Promise<GroupRow | null> => {
    if (!supabase || !me) return null;
    const { data: groupRow, error: groupError } = await withRetry(() =>
      supabase!.from("groups").select("*").eq("id", id).maybeSingle(),
    );
    if (groupError || !groupRow) {
      setError(groupError?.message || t.groupNotFound);
      setLoading(false);
      return null;
    }
    const current = groupRow as GroupRow;
    setGroup(current);
    setScheduleDate(current.draw_at ? current.draw_at.slice(0, 10) : "");
    setError(null);

    const isOrg = current.organizer_id === me;

    const [roster, wishRows, mine, thread] = await Promise.all([
      withRetry(() => supabase!.rpc("member_roster", { p_group_id: id })),
      withRetry(() =>
        supabase!
          .from("wishlist_items")
          .select("id, title, comment, url, image_url, price_kzt, is_anti, user_id")
          .eq("group_id", id)
          .eq("user_id", me),
      ),
      withRetry(() => supabase!.rpc("my_recipient", { p_group_id: id })),
      withRetry(() => supabase!.rpc("my_santa_thread", { p_group_id: id })),
    ]);

    if (isOrg) {
      const [exclusionRows, report, prog] = await Promise.all([
        withRetry(() => supabase!.from("exclusions").select("id, user_a, user_b").eq("group_id", id)),
        withRetry(() => supabase!.rpc("exclusion_report", { p_group_id: id })),
        withRetry(() => supabase!.rpc("group_progress", { p_group_id: id })),
      ]);
      setExclusions((exclusionRows.data ?? []) as { id: string; user_a: string; user_b: string }[]);
      setSeals(
        ((report.data ?? []) as Seal[]).map((s) => ({
          ...s,
          a: safeName(s.a, s.a, locale),
          b: safeName(s.b, s.b, locale),
        })),
      );
      setProgress((prog.data as typeof progress) ?? null);
    } else {
      setExclusions([]);
      setSeals([]);
      setProgress(null);
    }

    if (roster.error) setError(roster.error.message);
    const rawRoster = (roster.data ?? []) as Member[];
    const groupNames = buildGroupNameMap(
      rawRoster.map((m) => ({ user_id: m.user_id, display_name: m.display_name })),
      locale,
    );
    const rosterList = rawRoster.map((m) => ({
      ...m,
      display_name: groupNames.get(m.user_id) || safeName(m.display_name, m.user_id, locale),
    }));
    setMembers(rosterList);
    if (rosterList.length >= 2) {
      setUserA((prev) => prev || rosterList[0].user_id);
      setUserB((prev) => prev || rosterList[1].user_id);
    }
    setWishes((wishRows.data ?? []) as Wish[]);

    const rawCard = (mine.data as RecipientCard | null) ?? null;
    const card = rawCard
      ? {
          ...rawCard,
          recipient: {
            ...rawCard.recipient,
            display_name:
              groupNames.get(rawCard.recipient.id) ||
              safeName(rawCard.recipient.display_name, rawCard.recipient.id, locale),
          },
          excluded_names: rawCard.excluded_names?.map((n, idx) => safeName(n, idx + 1, locale)) ?? null,
        }
      : null;
    setRecipient(card);
    setSanta((thread.data as SantaThread) ?? null);

    api<FairInfo>(`/api/groups/${id}/draw`, { action: "fair" })
      .then((fair) => setFairInfo(fair))
      .catch(() => undefined);

    if (current.status !== "gathering") {
      api<{ thanksText: string; thanksPhoto: string | null }>(`/api/groups/${id}/draw`, { action: "santa_meta" })
        .then((meta) => {
          setThanksText((prev) => prev || meta.thanksText);
          setThanksPhoto(meta.thanksPhoto);
        })
        .catch(() => undefined);
    }

    if (current.status === "revealed") {
      const { data } = await withRetry(() => supabase!.rpc("reveal_pairs", { p_group_id: id }));
      setRevealed(
        ((data ?? []) as { giver: string; recipient: string }[]).map((p, idx) => ({
          giver: safeName(p.giver, idx + 1, locale),
          recipient: safeName(p.recipient, idx + 1, locale),
        })),
      );
    }

    if (card?.recipient?.id) {
      const { data } = await withRetry(() =>
        supabase!
          .from("wishlist_items")
          .select("id, title, comment, url, image_url, price_kzt, is_anti, user_id")
          .eq("group_id", id)
          .eq("user_id", card.recipient.id),
      );
      setRecipientWishes((data ?? []) as Wish[]);
    } else {
      setRecipientWishes([]);
    }
    setLoading(false);
    return current;
  }, [id, me, locale, t.groupNotFound]);

  useEffect(() => {
    if (me) void load();
  }, [me, load]);

  if (loading) {
    return (
      <main className="screen">
        <Top title={t.groupTitle} back />
        <div className="card-soft">
          <p className="muted-light">{t.openingGroup}</p>
        </div>
      </main>
    );
  }

  if (!group) {
    return (
      <main className="screen">
        <Top title={t.groupTitle} back />
        <div className="banner">{error || t.groupNotFound}</div>
        <div className="row" style={{ marginTop: 12 }}>
          <button type="button" className="btn btn-pine" onClick={() => void load()}>{t.retry}</button>
          <Link to="/" className="btn btn-ghost">{t.toHome}</Link>
        </div>
      </main>
    );
  }

  const organizer = group.organizer_id === me;
  const links = inviteLinks(group.invite_code);
  const nameById = new Map(members.map((member) => [member.user_id, member.display_name]));
  const isBeforeGiftDate = todayAlmaty() < group.gift_date;

  async function shareTelegram() {
    const text = `${t.appTitle} «${group?.name}». ${group?.invite_code}`;
    const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(links.telegram)}&text=${encodeURIComponent(text)}`;
    if (window.Telegram?.WebApp?.openTelegramLink) {
      window.Telegram.WebApp.openTelegramLink(shareUrl);
      return;
    }
    if (navigator.share) {
      try {
        await navigator.share({ title: group?.name, text, url: links.telegram });
        return;
      } catch {
        // dismissed
      }
    }
    const ok = await copyText(`${text}\n${links.telegram}`);
    toast(ok ? t.tgLinkCopied : links.telegram);
  }

  async function copyWebLink() {
    const ok = await copyText(links.web);
    toast(ok ? t.webLinkCopied : links.web);
  }

  async function copyInviteCode() {
    const code = group?.invite_code || "";
    const ok = await copyText(code);
    toast(ok ? t.codeCopied(code) : code);
  }

  async function updateSchedule(nextDate: string | null) {
    if (!supabase || !group) return;
    setScheduleBusy(true);
    setError(null);
    const { error: rpcError } = await supabase.rpc("set_draw_schedule", {
      p_group_id: group.id,
      p_draw_at: nextDate ? `${nextDate}T12:00:00+05:00` : null,
    });
    setScheduleBusy(false);
    if (rpcError) setError(rpcError.message);
    else {
      toast(t.scheduleSaved);
      await load();
    }
  }

  async function addWish(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    const { error: insertError } = await withRetry(() =>
      supabase!.from("wishlist_items").insert({
        group_id: group?.id,
        user_id: me,
        title: (preview?.title && !draft.title.trim() ? preview.title : draft.title).trim(),
        comment: draft.comment.trim() || null,
        url: draft.anti ? null : draft.url.trim() || null,
        image_url: draft.anti ? null : preview?.image || null,
        price_kzt: draft.anti ? null : preview?.priceKzt ?? null,
        is_anti: draft.anti,
      }),
    );
    if (insertError) setError(insertError.message);
    else {
      const wasAnti = draft.anti;
      updateDraft({ title: "", comment: "", url: "", anti: false });
      toast(wasAnti ? t.addedAntiToast : t.addedWantToast);
      await load();
    }
  }

  async function removeWish(wishId: string) {
    if (!supabase) return;
    await withRetry(() => supabase!.from("wishlist_items").delete().eq("id", wishId));
    await load();
  }

  async function addExclusion(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !userA || !userB || userA === userB) {
      setError(t.pickTwoDifferent);
      return;
    }
    setError(null);
    const { error: insertError } = await supabase.from("exclusions").insert({ group_id: id, user_a: userA, user_b: userB });
    if (insertError) {
      setError(insertError.message.includes("duplicate") || insertError.code === "23505" ? t.ruleExists : insertError.message);
    } else {
      toast(t.exclusionAdded);
      await load();
    }
  }

  async function addFamilyExclusions() {
    if (!supabase || familyPick.length < 2) {
      setError(t.pickMinTwoFamily);
      return;
    }
    setError(null);
    const pairsToAdd: { group_id: string; user_a: string; user_b: string }[] = [];
    for (let i = 0; i < familyPick.length; i += 1) {
      for (let j = i + 1; j < familyPick.length; j += 1) {
        const a = familyPick[i];
        const b = familyPick[j];
        const exists = exclusions.some((e) => (e.user_a === a && e.user_b === b) || (e.user_a === b && e.user_b === a));
        if (!exists) pairsToAdd.push({ group_id: id, user_a: a, user_b: b });
      }
    }
    if (pairsToAdd.length === 0) {
      toast(t.allFamilyExists);
      return;
    }
    const { error: insertError } = await supabase.from("exclusions").insert(pairsToAdd);
    if (insertError) setError(insertError.message);
    else {
      setFamilyPick([]);
      toast(t.rulesAdded(pairsToAdd.length));
      await load();
    }
  }

  async function removeExclusion(exclusionId: string) {
    if (!supabase) return;
    await supabase.from("exclusions").delete().eq("id", exclusionId);
    await load();
  }

  async function draw() {
    setDrawing(true);
    setError(null);
    try {
      const payload = await api<{ recipient: RecipientCard["recipient"] | null }>(`/api/groups/${id}/draw`, {});
      const fresh = await load();
      if (payload.recipient) setCeremony(payload.recipient);
      else if (fresh && fresh.status !== "gathering") {
        const { data } = await supabase!.rpc("my_recipient", { p_group_id: id });
        const card = data as RecipientCard | null;
        if (card?.recipient) setCeremony(card.recipient);
      }
      setTab("recipient");
    } catch (drawError) {
      const fresh = await load();
      if (fresh && fresh.status !== "gathering") {
        const { data } = await supabase!.rpc("my_recipient", { p_group_id: id });
        const card = data as RecipientCard | null;
        if (card?.recipient) setCeremony(card.recipient);
        else setError(drawError instanceof Error ? drawError.message : t.hintsError);
      } else {
        setError(drawError instanceof Error ? drawError.message : t.hintsError);
      }
    } finally {
      setDrawing(false);
    }
  }

  async function toggleBought(value: boolean) {
    if (!recipient) return;
    setError(null);
    try {
      await api(`/api/groups/${id}/draw`, {
        action: "set_bought",
        assignmentId: recipient.assignment_id,
        value,
      });
      toast(value ? t.boughtToast : t.unmarkedToast);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.hintsError);
    }
  }

  async function toggleReceived(value: boolean) {
    if (!santa) return;
    setError(null);
    try {
      await api(`/api/groups/${id}/draw`, {
        action: "set_received",
        assignmentId: santa.assignment_id,
        value,
        thanksText: value ? thanksText : undefined,
      });
      toast(value ? t.receivedToast : t.unmarkedToast);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.hintsError);
    }
  }

  async function reveal() {
    if (!group) return;
    const early = isBeforeGiftDate;
    if (group.status === "drawn" && early && !group.is_demo) {
      if (!confirm(t.revealEarlyConfirm(formatDay(group.gift_date, locale)))) {
        return;
      }
    }
    try {
      await api(`/api/groups/${id}/draw`, { action: "reveal", early });
      toast(t.revealedToast);
      await load();
    } catch (revealError) {
      setError(revealError instanceof Error ? revealError.message : t.hintsError);
    }
  }

  async function verifyFairness() {
    if (!fairInfo?.seed || !fairInfo.pairs) return;
    const computedHash = await sha256Browser(fairInfo.seed);
    if (computedHash !== fairInfo.commitmentHash) {
      setFairStatus(t.fairHashMismatch);
      return;
    }
    const outcome = drawSecretSanta(fairInfo.participants, fairInfo.exclusions, seededRng(fairInfo.seed));
    if (!outcome.ok) {
      setFairStatus(t.fairReproduceFail);
      return;
    }
    const key = (list: { giver: string; recipient: string }[]) =>
      list
        .map((p) => `${p.giver}->${p.recipient}`)
        .sort()
        .join("|");
    if (key(outcome.pairs) === key(fairInfo.pairs)) {
      setFairStatus(t.fairOk);
    } else {
      setFairStatus(t.fairPairMismatch);
    }
  }

  async function leave() {
    if (!supabase || !confirm(t.leaveConfirm)) return;
    const { error: rpcError } = await supabase.rpc("leave_group", { p_group_id: id });
    if (rpcError) setError(rpcError.message);
    else window.location.assign("/");
  }

  async function destroy() {
    if (!supabase || !confirm(t.deleteGroupConfirm)) return;
    const { error: deleteError } = await supabase.from("groups").delete().eq("id", id);
    if (deleteError) setError(deleteError.message);
    else window.location.assign("/");
  }

  const enoughPeople = members.length >= 2;
  const peopleUnit = pluralize(members.length, "человек", "человека", "человек", locale, "адам", ["person", "people"]);

  const inviteCard = (
    <section className="card">
      <div className="between">
        <h2 className="card-title">{t.inviteTitle}</h2>
        <span className="muted" style={{ margin: 0 }}>{members.length} {peopleUnit}</span>
      </div>
      <p className="muted">{enoughPeople ? t.inviteReady : t.inviteNeedTwo}</p>

      <button type="button" className="code-pill" onClick={copyInviteCode} title={t.copyCodeTitle}>
        <span>{group.invite_code}</span>
        <IconCopy size={17} />
      </button>

      <button type="button" className="btn btn-gold" onClick={shareTelegram}>
        <IconShare />
        {t.shareTgBtn}
      </button>
      <button type="button" className="btn btn-ghost" style={{ marginTop: 8 }} onClick={copyWebLink}>
        <IconCopy />
        {t.copyWebBtn}
      </button>
      <p className="muted" style={{ marginTop: 10, fontSize: 12.5 }}>
        {t.groupChatHint} <code>/santa {group.invite_code}</code>
      </p>

      {organizer && group.status === "gathering" ? (
        <details className="details-box" style={{ marginTop: 12 }}>
          <summary>
            <span>{t.drawScheduleTitle}</span>
            <span className="muted" style={{ margin: 0 }}>
              {group.draw_at ? formatDay(group.draw_at, locale) : t.drawManual}
            </span>
          </summary>
          <p className="muted">{t.drawScheduleHint}</p>
          <div className="row" style={{ gap: 8, marginTop: 8 }}>
            <input
              type="date"
              max={group.gift_date}
              value={scheduleDate}
              onChange={(event) => setScheduleDate(event.target.value)}
              style={{ flex: 1 }}
            />
            <button
              type="button"
              className="btn btn-pine"
              style={{ width: "auto" }}
              disabled={scheduleBusy || !scheduleDate}
              onClick={() => void updateSchedule(scheduleDate)}
            >
              {t.saveSchedule}
            </button>
          </div>
          {group.draw_at ? (
            <button
              type="button"
              className="linkish"
              style={{ marginTop: 6, padding: 0 }}
              disabled={scheduleBusy}
              onClick={() => void updateSchedule(null)}
            >
              {t.manualModeBtn}
            </button>
          ) : null}
        </details>
      ) : null}
    </section>
  );

  const wishlistCard = (
    <section className="card">
      <h2 className="card-title">{t.myWishlist}</h2>
      <p className="muted">{t.myWishlistHint}</p>

      <div className="seg">
        <button type="button" className={!draft.anti ? "seg-btn on" : "seg-btn"} onClick={() => updateDraft({ anti: false })}>
          {t.wantTab}
        </button>
        <button type="button" className={draft.anti ? "seg-btn on anti" : "seg-btn"} onClick={() => updateDraft({ anti: true })}>
          {t.antiTab}
        </button>
      </div>

      <form onSubmit={addWish}>
        <label className="field">
          <span>{draft.anti ? t.whatNotToGift : t.titleLabel}</span>
          <input
            required
            maxLength={160}
            value={draft.title}
            onChange={(event) => updateDraft({ title: event.target.value })}
            placeholder={draft.anti ? t.antiPlaceholder : t.wantPlaceholder}
          />
        </label>
        <label className="field">
          <span>{t.commentLabel}</span>
          <input
            maxLength={500}
            value={draft.comment}
            onChange={(event) => updateDraft({ comment: event.target.value })}
            placeholder={t.commentPlaceholder}
          />
        </label>
        {!draft.anti ? (
          <label className="field">
            <span>{t.linkLabel}</span>
            <input
              value={draft.url}
              onChange={(event) => updateDraft({ url: event.target.value })}
              placeholder="https://..."
              inputMode="url"
            />
          </label>
        ) : null}

        {!draft.anti && previewLoading ? (
          <p className="muted" style={{ marginTop: 8 }}>{t.loadingPreview}</p>
        ) : null}

        {!draft.anti && !previewLoading && previewError ? (
          <p className="banner" style={{ marginTop: 8 }}>{previewError}</p>
        ) : null}

        {!draft.anti && !previewLoading && preview ? (
          preview.title || preview.image || preview.priceKzt ? (
            <div className="wish-card" style={{ marginTop: 12 }}>
              {preview.image ? <img src={preview.image} alt="" className="wish-thumb" /> : null}
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>{preview.title || t.productFound}</div>
                <div className="muted">
                  {preview.priceKzt ? formatKzt(preview.priceKzt, locale) : ""}
                  {preview.priceKzt && preview.note ? " · " : ""}
                  {preview.note}
                </div>
              </div>
            </div>
          ) : preview.note ? (
            <p className="muted" style={{ marginTop: 8 }}>{preview.note}</p>
          ) : null
        ) : null}

        <button className="btn btn-pine" style={{ marginTop: 12 }} type="submit">
          {draft.anti ? t.addAntiBtn : t.addWantBtn}
        </button>
      </form>

      {wishes.map((wish) => (
        <WishCard
          key={wish.id}
          wish={wish}
          locale={locale}
          wantLabel={t.wantTab}
          antiLabel={t.antiTab}
          removeLabel={t.remove}
          openLabel={t.openItem}
          onDelete={removeWish}
        />
      ))}
      {group.status === "gathering" ? <SantaDeliveryBox groupId={id} /> : null}
    </section>
  );

  const membersCard = (
    <section className="card">
      <div className="between">
        <h2 className="card-title">{t.membersTitle} · {members.length}</h2>
        <span className="muted" style={{ margin: 0 }}>
          {organizer && progress ? `${t.wishlistsProgress}: ${progress.with_wishlist}/${progress.members}` : ""}
        </span>
      </div>

      <div className="chips" style={{ marginTop: 12 }}>
        {members.map((member) => (
          <div key={member.user_id} className="person">
            <Avatar name={member.display_name} url={member.avatar_url} size={28} seed={member.user_id} />
            <span>
              {member.display_name}
              {member.is_organizer ? ` · ${t.orgBadge}` : ""}
              <span style={{ color: member.wishes > 0 ? "var(--ok)" : "var(--ink-soft)", fontSize: 12 }}>
                {member.wishes > 0 ? ` · ${t.hasWishlist}` : ` · ${t.emptyWishlist}`}
              </span>
            </span>
          </div>
        ))}
      </div>

      {organizer && group.status === "gathering" ? (
        <details className="details-box" open={exclusions.length > 0}>
          <summary>
            <span>{t.exclusionsTitle} ({exclusions.length})</span>
            <span className="muted" style={{ margin: 0 }}>{t.organizerOnly}</span>
          </summary>
          <p className="muted">{t.exclusionsDesc}</p>
          {members.length >= 2 ? (
            <>
              <form onSubmit={addExclusion} style={{ marginTop: 8 }}>
                <div className="row" style={{ gap: 8 }}>
                  <div className="field" style={{ flex: 1, marginTop: 0 }}>
                    <span>{t.firstMember}</span>
                    <select value={userA} onChange={(event) => setUserA(event.target.value)}>
                      {members.map((m) => (
                        <option key={m.user_id} value={m.user_id}>{m.display_name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field" style={{ flex: 1, marginTop: 0 }}>
                    <span>{t.secondMember}</span>
                    <select value={userB} onChange={(event) => setUserB(event.target.value)}>
                      {members.map((m) => (
                        <option key={m.user_id} value={m.user_id}>{m.display_name}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <button type="submit" className="btn btn-ghost" style={{ marginTop: 10 }}>
                  {t.forbidPairBtn}
                </button>
              </form>

              {members.length >= 3 ? (
                <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--ivory-line)" }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{t.orPickFamily}</div>
                  <div className="chips" style={{ marginTop: 8 }}>
                    {members.map((m) => {
                      const on = familyPick.includes(m.user_id);
                      return (
                        <button
                          key={m.user_id}
                          type="button"
                          className={on ? "chip on" : "chip"}
                          onClick={() =>
                            setFamilyPick((prev) => (on ? prev.filter((x) => x !== m.user_id) : [...prev, m.user_id]))
                          }
                        >
                          {m.display_name}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ marginTop: 8 }}
                    disabled={familyPick.length < 2}
                    onClick={addFamilyExclusions}
                  >
                    {t.addFamilyBtn(familyPick.length)}
                  </button>
                </div>
              ) : null}
            </>
          ) : (
            <p className="muted">{t.exclusionsUnlockedAfterSecond}</p>
          )}
          {exclusions.map((item) => (
            <div key={item.id} className="between" style={{ marginTop: 10, paddingTop: 8, borderTop: "1px solid var(--ivory-line)" }}>
              <span style={{ fontSize: 14, fontWeight: 600 }}>
                {nameById.get(item.user_a) || "…"} — {nameById.get(item.user_b) || "…"}
              </span>
              <button type="button" className="linkish" style={{ padding: 0 }} onClick={() => removeExclusion(item.id)}>
                {t.dropRule}
              </button>
            </div>
          ))}
        </details>
      ) : null}

      {organizer && seals.length > 0 && group.status !== "gathering" ? (
        <div style={{ marginTop: 12 }}>
          <strong style={{ fontSize: 13.5 }}>{t.exclusionsHeading}</strong>
          {seals.map((seal) => (
            <p key={`${seal.a}-${seal.b}`} className={seal.respected ? "check" : "banner"}>
              {seal.a} — {seal.b}: {seal.respected ? t.didNotMatch : t.errWord}
            </p>
          ))}
        </div>
      ) : null}
    </section>
  );

  const fairCard = fairInfo ? (
    <section className="card">
      <div className="between">
        <strong style={{ fontSize: 14.5 }}>{t.fairTitle}</strong>
        <span className="muted" style={{ margin: 0, fontSize: 12 }}>SHA-256</span>
      </div>
      <p className="muted" style={{ marginTop: 4 }}>
        {group.status === "revealed" ? t.fairRevealedDesc : t.fairLockedDesc}
      </p>
      <div className="fair-hash">Commit: {fairInfo.commitmentHash}</div>
      {fairInfo.seed ? (
        <>
          <div className="fair-hash">Seed: {fairInfo.seed}</div>
          <button type="button" className="btn btn-pine" style={{ marginTop: 10 }} onClick={verifyFairness}>
            {t.fairVerifyBtn}
          </button>
          {fairStatus ? <div className="ok">{fairStatus}</div> : null}
        </>
      ) : null}
    </section>
  ) : null;

  const giftTab = recipient ? (
    <div className="stack">
      <section className="card-gold">
        <GiftDivider />
        <div className="eyebrow" style={{ textAlign: "center" }}>{t.yourRecipient}</div>

        {cardFlipped ? (
          <div style={{ textAlign: "center", marginTop: 10 }}>
            <div className="row" style={{ gap: 14, justifyContent: "center" }}>
              {recipient.recipient.avatar_url ? (
                <Avatar name={recipient.recipient.display_name} url={recipient.recipient.avatar_url} size={64} seed={recipient.recipient.id} />
              ) : (
                <div className="character-medallion" style={{ width: 66, height: 66 }}>
                  <img src="/santa-peek.png" alt="" />
                </div>
              )}
              <div style={{ textAlign: "left" }}>
                <h2 className="display" style={{ fontSize: 28, margin: 0 }}>{recipient.recipient.display_name}</h2>
                <div className="muted" style={{ marginTop: 2 }}>{t.budgetUpTo} {formatKzt(group.budget_kzt, locale)}</div>
              </div>
            </div>
            <button
              type="button"
              className="linkish"
              style={{ marginTop: 6, fontSize: 12 }}
              onClick={() => setCardFlipped(false)}
            >
              {t.flipCard}
            </button>
          </div>
        ) : (
          <div
            onClick={() => setCardFlipped(true)}
            style={{
              marginTop: 12,
              padding: "22px 16px",
              borderRadius: 18,
              background: "linear-gradient(160deg, #164f3c 0%, #0a281e 100%)",
              color: "#fffdf9",
              textAlign: "center",
              cursor: "pointer",
            }}
          >
            <div style={{ display: "flex", justifyContent: "center" }}>
              <Gift3D size={52} />
            </div>
            <div style={{ fontWeight: 700, marginTop: 10 }}>{t.secretHidden}</div>
            <div className="muted-light" style={{ fontSize: 12.5 }}>{t.tapToFlip}</div>
          </div>
        )}

        {recipient.excluded_names && recipient.excluded_names.length > 0 ? (
          <p className={recipient.exclusion_respected ? "ok" : "banner"}>
            {recipient.exclusion_respected
              ? `${t.exclusionOkPrefix} ${recipient.excluded_names.join(", ")})`
              : t.exclusionBad}
          </p>
        ) : null}

        <div style={{ marginTop: 14, display: "grid", gap: 8 }}>
          <button
            type="button"
            className={recipient.bought ? "btn btn-ok" : "btn btn-gold"}
            onClick={() => void toggleBought(!recipient.bought)}
          >
            <Gift3D size={19} />
            {recipient.bought ? t.boughtCancel : t.markBought}
          </button>

          <Link className="btn btn-pine" to={`/g/${id}/chat/${recipient.assignment_id}`}>
            <IconChat />
            {t.writeAnonBtn}
          </Link>
        </div>

        <GiftHints groupId={id} budget={group.budget_kzt} />
        <ElfAsk assignmentId={recipient.assignment_id} />
        <RecipientDeliveryBox groupId={id} assignmentId={recipient.assignment_id} onShipped={() => void load()} />
      </section>

      <section className="card">
        <h3 className="card-title">{t.recipientWishlist}</h3>
        {recipientWishes.length === 0 ? (
          <p className="muted">{t.recipientWishlistEmpty}</p>
        ) : (
          recipientWishes.map((wish) => (
            <WishCard
              key={wish.id}
              wish={wish}
              locale={locale}
              wantLabel={t.wantTab}
              antiLabel={t.antiTab}
              removeLabel={t.remove}
              openLabel={t.openItem}
            />
          ))
        )}
      </section>
    </div>
  ) : (
    <div className="card">
      <p className="muted">{t.loadingPair}</p>
    </div>
  );

  const santaTab = santa ? (
    <div className="stack">
      <section className="card">
        <div className="eyebrow">{t.yourSanta}</div>
        <h2 className="display" style={{ fontSize: 26, margin: "6px 0 4px" }}>{t.nameHiddenUntilGift}</h2>
        <p className="muted">{santa.bought ? t.santaBoughtMsg : t.santaPreparingMsg}</p>

        {santa.bought ? <div className="ok">{t.statusBoughtOk}</div> : null}

        <div style={{ marginTop: 14, display: "grid", gap: 8 }}>
          <Link className="btn btn-gold" to={`/g/${id}/chat/${santa.assignment_id}`}>
            <IconChat />
            {t.chatWithSanta}
          </Link>
          <button
            type="button"
            className={santa.received ? "btn btn-ok" : "btn btn-ghost"}
            onClick={() => void toggleReceived(!santa.received)}
          >
            {santa.received ? t.receivedCancel : t.markReceived}
          </button>
        </div>

        <ElfInbox assignmentId={santa.assignment_id} />
        <SantaDeliveryBox groupId={id} />
        <ThanksNote
          groupId={id}
          assignmentId={santa.assignment_id}
          text={thanksText}
          onTextChange={setThanksText}
          photoUrl={thanksPhoto}
          onPhotoUploaded={setThanksPhoto}
        />
      </section>

      {wishlistCard}
    </div>
  ) : (
    <div className="card">
      <p className="muted">{t.loadingData}</p>
    </div>
  );

  const groupTab = (
    <div className="stack">
      {organizer && progress ? (
        <section className="card">
          <FestiveProgress bought={progress.bought} received={progress.received} total={progress.members} />
        </section>
      ) : null}

      {group.status === "drawn" && organizer ? (
        <section className="card-gold">
          <div className="eyebrow">{t.finalEyebrow}</div>
          <h3 className="display" style={{ fontSize: 24, margin: "6px 0 4px" }}>{t.revealHeading}</h3>
          <p className="muted" style={{ marginBottom: 12 }}>
            {isBeforeGiftDate
              ? t.revealEarlyDesc(formatDay(group.gift_date, locale))
              : t.revealNormalDesc(formatDay(group.gift_date, locale))}
          </p>
          <button type="button" className="btn btn-gold" onClick={reveal}>
            {isBeforeGiftDate ? t.revealEarlyBtn : t.revealNowBtn}
          </button>
        </section>
      ) : null}

      {revealed ? (
        <section className="card-gold">
          <div className="eyebrow">{t.resultsEyebrow}</div>
          <h3 className="display" style={{ fontSize: 24, margin: "6px 0 10px" }}>{t.eveningStory}</h3>
          <Link className="btn btn-gold" to={`/g/${id}/story`}>
            {t.openWrapped}
          </Link>
          <div style={{ marginTop: 14 }}>
            {revealed.map((pair) => (
              <div key={`${pair.giver}-${pair.recipient}`} className="between" style={{ padding: "8px 0", borderTop: "1px solid var(--ivory-line)" }}>
                <strong>{pair.giver}</strong>
                <span className="muted" style={{ margin: 0 }}>→</span>
                <strong>{pair.recipient}</strong>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {fairCard}
      {membersCard}
      <section className="card" style={{ padding: "12px 14px" }}>
        <GroupPoolBox groupId={id} isOrganizer={organizer} />
      </section>
      {wishlistCard}
    </div>
  );

  return (
    <main className={organizer && group.status === "gathering" ? "screen with-bar" : "screen"}>
      <Top title={group.name} back />

      <div className="card" style={{ padding: "18px 20px" }}>
        <div className="between">
          <span className={statusClass(group.status)}>{statusLabel(group.status, locale)}</span>
          <span style={{ fontWeight: 600, color: "var(--ink)" }}>{formatKzt(group.budget_kzt, locale)}</span>
        </div>
        <h1 className="display" style={{ fontSize: 28, margin: "10px 0 4px" }}>{group.name}</h1>
        <p className="muted" style={{ margin: 0 }}>
          {t.drawLabel} {group.draw_at ? formatDay(group.draw_at, locale) : t.drawManual} · {t.giftLabel} {formatDay(group.gift_date, locale)}
        </p>
      </div>

      {error ? (
        <div className="banner">
          <div>{error}</div>
          <button type="button" className="linkish" style={{ padding: "4px 0 0" }} onClick={() => void load()}>
            {t.retry}
          </button>
        </div>
      ) : null}

      {group.status === "gathering" ? (
        <>
          <div className="stack" style={{ marginTop: 12 }}>
            {organizer ? (
              <>
                {inviteCard}
                {wishlistCard}
                {membersCard}
                <section className="card" style={{ padding: "12px 14px" }}>
                  <GroupPoolBox groupId={id} isOrganizer={organizer} />
                </section>
                {fairCard}
              </>
            ) : (
              <>
                {wishlistCard}
                {inviteCard}
                {membersCard}
                <section className="card" style={{ padding: "12px 14px" }}>
                  <GroupPoolBox groupId={id} isOrganizer={organizer} />
                </section>
                {fairCard}
              </>
            )}
          </div>

          <div className="card-soft" style={{ marginTop: 18, display: "grid", gap: 14 }}>
            <button type="button" className="btn btn-ghost" onClick={leave}>
              {t.leaveGroup}
            </button>
            {organizer ? (
              <div style={{ paddingTop: 12, borderTop: "1px solid rgba(255, 253, 249, 0.14)", textAlign: "center" }}>
                <button type="button" className="linkish" style={{ color: "#f6b8c0" }} onClick={destroy}>
                  {t.deleteGroupForever}
                </button>
              </div>
            ) : null}
          </div>

          {organizer ? (
            <div className="sticky-bar">
              <button type="button" className="btn btn-gold" disabled={drawing || !enoughPeople} onClick={draw}>
                <Gift3D size={20} />
                {drawing ? t.drawingWait : !enoughPeople ? t.needOneMore : t.startDrawBtn(members.length)}
              </button>
            </div>
          ) : null}
        </>
      ) : (
        <>
          <div className="tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === "recipient"} className={tab === "recipient" ? "tab-btn on" : "tab-btn"} onClick={() => setTab("recipient")}>
              {t.tabRecipient}
            </button>
            <button type="button" role="tab" aria-selected={tab === "santa"} className={tab === "santa" ? "tab-btn on" : "tab-btn"} onClick={() => setTab("santa")}>
              {t.tabSanta}
            </button>
            <button type="button" role="tab" aria-selected={tab === "group"} className={tab === "group" ? "tab-btn on" : "tab-btn"} onClick={() => setTab("group")}>
              {t.tabGroup}
            </button>
          </div>

          {tab === "recipient" ? giftTab : null}
          {tab === "santa" ? santaTab : null}
          {tab === "group" ? groupTab : null}
        </>
      )}

      {ceremony ? (
        <Suspense fallback={null}>
          <Ceremony
            name={ceremony.display_name}
            avatar={ceremony.avatar_url}
            recipientId={ceremony.id}
            onDone={() => setCeremony(null)}
          />
        </Suspense>
      ) : null}
    </main>
  );
}
