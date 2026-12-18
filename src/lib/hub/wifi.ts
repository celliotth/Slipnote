import QRCode from "qrcode";

/** Escape a value for a WIFI: QR payload (backslash, semicolon, comma, colon and quote). */
export function escapeWifiValue(v: string): string {
  return v.replace(/([\\;,:"])/g, "\\$1");
}

/** The standard Wi-Fi join payload that phone cameras understand. */
export function wifiPayload(ssid: string, password: string, security: string, hidden: boolean): string {
  const t = security === "nopass" ? "nopass" : security === "WEP" ? "WEP" : "WPA";
  // A name made only of hex digits ("Cafe", "4142") could be read as hex bytes: quote it, as the format asks.
  const name = /^[0-9A-Fa-f]+$/.test(ssid) ? `"${escapeWifiValue(ssid)}"` : escapeWifiValue(ssid);
  return `WIFI:T:${t};S:${name};${t === "nopass" ? "" : `P:${escapeWifiValue(password)};`}${hidden ? "H:true;" : ""};`;
}

/** The QR code as an SVG string, black on white, with a small quiet zone. */
export async function wifiQrSvg(payload: string): Promise<string> {
  return QRCode.toString(payload, { type: "svg", margin: 2, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } });
}
