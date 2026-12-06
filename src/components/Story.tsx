import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { formatDay, formatKzt } from "../lib/format";
import { IconShare } from "./ui";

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

type Slide = { key: string; theme: "hero-slide" | "gifts-slide" | "tree-slide" | "ginger-slide"; node: JSX.Element };

function MiniGiftIcon({ color = "#54d38a" }: { color?: string }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ color, flex: "none" }}>
      <rect x="3" y="9" width="18" height="12" rx="2" stroke="currentColor" strokeWidth="2" />
      <path d="M2 9h20v3H2zM12 9v12" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

function MiniStarIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: "#f3c15a", flex: "none" }}>
      <path d="M12 3l2.6 5.4 6 .8-4.3 4.2 1 6-5.3-2.8-5.3 2.8 1-6-4.3-4.2 6-.8L12 3Z" />
    </svg>
  );
}

function MiniChartIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ color: "#54d38a", flex: "none" }}>
      <path d="M5 19v-6M12 19V5M19 19v-9" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

function MiniHeartIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: "#ef6e73", flex: "none" }}>
      <path d="M12 20.5s-7.5-4.6-9.5-9.2C1 7.8 3.3 4.5 6.8 4.5c2 0 3.7 1 5.2 2.7 1.5-1.7 3.2-2.7 5.2-2.7 3.5 0 5.8 3.3 4.3 6.8-2 4.6-9.5 9.2-9.5 9.2Z" />
    </svg>
  );
}

function MiniPlayIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M7 5l12 7-12 7V5Z" />
    </svg>
  );
}

