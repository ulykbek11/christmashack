import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import { api } from "../lib/api";
import { formatKzt } from "../lib/format";
import { useI18n } from "../lib/i18n";
import { supabase } from "../lib/supabase";
import { useToast } from "./ui";

type ShopLinks = { kaspi: string; ozon: string; wb: string };
type Idea = { title: string; why: string; approxKzt: number; links?: ShopLinks };
type Preview = { title: string | null; image: string | null; priceKzt: number | null; blocked?: boolean; note: string };

export function useLinkPreview(
  url: string,
  enabled: boolean,
): { preview: Preview | null; loading: boolean; error: string | null } {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const trimmed = url.trim();
    if (!enabled || !/^https:\/\/.+\..+/i.test(trimmed)) {
      setPreview(null);
      setLoading(false);
      setError(null);
      return;
    }
    let cancel = false;
    setLoading(true);
    setError(null);
    const timer = window.setTimeout(() => {
      api<Preview>("/api/wishlist/preview", { url: trimmed })
        .then((result) => {
          if (!cancel) {
            setPreview(result);
            setLoading(false);
          }
        })
        .catch((err) => {
          if (!cancel) {
            setPreview(null);
            setError(err instanceof Error ? err.message : "Не удалось загрузить данные по ссылке");
            setLoading(false);
          }
        });
    }, 350);
    return () => {
      cancel = true;
      window.clearTimeout(timer);
    };
  }, [url, enabled]);

  return { preview, loading, error };
}

