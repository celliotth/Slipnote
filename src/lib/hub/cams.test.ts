import { describe, expect, it } from "vitest";
import {
  CAM_PRESETS,
  chosenCam,
  embedForChannel,
  embedForVideo,
  liveVideoFromChannelPage,
  parseYouTubeLink,
  resolveCam,
  videoIdsInHtml,
} from "./cams";

const reply = (status: number, body = "") => Promise.resolve({ status, text: () => Promise.resolve(body) });

describe("live cams", () => {
  it("has a sensible list", () => {
    expect(CAM_PRESETS.length).toBeGreaterThanOrEqual(12);
    expect(new Set(CAM_PRESETS.map((c) => c.id)).size).toBe(CAM_PRESETS.length);
    for (const c of CAM_PRESETS) expect(c.video || c.page || c.handle || c.channel).toBeTruthy();
  });

  it("reads the YouTube links people paste", () => {
    expect(parseYouTubeLink("https://www.youtube.com/watch?v=x10vL6_47Dw&t=3")).toEqual({ video: "x10vL6_47Dw" });
    expect(parseYouTubeLink("youtu.be/x10vL6_47Dw")).toEqual({ video: "x10vL6_47Dw" });
    expect(parseYouTubeLink("https://youtube.com/live/x10vL6_47Dw?si=abc")).toEqual({ video: "x10vL6_47Dw" });
    expect(parseYouTubeLink("https://www.youtube.com/embed/live_stream?channel=UCnM5iMGiKsZg-iOlIO2ZkdQ")).toEqual({ channel: "UCnM5iMGiKsZg-iOlIO2ZkdQ" });
    expect(parseYouTubeLink("https://www.youtube.com/embed/x10vL6_47Dw")).toEqual({ video: "x10vL6_47Dw" });
    expect(parseYouTubeLink("https://m.youtube.com/@stlzootube/live")).toEqual({ handle: "stlzootube" });
    expect(parseYouTubeLink("https://www.youtube.com/channel/UCnM5iMGiKsZg-iOlIO2ZkdQ")).toEqual({ channel: "UCnM5iMGiKsZg-iOlIO2ZkdQ" });
    expect(parseYouTubeLink("https://evil.example/watch?v=x10vL6_47Dw")).toBeNull();
    expect(parseYouTubeLink("https://www.youtube.com/watch?v=bad")).toBeNull();
    expect(parseYouTubeLink("javascript:alert(1)")).toBeNull();
    expect(parseYouTubeLink("")).toBeNull();
  });

  it("finds stream IDs on pages", () => {
    expect(
      videoIdsInHtml('<iframe src="https://www.youtube.com/embed/x10vL6_47Dw?autoplay=1"></iframe> <iframe src="https://www.youtube.com/embed/videoseries?list=PL1"></iframe> <a href="https://youtu.be/WtoxxHADnGk">x</a> https://www.youtube.com/embed/x10vL6_47Dw'),
    ).toEqual(["x10vL6_47Dw", "WtoxxHADnGk"]);
    expect(liveVideoFromChannelPage('<link rel="canonical" href="https://www.youtube.com/watch?v=i2LzMI3n_5w">')).toBe("i2LzMI3n_5w");
    expect(liveVideoFromChannelPage('<link rel="canonical" href="https://www.youtube.com/channel/UCx">')).toBeNull();
  });

  it("uses the known video while it is live, and the channel once it has ended", async () => {
    const watch = (live: boolean) => (url: string) => reply(200, url.includes("/watch") ? `{"isLiveNow":${live}}` : "");
    const src = { video: "x10vL6_47Dw", channel: "UCnM5iMGiKsZg-iOlIO2ZkdQ" };
    expect(await resolveCam(src, watch(true))).toEqual({ ok: true, embedUrl: embedForVideo("x10vL6_47Dw"), via: "video" });
    expect(await resolveCam(src, watch(false))).toEqual({ ok: true, embedUrl: embedForChannel("UCnM5iMGiKsZg-iOlIO2ZkdQ"), via: "channel" });
    // With nothing else to try, an ended video is still better than nothing (it may restart).
    expect(await resolveCam({ video: "x10vL6_47Dw" }, watch(false))).toEqual({ ok: true, embedUrl: embedForVideo("x10vL6_47Dw"), via: "video" });
  });

  it("prefers the channel's current live video", async () => {
    const r = await resolveCam({ video: "x10vL6_47Dw", handle: "stlzootube" }, (url) =>
      reply(200, url.includes("/@stlzootube/live") ? '<link rel="canonical" href="https://www.youtube.com/watch?v=i2LzMI3n_5w">' : '{"isLiveNow":true}'),
    );
    expect(r).toEqual({ ok: true, embedUrl: embedForVideo("i2LzMI3n_5w"), via: "handle" });
  });

  it("falls back to the official page, then the channel", async () => {
    const page = await resolveCam({ video: "x10vL6_47Dw", page: "https://cams.example/" }, (url) =>
      url.includes("oembed") ? reply(url.includes("x10vL6_47Dw") ? 404 : 200) : reply(200, '<iframe src="https://www.youtube.com/embed/NEWstream01">'),
    );
    expect(page).toEqual({ ok: true, embedUrl: embedForVideo("NEWstream01"), via: "page" });
    const channel = await resolveCam({ video: "x10vL6_47Dw", channel: "UCnM5iMGiKsZg-iOlIO2ZkdQ" }, () => reply(404));
    expect(channel).toEqual({ ok: true, embedUrl: embedForChannel("UCnM5iMGiKsZg-iOlIO2ZkdQ"), via: "channel" });
  });

  it("says when a cam can't be shown", async () => {
    expect(await resolveCam({ video: "x10vL6_47Dw" }, () => reply(401))).toMatchObject({ ok: false, error: expect.stringContaining("doesn't allow") });
    expect(await resolveCam({ handle: "nobody" }, () => reply(200, "<html></html>"))).toMatchObject({ ok: false });
  });

  it("turns the settings into a cam", () => {
    expect(chosenCam("", "")).toBeNull();
    expect(chosenCam("custom", "not a link")).toBeNull();
    expect(chosenCam("custom", "https://youtu.be/x10vL6_47Dw")?.src).toEqual({ video: "x10vL6_47Dw" });
    expect(chosenCam("stl-zoo", "")?.name).toContain("St. Louis");
    expect(chosenCam("nope", "")).toBeNull();
  });
});