export function StoryPlayer({
  story,
  onClose,
  onShareLink,
}: {
  story: StoryData;
  onClose?: () => void;
  onShareLink?: () => void;
}) {
  const [mode, setMode] = useState<"bento" | "slides">("bento");
  const [index, setIndex] = useState(0);

  const successPct =
    story.stats.members > 0
      ? Math.round((Math.max(story.stats.received, story.stats.bought) / story.stats.members) * 100)
      : 100;

  const slides = useMemo(() => {
    const cards: Slide[] = [
      {
        key: "cover",
        theme: "hero-slide",
        node: (
          <>
            <p className="eyebrow" style={{ color: "#ef6e73", margin: 0 }}>Secret Santa Wrapped</p>
            <h2 className="display" style={{ fontSize: 38, margin: "10px 0 6px" }}>{story.group.name}</h2>
            <p style={{ color: "rgba(255,255,255,0.8)", margin: 0 }}>
              Итоги обмена · {formatDay(story.group.gift_date)}
            </p>
          </>
        ),
      },
      {
        key: "stats",
        theme: "gifts-slide",
        node: (
          <>
            <p className="eyebrow" style={{ color: "#54d38a", margin: 0 }}>Статистика вечера</p>
            <h2 className="display" style={{ fontSize: 56, margin: "8px 0 2px" }}>{story.stats.members}</h2>
            <p style={{ color: "rgba(255,255,255,0.82)", margin: 0 }}>участников в обмене</p>
            <div style={{ marginTop: 22, display: "grid", gap: 6, color: "rgba(255,255,255,0.88)", fontSize: 15 }}>
              <div>Куплено подарков: <strong>{story.stats.bought}</strong></div>
              <div>Получено: <strong>{story.stats.received}</strong></div>
              <div>Сообщений в чатах: <strong>{story.stats.messages}</strong></div>
              <div>Бюджет: <strong>{formatKzt(story.group.budget_kzt)}</strong></div>
            </div>
          </>
        ),
      },
    ];
    story.pairs.forEach((pair, pairIdx) => {
      cards.push({
        key: `${pair.giver}-${pair.recipient}-${pairIdx}`,
        theme: pairIdx % 2 === 0 ? "tree-slide" : "ginger-slide",
        node: (
          <>
            <p className="eyebrow" style={{ color: "#f3c15a", margin: 0 }}>
              Пара {pairIdx + 1} из {story.pairs.length}
            </p>
            <h2 className="display" style={{ fontSize: 32, margin: "12px 0 0" }}>{pair.giver}</h2>
            <p style={{ color: "rgba(255,255,255,0.7)", margin: "4px 0" }}>дарит подарок</p>
            <h2 className="display" style={{ fontSize: 32, margin: "0 0 14px", color: "#ef6e73" }}>{pair.recipient}</h2>
            {pair.gift_image ? (
              <img src={pair.gift_image} alt="" style={{ width: "100%", height: 150, objectFit: "cover", borderRadius: 14, marginBottom: 10 }} />
            ) : null}
            {pair.gift_title ? <p style={{ margin: "0 0 6px", fontWeight: 600 }}>{pair.gift_title}</p> : null}
            {pair.thanks ? (
              <p style={{ margin: "6px 0 0", color: "rgba(255,255,255,0.85)", fontStyle: "italic" }}>«{pair.thanks}»</p>
            ) : null}
          </>
        ),
      });
    });
    cards.push({
      key: "end",
      theme: "hero-slide",
      node: (
        <>
          <Confetti />
          <p className="eyebrow" style={{ color: "#54d38a", margin: 0 }}>Финал</p>
          <h2 className="display" style={{ fontSize: 36, margin: "10px 0 8px" }}>Спасибо за праздник</h2>
          <p style={{ color: "rgba(255,255,255,0.8)", margin: 0 }}>До следующего декабря.</p>
        </>
      ),
    });
    return cards;
  }, [story]);

  const slide = slides[index];

  async function share() {
    if (onShareLink) {
      onShareLink();
      return;
    }
    const text = `${story.group.name} — Secret Santa Wrapped`;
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

  function go(next: number) {
    setIndex(Math.min(slides.length - 1, Math.max(0, next)));
  }

  if (mode === "slides") {
    return (
      <div className="story" role="dialog" aria-label="История вечера">
        <div className="story-bars">
          {slides.map((item, itemIndex) => (
            <span key={item.key} className={itemIndex <= index ? "on" : ""} />
          ))}
        </div>
        <motion.div
          key={slide?.key}
          className={`story-card ${slide?.theme ?? "hero-slide"}`}
          drag="x"
          dragConstraints={{ left: 0, right: 0 }}
          onDragEnd={(_, info) => {
            if (info.offset.x < -48) go(index + 1);
            if (info.offset.x > 48) go(index - 1);
          }}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
        >
          {slide?.node}
        </motion.div>
        <div className="story-actions">
          <button type="button" className="btn btn-ghost" disabled={index === 0} onClick={() => go(index - 1)}>
            Назад
          </button>
          <button type="button" className="btn btn-gold" onClick={() => (index === slides.length - 1 ? share() : go(index + 1))}>
            {index === slides.length - 1 ? "Поделиться" : "Дальше"}
          </button>
        </div>
        <button type="button" className="linkish story-close" onClick={() => setMode("bento")}>
          Вернуться к карточке Wrapped
        </button>
      </div>
    );
  }

  return (
    <div className="wrapped-wrap">
      <section className="wrapped-hero">
        <h1 className="wrapped-hero-title">
          Тайный Санта
          <span className="wrapped-hero-accent">Wrapped</span>
        </h1>
        <p style={{ margin: "6px 0 0", fontSize: 13, color: "rgba(255, 255, 255, 0.8)" }}>
          {story.group.name} · {formatDay(story.group.gift_date)}
        </p>
      </section>

      <div className="wrapped-grid">
        <div className="w-card w-card-emerald">
          <div className="w-label">
            <MiniGiftIcon />
            <span>Участников</span>
          </div>
          <div>
            <div className="w-num">{story.stats.members}</div>
            <div className="w-sub">Бюджет {formatKzt(story.group.budget_kzt)}</div>
          </div>
        </div>

        <div className="w-card w-card-gifts">
          <div className="w-label">
            <MiniGiftIcon />
            <span>Подарков куплено</span>
          </div>
          <div>
            <div className="w-num">{story.stats.bought}</div>
            <div className="w-sub">из {story.stats.members} участников</div>
          </div>
        </div>

        <div className="w-card w-card-tree">
          <div className="w-label">
            <MiniStarIcon />
            <span>Сообщений в чате</span>
          </div>
          <div>
            <div className="w-num">{story.stats.messages}</div>
            <div className="w-sub">Тайная переписка</div>
          </div>
        </div>

        <div className="w-card w-card-ginger">
          <div className="w-label">
            <MiniChartIcon />
            <span>Желаний</span>
          </div>
          <div>
            <div className="w-num">{story.stats.wishes}</div>
            <div className="w-sub">в вишлистах группы</div>
          </div>
        </div>

        <div className="w-card w-card-emerald">
          <div className="w-label">
            <MiniChartIcon />
            <span>Успех обмена</span>
          </div>
          <div>
            <div className="w-num">{successPct}%</div>
            <div className="w-sub">Получили: {story.stats.received} из {story.stats.members}</div>
            <div className="w-bar-track">
              <div className="w-bar-fill" style={{ width: `${Math.min(100, successPct)}%` }} />
            </div>
          </div>
        </div>

        <div className="w-card w-card-crimson">
          <div className="w-label">
            <MiniHeartIcon />
            <span>Итог вечера</span>
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15, lineHeight: 1.25 }}>Спасибо за обмен!</div>
            <div className="w-sub" style={{ marginTop: 4 }}>До следующего года</div>
          </div>
        </div>
      </div>

      {story.pairs.length > 0 ? (
        <section className="w-pairs-card">
          <div className="between" style={{ marginBottom: 8 }}>
            <strong style={{ fontSize: 15 }}>Кто кому дарил</strong>
            <button
              type="button"
              className="linkish"
              style={{ padding: 0, display: "inline-flex", alignItems: "center", gap: 5 }}
              onClick={() => {
                setIndex(0);
                setMode("slides");
              }}
            >
              <MiniPlayIcon />
              Как сторис
            </button>
          </div>
          {story.pairs.map((pair, idx) => (
            <div key={`${pair.giver}-${pair.recipient}-${idx}`} className="w-pair-row">
              {pair.gift_image ? (
                <img
                  src={pair.gift_image}
                  alt=""
                  style={{ width: 44, height: 44, borderRadius: 10, objectFit: "cover", flex: "none" }}
                />
              ) : null}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 600 }}>
                  {pair.giver} → {pair.recipient}
                </div>
                {pair.gift_title ? (
                  <div className="w-sub" style={{ marginTop: 2 }}>{pair.gift_title}</div>
                ) : null}
                {pair.thanks ? (
                  <div className="w-sub" style={{ marginTop: 2, fontStyle: "italic", color: "#f3c15a" }}>
                    «{pair.thanks}»
                  </div>
                ) : null}
              </div>
            </div>
          ))}
        </section>
      ) : null}

      <button type="button" className="btn btn-pine" onClick={share}>
        <IconShare />
        Поделиться Wrapped
      </button>

      {onClose ? (
        <button type="button" className="linkish story-close" onClick={onClose}>Закрыть</button>
      ) : null}
    </div>
  );
}

function Confetti() {
  const bits = ["#f4efe6", "#ef6e73", "#f3c15a", "#54d38a"];
  return (
    <div className="confetti" aria-hidden="true">
      {bits.map((color, bitIndex) => (
        <i key={color + bitIndex} style={{ left: `${18 + bitIndex * 18}%`, background: color, animationDelay: `${bitIndex * 0.2}s` }} />
      ))}
    </div>
  );
}
