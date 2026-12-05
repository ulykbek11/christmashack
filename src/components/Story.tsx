import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { formatDay, formatKzt } from "../lib/format";

export type StoryData = {
  group: { name: string; budget_kzt: number; gift_date: string };
  stats: { members: number; bought: number; received: number; messages: number; wishes: number };
  pairs: {
    giver: string;
    recipient: string;
    gift_title: string | null;
    gift_image: string | null;
    thanks: string | null;
  }[];
};

type Slide = { key: string; night: boolean; node: JSX.Element };

export function StoryPlayer({ story, onClose }: { story: StoryData; onClose?: () => void }) {
  const slides = useMemo(() => {
    const cards: Slide[] = [
      {
        key: "cover",
        night: true,
        node: (
          <>
            <p className="eyebrow">Новый год</p>
            <h2 className="display" style={{ fontSize: 52, margin: "12px 0" }}>{story.group.name}</h2>
            <p>{formatDay(story.group.gift_date)}</p>
          </>
        ),
      },
      {
        key: "stats",
        night: false,
        node: (
          <>
            <p className="eyebrow">Вечер</p>
            <h2 className="display" style={{ fontSize: 72, margin: "8px 0" }}>{story.stats.members}</h2>
            <p>в этом обмене</p>
            <hr className="rule" />
            <p>{story.stats.wishes} желаний</p>
            <p>{story.stats.messages} писем</p>
            <p>Купили {story.stats.bought} · получили {story.stats.received}</p>
            <p>{formatKzt(story.group.budget_kzt)}</p>
          </>
        ),
      },
    ];
    story.pairs.forEach((pair, index) => {
      cards.push({
        key: `${pair.giver}-${pair.recipient}-${index}`,
        night: false,
        node: (
          <>
            <p className="eyebrow">{String(index + 1).padStart(2, "0")}</p>
            <h2 className="display" style={{ fontSize: 36, margin: "10px 0 0" }}>{pair.giver}</h2>
            <p className="muted">дарит</p>
            <h2 className="display" style={{ fontSize: 36, margin: "4px 0 12px" }}>{pair.recipient}</h2>
            {pair.gift_image ? (
              <img src={pair.gift_image} alt="" style={{ width: "100%", height: 160, objectFit: "cover", borderRadius: 2 }} />
            ) : null}
            {pair.gift_title ? <p>{pair.gift_title}</p> : null}
            {pair.thanks ? <p style={{ fontFamily: "Literata, serif", fontSize: 20 }}>«{pair.thanks}»</p> : null}
          </>
        ),
      });
    });
    cards.push({
      key: "end",
      night: true,
      node: (
        <>
          <Confetti />
          <p className="eyebrow">Конец</p>
          <h2 className="display" style={{ fontSize: 46 }}>До следующего декабря</h2>
        </>
      ),
    });
    return cards;
  }, [story]);
  const [index, setIndex] = useState(0);
  const slide = slides[index];

  async function share() {
    const text = `${story.group.name}. ${story.stats.members} человек.`;
    if (navigator.share) {
      try {
        await navigator.share({ title: story.group.name, text, url: window.location.href });
        return;
      } catch {
        // The sheet was dismissed.
      }
    }
    await navigator.clipboard.writeText(`${text} ${window.location.href}`);
  }

  function go(next: number) {
    setIndex(Math.min(slides.length - 1, Math.max(0, next)));
  }

  return (
    <div className="story" role="dialog" aria-label="История вечера">
      <div className="story-bars">
        {slides.map((item, itemIndex) => (
          <span key={item.key} className={itemIndex <= index ? "on" : ""} />
        ))}
      </div>
      <motion.div
        key={slide?.key}
        className={slide?.night ? "story-card night" : "story-card"}
        drag="x"
        dragConstraints={{ left: 0, right: 0 }}
        onDragEnd={(_, info) => {
          if (info.offset.x < -48) go(index + 1);
          if (info.offset.x > 48) go(index - 1);
        }}
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
      >
        {slide?.node}
      </motion.div>
      <div className="story-actions">
        <button type="button" className="btn btn-ghost" disabled={index === 0} onClick={() => go(index - 1)}>Назад</button>
        <button type="button" className="btn btn-gold" onClick={() => (index === slides.length - 1 ? share() : go(index + 1))}>
          {index === slides.length - 1 ? "Поделиться" : "Дальше"}
        </button>
      </div>
      <p className="muted-light" style={{ textAlign: "center", marginTop: 8, fontSize: 12.5 }}>
        Слайд {index + 1} из {slides.length} · можно свайпать влево/вправо
      </p>
      {onClose ? (
        <button type="button" className="linkish story-close" onClick={onClose}>Закрыть</button>
      ) : null}
    </div>
  );
}

function Confetti() {
  const bits = ["#f4efe6", "#e07a86", "#d4b483", "#f4efe6"];
  return (
    <div className="confetti" aria-hidden="true">
      {bits.map((color, index) => (
        <i key={color + index} style={{ left: `${18 + index * 18}%`, background: color, animationDelay: `${index * 0.2}s` }} />
      ))}
    </div>
  );
}
