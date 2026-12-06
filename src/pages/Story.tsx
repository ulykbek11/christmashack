import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { StoryPlayer, type StoryData } from "../components/Story";
import { api } from "../lib/api";
import { supabase, withRetry } from "../lib/supabase";
import { Top, useToast } from "../components/ui";

export function StoryPage() {
  const { id = "" } = useParams();
  const toast = useToast();
  const [story, setStory] = useState<StoryData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    async function loadStory() {
      try {
        const data = await api<StoryData>(`/api/groups/${id}/draw`, { action: "story" });
        if (alive) setStory(data);
        return;
      } catch {
        // Fallback to SQL RPC if API fails
      }
      if (!supabase) return;
      const { data, error: rpcError } = await withRetry(() => supabase!.rpc("reveal_story", { p_group_id: id }));
      if (!alive) return;
      if (rpcError) setError(rpcError.message);
      else setStory(data as StoryData);
    }
    loadStory();
    return () => {
      alive = false;
    };
  }, [id]);

  async function publish() {
    if (!supabase) return;
    const { data, error: rpcError } = await withRetry(() => supabase!.rpc("publish_story", { p_group_id: id }));
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    const link = `${window.location.origin}/s/${data}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `${story?.group.name ?? "Тайный Санта"} Wrapped`, url: link });
        return;
      } catch {
        // fall through to copy
      }
    }
    try {
      await navigator.clipboard.writeText(link);
      toast("Ссылка на Wrapped скопирована");
    } catch {
      toast(link);
    }
  }

  if (error) {
    return (
      <main className="screen">
        <Top title="Wrapped" back />
        <div className="banner">{error}</div>
      </main>
    );
  }
  if (!story) {
    return (
      <main className="screen">
        <Top title="Wrapped" back />
        <div className="card-soft">
          <p className="muted-light">Собираем ваш Wrapped…</p>
        </div>
      </main>
    );
  }

  return (
    <main className="screen">
      <Top title="Secret Santa Wrapped" back />
      <StoryPlayer story={story} onShareLink={publish} />
    </main>
  );
}

export function PublicStoryPage() {
  const { token = "" } = useParams();
  const [story, setStory] = useState<StoryData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    async function loadPublic() {
      try {
        const res = await fetch("/api/groups/public/draw", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "public_story", token }),
        });
        if (res.ok) {
          const data = (await res.json()) as StoryData;
          if (alive) setStory(data);
          return;
        }
      } catch {
        // fallback below
      }
      if (!supabase) return;
      const { data, error: rpcError } = await withRetry(() => supabase!.rpc("story_by_token", { p_token: token }));
      if (!alive) return;
      if (rpcError) setError(rpcError.message);
      else setStory(data as StoryData);
    }
    loadPublic();
    return () => {
      alive = false;
    };
  }, [token]);

  if (error) return <main className="screen"><div className="banner">{error}</div></main>;
  if (!story) return <main className="screen"><div className="card-soft"><p className="muted-light">Открываем Wrapped…</p></div></main>;
  return (
    <main className="screen">
      <StoryPlayer story={story} />
    </main>
  );
}
