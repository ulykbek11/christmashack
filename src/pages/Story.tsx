import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { StoryPlayer, type StoryData } from "../components/Story";
import { supabase } from "../lib/supabase";
import { Top } from "../components/ui";
import { useToast } from "../components/ui";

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
    try {
      await navigator.clipboard.writeText(link);
      toast("Ссылка на историю скопирована");
    } catch {
      toast(link);
    }
  }

  if (error) {
    return (
      <main className="screen">
        <Top title="История" back />
        <div className="banner">{error}</div>
      </main>
    );
  }
  if (!story) {
    return (
      <main className="screen">
        <Top title="История" back />
        <p className="muted">Собираем слайды…</p>
      </main>
    );
  }

  return (
    <main className="screen">
      <Top title="История вечера" back />
      <StoryPlayer story={story} />
      <button type="button" className="btn btn-pine" style={{ marginTop: 12 }} onClick={publish}>
        Скопировать публичную ссылку на историю
      </button>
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
  if (!story) return <main className="screen"><p className="muted">Открываем историю…</p></main>;
  return (
    <main className="screen">
      <StoryPlayer story={story} />
    </main>
  );
}
