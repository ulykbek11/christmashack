import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { StoryPlayer, type StoryData } from "../components/Story";
import { supabase } from "../lib/supabase";
import { Top, useToast } from "../components/ui";

export function StoryPage() {
  const { id = "" } = useParams();
  const toast = useToast();
  const [story, setStory] = useState<StoryData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) return;
    supabase.rpc("reveal_story", { p_group_id: id }).then(({ data, error: rpcError }) => {
      if (rpcError) setError(rpcError.message);
      else setStory(data as StoryData);
    });
  }, [id]);

  async function publish() {
    if (!supabase) return;
    const { data, error: rpcError } = await supabase.rpc("publish_story", { p_group_id: id });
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
    if (!supabase) return;
    supabase.rpc("story_by_token", { p_token: token }).then(({ data, error: rpcError }) => {
      if (rpcError) setError(rpcError.message);
      else setStory(data as StoryData);
    });
  }, [token]);

  if (error) return <main className="screen"><div className="banner">{error}</div></main>;
  if (!story) return <main className="screen"><div className="card-soft"><p className="muted-light">Открываем Wrapped…</p></div></main>;
  return (
    <main className="screen">
      <StoryPlayer story={story} />
    </main>
  );
}
