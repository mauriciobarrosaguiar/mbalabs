export function parseCertificateQr(raw: string): string | null {
  const input = raw.trim();
  const normalize = (s: string) => {
    const code = s.trim().toUpperCase();
    return /^MBA-[A-F0-9]{32}$/.test(code) ? code : null;
  };
  const direct = normalize(input);
  if (direct) return direct;
  try {
    const url = new URL(input);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.pathname.replace(/\/$/, "") !== "/mba-treinamentos/validar") return null;
    const codes = url.searchParams.getAll("codigo");
    return codes.length === 1 ? normalize(codes[0]) : null;
  } catch { return null; }
}
