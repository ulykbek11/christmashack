import { FormEvent, useEffect, useState } from "react";
import { api } from "../lib/api";
import { formatKzt } from "../lib/format";
import { supabase } from "../lib/supabase";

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
    <div style={{ marginTop: 12 }}>
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={load}>
        {busy ? "Думаем…" : `3 идеи до ${formatKzt(budget)}`}
      </button>
      {source === "wishlist" ? <p className="muted">Ключ ИИ не задан или модель молчит — идеи собраны из вишлиста.</p> : null}
      {error ? <p className="banner">{error}</p> : null}
      {ideas?.map((idea) => (
        <div key={idea.title} className="wish">
          <strong>{idea.title}</strong>
          <div className="muted">{idea.why}</div>
          <div>{formatKzt(idea.approxKzt)}</div>
        </div>
      ))}
    </div>
  );
}

export function ElfAsk({ assignmentId }: { assignmentId: string }) {
  const [question, setQuestion] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await api("/api/elf/ask", { assignmentId, question });
      setQuestion("");
      setSent(true);
    } catch (askError) {
      setError(askError instanceof Error ? askError.message : "Эльф не ушёл");
    }
  }

  return (
    <form onSubmit={submit} style={{ marginTop: 12 }}>
      <div className="eyebrow">Эльф-разведчик</div>
      <p className="muted">Спросите размер или любимый цвет. Получатель увидит вопрос от эльфа, не от вас.</p>
      <label className="field">
        <span>Вопрос</span>
        <input value={question} maxLength={300} onChange={(event) => setQuestion(event.target.value)} placeholder="Какой размер обуви?" />
      </label>
      <button className="btn btn-ghost" style={{ marginTop: 8 }} type="submit">Спросить</button>
      {sent ? <p className="ok">Вопрос ушёл. Ответ появится в анонимном чате.</p> : null}
      {error ? <p className="banner">{error}</p> : null}
    </form>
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
    <div style={{ marginTop: 12 }}>
      {rows.map((row) => (
        <form
          key={row.id}
          onSubmit={async (event) => {
            event.preventDefault();
            await api("/api/elf/answer", { questionId: row.id, answer: drafts[row.id] || "" });
            await load();
          }}
        >
          <p>Эльф спрашивает, не называя кто: «{row.question}»</p>
          <input
            value={drafts[row.id] || ""}
            onChange={(event) => setDrafts((prev) => ({ ...prev, [row.id]: event.target.value }))}
            placeholder="Ваш ответ"
          />
          <button className="btn btn-ghost" style={{ marginTop: 8 }} type="submit">Ответить эльфу</button>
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
    <form onSubmit={submit} style={{ marginTop: 12 }}>
      <label className="field">
        <span>Спасибо Санте — увидят после раскрытия</span>
        <textarea maxLength={500} value={text} onChange={(event) => setText(event.target.value)} />
      </label>
      <button className="btn btn-ghost" type="submit">Сохранить записку</button>
      {saved ? <p className="ok">Записка сохранится в истории вечера.</p> : null}
    </form>
  );
}
