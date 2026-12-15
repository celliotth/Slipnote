import { describe, expect, it } from "vitest";
import { usableAnswer } from "./door-rtc";

// Shaped like a real Google answer (Dec 2026): candidates without a foundation, repeated codecs.
const answer = [
  "v=0",
  "a=group:BUNDLE 0 1 2",
  "a=ice-lite",
  "m=audio 19305 UDP/TLS/RTP/SAVPF 109",
  "c=IN IP4 74.125.247.233",
  "a=candidate: 1 udp 2113932031 74.125.247.233 19305 typ host generation 0",
  "a=candidate: 1 tcp 2113932030 74.125.247.134 19305 typ host tcptype passive generation 0",
  "a=candidate: 1 ssltcp 2113932029 74.125.247.134 443 typ host generation 0",
  "a=candidate: 1 udp 2113939711 2001:4860:4864:4:4000::19 19305 typ host generation 0",
  "a=mid:0",
  "a=rtcp-mux",
  "m=video 9 UDP/TLS/RTP/SAVPF 126 127 126 127 126 127",
  "a=mid:1",
  "a=rtpmap:126 H264/90000",
  "a=fmtp:127 apt=126",
  "a=rtpmap:126 H264/90000",
  "a=fmtp:127 apt=126",
  "a=rtcp-mux",
  "",
].join("\r\n");

describe("usableAnswer", () => {
  const r = usableAnswer(answer);

  it("gives Google's addresses a foundation", () => {
    expect(r.sdp).toContain("\r\na=candidate:g1 1 udp 2113932031 74.125.247.233 19305 typ host generation 0\r\n");
    expect(r.sdp).toContain("a=candidate:g2 1 tcp 2113932030 74.125.247.134 19305 typ host tcptype passive");
    expect(r.sdp).toContain("a=candidate:g4 1 udp 2113939711 2001:4860:4864:4:4000::19 19305 typ host");
    expect(r.sdp).not.toMatch(/a=candidate: /);
  });

  it("drops ssltcp", () => {
    expect(r.sdp).not.toContain("ssltcp");
    expect(r.dropped).toEqual(["ssltcp 74.125.247.134:443"]);
  });

  it("drops repeated codecs but keeps each section's own lines", () => {
    expect(r.sdp).toContain("m=video 9 UDP/TLS/RTP/SAVPF 126 127\r\n");
    expect(r.sdp.match(/a=rtpmap:126/g)).toHaveLength(1);
    expect(r.sdp.match(/a=rtcp-mux/g)).toHaveLength(2);
    expect(r.sdp.endsWith("\r\n")).toBe(true);
  });

  it("leaves normal candidates alone", () => {
    const sdp = "m=audio 9 UDP/TLS/RTP/SAVPF 111\na=candidate:842163049 1 udp 1677729535 203.0.113.7 51000 typ srflx raddr 0.0.0.0 rport 0\n";
    expect(usableAnswer(sdp).sdp).toBe(sdp);
  });
});
