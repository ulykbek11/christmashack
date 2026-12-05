import { FormEvent, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { supabase } from "../lib/supabase";
import { IconSend, Top } from "../components/ui";

type ChatContext = {
  assignment_id: string;
  group_id: string;
  group_name: string;
  role: "giver" | "recipient";
  title: string;
  subtitle: string;
};

type ChatMessage = {
  id: string;
  body: string;
  created_at: string;
  from_giver: boolean;
  kind: string;
};

export function ChatPage() {
  const { id = "", assignmentId = "" } = useParams();
  const [context, setContext] = useState<ChatContext | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement | null>(null);

  async function load() {
    if (!supabase) return;
    const [{ data: ctx, error: ctxError }, { data: rows, error: rowError }] = await Promise.all([
      supabase.rpc("chat_context", { p_assignment_id: assignmentId }),
      supabase.from("messages").select("id, body, created_at, from_giver, kind").eq("assignment_id", assignmentId).order("created_at"),
    ]);
    if (ctxError) setError(ctxError.message);
    else setContext(ctx as ChatContext);
    if (rowError) setError(rowError.message);
    else setMessages((rows ?? []) as ChatMessage[]);
  }

  useEffect(() => {
    const client = supabase;
    load();
    if (!client) return;
    const timer = window.setInterval(load, 4000);
    const channel = client
      .channel(`chat-${assignmentId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `assignment_id=eq.${assignmentId}` }, () => {
        load();
      })
      .subscribe();
    return () => {
      window.clearInterval(timer);
      client.removeChannel(channel);
    };
  }, [assignmentId]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !text.trim()) return;
    const body = text.trim();
    setText("");
    const { data, error: sendError } = await supabase.rpc("send_message", { p_assignment_id: assignmentId, p_body: body });
    if (sendError) {
      setError(sendError.message);
      setText(body);
      return;
    }
    const messageId = (data as { id?: string } | null)?.id;
    if (messageId) api("/api/notify/message", { messageId }).catch(() => undefined);
    await load();
  }

  return (
    <main className="screen">
      <Top title={context?.title || "Чат"} back />
      <p className="muted">
        {context?.role === "recipient" ? "Имя скрыто · " : null}
        <Link to={`/g/${id}`}>{context?.group_name || "Группа"}</Link>
      </p>
      {error ? <div className="banner">{error}</div> : null}
      <div>
        {messages.map((message) => {
          const mine = context?.role === "giver" ? message.from_giver : !message.from_giver;
          if (message.kind === "elf") {
            return <p key={message.id} className="muted">{message.body}</p>;
          }
          return (
            <div key={message.id} className={mine ? "bubble-wrap mine" : "bubble-wrap"}>
              <div className="bubble">
                <div style={{ fontSize: 12, opacity: 0.7 }}>{mine ? "Вы" : context?.role === "giver" ? context.title : "Тайный Санта"}</div>
                {message.body}
              </div>
            </div>
          );
        })}
        {messages.length === 0 ? <p className="muted">Напишите первым.</p> : null}
        <div ref={bottom} />
      </div>
      <form className="chat-dock" onSubmit={send}>
        <input value={text} onChange={(event) => setText(event.target.value)} placeholder="Сообщение" maxLength={1000} />
        <button className="btn btn-gold" type="submit" aria-label="Отправить">
          <IconSend />
        </button>
      </form>
    </main>
  );
}
