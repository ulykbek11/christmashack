import { FormEvent, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Ceremony } from "../components/Ceremony";
import { ElfAsk, ElfInbox, GiftHints, ThanksNote, useLinkPreview } from "../components/Extras";
import { Avatar, Top, useToast } from "../components/ui";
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
type PairRow = { giver_id: string; recipient_id: string };

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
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
  const [rawPairs, setRawPairs] = useState<PairRow[] | null>(null);
  const [revealed, setRevealed] = useState<{ giver: string; recipient: string }[] | null>(null);
  const [progress, setProgress] = useState<{ members: number; with_wishlist: number; bought: number; received: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [drawing, setDrawing] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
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
      supabase.from("wishlist_items").select("id, title, comment, url, is_anti, user_id").eq("group_id", id).eq("user_id", me),
      supabase.from("exclusions").select("id, user_a, user_b").eq("group_id", id),
      supabase.rpc("my_recipient", { p_group_id: id }),
      supabase.rpc("my_santa_thread", { p_group_id: id }),
      supabase.rpc("exclusion_report", { p_group_id: id }),
      supabase.rpc("group_progress", { p_group_id: id }),
    ]);
    if (roster.error) setError(roster.error.message);
    setMembers((roster.data ?? []) as Member[]);
    setWishes((wishRows.data ?? []) as Wish[]);
    setExclusions((exclusionRows.data ?? []) as { id: string; user_a: string; user_b: string }[]);
    setRecipient((mine.data as RecipientCard | null) ?? null);
    setSanta((thread.data as SantaThread) ?? null);
    setSeals((report.data ?? []) as Seal[]);
    setProgress(prog.data as typeof progress);
    if (current.status === "drawn" || current.status === "revealed") {
      const { data: pairs } = await supabase.from("assignments").select("giver_id, recipient_id").eq("group_id", id);
      setRawPairs((pairs ?? []) as PairRow[]);
    } else {
      setRawPairs(null);
    }
    if (current.status === "revealed") {
      const { data } = await supabase.rpc("reveal_pairs", { p_group_id: id });
      setRevealed((data ?? []) as { giver: string; recipient: string }[]);
    }
    const card = mine.data as RecipientCard | null;
    if (card?.recipient?.id) {
      const { data } = await supabase
        .from("wishlist_items")
        .select("id, title, comment, url, is_anti, user_id")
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
        <p className="muted">Открываем…</p>
      </main>
    );
  }
  if (!group) {
    return (
      <main className="screen">
        <Top title="Группа" back />
        <div className="banner">{error || "Группа не найдена"}</div>
      </main>
    );
  }

  const organizer = group.organizer_id === me;
  const links = inviteLinks(group.invite_code);
  const primaryLink = window.Telegram?.WebApp ? links.telegram : links.web;
  const nameById = new Map(members.map((member) => [member.user_id, member.display_name]));

  async function share(kind: "telegram" | "web") {
    const link = kind === "telegram" ? links.telegram : links.web;
    const text = `Вступай в «${group?.name}». Код: ${group?.invite_code}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: group?.name, text, url: link });
        return;
      } catch {
        // User dismissed the sheet. Fall through to copy.
      }
    }
    const ok = await copyText(`${text}\n${link}`);
    toast(ok ? "Ссылка скопирована" : link);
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
      await load();
    }
  }

  async function removeWish(wishId: string) {
    if (!supabase) return;
    await supabase.from("wishlist_items").delete().eq("id", wishId);
    await load();
  }

  function tapMember(userId: string) {
    if (!organizer || !group || group.status !== "gathering") return;
    if (!picked || picked === userId) {
      setPicked(picked === userId ? null : userId);
      return;
    }
    void addExclusion(picked, userId);
  }

  async function addExclusion(a: string, b: string) {
    if (!supabase || a === b) return;
    setPicked(null);
    const { error: insertError } = await supabase.from("exclusions").insert({ group_id: id, user_a: a, user_b: b });
    if (insertError) setError(insertError.message.includes("duplicate") || insertError.code === "23505" ? "Эта пара уже есть" : insertError.message);
    else await load();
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
      const payload = await api<{
        recipient: RecipientCard["recipient"] | null;
      }>(`/api/groups/${id}/draw`, {});
      const fresh = await load();
      if (payload.recipient) setCeremony(payload.recipient);
      else if (fresh && fresh.status !== "gathering") {
        const { data } = await supabase!.rpc("my_recipient", { p_group_id: id });
        const card = data as RecipientCard | null;
        if (card?.recipient) setCeremony(card.recipient);
      }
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
    else await load();
  }

  async function toggleReceived(value: boolean) {
    if (!supabase || !santa) return;
    const { error: rpcError } = await supabase.rpc("set_received", { p_assignment_id: santa.assignment_id, p_value: value });
    if (rpcError) setError(rpcError.message);
    else await load();
  }

  async function reveal() {
    if (!supabase) return;
    const { error: rpcError } = await supabase.rpc("start_reveal", { p_group_id: id });
    if (rpcError) setError(rpcError.message);
    else await load();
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

  const invite = (
    <section className="card">
      <div className="eyebrow">Приглашение</div>
      <div className="code">{group.invite_code}</div>
      <p className="muted">Один тап по ссылке — и человек уже в группе, если он в Telegram или уже входил.</p>
      <button type="button" className="btn btn-gold" onClick={() => share("telegram")}>Ссылка для Telegram</button>
      <button type="button" className="btn btn-ghost" style={{ marginTop: 8 }} onClick={() => share("web")}>Ссылка для браузера</button>
      <button type="button" className="linkish" style={{ marginTop: 8 }} onClick={() => copyText(primaryLink).then((ok) => toast(ok ? "Скопировано" : primaryLink))}>
        Скопировать основную
      </button>
    </section>
  );

  const people = (
    <section className="card">
      <div className="between">
        <strong>Участники · {members.length}</strong>
        <span className="muted">{progress ? `вишлисты ${progress.with_wishlist}/${progress.members}` : ""}</span>
      </div>
      <div className="chips" style={{ marginTop: 12 }}>
        {members.map((member) => (
          <button
            key={member.user_id}
            type="button"
            className={picked === member.user_id ? "person on" : "person"}
            onClick={() => tapMember(member.user_id)}
          >
            <Avatar name={member.display_name} url={member.avatar_url} size={28} />
            <span>
              {member.display_name}
              {member.is_organizer ? " · орг" : ""}
              {member.is_demo ? " · демо" : ""}
              <span className="muted"> · {member.wishes > 0 ? "вишлист" : "пусто"}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );

  const rules = (
    <section className="card">
      <strong>Кто не дарит друг другу</strong>
      <p className="muted">Муж и жена, пара, семья. Нажмите двух людей — они не выпадут друг другу ни в какую сторону.</p>
      {picked ? <p>Выбран {nameById.get(picked)}. Теперь второй человек.</p> : organizer && group.status === "gathering" ? <p className="muted">Никто не выбран.</p> : null}
      {exclusions.length === 0 ? <p className="muted">Исключений нет.</p> : null}
      {exclusions.map((item) => (
        <div key={item.id} className="between" style={{ marginTop: 8 }}>
          <span>{nameById.get(item.user_a) || "…"} ↔ {nameById.get(item.user_b) || "…"}</span>
          {organizer && group.status === "gathering" ? (
            <button type="button" className="linkish" onClick={() => removeExclusion(item.id)}>убрать</button>
          ) : null}
        </div>
      ))}
      {seals.length > 0 && group.status !== "gathering" ? (
        <div style={{ marginTop: 10 }}>
          {seals.map((seal) => (
            <p key={`${seal.a}-${seal.b}`} className={seal.respected ? "check" : "banner"}>
              {seal.respected ? "✓" : "!"} {seal.a} и {seal.b} {seal.respected ? "не выпали друг другу" : "нарушили исключение"}
            </p>
          ))}
        </div>
      ) : null}
    </section>
  );

  const wishlist = (
    <section className="card">
      <strong>{anti ? "Не дарить" : "Мой вишлист"}</strong>
      <form onSubmit={addWish}>
        <label className="field">
          <span>Название</span>
          <input required maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Например, плед" autoFocus={!organizer && group.status === "gathering"} />
        </label>
        <label className="field">
          <span>Комментарий</span>
          <input maxLength={500} value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Размер, цвет" />
        </label>
        <label className="field">
          <span>Ссылка</span>
          <input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="Kaspi, Ozon или Wildberries" inputMode="url" />
        </label>
        {preview ? (
          <div className="row" style={{ marginTop: 8 }}>
            {preview.image ? <img src={preview.image} alt="" width={48} height={48} style={{ width: 48, height: 48, objectFit: "cover", borderRadius: 8 }} /> : null}
            <span className="muted">{preview.note}{preview.priceKzt ? ` · ${formatKzt(preview.priceKzt)}` : ""}</span>
          </div>
        ) : null}
        <label className="row" style={{ marginTop: 10 }}>
          <input type="checkbox" checked={anti} onChange={(event) => setAnti(event.target.checked)} />
          <span>Это то, что дарить нельзя</span>
        </label>
        <button className="btn btn-ghost" style={{ marginTop: 12 }} type="submit">Добавить</button>
      </form>
      {wishes.map((wish) => (
        <div key={wish.id} className={wish.is_anti ? "wish anti" : "wish"}>
          <div className="between">
            <strong>{wish.is_anti ? "Не дарить: " : ""}{wish.title}</strong>
            <button type="button" className="linkish" onClick={() => removeWish(wish.id)}>удалить</button>
          </div>
          {wish.comment ? <div className="muted">{wish.comment}</div> : null}
          {wish.url ? <a href={wish.url}>{wish.url}</a> : null}
        </div>
      ))}
    </section>
  );

  const giftCard = recipient ? (
    <section className="card">
      <div className="eyebrow">Вы дарите</div>
      <div className="row" style={{ marginTop: 10 }}>
        <Avatar name={recipient.recipient.display_name} url={recipient.recipient.avatar_url} size={56} />
        <div>
          <h2 className="display" style={{ fontSize: 36, margin: 0 }}>{recipient.recipient.display_name}</h2>
          <div className="muted">Бюджет {formatKzt(group.budget_kzt)}</div>
        </div>
      </div>
      {recipient.excluded_names && recipient.excluded_names.length > 0 ? (
        <p className={recipient.exclusion_respected ? "ok" : "banner"} style={{ marginTop: 12 }}>
          {recipient.exclusion_respected
            ? `Исключение сработало: вы не дарите ${recipient.excluded_names.join(", ")}`
            : "Исключение нарушено — напишите организатору"}
        </p>
      ) : null}
      <div style={{ marginTop: 8 }}>
        {recipientWishes.length === 0 ? <p className="muted">Вишлист пока пуст.</p> : null}
        {recipientWishes.map((wish) => (
          <div key={wish.id} className={wish.is_anti ? "wish anti" : "wish"}>
            <strong>{wish.is_anti ? "Не дарить: " : ""}{wish.title}</strong>
            {wish.comment ? <div className="muted">{wish.comment}</div> : null}
            {wish.url ? <a href={wish.url}>{wish.url}</a> : null}
          </div>
        ))}
      </div>
      <button type="button" className="btn btn-gold" style={{ marginTop: 12 }} onClick={() => toggleBought(!recipient.bought)}>
        {recipient.bought ? "Покупка отмечена" : "Я купил подарок"}
      </button>
      <Link className="btn btn-ghost" style={{ display: "grid", placeItems: "center", marginTop: 8, textDecoration: "none" }} to={`/g/${id}/chat/${recipient.assignment_id}`}>
        Написать анонимно
      </Link>
      <GiftHints groupId={id} budget={group.budget_kzt} />
      <ElfAsk assignmentId={recipient.assignment_id} />
    </section>
  ) : null;

  const santaCard = santa ? (
    <section className="card">
      <div className="eyebrow">Ваш Санта</div>
      <h2 className="display" style={{ fontSize: 36, margin: "8px 0" }}>Имя скрыто</h2>
      <p className="muted">Вы не видите, кто вам дарит. Организатор тоже. Можно написать и отметить, что подарок получен.</p>
      {santa.bought ? <p className="ok">Санта отметил, что подарок куплен.</p> : null}
      <button type="button" className="btn btn-ghost" onClick={() => toggleReceived(!santa.received)}>
        {santa.received ? "Получение отмечено" : "Я получил подарок"}
      </button>
      <Link className="btn btn-gold" style={{ display: "grid", placeItems: "center", marginTop: 8, textDecoration: "none" }} to={`/g/${id}/chat/${santa.assignment_id}`}>
        Чат с Сантой
      </Link>
      <ElfInbox assignmentId={santa.assignment_id} />
      <ThanksNote assignmentId={santa.assignment_id} />
    </section>
  ) : null;

  const proof = rawPairs ? (
    <section className="card">
      <div className="eyebrow">Что видит организатор</div>
      <p>Это не отдельный режим. Тот же запрос, что может сделать любой участник: «покажи пары группы».</p>
      <p className={rawPairs.length <= 1 && rawPairs.every((pair) => pair.giver_id === me) ? "ok" : "banner"}>
        {rawPairs.length === 0
          ? "Строк нет."
          : rawPairs.every((pair) => pair.giver_id === me)
            ? `Пришло строк: ${rawPairs.length}. Все они ваши. Чужих пар в ответе нет.`
            : "В ответе есть чужая пара — это ошибка, так быть не должно."}
      </p>
      <pre className="mono">{JSON.stringify(rawPairs, null, 2)}</pre>
    </section>
  ) : null;

  const counts = progress && group.status !== "gathering" ? (
    <section className="card">
      <strong>Прогресс без имён</strong>
      <p className="muted">Купили {progress.bought} из {progress.members}. Получили {progress.received} из {progress.members}. Кто кому — не показано.</p>
    </section>
  ) : null;

  return (
    <main className={organizer && group.status === "gathering" ? "screen with-bar" : "screen"}>
      <Top title={group.name} back />
      <div className="between">
        <span className="eyebrow">{statusLabel(group.status)}{group.is_demo ? " · демо" : ""}</span>
        <span className="muted">{formatKzt(group.budget_kzt)}</span>
      </div>
      <p className="muted" style={{ marginTop: 4 }}>
        Жеребьёвка {group.draw_at ? formatDay(group.draw_at) : "вручную"} · вручение {formatDay(group.gift_date)}
      </p>
      {group.is_demo && group.status === "gathering" ? (
        <p className="ok">Демо: пять вымышленных участников и пара Айгерим ↔ Данияр. Можно ещё пригласить живой аккаунт и сразу тянуть жребий.</p>
      ) : null}
      {error ? <div className="banner">{error}</div> : null}

      {group.status === "gathering" ? (
        organizer ? (
          <div className="stack">
            {invite}
            {rules}
            {wishlist}
            {people}
          </div>
        ) : (
          <div className="stack">
            {wishlist}
            {invite}
            {people}
            {rules}
          </div>
        )
      ) : (
        <div className="stack">
          {giftCard}
          {santaCard}
          {proof}
          {rules}
          {counts}
          {wishlist}
          {people}
        </div>
      )}

      {group.status === "drawn" && organizer ? (
        <section className="card" style={{ marginTop: 12 }}>
          <strong>Раскрытие в день вручения</strong>
          <p className="muted">До этой даты пары остаются тайной. Демо-группу можно раскрыть сразу.</p>
          <button type="button" className="btn btn-ghost" onClick={reveal}>Показать, кто кому дарил</button>
        </section>
      ) : null}
      {revealed ? (
        <section className="card" style={{ marginTop: 12 }}>
          <Link className="btn btn-gold" style={{ display: "grid", placeItems: "center", textDecoration: "none" }} to={`/g/${id}/story`}>
            История вечера
          </Link>
          {group.is_demo ? (
            <button
              type="button"
              className="btn btn-ghost"
              style={{ marginTop: 8 }}
              onClick={async () => {
                try {
                  await api(`/api/demo/playout`, { groupId: id });
                  toast("Демо-благодарности записаны");
                  await load();
                } catch (playError) {
                  setError(playError instanceof Error ? playError.message : "Не вышло");
                }
              }}
            >
              Дописать благодарности демо
            </button>
          ) : null}
          {revealed.map((pair) => (
            <p key={`${pair.giver}-${pair.recipient}`}>{pair.giver} → {pair.recipient}</p>
          ))}
        </section>
      ) : null}

      {group.status === "gathering" ? (
        <div className="stack" style={{ marginTop: 12 }}>
          <button type="button" className="linkish" onClick={leave}>Выйти из группы</button>
          {organizer ? <button type="button" className="linkish" onClick={destroy}>Удалить группу</button> : null}
        </div>
      ) : null}

      {organizer && group.status === "gathering" ? (
        <div className="sticky-bar">
          <button type="button" className="btn btn-gold" disabled={drawing || members.length < 2} onClick={draw}>
            {drawing ? "Мешаем имена…" : members.length < 2 ? "Нужен ещё один человек" : "Запустить жеребьёвку"}
          </button>
        </div>
      ) : null}
      {!organizer && group.status === "gathering" ? (
        <p className="muted" style={{ marginTop: 16 }}>Жеребьёвку запустит организатор. Вам достаточно вишлиста.</p>
      ) : null}

      {ceremony ? (
        <Ceremony name={ceremony.display_name} avatar={ceremony.avatar_url} onDone={() => setCeremony(null)} />
      ) : null}
    </main>
  );
}