export function GiftHints({ groupId, budget }: { groupId: string; budget: number }) {
  const { locale, t } = useI18n();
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
      setError(hintError instanceof Error ? hintError.message : t.hintsError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="details-box">
      <summary>
        <span>{t.hintsTitle(formatKzt(budget, locale))}</span>
      </summary>
      <div style={{ marginTop: 10 }}>
        <button type="button" className="btn btn-pine" disabled={busy} onClick={load}>
          {busy ? t.hintsLoading : ideas ? t.hintsRefresh : t.hintsShow}
        </button>
        {source === "wishlist" ? <p className="muted">{t.hintsFromWishlist}</p> : null}
        {error ? <p className="banner">{error}</p> : null}
        {ideas?.map((idea) => (
          <div key={idea.title} className="wish-card">
            <div style={{ flex: 1 }}>
              <div className="between">
                <strong>{idea.title}</strong>
                <span className="wish-tag price">~{formatKzt(idea.approxKzt, locale)}</span>
              </div>
              <div className="muted">{idea.why}</div>
              {idea.links ? (
                <div className="chips" style={{ marginTop: 8, gap: 6 }}>
                  <a href={idea.links.kaspi} target="_blank" rel="noopener noreferrer" className="wish-link" style={{ marginTop: 0 }}>
                    Kaspi
                  </a>
                  <a href={idea.links.ozon} target="_blank" rel="noopener noreferrer" className="wish-link" style={{ marginTop: 0 }}>
                    Ozon
                  </a>
                  <a href={idea.links.wb} target="_blank" rel="noopener noreferrer" className="wish-link" style={{ marginTop: 0 }}>
                    WB
                  </a>
                </div>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </details>
  );
}

export function ElfAsk({ assignmentId, onSent }: { assignmentId: string; onSent?: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [question, setQuestion] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSent(false);
    setBusy(true);
    try {
      await api("/api/elf/ask", { assignmentId, question });
      setQuestion("");
      setSent(true);
      toast(t.elfSentToast);
      onSent?.();
    } catch (askError) {
      setError(askError instanceof Error ? askError.message : t.hintsError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="details-box">
      <summary>
        <span>{t.elfAskSummary}</span>
      </summary>
      <form onSubmit={submit} style={{ marginTop: 8 }}>
        <p className="muted">{t.elfAskDesc}</p>
        <label className="field">
          <span>{t.questionLabel}</span>
          <input value={question} maxLength={300} onChange={(event) => setQuestion(event.target.value)} placeholder={t.questionPlaceholder} />
        </label>
        <button className="btn btn-pine" style={{ marginTop: 8 }} type="submit" disabled={busy || question.trim().length < 2}>
          {busy ? t.sending : t.sendQuestionBtn}
        </button>
        {sent ? <p className="ok">{t.elfSentNote}</p> : null}
        {error ? <p className="banner">{error}</p> : null}
      </form>
    </details>
  );
}

export function ElfInbox({ assignmentId }: { assignmentId: string }) {
  const { t } = useI18n();
  const toast = useToast();
  const [rows, setRows] = useState<{ id: string; question: string }[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  async function load() {
    if (!supabase) return;
    const { data } = await supabase.from("elf_questions").select("id, question").eq("assignment_id", assignmentId).eq("status", "pending");
    setRows((data ?? []) as { id: string; question: string }[]);
  }

  useEffect(() => {
    void load();
  }, [assignmentId]);

  if (!rows.length) return null;

  return (
    <div className="details-box">
      <strong>{t.elfQuestionHeader}</strong>
      {rows.map((row) => (
        <form
          key={row.id}
          style={{ marginTop: 8 }}
          onSubmit={async (event) => {
            event.preventDefault();
            if (!drafts[row.id]?.trim()) return;
            await api("/api/elf/answer", { questionId: row.id, answer: drafts[row.id] || "" });
            toast(t.answerSentToast);
            await load();
          }}
        >
          <p style={{ margin: "4px 0 8px", fontWeight: 500 }}>«{row.question}»</p>
          <div className="field" style={{ marginTop: 0 }}>
            <input
              value={drafts[row.id] || ""}
              onChange={(event) => setDrafts((prev) => ({ ...prev, [row.id]: event.target.value }))}
              placeholder={t.yourAnswerPlaceholder}
            />
          </div>
          <button className="btn btn-pine" style={{ marginTop: 8 }} type="submit">
            {t.answerSantaBtn}
          </button>
        </form>
      ))}
    </div>
  );
}

async function compressImageToDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const maxDim = 960;
  const ratio = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * ratio));
  const height = Math.max(1, Math.round(bitmap.height * ratio));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.82);
}

export function ThanksNote({
  groupId,
  assignmentId,
  text,
  onTextChange,
  photoUrl,
  onPhotoUploaded,
}: {
  groupId: string;
  assignmentId: string;
  text: string;
  onTextChange: (next: string) => void;
  photoUrl: string | null;
  onPhotoUploaded: (url: string) => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const [saved, setSaved] = useState(false);
  const [busyText, setBusyText] = useState(false);
  const [busyPhoto, setBusyPhoto] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setBusyText(true);
    setError(null);
    const { error: rpcError } = await supabase.rpc("set_thanks", { p_assignment_id: assignmentId, p_text: text });
    setBusyText(false);
    if (rpcError) setError(rpcError.message);
    else {
      setSaved(true);
      toast(t.thanksSavedToast);
    }
  }

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusyPhoto(true);
    setError(null);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      const res = await api<{ ok: true; url: string }>(`/api/groups/${groupId}/draw`, {
        action: "thanks_photo",
        assignmentId,
        dataUrl,
      });
      onPhotoUploaded(res.url);
      toast(t.photoUploadedToast);
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : t.hintsError);
    } finally {
      setBusyPhoto(false);
      event.target.value = "";
    }
  }

  return (
    <div style={{ marginTop: 14 }}>
      <form onSubmit={submit}>
        <label className="field">
          <span>{t.thanksLabel}</span>
          <textarea
            maxLength={500}
            value={text}
            onChange={(event) => {
              setSaved(false);
              onTextChange(event.target.value);
            }}
            placeholder={t.thanksPlaceholder}
          />
        </label>
        <button className="btn btn-ghost" style={{ marginTop: 8 }} type="submit" disabled={busyText}>
          {busyText ? t.saving : t.saveThanksBtn}
        </button>
        {saved ? <p className="ok">{t.thanksSavedNote}</p> : null}
      </form>

      <div className="field" style={{ marginTop: 12 }}>
        <span>{t.giftPhotoLabel}</span>
        <label className="btn btn-ghost" style={{ cursor: "pointer" }}>
          {busyPhoto ? t.uploadingPhoto : photoUrl ? t.replacePhoto : t.attachPhoto}
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFile} hidden disabled={busyPhoto} />
        </label>
        {photoUrl ? (
          <img
            src={photoUrl}
            alt={t.photoAlt}
            style={{ width: "100%", maxHeight: 180, objectFit: "cover", borderRadius: 12, marginTop: 8 }}
          />
        ) : null}
      </div>

      {error ? <p className="banner">{error}</p> : null}
    </div>
  );
}
