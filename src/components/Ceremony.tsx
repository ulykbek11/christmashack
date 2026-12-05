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
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [reduce]);

  return (
    <div className="ceremony" role="dialog" aria-label="Жеребьёвка">
      <AnimatePresence mode="wait">
        {!open ? (
          <motion.div
            key="seal"
            style={{ textAlign: "center" }}
            initial={{ scale: 0.86, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 1.15, opacity: 0 }}
            transition={{ duration: 0.8 }}
          >
            <motion.div
              className="seal"
              animate={{ rotate: [0, -8, 8, -4, 0] }}
              transition={{ duration: 1.3 }}
            >
              ❄
            </motion.div>
            <p className="muted-light" style={{ marginTop: 18, fontSize: 15 }}>Тянем жребий…</p>
          </motion.div>
        ) : (
          <motion.div
            key="card"
            className="envelope"
            initial={reduce ? false : { y: 28, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            transition={{ duration: 0.4 }}
          >
            <p className="eyebrow" style={{ color: "#9e6d1c", margin: 0 }}>Вы дарите подарок</p>
            <div className="row" style={{ justifyContent: "center", marginTop: 18 }}>
              <Avatar name={name} url={avatar} size={76} />
            </div>
            <h2 className="display" style={{ fontSize: 38, margin: "14px 0 6px" }}>{name}</h2>
            <p style={{ margin: 0 }}>Эту пару видите только вы. Вишлист уже открыт!</p>
            <button type="button" className="btn btn-gold" style={{ marginTop: 22 }} onClick={onDone}>
              Открыть вишлист
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      <button type="button" className="linkish" style={{ position: "absolute", bottom: 28, color: "#f5dfab" }} onClick={onDone}>
        Пропустить
      </button>
    </div>
  );
}
