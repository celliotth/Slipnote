/**
 * Live cams for the TV hub: a short list of public bird, wildlife, zoo and ocean cams, plus any
 * YouTube link the family pastes. They play in YouTube's own player, which is how YouTube allows
 * other sites to show them. Live streams get new IDs when they restart, so each cam lists more than
 * one way to find it, and the server works out the current stream (and caches it for a few hours).
 */

export interface CamSource {
  /** A YouTube video ID that was live when the list was made. */
  video?: string;
  /** The cam's official page; its YouTube embed is used when the video above has gone. */
  page?: string;
  /** A YouTube channel handle (without @): its current live stream. */
  handle?: string;
  /** A YouTube channel ID (UC…): YouTube's own "this channel's live stream" player. */
  channel?: string;
}

export interface CamPreset extends CamSource {
  id: string;
  name: string;
  group: "Birds" | "Wildlife" | "Zoo" | "Ocean" | "Pets";
}

const CORNELL = "UCZXZQxS3d6NpR-eH_gdDwYA";

export const CAM_PRESETS: CamPreset[] = [
  { id: "cornell-feeders", name: "Cornell Lab FeederWatch (New York)", group: "Birds", video: "x10vL6_47Dw", page: "https://www.allaboutbirds.org/cams/cornell-lab-feederwatch/", channel: CORNELL },
  { id: "ontario-feeders", name: "Ontario FeederWatch (Canada)", group: "Birds", page: "https://www.allaboutbirds.org/cams/ontario-feederwatch/", channel: CORNELL },
  { id: "panama-feeders", name: "Panama Fruit Feeders (tropical birds)", group: "Birds", video: "WtoxxHADnGk", page: "https://www.allaboutbirds.org/cams/panama-fruit-feeders/", channel: CORNELL },
  { id: "explore-hummingbirds", name: "Hummingbird Fountain (explore.org)", group: "Birds", video: "6ZvLVqHnjBI", handle: "ExploreBirds" },
  { id: "explore-birds", name: "Bird cams (explore.org, whichever is live)", group: "Birds", handle: "ExploreBirds" },
  { id: "explore-africa", name: "African wildlife (explore.org)", group: "Wildlife", channel: "UCiGOIXjFqy5_mUNxQNOMfHw" },
  { id: "explore-bears", name: "Alaska brown bears (explore.org, summer and fall)", group: "Wildlife", handle: "explorebears" },
  { id: "explore-nature", name: "Nature cams (explore.org, whichever is live)", group: "Wildlife", handle: "ExploreLiveNatureCams" },
  { id: "stl-zoo", name: "St. Louis Zoo (rotating animal cams)", group: "Zoo", video: "i2LzMI3n_5w", handle: "stlzootube" },
  { id: "detroit-zoo", name: "Detroit Zoo (penguins and sea otters)", group: "Zoo", handle: "DETROITZOO" },
  { id: "monterey-aquarium", name: "Monterey Bay Aquarium", group: "Ocean", channel: "UCnM5iMGiKsZg-iOlIO2ZkdQ" },
  { id: "explore-oceans", name: "Ocean cams (explore.org)", group: "Ocean", handle: "ExploreOceans" },
  { id: "explore-puppies", name: "Service dog puppies (explore.org)", group: "Pets", video: "jaA0pPUNM5U" },
  { id: "explore-senior-dogs", name: "Senior dog sanctuary (explore.org)", group: "Pets", video: "BOdB3yKf-s0" },
];

export function camPreset(id: string): CamPreset | undefined {
  return CAM_PRESETS.find((c) => c.id === id);
}

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;
const HANDLE = /^[A-Za-z0-9._-]{3,30}$/;

