import { FormEvent, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Ceremony } from "../components/Ceremony";
import { ElfAsk, ElfInbox, GiftHints, ThanksNote, useLinkPreview } from "../components/Extras";
import { Avatar, GiftDivider, Holly, IconChat, IconCopy, IconGift, IconShare, IconSparkles, Top, useToast } from "../components/ui";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatDay, formatKzt, inviteLinks, statusLabel } from "../lib/format";
import { supabase } from "../lib/supabase";

type GroupRow = {
  id: string;
  name: string;
  budget_kzt: number;
  draw_at: string | null;
  gift_date: string;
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

function WishCard({ wish, onDelete }: { wish: Wish; onDelete?: (id: string) => void }) {
  const href = safeHref(wish.url);
  return (
    <div className={wish.is_anti ? "wish-card anti" : "wish-card"}>
      {wish.image_url ? <img src={wish.image_url} alt="" className="wish-thumb" /> : null}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="between" style={{ alignItems: "flex-start" }}>
          <div>
            <span className={wish.is_anti ? "wish-tag anti" : "wish-tag want"}>
              {wish.is_anti ? "Не дарить" : "Хочу"}
            </span>
            {wish.price_kzt ? (
              <span className="wish-tag price" style={{ marginLeft: 6 }}>
                {formatKzt(wish.price_kzt)}
              </span>
            ) : null}
            <div style={{ fontWeight: 700, fontSize: 15 }}>{wish.title}</div>
          </div>
          {onDelete ? (
            <button type="button" className="linkish" style={{ padding: "0 4px", flex: "none" }} onClick={() => onDelete(wish.id)}>
              Удалить
            </button>
          ) : null}
        </div>
        {wish.comment ? <div className="muted">{wish.comment}</div> : null}
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer" className="wish-link">
            Открыть товар ↗
          </a>
        ) : null}
      </div>
    </div>
  );
}

