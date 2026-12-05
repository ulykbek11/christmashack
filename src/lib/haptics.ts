export function haptic(kind: "light" | "medium" | "heavy" | "success"): void {
  const feedback = window.Telegram?.WebApp?.HapticFeedback;
  if (kind === "success") {
    feedback?.notificationOccurred("success");
    navigator.vibrate?.(18);
    return;
  }
  feedback?.impactOccurred(kind);
  navigator.vibrate?.(kind === "heavy" ? 28 : 10);
}
