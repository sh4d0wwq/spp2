export function clientIp(req) {
  const realIp = req.headers["x-real-ip"];
  if (typeof realIp === "string" && realIp.trim()) {
    return realIp.split(",")[0].trim().slice(0, 64);
  }
  const ip = req.ip || req.socket?.remoteAddress || "unknown";
  return String(ip).slice(0, 64);
}

export function userAgent(req) {
  return String(req.headers["user-agent"] || "").slice(0, 255);
}
