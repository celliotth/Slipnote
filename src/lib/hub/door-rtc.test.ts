import { describe, expect, it } from "vitest";
import { usableAnswer } from "./door-rtc";

const answer = [
  "v=0",
  "a=group:BUNDLE 0 1 2",
  "a=ice-lite",
  "m=audio 19305 UDP/TLS/RTP/SAVPF 111",
  "a=mid:0",
  "a=candidate:1 1 udp 2113939711 74.125.247.225 19305 typ host generation 0",
  "a=candidate:2 1 tcp 2113939710 74.125.247.134 19305 typ host tcptype passive generation 0",
  "a=candidate:3 1 ssltcp 2113939709 74.125.247.134 443 typ host generation 0",
  "a=candidate:4 1 udp 2113939711 2001:4860:4864:4:4000::19 19305 typ host generation 0",
  "m=video 9 UDP/TLS/RTP/SAVPF 96",
  "a=mid:1",
  "",
].join("\r\n");

describe("usableAnswer", () => {
  it("keeps UDP and TCP but drops ssltcp outside Firefox", () => {
    const r = usableAnswer(answer, false);
    expect(r.sdp.match(/a=candidate/g)).toHaveLength(3);
    expect(r.sdp).not.toContain("ssltcp");
    expect(r.dropped).toEqual(["ssltcp 74.125.247.134:443"]);
    expect(r.sdp).toContain("a=mid:0\r\na=candidate:1 ");
  });

  it("keeps only UDP in Firefox", () => {
    const r = usableAnswer(answer, true);
    expect(r.sdp.match(/a=candidate:\d+ 1 (\w+)/g)).toEqual(["a=candidate:1 1 udp", "a=candidate:4 1 udp"]);
    expect(r.dropped).toHaveLength(2);
    expect(r.sdp).toContain("m=video 9");
  });
});
