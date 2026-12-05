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

export function StoryPlayer({ story, onClose }: { story: StoryData; onClose?: () => void }) {
  const slides = useMemo(() => {
    const cards: { key: string; node: JSX.Element }[] = [
      {
        key: "cover",
        node: (
          <>
            <p className="eyebrow">История вечера</p>
            <h2 className="display" style={{ fontSize: 56, margin: "8px 0" }}>{story.group.name}</h2>
            <p>Вручение {formatDay(story.group.gift_date)}</p>
          </>
        ),
      },
      {
        key: "stats",
        node: (
          <>
            <p className="eyebrow">Год в цифрах</p>
            <h2 className="display" style={{ fontSize: 64, margin: "8px 0" }}>{story.stats.members}</h2>
            <p>человек в обмене</p>
            <p>{story.stats.wishes} желаний · {story.stats.messages} сообщений</p>
            <p>Купили {story.stats.bought}, получили {story.stats.received}</p>
            <p>Бюджет {formatKzt(story.group.budget_kzt)}</p>
          </>
        ),
      },
    ];
    for (const pair of story.pairs) {
      cards.push({
        key: `${pair.giver}-${pair.recipient}`,
        node: (
          <>
            <p className="eyebrow">Кто кому</p>
            <h2 className="display" style={{ fontSize: 40, margin: "8px 0" }}>{pair.giver}</h2>
            <p>дарил</p>
            <h2 className="display" style={{ fontSize: 40, margin: "8px 0" }}>{pair.recipient}</h2>
            {pair.gift_image ? <img src={pair.gift_image} alt="" style={{ width: 120, height: 120, objectFit: "cover", borderRadius: 16 }} /> : null}
            {pair.gift_title ? <p>{pair.gift_title}</p> : null}
            {pair.thanks ? <p className="ok">«{pair.thanks}»</p> : null}
          </>
        ),
      });
    }
    cards.push({
      key: "end",
      node: (
        <>
          <Confetti />
          <p className="eyebrow">До следующего года</p>
          <h2 className="display" style={{ fontSize: 52 }}>Спасибо, что дарили тайно</h2>
        </>
      ),
    });
    return cards;
  }, [story]);
  const [index, setIndex] = useState(0);
  const slide = slides[index];

  async function share() {
    const text = `${story.group.name}: ${story.stats.members} человек, ${story.pairs.length} подарков.`;
    if (navigator.share) {
      try {
        await navigator.share({ title: story.group.name, text, url: window.location.href });
        return;
      } catch {
        // dismissed
      }
    }
    await navigator.clipboard.writeText(`${text} ${window.location.href}`);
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
        className="story-card"
        drag="x"
        dragConstraints={{ left: 0, right: 0 }}
        onDragEnd={(_, info) => {
          if (info.offset.x < -40) setIndex((value) => Math.min(slides.length - 1, value + 1));
          if (info.offset.x > 40) setIndex((value) => Math.max(0, value - 1));
        }}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
      >
        {slide?.node}
      </motion.div>
      <div className="story-actions">
        <button type="button" className="btn btn-ghost" onClick={() => setIndex((value) => Math.max(0, value - 1))}>Назад</button>
        <button type="button" className="btn btn-gold" onClick={() => (index === slides.length - 1 ? share() : setIndex((value) => value + 1))}>
          {index === slides.length - 1 ? "Поделиться" : "Дальше"}
        </button>
      </div>
      {onClose ? (
        <button type="button" className="linkish story-close" onClick={onClose}>Закрыть</button>
      ) : null}
    </div>
  );
}

function Confetti() {
  return (
    <div className="confetti" aria-hidden="true">
      {Array.from({ length: 24 }, (_, index) => (
        <i key={index} style={{ left: `${(index * 17) % 100}%`, animationDelay: `${(index % 8) * 0.12}s`, background: index % 2 ? "#f0d48a" : "#e45b6a" }} />
      ))}
    </div>
  );
}
