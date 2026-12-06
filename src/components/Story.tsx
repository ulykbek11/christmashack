import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { formatDay, formatKzt, pluralize, safeName } from "../lib/format";
import { useI18n } from "../lib/i18n";
import { holidayMusic } from "../lib/music";
import { IconShare } from "./ui";

export type StoryData = {
  group: {
    name: string;
    budget_kzt: number;
    gift_date: string;
    revealed_at?: string | null;
    early_reveal?: boolean;
  };
  stats: { members: number; bought: number; received: number; messages: number; wishes: number };
  pairs: {
    giver: string;
    recipient: string;
    gift_title: string | null;
    gift_image: string | null;
    thanks: string | null;
  }[];
};

type Slide = {
  key: string;
  theme: "hero-slide" | "gifts-slide" | "tree-slide" | "ginger-slide";
  node: JSX.Element;
};

const SLIDE_MS = 5500;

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

function MiniMusicIcon({ active }: { active: boolean }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M9 18V5l12-2v13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="6" cy="18" r="3" stroke="currentColor" strokeWidth="2" />
      <circle cx="18" cy="16" r="3" stroke="currentColor" strokeWidth="2" />
      {!active ? <path d="M3 3l18 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /> : null}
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
  const { locale, t } = useI18n();
  const [mode, setMode] = useState<"slides" | "bento">("slides");
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [musicOn, setMusicOn] = useState(false);

  useEffect(() => {
    return () => {
      holidayMusic.stop();
    };
  }, []);

  function toggleMusic() {
    if (musicOn) {
      holidayMusic.stop();
      setMusicOn(false);
    } else {
      const ok = holidayMusic.start();
      setMusicOn(ok);
    }
  }

  const successPct =
    story.stats.members > 0
      ? Math.round((Math.max(story.stats.received, story.stats.bought) / story.stats.members) * 100)
      : 100;

  const eventDate = story.group.revealed_at
    ? formatDay(story.group.revealed_at, locale)
    : formatDay(story.group.gift_date, locale);
  const giftWord = pluralize(story.stats.bought, "подарок", "подарка", "подарков", locale, "сыйлық", ["gift", "gifts"]);
  const memberWord = pluralize(story.stats.members, "участник", "участника", "участников", locale, "қатысушы", ["participant", "participants"]);
  const memberGenitive = pluralize(story.stats.members, "участника", "участников", "участников", locale, "қатысушының", ["participant", "participants"]);
  const wishWord = pluralize(story.stats.wishes, "желание", "желания", "желаний", locale, "тілек", ["wish", "wishes"]);
  const msgWord = pluralize(story.stats.messages, "письмо", "письма", "писем", locale, "хат", ["message", "messages"]);

  const slides = useMemo(() => {
    const cards: Slide[] = [
      {
        key: "cover",
        theme: "hero-slide",
        node: (
          <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }}>
            <p className="eyebrow" style={{ color: "#ef6e73", margin: 0 }}>Secret Santa Wrapped</p>
            <h2 className="display" style={{ fontSize: 34, margin: "12px 0 8px" }}>{story.group.name}</h2>
            <p style={{ color: "rgba(255,255,255,0.82)", margin: 0 }}>
              {t.storyCoverPrefix} · {eventDate}
            </p>
            {story.group.early_reveal ? (
              <div
                style={{
                  display: "inline-block",
                  marginTop: 12,
                  padding: "4px 10px",
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 600,
                  background: "rgba(243, 193, 90, 0.2)",
                  color: "#fae4b0",
                  border: "1px solid rgba(243, 193, 90, 0.4)",
                }}
              >
                {t.earlyRevealBadge}
              </div>
            ) : null}
          </motion.div>
        ),
      },
      {
        key: "stats",
        theme: "gifts-slide",
        node: (
          <motion.div initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.45 }}>
            <p className="eyebrow" style={{ color: "#54d38a", margin: 0 }}>{t.eveningStats}</p>
            <motion.h2
              className="display"
              style={{ fontSize: 58, margin: "8px 0 2px" }}
              initial={{ scale: 0.7 }}
              animate={{ scale: 1 }}
              transition={{ type: "spring", stiffness: 220, damping: 16 }}
            >
              {story.stats.members}
            </motion.h2>
            <p style={{ color: "rgba(255,255,255,0.84)", margin: 0 }}>{memberWord} {t.inExchange}</p>
            <div style={{ marginTop: 22, display: "grid", gap: 7, color: "rgba(255,255,255,0.9)", fontSize: 15 }}>
              <div>{t.boughtLabel} <strong>{story.stats.bought} {giftWord}</strong></div>
              <div>{t.receivedLabel} <strong>{story.stats.received}</strong></div>
              <div>{t.secretChatLabel} <strong>{story.stats.messages} {msgWord}</strong></div>
              <div>{t.inWishlistsLabel} <strong>{story.stats.wishes} {wishWord}</strong></div>
              <div>{t.budgetPrefix}: <strong>{formatKzt(story.group.budget_kzt, locale)}</strong></div>
            </div>
          </motion.div>
        ),
      },
    ];
    story.pairs.forEach((pair, pairIdx) => {
      const giver = safeName(pair.giver, pairIdx + 1, locale);
      const recipient = safeName(pair.recipient, pairIdx + 1, locale);
      cards.push({
        key: `${giver}-${recipient}-${pairIdx}`,
        theme: pairIdx % 2 === 0 ? "tree-slide" : "ginger-slide",
        node: (
          <motion.div initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4 }}>
            <p className="eyebrow" style={{ color: "#f3c15a", margin: 0 }}>
              {t.pairOf(pairIdx + 1, story.pairs.length)}
            </p>
            <h2 className="display" style={{ fontSize: 30, margin: "12px 0 0" }}>{giver}</h2>
            <p style={{ color: "rgba(255,255,255,0.72)", margin: "4px 0" }}>{t.giftsTo}</p>
            <h2 className="display" style={{ fontSize: 30, margin: "0 0 14px", color: "#ef6e73" }}>{recipient}</h2>
            {pair.gift_image ? (
              <motion.img
                src={pair.gift_image}
                alt=""
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.15, duration: 0.35 }}
                style={{ width: "100%", height: 156, objectFit: "cover", borderRadius: 14, marginBottom: 10 }}
              />
            ) : null}
            {pair.gift_title ? <p style={{ margin: "0 0 6px", fontWeight: 600 }}>{pair.gift_title}</p> : null}
            {pair.thanks ? (
              <p style={{ margin: "6px 0 0", color: "#fae4b0", fontStyle: "italic" }}>«{pair.thanks}»</p>
            ) : null}
          </motion.div>
        ),
      });
    });
    cards.push({
      key: "end",
      theme: "hero-slide",
      node: (
        <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.45 }}>
          <Confetti />
          <p className="eyebrow" style={{ color: "#54d38a", margin: 0 }}>{t.finalEyebrow}</p>
          <h2 className="display" style={{ fontSize: 34, margin: "10px 0 8px" }}>{t.thanksForParty}</h2>
          <p style={{ color: "rgba(255,255,255,0.84)", margin: "0 0 18px" }}>
            {t.exchangeSuccess} {successPct}% · {t.untilNextDec}
          </p>
          <button type="button" className="btn btn-pine" onClick={() => setMode("bento")}>
            {t.openSummaryCard}
          </button>
        </motion.div>
      ),
    });
    return cards;
  }, [story, eventDate, giftWord, memberWord, msgWord, wishWord, successPct, locale, t]);

  useEffect(() => {
    if (mode !== "slides" || paused || index >= slides.length - 1) return;
    const timer = window.setTimeout(() => {
      setIndex((cur) => Math.min(slides.length - 1, cur + 1));
    }, SLIDE_MS);
    return () => window.clearTimeout(timer);
  }, [mode, paused, index, slides.length]);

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
      <div className="story" role="dialog" aria-label={t.eveningStory}>
        <div className="between" style={{ marginBottom: 10 }}>
          <button
            type="button"
            className="chip"
            style={{ background: "rgba(255,255,255,0.12)", color: "#fff", borderColor: "rgba(255,255,255,0.2)" }}
            onClick={toggleMusic}
          >
            <span className="row" style={{ gap: 6 }}>
              <MiniMusicIcon active={musicOn} />
              <span>{musicOn ? t.musicOn : t.musicEnable}</span>
            </span>
          </button>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="linkish" onClick={() => setPaused((p) => !p)}>
              {paused ? t.continueBtn : t.pauseBtn}
            </button>
            <button type="button" className="linkish" onClick={() => setMode("bento")}>
              {t.allSummaryBtn}
            </button>
          </div>
        </div>

        <div className="story-bars">
          {slides.map((item, itemIndex) => (
            <span key={item.key} className="story-bar-track">
              {itemIndex < index ? (
                <span className="story-bar-fill full" />
              ) : itemIndex === index ? (
                <motion.span
                  key={`fill-${index}-${paused}`}
                  className="story-bar-fill"
                  initial={{ width: "0%" }}
                  animate={{ width: "100%" }}
                  transition={{ duration: paused || index === slides.length - 1 ? 0 : SLIDE_MS / 1000, ease: "linear" }}
                />
              ) : null}
            </span>
          ))}
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={slide?.key}
            className={`story-card ${slide?.theme ?? "hero-slide"}`}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            onDragEnd={(_, info) => {
              if (info.offset.x < -48) go(index + 1);
              if (info.offset.x > 48) go(index - 1);
            }}
            onClick={(e) => {
              const target = e.target as HTMLElement;
              if (target.closest("button")) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const x = e.clientX - rect.left;
              if (!musicOn) toggleMusic();
              if (x < rect.width * 0.32) go(index - 1);
              else go(index + 1);
            }}
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.25 }}
          >
            {slide?.node}
          </motion.div>
        </AnimatePresence>

        <div className="story-actions">
          <button type="button" className="btn btn-ghost" disabled={index === 0} onClick={() => go(index - 1)}>
            {t.back}
          </button>
          <button type="button" className="btn btn-gold" onClick={() => (index === slides.length - 1 ? share() : go(index + 1))}>
            {index === slides.length - 1 ? t.shareWrapped : t.nextBtn}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="wrapped-wrap">
      <div className="between" style={{ marginBottom: 4 }}>
        <button
          type="button"
          className="chip"
          style={{ background: "rgba(255,255,255,0.12)", color: "#fff", borderColor: "rgba(255,255,255,0.2)" }}
          onClick={toggleMusic}
        >
          <span className="row" style={{ gap: 6 }}>
            <MiniMusicIcon active={musicOn} />
            <span>{musicOn ? t.musicOn : t.musicEnable}</span>
          </span>
        </button>
        <button
          type="button"
          className="linkish"
          onClick={() => {
            setIndex(0);
            setPaused(false);
            setMode("slides");
          }}
        >
          {t.startCarousel}
        </button>
      </div>

      <section className="wrapped-hero">
        <h1 className="wrapped-hero-title">
          {t.appTitle}
          <span className="wrapped-hero-accent">Wrapped</span>
        </h1>
        <p style={{ margin: "6px 0 0", fontSize: 13, color: "rgba(255, 255, 255, 0.8)" }}>
          {story.group.name} · {t.revealedPrefix} {eventDate}
          {story.group.early_reveal ? ` · ${t.earlyRevealBadge}` : ""}
        </p>
      </section>

      <div className="wrapped-grid">
        <div className="w-card w-card-emerald">
          <div className="w-label">
            <MiniGiftIcon />
            <span>{pluralize(story.stats.members, "Участник", "Участника", "Участников", locale, "Қатысушы", ["Participant", "Participants"])}</span>
          </div>
          <div>
            <div className="w-num">{story.stats.members}</div>
            <div className="w-sub">{t.budgetPrefix} {formatKzt(story.group.budget_kzt, locale)}</div>
          </div>
        </div>

        <div className="w-card w-card-gifts">
          <div className="w-label">
            <MiniGiftIcon />
            <span>{t.boughtShort}</span>
          </div>
          <div>
            <div className="w-num">{story.stats.bought}</div>
            <div className="w-sub">{giftWord} {t.ofWord} {story.stats.members}</div>
          </div>
        </div>

        <div className="w-card w-card-tree">
          <div className="w-label">
            <MiniStarIcon />
            <span>{t.secretChatLabel.replace(":", "")}</span>
          </div>
          <div>
            <div className="w-num">{story.stats.messages}</div>
            <div className="w-sub">{msgWord} {t.inChatAndElf}</div>
          </div>
        </div>

        <div className="w-card w-card-ginger">
          <div className="w-label">
            <MiniChartIcon />
            <span>{t.wishlistsShort}</span>
          </div>
          <div>
            <div className="w-num">{story.stats.wishes}</div>
            <div className="w-sub">{wishWord} {t.inGroupShort}</div>
          </div>
        </div>

        <div className="w-card w-card-emerald">
          <div className="w-label">
            <MiniChartIcon />
            <span>{t.exchangeSuccess.replace(":", "")}</span>
          </div>
          <div>
            <div className="w-num">{successPct}%</div>
            <div className="w-sub">{t.receivedShort} {story.stats.received} {t.ofWord} {story.stats.members} {memberGenitive}</div>
            <div className="w-bar-track">
              <div className="w-bar-fill" style={{ width: `${Math.min(100, successPct)}%` }} />
            </div>
          </div>
        </div>

        <div className="w-card w-card-crimson">
          <div className="w-label">
            <MiniHeartIcon />
            <span>{t.resultsEyebrow}</span>
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15, lineHeight: 1.25 }}>{t.thanksExchange}</div>
            <div className="w-sub" style={{ marginTop: 4 }}>{t.giftDatePrefix} {formatDay(story.group.gift_date, locale)}</div>
          </div>
        </div>
      </div>

      {story.pairs.length > 0 ? (
        <section className="w-pairs-card">
          <strong style={{ fontSize: 15, display: "block", marginBottom: 8 }}>{t.whoGiftedWho}</strong>
          {story.pairs.map((pair, idx) => (
            <div key={`${pair.giver}-${pair.recipient}-${idx}`} className="w-pair-row">
              {pair.gift_image ? (
                <img
                  src={pair.gift_image}
                  alt=""
                  style={{ width: 48, height: 48, borderRadius: 10, objectFit: "cover", flex: "none" }}
                />
              ) : null}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 600 }}>
                  {safeName(pair.giver, idx + 1, locale)} → {safeName(pair.recipient, idx + 1, locale)}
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
        {t.shareWrapped}
      </button>

      {onClose ? (
        <button type="button" className="linkish story-close" onClick={onClose}>{t.close}</button>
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
