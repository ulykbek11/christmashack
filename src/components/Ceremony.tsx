import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Avatar } from "./ui";
import { haptic } from "../lib/haptics";

export function Ceremony({
  name,
  avatar,
  onDone,
}: {
  name: string;
  avatar?: string | null;
  onDone: () => void;
}) {
  const [phase, setPhase] = useState<"globe" | "card">("globe");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    if (reduce) {
      setPhase("card");
      return;
    }
    haptic("medium");
    const timer = window.setTimeout(() => {
      haptic("heavy");
      setPhase("card");
      haptic("success");
    }, 1700);
    return () => window.clearTimeout(timer);
  }, [reduce]);

  return (
    <div className="ceremony" role="dialog" aria-label="Жеребьёвка">
      <div style={{ width: "100%", maxWidth: 360 }}>
        <AnimatePresence mode="wait">
          {phase === "globe" ? (
            <motion.div
              key="globe"
              className="globe"
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: [1, 1.04, 0.98, 1.03, 1], rotate: [0, -4, 4, -2, 0], opacity: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ duration: 1.6 }}
            >
              {Array.from({ length: 8 }, (_, index) => (
                <motion.span
                  key={index}
                  style={{ position: "absolute", left: `${20 + ((index * 17) % 60)}%`, fontSize: 18 }}
                  initial={{ y: 20, opacity: 0 }}
                  animate={{ y: [30, 180], opacity: [0, 1, 0] }}
                  transition={{ duration: 1.4, delay: index * 0.08 }}
                >
                  ❄
                </motion.span>
              ))}
            </motion.div>
          ) : (
            <motion.div
              key="card"
              className="envelope"
              initial={{ y: 40, opacity: 0, rotateX: -20 }}
              animate={{ y: 0, opacity: 1, rotateX: 0 }}
            >
              <div className="eyebrow" style={{ color: "#8a6230" }}>Ваш получатель</div>
              <div className="row" style={{ justifyContent: "center", marginTop: 14 }}>
                <Avatar name={name} url={avatar} size={64} />
              </div>
              <h2 className="display" style={{ fontSize: 42, margin: "10px 0 0" }}>{name}</h2>
              <p style={{ marginTop: 8 }}>Больше никто в группе этого не видит.</p>
              <button type="button" className="btn btn-gold" style={{ marginTop: 16 }} onClick={onDone}>
                Открыть вишлист
              </button>
            </motion.div>
          )}
        </AnimatePresence>
        <button type="button" className="linkish" style={{ display: "block", margin: "16px auto" }} onClick={onDone}>
          Пропустить
        </button>
      </div>
    </div>
  );
}