export function GroupPage() {
  const { id = "" } = useParams();
  const { session } = useAuth();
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

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [drawing, setDrawing] = useState(false);
  const [tab, setTab] = useState<DrawnTab>("recipient");

  const [userA, setUserA] = useState("");
  const [userB, setUserB] = useState("");
  const [title, setTitle] = useState("");
  const [comment, setComment] = useState("");
  const [url, setUrl] = useState("");
  const [anti, setAnti] = useState(false);
  const [ceremony, setCeremony] = useState<RecipientCard["recipient"] | null>(null);

  const preview = useLinkPreview(url, url.trim().length > 12);
  useEffect(() => {
    if (preview?.title) setTitle((current) => (current.trim() ? current : preview.title || current));
  }, [preview]);

  async function load(): Promise<GroupRow | null> {
    if (!supabase) return null;
    const { data: groupRow, error: groupError } = await supabase.from("groups").select("*").eq("id", id).maybeSingle();
    if (groupError || !groupRow) {
      setError(groupError?.message || "Группа не найдена или вы в неё не входили");
      setLoading(false);
      return null;
    }
    const current = groupRow as GroupRow;
    setGroup(current);
    setError(null);
    const [roster, wishRows, exclusionRows, mine, thread, report, prog] = await Promise.all([
      supabase.rpc("member_roster", { p_group_id: id }),
      supabase.from("wishlist_items").select("id, title, comment, url, image_url, price_kzt, is_anti, user_id").eq("group_id", id).eq("user_id", me),
      supabase.from("exclusions").select("id, user_a, user_b").eq("group_id", id),
      supabase.rpc("my_recipient", { p_group_id: id }),
      supabase.rpc("my_santa_thread", { p_group_id: id }),
      supabase.rpc("exclusion_report", { p_group_id: id }),
      supabase.rpc("group_progress", { p_group_id: id }),
    ]);
    if (roster.error) setError(roster.error.message);
    const rosterList = (roster.data ?? []) as Member[];
    setMembers(rosterList);
    if (rosterList.length >= 2) {
      setUserA((prev) => prev || rosterList[0].user_id);
      setUserB((prev) => prev || rosterList[1].user_id);
    }
    setWishes((wishRows.data ?? []) as Wish[]);
    setExclusions((exclusionRows.data ?? []) as { id: string; user_a: string; user_b: string }[]);
    setRecipient((mine.data as RecipientCard | null) ?? null);
    setSanta((thread.data as SantaThread) ?? null);
    setSeals((report.data ?? []) as Seal[]);
    setProgress(prog.data as typeof progress);
    if (current.status === "revealed") {
      const { data } = await supabase.rpc("reveal_pairs", { p_group_id: id });
      setRevealed((data ?? []) as { giver: string; recipient: string }[]);
    }
    const card = mine.data as RecipientCard | null;
    if (card?.recipient?.id) {
      const { data } = await supabase
        .from("wishlist_items")
        .select("id, title, comment, url, image_url, price_kzt, is_anti, user_id")
        .eq("group_id", id)
        .eq("user_id", card.recipient.id);
      setRecipientWishes((data ?? []) as Wish[]);
    } else {
      setRecipientWishes([]);
    }
    setLoading(false);
    return current;
  }

  useEffect(() => {
    if (me) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, me]);

  if (loading) {
    return (
      <main className="screen">
        <Top title="Группа" back />
        <div className="card-soft">
          <p className="muted-light">Открываем группу…</p>
        </div>
      </main>
    );
  }

  if (!group) {
    return (
      <main className="screen">
        <Top title="Группа" back />
        <div className="banner">{error || "Группа не найдена"}</div>
        <Link to="/" className="btn btn-ghost" style={{ marginTop: 12 }}>На главную</Link>
      </main>
    );
  }

  const organizer = group.organizer_id === me;
  const links = inviteLinks(group.invite_code);
  const nameById = new Map(members.map((member) => [member.user_id, member.display_name]));

  async function shareTelegram() {
    const text = `Го играть в Тайного Санту в «${group?.name}»! Код: ${group?.invite_code}`;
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
    toast(ok ? "Ссылка для Telegram скопирована" : links.telegram);
  }

  async function copyWebLink() {
    const ok = await copyText(links.web);
    toast(ok ? "Ссылка для браузера скопирована" : links.web);
  }

  async function copyInviteCode() {
    const ok = await copyText(group?.invite_code || "");
    toast(ok ? `Код ${group?.invite_code} скопирован` : group?.invite_code || "");
  }

  async function addWish(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    const { error: insertError } = await supabase.from("wishlist_items").insert({
      group_id: group?.id,
      user_id: me,
      title: (preview?.title && !title.trim() ? preview.title : title).trim(),
      comment: comment.trim() || null,
      url: url.trim() || null,
      image_url: preview?.image || null,
      price_kzt: preview?.priceKzt ?? null,
      is_anti: anti,
    });
    if (insertError) setError(insertError.message);
    else {
      setTitle("");
      setComment("");
      setUrl("");
      setAnti(false);
      toast(anti ? "Добавлено в «Не дарить»" : "Добавлено в вишлист");
      await load();
    }
  }

  async function removeWish(wishId: string) {
    if (!supabase) return;
    await supabase.from("wishlist_items").delete().eq("id", wishId);
    await load();
  }

  async function addExclusion(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !userA || !userB || userA === userB) {
      setError("Выберите двух разных участников");
      return;
    }
    setError(null);
    const { error: insertError } = await supabase.from("exclusions").insert({ group_id: id, user_a: userA, user_b: userB });
    if (insertError) {
      setError(insertError.message.includes("duplicate") || insertError.code === "23505" ? "Это правило уже добавлено" : insertError.message);
    } else {
      toast("Правило добавлено");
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
        else setError(drawError instanceof Error ? drawError.message : "Жеребьёвка не запустилась");
      } else {
        setError(drawError instanceof Error ? drawError.message : "Жеребьёвка не запустилась");
      }
    } finally {
      setDrawing(false);
    }
  }

  async function toggleBought(value: boolean) {
    if (!supabase || !recipient) return;
    const { error: rpcError } = await supabase.rpc("set_bought", { p_assignment_id: recipient.assignment_id, p_value: value });
    if (rpcError) setError(rpcError.message);
    else {
      toast(value ? "Отмечено: подарок куплен" : "Отметка снята");
      await load();
    }
  }

  async function toggleReceived(value: boolean) {
    if (!supabase || !santa) return;
    const { error: rpcError } = await supabase.rpc("set_received", { p_assignment_id: santa.assignment_id, p_value: value });
    if (rpcError) setError(rpcError.message);
    else {
      toast(value ? "С праздником! Получение отмечено" : "Отметка снята");
      await load();
    }
  }

  async function reveal() {
    if (!supabase) return;
    const { error: rpcError } = await supabase.rpc("start_reveal", { p_group_id: id });
    if (rpcError) setError(rpcError.message);
    else {
      toast("Пары раскрыты! Открыта История вечера");
      await load();
    }
  }

  async function leave() {
    if (!supabase || !confirm("Выйти из группы?")) return;
    const { error: rpcError } = await supabase.rpc("leave_group", { p_group_id: id });
    if (rpcError) setError(rpcError.message);
    else window.location.assign("/");
  }

  async function destroy() {
    if (!supabase || !confirm("Удалить группу для всех?")) return;
    const { error: deleteError } = await supabase.from("groups").delete().eq("id", id);
    if (deleteError) setError(deleteError.message);
    else window.location.assign("/");
  }

  const enoughPeople = members.length >= 2;
  const hasWish = wishes.length > 0;
  const boughtPct = progress && progress.members > 0 ? Math.round((progress.bought / progress.members) * 100) : 0;

  const inviteCard = (
    <section className="card">
      <div className="between">
        <h2 className="card-title">
          <span className="step-badge">1</span>
          Пригласите участников
        </h2>
        <span className="muted" style={{ margin: 0 }}>{members.length} в группе</span>
      </div>
      <p className="muted">
        {enoughPeople
          ? "Людей достаточно, можно звать ещё друзей или переходить к вишлисту."
          : "Для старта нужно минимум 2 человека. Отправьте приглашение друзьям:"}
      </p>

      <button type="button" className="code-pill" onClick={copyInviteCode} title="Нажмите, чтобы скопировать код">
        <span>{group.invite_code}</span>
        <IconCopy size={18} />
      </button>

      <button type="button" className="btn btn-gold" onClick={shareTelegram}>
        <IconShare />
        Поделиться в Telegram
      </button>
      <button type="button" className="btn btn-ghost" style={{ marginTop: 8 }} onClick={copyWebLink}>
        <IconCopy />
        Скопировать ссылку для браузера
      </button>
    </section>
  );

  const wishlistCard = (
    <section className="card">
      <h2 className="card-title">
        {group.status === "gathering" ? <span className="step-badge">2</span> : null}
        Мой вишлист
      </h2>
      <p className="muted">
        Напишите, что хотите получить и что дарить точно не стоит. Ваш список увидит только ваш Тайный Санта.
      </p>

      <div className="seg">
        <button type="button" className={!anti ? "seg-btn on" : "seg-btn"} onClick={() => setAnti(false)}>
          🎁 Хочу получить
        </button>
        <button type="button" className={anti ? "seg-btn on anti" : "seg-btn"} onClick={() => setAnti(true)}>
          🚫 Не дарить
        </button>
      </div>

      <form onSubmit={addWish}>
        <label className="field">
          <span>{anti ? "Что точно не дарить?" : "Что хотите в подарок?"}</span>
          <input
            required
            maxLength={160}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={anti ? "Например: сладкое, кружки, носки" : "Например: тёплый плед или наушники"}
          />
        </label>
        <label className="field">
          <span>Детали (размер, цвет, пожелания)</span>
          <input maxLength={500} value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Необязательно" />
        </label>
        {!anti ? (
          <label className="field">
            <span>Ссылка на товар (Kaspi, Ozon, Wildberries)</span>
            <input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://..." inputMode="url" />
          </label>
        ) : null}

        {preview && !anti ? (
          <div className="wish-card" style={{ marginTop: 10 }}>
            {preview.image ? <img src={preview.image} alt="" className="wish-thumb" /> : null}
            <div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{preview.title || "Ссылка распознана"}</div>
              <div className="muted">{preview.note}{preview.priceKzt ? ` · ${formatKzt(preview.priceKzt)}` : ""}</div>
            </div>
          </div>
        ) : null}

        <button className="btn btn-pine" style={{ marginTop: 12 }} type="submit">
          {anti ? "Добавить в «Не дарить»" : "Добавить в вишлист"}
        </button>
      </form>

      {wishes.map((wish) => (
        <WishCard key={wish.id} wish={wish} onDelete={removeWish} />
      ))}
    </section>
  );

  const membersCard = (
    <section className="card">
      <div className="between">
        <h2 className="card-title">
          {group.status === "gathering" ? <span className="step-badge">3</span> : null}
          Участники · {members.length}
        </h2>
        <span className="muted" style={{ margin: 0 }}>
          {progress ? `вишлисты у ${progress.with_wishlist} из ${progress.members}` : ""}
        </span>
      </div>

      <div className="chips" style={{ marginTop: 12 }}>
        {members.map((member) => (
          <div key={member.user_id} className="person">
            <Avatar name={member.display_name} url={member.avatar_url} size={28} />
            <span>
              {member.display_name}
              {member.is_organizer ? " · орг" : ""}
              <span style={{ color: member.wishes > 0 ? "var(--ok)" : "var(--ink-soft)", fontSize: 12 }}>
                {member.wishes > 0 ? " · ✓ вишлист" : " · без вишлиста"}
              </span>
            </span>
          </div>
        ))}
      </div>

      {organizer && group.status === "gathering" ? (
        <details className="details-box" open={exclusions.length > 0}>
          <summary>
            <span>⚙️ Исключения: кто кому не дарит ({exclusions.length})</span>
            <span className="muted" style={{ margin: 0 }}>по желанию</span>
          </summary>
          <p className="muted">
            Если пары или родственники не должны выпасть друг другу, выберите их ниже.
          </p>
          {members.length >= 2 ? (
            <form onSubmit={addExclusion} style={{ marginTop: 8 }}>
              <div className="row" style={{ gap: 8 }}>
                <div className="field" style={{ flex: 1, marginTop: 0 }}>
                  <span>Первый</span>
                  <select value={userA} onChange={(event) => setUserA(event.target.value)}>
                    {members.map((m) => (
                      <option key={m.user_id} value={m.user_id}>{m.display_name}</option>
                    ))}
                  </select>
                </div>
                <div className="field" style={{ flex: 1, marginTop: 0 }}>
                  <span>Второй</span>
                  <select value={userB} onChange={(event) => setUserB(event.target.value)}>
                    {members.map((m) => (
                      <option key={m.user_id} value={m.user_id}>{m.display_name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <button type="submit" className="btn btn-ghost" style={{ marginTop: 10 }}>
                Запретить эту пару
              </button>
            </form>
          ) : (
            <p className="muted">Появятся после того, как вступит второй участник.</p>
          )}
          {exclusions.map((item) => (
            <div key={item.id} className="between" style={{ marginTop: 10, paddingTop: 8, borderTop: "1px solid var(--ivory-line)" }}>
              <span style={{ fontSize: 14, fontWeight: 600 }}>
                {nameById.get(item.user_a) || "…"} ↔ {nameById.get(item.user_b) || "…"}
              </span>
              <button type="button" className="linkish" style={{ padding: 0 }} onClick={() => removeExclusion(item.id)}>
                Убрать
              </button>
            </div>
          ))}
        </details>
      ) : null}

      {seals.length > 0 && group.status !== "gathering" ? (
        <div style={{ marginTop: 12 }}>
          <strong style={{ fontSize: 13.5 }}>Соблюдение исключений:</strong>
          {seals.map((seal) => (
            <p key={`${seal.a}-${seal.b}`} className={seal.respected ? "check" : "banner"}>
              ✓ {seal.a} и {seal.b} {seal.respected ? "не выпали друг другу" : "— ошибка"}
            </p>
          ))}
        </div>
      ) : null}
    </section>
  );

  const giftTab = recipient ? (
    <div className="stack">
      <section className="card-gold card-snow">
        <Holly className="holly-tl" />
        <Holly className="holly-br" />
        <GiftDivider />
        <div className="eyebrow" style={{ textAlign: "center" }}>Ваш получатель</div>
        <div className="row" style={{ marginTop: 10, gap: 14, justifyContent: "center" }}>
          <Avatar name={recipient.recipient.display_name} url={recipient.recipient.avatar_url} size={62} />
          <div>
            <h2 className="display" style={{ fontSize: 30, margin: 0 }}>{recipient.recipient.display_name}</h2>
            <div className="muted" style={{ marginTop: 2 }}>Бюджет до {formatKzt(group.budget_kzt)}</div>
          </div>
        </div>

        {recipient.excluded_names && recipient.excluded_names.length > 0 ? (
          <p className={recipient.exclusion_respected ? "ok" : "banner"}>
            {recipient.exclusion_respected
              ? `✓ Исключение учтено (не ${recipient.excluded_names.join(", ")})`
              : "Эта пара не должна была выпасть."}
          </p>
        ) : null}

        <div style={{ marginTop: 14, display: "grid", gap: 8 }}>
          <button
            type="button"
            className={recipient.bought ? "btn btn-ok" : "btn btn-gold"}
            onClick={() => toggleBought(!recipient.bought)}
          >
            <IconGift />
            {recipient.bought ? "✓ Подарок куплен (нажмите, чтобы отменить)" : "Отметить: я купил подарок"}
          </button>

          <Link className="btn btn-pine" to={`/g/${id}/chat/${recipient.assignment_id}`}>
            <IconChat />
            Написать получателю анонимно
          </Link>
        </div>

        <GiftHints groupId={id} budget={group.budget_kzt} />
        <ElfAsk assignmentId={recipient.assignment_id} />
      </section>

      <section className="card">
        <h3 className="card-title">Вишлист получателя</h3>
        {recipientWishes.length === 0 ? (
          <p className="muted">
            Получатель ещё не заполнил вишлист. Можно спросить его в анонимном чате или посмотреть идеи выше!
          </p>
        ) : (
          recipientWishes.map((wish) => <WishCard key={wish.id} wish={wish} />)
        )}
      </section>
    </div>
  ) : (
    <div className="card">
      <p className="muted">Ваша пара загружается…</p>
    </div>
  );

  const santaTab = santa ? (
    <div className="stack">
      <section className="card">
        <div className="eyebrow">Ваш Тайный Санта</div>
        <h2 className="display" style={{ fontSize: 28, margin: "6px 0 4px" }}>Имя скрыто до вручения</h2>
        <p className="muted">
          {santa.bought
            ? "Ваш Санта уже отметил, что подарок куплен! Скоро вручение."
            : "Санта сейчас смотрит ваш вишлист и готовит подарок."}
        </p>

        {santa.bought ? <div className="ok">🎁 Статус: подарок куплен!</div> : null}

        <div style={{ marginTop: 14, display: "grid", gap: 8 }}>
          <Link className="btn btn-gold" to={`/g/${id}/chat/${santa.assignment_id}`}>
            <IconChat />
            Открыть чат с моим Сантой
          </Link>
          <button
            type="button"
            className={santa.received ? "btn btn-ok" : "btn btn-ghost"}
            onClick={() => toggleReceived(!santa.received)}
          >
            {santa.received ? "✓ Подарок получен!" : "Отметить: я получил подарок"}
          </button>
        </div>

        <ElfInbox assignmentId={santa.assignment_id} />
        <ThanksNote assignmentId={santa.assignment_id} />
      </section>

      {wishlistCard}
    </div>
  ) : (
    <div className="card">
      <p className="muted">Данные о вашем Санте загружаются…</p>
    </div>
  );

  const groupTab = (
    <div className="stack">
      {progress ? (
        <section className="card">
          <div className="between">
            <strong>Прогресс группы</strong>
            <span className="muted" style={{ margin: 0 }}>{progress.bought} из {progress.members} купили</span>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${boughtPct}%` }} />
          </div>
          <p className="muted" style={{ marginTop: 8 }}>
            Получили подарки: {progress.received} из {progress.members}. Чужие пары скрыты до раскрытия.
          </p>
        </section>
      ) : null}

      {group.status === "drawn" && organizer ? (
        <section className="card-gold">
          <div className="eyebrow">Финал обмена</div>
          <h3 className="display" style={{ fontSize: 24, margin: "6px 0 4px" }}>Раскрыть, кто кому дарил</h3>
          <p className="muted" style={{ marginBottom: 12 }}>
            {group.is_demo
              ? "В демо-режиме можно раскрыть пары прямо сейчас и открыть «Историю вечера» (Wrapped)."
              : `Кнопка сработает в день вручения (${formatDay(group.gift_date)}). Откроется список пар и «История вечера» (Wrapped).`}
          </p>
          <button type="button" className="btn btn-gold" onClick={reveal}>
            <IconSparkles />
            Показать, кто кому дарил
          </button>
        </section>
      ) : null}

      {revealed ? (
        <section className="card-gold">
          <div className="eyebrow">Итоги обмена</div>
          <h3 className="display" style={{ fontSize: 26, margin: "6px 0 8px" }}>История вечера (Wrapped)</h3>
          <Link className="btn btn-gold" to={`/g/${id}/story`}>
            <IconSparkles />
            Открыть Wrapped-слайды
          </Link>
          {group.is_demo ? (
            <button
              type="button"
              className="btn btn-ghost"
              style={{ marginTop: 8 }}
              onClick={async () => {
                try {
                  await api(`/api/demo/playout`, { groupId: id });
                  toast("Демо-покупки и благодарности заполнены");
                  await load();
                } catch (playError) {
                  setError(playError instanceof Error ? playError.message : "Не вышло");
                }
              }}
            >
              Заполнить демо-благодарности для слайдов
            </button>
          ) : null}
          <div style={{ marginTop: 14 }}>
            {revealed.map((pair) => (
              <div key={`${pair.giver}-${pair.recipient}`} className="between" style={{ padding: "8px 0", borderTop: "1px solid var(--ivory-line)" }}>
                <strong>{pair.giver}</strong>
                <span className="muted" style={{ margin: 0 }}>→ дарит →</span>
                <strong>{pair.recipient}</strong>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {membersCard}
      {wishlistCard}
    </div>
  );

  return (
    <main className={organizer && group.status === "gathering" ? "screen with-bar" : "screen"}>
      <Top title={group.name} back />

      <div className="card card-snow" style={{ padding: "16px 18px" }}>
        <Holly className="holly-tl" />
        <div className="between">
          <span className={statusClass(group.status)}>{statusLabel(group.status)}</span>
          <span style={{ fontWeight: 700, color: "var(--cran)" }}>{formatKzt(group.budget_kzt)}</span>
        </div>
        <h1 className="display" style={{ fontSize: 28, margin: "10px 0 4px" }}>{group.name}</h1>
        <p className="muted" style={{ margin: 0 }}>
          Жеребьёвка {group.draw_at ? formatDay(group.draw_at) : "вручную"} · вручение {formatDay(group.gift_date)}
        </p>
      </div>

      {error ? <div className="banner">{error}</div> : null}

      {group.status === "gathering" ? (
        <>
          <div className="stepper">
            <div className={enoughPeople ? "step-pill done" : "step-pill active"}>
              {enoughPeople ? "✓" : "1."} Друзья
            </div>
            <div className={hasWish ? "step-pill done" : "step-pill active"}>
              {hasWish ? "✓" : "2."} Вишлист
            </div>
            <div className={enoughPeople ? "step-pill active" : "step-pill"}>
              3. Жребий
            </div>
          </div>

          <div className="stack">
            {organizer ? (
              <>
                {inviteCard}
                {wishlistCard}
                {membersCard}
              </>
            ) : (
              <>
                {wishlistCard}
                {inviteCard}
                {membersCard}
              </>
            )}
          </div>

          <div className="stack" style={{ marginTop: 14, textAlign: "center" }}>
            <button type="button" className="linkish" onClick={leave}>Выйти из группы</button>
            {organizer ? <button type="button" className="linkish" onClick={destroy}>Удалить группу</button> : null}
          </div>

          {organizer ? (
            <div className="sticky-bar">
              <button type="button" className="btn btn-gold" disabled={drawing || !enoughPeople} onClick={draw}>
                <IconSparkles />
                {drawing
                  ? "Тянем жребий…"
                  : !enoughPeople
                    ? "Нужен ещё 1 участник для старта"
                    : `Запустить жеребьёвку (${members.length} чел.)`}
              </button>
            </div>
          ) : null}
        </>
      ) : (
        <>
          <div className="tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === "recipient"} className={tab === "recipient" ? "tab-btn on" : "tab-btn"} onClick={() => setTab("recipient")}>
              🎁 Кому дарю
            </button>
            <button type="button" role="tab" aria-selected={tab === "santa"} className={tab === "santa" ? "tab-btn on" : "tab-btn"} onClick={() => setTab("santa")}>
              🎅 Мой Санта
            </button>
            <button type="button" role="tab" aria-selected={tab === "group"} className={tab === "group" ? "tab-btn on" : "tab-btn"} onClick={() => setTab("group")}>
              🎄 Группа
            </button>
          </div>

          {tab === "recipient" ? giftTab : null}
          {tab === "santa" ? santaTab : null}
          {tab === "group" ? groupTab : null}
        </>
      )}

      {ceremony ? (
        <Ceremony name={ceremony.display_name} avatar={ceremony.avatar_url} onDone={() => setCeremony(null)} />
      ) : null}
    </main>
  );
}
