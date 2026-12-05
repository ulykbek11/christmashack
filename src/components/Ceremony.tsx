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
  const [open, setOpen] = useState(false);
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    if (reduce) {
      setOpen(true);
      haptic("success");
      return;
    }
    haptic("medium");
    const timer = window.setTimeout(() => {
      haptic("heavy");
      setOpen(true);
      haptic("success");
    }, 1600);
    return () => window.clearTimeout(timer);
  }, [reduce]);

  return (
    <div className="ceremony" role="dialog" aria-label="Жеребьёвка">
      <AnimatePresence mode="wait">
        {!open ? (
          <motion.div
            key="seal"
            className="seal"
            initial={{ scale: 0.86, opacity: 0 }}
            animate={{ scale: 1, opacity: 1, rotate: [0, -6, 4, 0] }}
            exit={{ scale: 1.15, opacity: 0 }}
            transition={{ duration: 1.1 }}
          >
            С
          </motion.div>
        ) : (
          <motion.div
            key="card"
            className="envelope"
            initial={reduce ? false : { y: 28, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: 0.45 }}
          >
            <p className="eyebrow" style={{ color: "#8d6a34" }}>Ваш получатель</p>
            <div className="row" style={{ justifyContent: "center", marginTop: 18 }}>
              <Avatar name={name} url={avatar} size={72} />
            </div>
            <h2 className="display" style={{ fontSize: 44, margin: "14px 0 0" }}>{name}</h2>
            <p>Эту пару видите только вы.</p>
            <button type="button" className="btn btn-gold" style={{ marginTop: 20 }} onClick={onDone}>
              Открыть вишлист
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      <button type="button" className="linkish" style={{ position: "absolute", bottom: 28, color: "#f4efe6" }} onClick={onDone}>
        Пропустить
      </button>
    </div>
  );
}
