import { FormEvent, useEffect, useState } from "react";
import { api } from "../lib/api";
import { formatKzt } from "../lib/format";
import { supabase } from "../lib/supabase";
import { IconSparkles } from "./ui";

type Idea = { title: string; why: string; approxKzt: number };
type Preview = { title: string | null; image: string | null; priceKzt: number | null; note: string };

export function useLinkPreview(url: string, enabled: boolean): Preview | null {
  const [preview, setPreview] = useState<Preview | null>(null);
  useEffect(() => {
    if (!enabled || !/kaspi\.kz|ozon\.(ru|kz)|wildberries\.(ru|kz)|wb\.ru/i.test(url)) {
      setPreview(null);
      return;
    }
    let cancel = false;
    const timer = window.setTimeout(() => {
      api<Preview>("/api/wishlist/preview", { url })
        .then((result) => {
          if (!cancel) setPreview(result);
        })
        .catch((error: unknown) => {
          if (!cancel) setPreview({ title: null, image: null, priceKzt: null, note: error instanceof Error ? error.message : "Заполните вручную" });
        });
    }, 400);
    return () => {
      cancel = true;
      window.clearTimeout(timer);
    };
  }, [url, enabled]);
  return preview;
}

export function GiftHints({ groupId, budget }: { groupId: string; budget: number }) {
  const [ideas, setIdeas] = useState<Idea[] | null>(null);
  const [source, setSource] = useState<"ai" | "wishlist" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ source: "ai" | "wishlist"; ideas: Idea[] }>("/api/ai/hint", { groupId });
      setIdeas(result.ideas);
      setSource(result.source);
    } catch (hintError) {
      setError(hintError instanceof Error ? hintError.message : "Идеи не собрались");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="details-box">
      <summary>
        <span className="row" style={{ gap: 6 }}>
          <IconSparkles size={16} />
          Не знаете что подарить? 3 идеи до {formatKzt(budget)}
        </span>
      </summary>
      <div style={{ marginTop: 10 }}>
        <button type="button" className="btn btn-pine" disabled={busy} onClick={load}>
          {busy ? "Подбираем идеи…" : ideas ? "Обновить идеи" : "Показать 3 идеи"}
        </button>
        {source === "wishlist" ? <p className="muted">Идеи собраны по вишлисту получателя.</p> : null}
        {error ? <p className="banner">{error}</p> : null}
        {ideas?.map((idea) => (
          <div key={idea.title} className="wish-card">
            <div style={{ flex: 1 }}>
              <div className="between">
                <strong>{idea.title}</strong>
                <span className="wish-tag price">~{formatKzt(idea.approxKzt)}</span>
              </div>
              <div className="muted">{idea.why}</div>
            </div>
          </div>
        ))}
      </div>
    </details>
  );
}

export function ElfAsk({ assignmentId }: { assignmentId: string }) {
  const [question, setQuestion] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSent(false);
    try {
      await api("/api/elf/ask", { assignmentId, question });
      setQuestion("");
      setSent(true);
    } catch (askError) {
      setError(askError instanceof Error ? askError.message : "Эльф не ушёл");
    }
  }

  return (
    <details className="details-box">
      <summary>
        <span>🧝 Спросить анонимно через Эльфа</span>
      </summary>
      <form onSubmit={submit} style={{ marginTop: 8 }}>
        <p className="muted">Бот спросит получателя без вашего имени, а ответ придёт в ваш анонимный чат.</p>
        <label className="field">
          <span>Вопрос</span>
          <input value={question} maxLength={300} onChange={(event) => setQuestion(event.target.value)} placeholder="Например: какой размер или любимый вкус?" />
        </label>
        <button className="btn btn-pine" style={{ marginTop: 8 }} type="submit" disabled={question.trim().length < 2}>
          Отправить вопрос
        </button>
        {sent ? <p className="ok">Эльф уже отправил вопрос получателю!</p> : null}
        {error ? <p className="banner">{error}</p> : null}
      </form>
    </details>
  );
}

export function ElfInbox({ assignmentId }: { assignmentId: string }) {
  const [rows, setRows] = useState<{ id: string; question: string }[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  async function load() {
    if (!supabase) return;
    const { data } = await supabase.from("elf_questions").select("id, question").eq("assignment_id", assignmentId).eq("status", "pending");
    setRows((data ?? []) as { id: string; question: string }[]);
  }

  useEffect(() => {
    load();
  }, [assignmentId]);

  if (!rows.length) return null;

  return (
    <div className="details-box" style={{ background: "#fff4d9", borderColor: "rgba(217, 164, 65, 0.5)" }}>
      <strong>🧝 Вопрос от вашего Санты</strong>
      {rows.map((row) => (
        <form
          key={row.id}
          style={{ marginTop: 8 }}
          onSubmit={async (event) => {
            event.preventDefault();
            if (!drafts[row.id]?.trim()) return;
            await api("/api/elf/answer", { questionId: row.id, answer: drafts[row.id] || "" });
            await load();
          }}
        >
          <p style={{ margin: "4px 0 8px", fontWeight: 500 }}>«{row.question}»</p>
          <div className="field" style={{ marginTop: 0 }}>
            <input
              value={drafts[row.id] || ""}
              onChange={(event) => setDrafts((prev) => ({ ...prev, [row.id]: event.target.value }))}
              placeholder="Ваш ответ…"
            />
          </div>
          <button className="btn btn-pine" style={{ marginTop: 8 }} type="submit">
            Ответить Санте
          </button>
        </form>
      ))}
    </div>
  );
}

export function ThanksNote({ assignmentId }: { assignmentId: string }) {
  const [text, setText] = useState("");
  const [saved, setSaved] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    const { error } = await supabase.rpc("set_thanks", { p_assignment_id: assignmentId, p_text: text });
    if (!error) setSaved(true);
  }

  return (
    <form onSubmit={submit} style={{ marginTop: 14 }}>
      <label className="field">
        <span>Записка с благодарностью (попадёт в Историю вечера)</span>
        <textarea
          maxLength={500}
          value={text}
          onChange={(event) => {
            setSaved(false);
            setText(event.target.value);
          }}
          placeholder="Спасибо огромное за подарок! Очень угадал с…"
        />
      </label>
      <button className="btn btn-ghost" style={{ marginTop: 8 }} type="submit">Сохранить записку</button>
      {saved ? <p className="ok">Записка сохранена — её увидят после раскрытия!</p> : null}
    </form>
  );
}
