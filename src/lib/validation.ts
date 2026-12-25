export function cleanText(value: unknown, max = 200): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function isValidName(name: string): boolean {
  const t = name.trim().replace(/\s+/g, " ");
  if (t.length < 2 || t.length > 60) return false;
  if (!/^[a-zA-Z\s'.-]+$/.test(t)) return false;
  const letters = t.match(/[a-zA-Z]/g) || [];
  if (letters.length < 2) return false;
  if (/\d/.test(t)) return false;
  const parts = t.split(" ").filter(Boolean);
  if (parts.length < 2) return false;
  if (parts.some((p) => p.replace(/[^a-zA-Z]/g, "").length < 2)) return false;
  return true;
}

export function isValidPhone(phone: string): boolean {
  const trimmed = phone.trim();
  if (/[a-zA-Z]/.test(trimmed)) return false;
  if (!/^[\d\s+\-().]+$/.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, "");
  let d = digits;
  if (digits.length === 11 && digits.startsWith("1")) d = digits.slice(1);
  if (d.length !== 10) return false;
  if (d[0] === "0" || d[0] === "1") return false;
  if (d[3] === "0" || d[3] === "1") return false;
  if (/^(\d)\1{9}$/.test(d)) return false;
  if (d === "1234567890" || d === "0123456789" || d === "9876543210") return false;
  return true;
}

export function formatPhone(text: string): string {
  const digits = text.replace(/\D/g, "");
  const d = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (d.length === 10) return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
  return text.trim();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

export function isValidTime(text: string): boolean {
  const t = text.trim();
  if (t.length < 3 || t.length > 80) return false;
  const hasTimeHint =
    /\d/.test(t) ||
    /\b(tomorrow|today|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun|morning|afternoon|evening|noon|asap|soon|next|week|weekend|anytime)\b/i.test(
      t,
    );
  return hasTimeHint;
}