/** What a pasted YouTube link points at, or null if it isn't one SlipNote can show. */
export function parseYouTubeLink(input: string): CamSource | null {
  const raw = input.trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^(www\.|m\.|music\.)/, "");
  const parts = url.pathname.split("/").filter(Boolean);
  if (host === "youtu.be") return parts[0] && VIDEO_ID.test(parts[0]) ? { video: parts[0] } : null;
  if (host !== "youtube.com" && host !== "youtube-nocookie.com") return null;
  const v = url.searchParams.get("v");
  if (parts[0] === "watch" && v && VIDEO_ID.test(v)) return { video: v };
  // "live_stream" is 11 characters, so it would pass for a video id: read the channel form first.
  if (parts[0] === "embed" && parts[1] === "live_stream") {
    const c = url.searchParams.get("channel");
    return c && CHANNEL_ID.test(c) ? { channel: c } : null;
  }
  if (["live", "embed", "shorts", "v"].includes(parts[0]) && parts[1] && VIDEO_ID.test(parts[1])) return { video: parts[1] };
  if (parts[0] === "channel" && parts[1] && CHANNEL_ID.test(parts[1])) return { channel: parts[1] };
  if (parts[0]?.startsWith("@")) {
    const h = parts[0].slice(1);
    return HANDLE.test(h) ? { handle: h } : null;
  }
  return null;
}

const PLAYER = "autoplay=1&mute=1&controls=0&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3&disablekb=1";

export function embedForVideo(id: string): string {
  return `https://www.youtube-nocookie.com/embed/${id}?${PLAYER}`;
}

export function embedForChannel(id: string): string {
  return `https://www.youtube.com/embed/live_stream?channel=${id}&${PLAYER}`;
}

/** YouTube video IDs found in a page's embeds and links, in order, without repeats. */
export function videoIdsInHtml(html: string): string[] {
  const out: string[] = [];
  const re = /(?:youtube(?:-nocookie)?\.com\/(?:embed\/|watch\?v=|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/g;
  for (const m of html.matchAll(re)) if (m[1] !== "live_stream" && m[1] !== "videoseries" && !out.includes(m[1])) out.push(m[1]);
  return out;
}

/** The live video a channel's /live page points at (its canonical link), or null when it isn't live. */
export function liveVideoFromChannelPage(html: string): string | null {
  const m =
    html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})"/) ??
    html.match(/"canonicalBaseUrl":"\/watch\?v=([A-Za-z0-9_-]{11})"/);
  return m ? m[1] : null;
}

type Fetcher = (url: string) => Promise<{ status: number; text: () => Promise<string> }>;

const defaultFetch: Fetcher = (url) =>
  fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (SlipNote TV hub)", "Accept-Language": "en" },
    signal: AbortSignal.timeout(10_000),
    redirect: "follow",
  });

