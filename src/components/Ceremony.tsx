import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Avatar, Gift3D } from "./ui";
import { safeName } from "../lib/format";
import { haptic } from "../lib/haptics";
import { useI18n } from "../lib/i18n";

export function Ceremony({
  name,
  avatar,
  recipientId,
  onDone,
}: {
  name: string;
  avatar?: string | null;
  recipientId?: string;
  onDone: () => void;
}) {
  const { locale, t } = useI18n();
  const [flipped, setFlipped] = useState(false);
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const displayName = safeName(name, recipientId, locale);

  useEffect(() => {
    if (reduce) {
      setFlipped(true);
      haptic("success");
      return;
    }
    haptic("medium");
    const timer = window.setTimeout(() => {
      haptic("heavy");
      setFlipped(true);
      haptic("success");
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [reduce]);

  return (
    <div className="ceremony" role="dialog" aria-label={t.drawDialogLabel}>
      <div className="flip-scene">
        <motion.div
          className="flip-card"
          onClick={() => setFlipped(true)}
          animate={{ rotateY: flipped ? 180 : 0 }}
          transition={reduce ? { duration: 0 } : { duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="flip-face flip-front">
            <Gift3D size={84} />
            <p className="eyebrow" style={{ marginTop: 18, color: "var(--gold-soft)" }}>
              {t.appTitle}
            </p>
            <h2 className="display" style={{ fontSize: 28, color: "#fffdf9", margin: "8px 0 6px" }}>
              {t.drawReadyTitle}
            </h2>
            <p className="muted-light" style={{ margin: 0 }}>
              {t.flipPrompt}
            </p>
          </div>

          <div className="flip-face flip-back">
            <p className="eyebrow" style={{ color: "#8f7041", margin: 0 }}>{t.youGift}</p>
            <div style={{ marginTop: 16 }}>
              {avatar ? (
                <Avatar name={displayName} url={avatar} size={80} seed={recipientId} />
              ) : (
                <div className="character-medallion" style={{ width: 84, height: 84 }}>
                  <img src="/santa-peek.png" alt="" />
                </div>
              )}
            </div>
            <h2 className="display" style={{ fontSize: 34, margin: "14px 0 6px" }}>{displayName}</h2>
            <p style={{ margin: 0, color: "var(--ink-soft)", fontSize: 14 }}>
              {t.onlyYouSee}
            </p>
            <button type="button" className="btn btn-gold" style={{ marginTop: 22 }} onClick={onDone}>
              {t.openWishlistBtn}
            </button>
          </div>
        </motion.div>
      </div>
      <button type="button" className="linkish" style={{ position: "absolute", bottom: 28 }} onClick={onDone}>
        {t.skip}
      </button>
    </div>
  );
}