/** "ok": can be shown on other sites. "blocked": the owner turned that off. "gone": no such video. */
async function checkVideo(id: string, get: Fetcher): Promise<"ok" | "blocked" | "gone" | "unknown"> {
  try {
    const res = await get(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`);
    if (res.status === 200) return "ok";
    if (res.status === 401 || res.status === 403) return "blocked";
    if (res.status === 404 || res.status === 400) return "gone";
    return "unknown";
  } catch {
    return "unknown";
  }
}

export type CamResolution = { ok: true; embedUrl: string; via: string } | { ok: false; error: string };

/**
 * Find something playable for a cam: its known video if YouTube still has it, else the stream on its
 * official page, else its channel's current live stream.
 */
/** Whether a video is live right now, from its watch page; null when YouTube couldn't be read. */
export async function isLiveNow(id: string, get: Fetcher = defaultFetch): Promise<boolean | null> {
  try {
    const res = await get(`https://www.youtube.com/watch?v=${encodeURIComponent(id)}`);
    if (res.status !== 200) return null;
    const html = await res.text();
    if (/"isLiveNow"\s*:\s*true/.test(html)) return true;
    if (/"isLiveNow"\s*:\s*false/.test(html) || /"isLiveContent"\s*:\s*false/.test(html)) return false;
    return null;
  } catch {
    return null;
  }
}

/**
 * Find what to show for a cam. Live streams get new video IDs when they restart, so the order is:
 * the channel's current live video, then the official cam page, then the saved video if it is still
 * live, then the channel's own live player. A saved video that has ended is only the last resort.
 */
export async function resolveCam(src: CamSource, get: Fetcher = defaultFetch): Promise<CamResolution> {
  let blocked = false;
  let fallback: string | null = null;
  if (src.handle) {
    try {
      const res = await get(`https://www.youtube.com/@${encodeURIComponent(src.handle)}/live`);
      const id = res.status === 200 ? liveVideoFromChannelPage(await res.text()) : null;
      if (id) {
        const r = await checkVideo(id, get);
        if (r === "blocked") blocked = true;
        if (r === "ok" || r === "unknown") {
          // Off-air, /live can point at an upcoming or past stream: keep looking, but remember it.
          if ((await isLiveNow(id, get)) !== false) return { ok: true, embedUrl: embedForVideo(id), via: "handle" };
          fallback ??= id;
        }
      }
    } catch {
      // Try the next way.
    }
  }
  if (src.page) {
    try {
      const res = await get(src.page);
      if (res.status === 200) {
        for (const id of videoIdsInHtml(await res.text()).slice(0, 5)) {
          const r = await checkVideo(id, get);
          if (r === "blocked") blocked = true;
          if (r !== "ok") continue;
          if ((await isLiveNow(id, get)) !== false) return { ok: true, embedUrl: embedForVideo(id), via: "page" };
          fallback ??= id;
        }
      }
    } catch {
      // Try the next way.
    }
  }
  if (src.video) {
    const r = await checkVideo(src.video, get);
    if (r === "blocked") blocked = true;
    if (r === "ok" || r === "unknown") {
      const live = await isLiveNow(src.video, get);
      // A cam with nothing else to try is shown even if YouTube couldn't say (it may still be live).
      if (live === true || (live === null && !src.channel)) return { ok: true, embedUrl: embedForVideo(src.video), via: "video" };
      fallback ??= src.video;
    }
  }
  if (src.channel) return { ok: true, embedUrl: embedForChannel(src.channel), via: "channel" };
  if (fallback) return { ok: true, embedUrl: embedForVideo(fallback), via: "video" };
  if (blocked) return { ok: false, error: "This cam's owner doesn't allow it to be shown outside YouTube." };
  return { ok: false, error: "This cam isn't live right now, or YouTube couldn't be reached." };
}

const cache = new Map<string, { at: number; result: CamResolution }>();
const OK_MS = 3 * 60 * 60_000;
const FAIL_MS = 15 * 60_000;

/** resolveCam, remembered for a few hours (a failure for a few minutes). */
export async function resolveCamCached(key: string, src: CamSource, opts: { force?: boolean } = {}): Promise<CamResolution> {
  const hit = cache.get(key);
  if (!opts.force && hit && Date.now() - hit.at < (hit.result.ok ? OK_MS : FAIL_MS)) return hit.result;
  const result = await resolveCam(src);
  cache.set(key, { at: Date.now(), result });
  if (cache.size > 200) cache.delete(cache.keys().next().value!);
  return result;
}

const inFlight = new Map<string, Promise<CamResolution>>();

/**
 * For screens: the cached answer if there is one, else start looking and wait only briefly, so a
 * slow YouTube never holds up the calendar. The next poll picks up the answer.
 */
export async function resolveCamQuick(key: string, src: CamSource, waitMs = 3_000): Promise<CamResolution | null> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < (hit.result.ok ? OK_MS : FAIL_MS)) return hit.result;
  let job = inFlight.get(key);
  if (!job) {
    job = resolveCamCached(key, src, { force: true }).finally(() => inFlight.delete(key));
    inFlight.set(key, job);
  }
  return Promise.race([job, new Promise<CamResolution | null>((r) => setTimeout(() => r(hit?.result ?? null), waitMs))]);
}

/** The cam a household picked, as a source and a name, or null for none. */
export function chosenCam(cameraId: string, cameraUrl: string): { key: string; name: string; src: CamSource } | null {
  if (!cameraId) return null;
  if (cameraId === "custom") {
    const src = parseYouTubeLink(cameraUrl);
    return src ? { key: `custom:${JSON.stringify(src)}`, name: "Live cam", src } : null;
  }
  const p = camPreset(cameraId);
  return p ? { key: p.id, name: p.name, src: p } : null;
}
