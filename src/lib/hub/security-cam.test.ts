import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  LOGIN_FAIL_MS,
  digestAuthorization,
  digestChallengeFrom,
  displaySnapshotUrl,
  fetchSnapshot,
  isBlockedCamAddress,
  parseDigestChallenge,
  parseSnapshotInput,
  sharedSnapshot,
} from "./security-cam";

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(400, 7), Buffer.from([0xff, 0xd9])]);
const md5 = (s: string) => createHash("md5").update(s).digest("hex");
const local = { allowLoopback: true };

describe("security camera address", () => {
  it("turns the VLC rtsp link into the snapshot address and keeps the login apart", () => {
    expect(parseSnapshotInput("rtsp://admin:p%40ss@192.168.1.64:554/Streaming/Channels/101")).toEqual({
      url: "http://192.168.1.64/ISAPI/Streaming/channels/101/picture",
      user: "admin",
      password: "p@ss",
    });
    expect(parseSnapshotInput("rtsp://192.168.1.64:554/Streaming/channels/201")?.url).toBe(
      "http://192.168.1.64/ISAPI/Streaming/channels/201/picture",
    );
    expect(parseSnapshotInput("rtsp://192.168.1.64/live")?.url).toBe("http://192.168.1.64/ISAPI/Streaming/channels/101/picture");
  });

  it("takes a bare address or any snapshot link", () => {
    expect(parseSnapshotInput("192.168.1.64")?.url).toBe("http://192.168.1.64/ISAPI/Streaming/channels/101/picture");
    expect(parseSnapshotInput("http://cam.local:8080/cgi-bin/snapshot.cgi?channel=1")).toEqual({
      url: "http://cam.local:8080/cgi-bin/snapshot.cgi?channel=1",
      user: "",
      password: "",
    });
    expect(parseSnapshotInput("https://u:p@10.0.0.5/snap.jpg#x")).toEqual({ url: "https://10.0.0.5/snap.jpg", user: "u", password: "p" });
  });

  it("refuses what isn't a camera address", () => {
    expect(parseSnapshotInput("")).toBeNull();
    expect(parseSnapshotInput("javascript:alert(1)")).toBeNull();
    expect(parseSnapshotInput("file:///etc/passwd")).toBeNull();
    expect(parseSnapshotInput("ftp://cam/snap.jpg")).toBeNull();
    expect(parseSnapshotInput("http://a b")).toBeNull();
  });

  it("keeps a stray % in a password as typed", () => {
    expect(parseSnapshotInput("rtsp://admin:Pa%55word%!@192.168.1.64:554/Streaming/Channels/101")?.password).toMatch(/^Pa(U|%55)word%!$/);
  });

  it("knows which addresses can't be a camera", () => {
    for (const ip of ["127.0.0.1", "127.9.9.9", "0.0.0.0", "169.254.169.254", "::1", "[::1]", "fe80::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:a9fe:a9fe", "[::ffff:7f00:1]"]) {
      expect(isBlockedCamAddress(ip)).toBe(true);
    }
    for (const ip of ["192.168.1.64", "10.0.0.5", "172.16.3.4", "fd00::5", "8.8.8.8", "::ffff:c0a8:140"]) expect(isBlockedCamAddress(ip)).toBe(false);
  });

  it("won't go to this machine or a metadata address, even by name", async () => {
    let calls = 0;
    const never = () => {
      calls += 1;
      return Promise.reject(new Error("must not fetch"));
    };
    for (const url of ["http://127.0.0.1/snap.jpg", "http://169.254.169.254/latest/meta-data/", "http://localhost:5432/", "http://[::ffff:7f00:1]/snap.jpg"]) {
      const r = await fetchSnapshot({ url, user: "", password: "" }, { fetcher: never });
      expect(r.ok).toBe(false);
    }
    const r = await fetchSnapshot({ url: "http://sneaky.lan/snap.jpg", user: "", password: "" }, { fetcher: never, lookupHost: async () => ["127.0.0.1"] });
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/can't be a camera/) });
    expect(calls).toBe(0);
  });

  it("never shows a login in the address", () => {
    expect(displaySnapshotUrl("http://u:p@cam/snap.jpg")).toBe("http://cam/snap.jpg");
  });
});

describe("digest sign-in", () => {
  it("matches the RFC 2617 example", () => {
    const c = parseDigestChallenge(
      'Digest realm="testrealm@host.com", qop="auth,auth-int", nonce="dcd98b7102dd2f0e8b11d0f600bfb0c093", opaque="5ccc069c403ebaf9f0171e9517f40e41"',
    )!;
    const header = digestAuthorization(c, {
      user: "Mufasa",
      password: "Circle Of Life",
      method: "GET",
      uri: "/dir/index.html",
      cnonce: "0a4f113b",
      nc: 1,
    })!;
    expect(header).toContain('response="6629fae49393a05397450978507c4ef1"');
    expect(header).toContain("qop=auth, nc=00000001");
    expect(header).toContain('opaque="5ccc069c403ebaf9f0171e9517f40e41"');
  });

  it("picks the Digest challenge when the camera offers Basic too", () => {
    const c = digestChallengeFrom('Digest realm="IP Camera(X)", nonce="n1", qop="auth", Basic realm="Login"')!;
    expect(c.realm).toBe("IP Camera(X)");
    expect(digestChallengeFrom('Basic realm="Login", Digest realm="Cam", nonce="n2", qop="auth"')).toMatchObject({ realm: "Cam", nonce: "n2" });
    expect(digestChallengeFrom('Basic realm="Login"')).toBeNull();
  });

  it("doesn't split a challenge at a comma inside a quoted realm", () => {
    expect(digestChallengeFrom('Digest realm="Front, Basic realm=x", nonce="n3", qop="auth", Basic realm="Login"')).toMatchObject({
      realm: "Front, Basic realm=x",
      nonce: "n3",
    });
  });

  it("sends the cnonce for a -sess algorithm even without qop", () => {
    const c = parseDigestChallenge('Digest realm="r", nonce="n", algorithm=MD5-sess')!;
    expect(digestAuthorization(c, { user: "a", password: "b", method: "GET", uri: "/", cnonce: "cn" })).toContain('cnonce="cn"');
    const plain = parseDigestChallenge('Digest realm="r", nonce="n"')!;
    expect(digestAuthorization(plain, { user: "a", password: "b", method: "GET", uri: "/" })).not.toContain("cnonce");
  });

  it("ignores a Basic challenge and unknown algorithms", () => {
    expect(parseDigestChallenge('Basic realm="x"')).toBeNull();
    const c = parseDigestChallenge('Digest realm="r", nonce="n", algorithm=SHA-512-256')!;
    expect(digestAuthorization(c, { user: "a", password: "b", method: "GET", uri: "/" })).toBeNull();
  });
});

describe("fetching the picture", () => {
  let server: Server;
  let base = "";
  let hits = 0;

  beforeAll(async () => {
    server = createServer((req, res) => {
      hits += 1;
      const auth = req.headers.authorization ?? "";
      if (req.url === "/basic.jpg") {
        if (auth !== `Basic ${Buffer.from("admin:secret").toString("base64")}`) {
          res.writeHead(401, { "WWW-Authenticate": 'Basic realm="cam"' }).end();
          return;
        }
        res.writeHead(200, { "Content-Type": "image/jpeg" }).end(JPEG);
        return;
      }
      if (req.url === "/svg") {
        res.writeHead(200, { "Content-Type": "image/svg+xml" }).end(`<svg xmlns="http://www.w3.org/2000/svg">${"x".repeat(200)}</svg>`);
        return;
      }
      if (req.url === "/slow") return; // never answers
      if (req.url === "/huge") {
        res.writeHead(200, { "Content-Type": "image/jpeg" });
        const chunk = Buffer.alloc(1024 * 1024, 1);
        let sent = 0;
        const pump = () => {
          while (sent < 20) {
            sent += 1;
            if (!res.write(chunk)) break; // queued anyway; wait for room before the next one
          }
          if (sent < 20) res.once("drain", pump);
          else res.end();
        };
        pump();
        return;
      }
      if (req.url === "/to-metadata") {
        res.writeHead(302, { Location: "http://169.254.169.254/latest/meta-data/" }).end();
        return;
      }
      if (req.url === "/not-a-picture") {
        res.writeHead(200, { "Content-Type": "image/jpeg" }).end(`<html>${"x".repeat(300)}</html>`);
        return;
      }
      if (req.url === "/snapshot") {
        // Some cameras send the picture request on to another address that then asks for the login.
        res.writeHead(302, { Location: "/moved/picture" }).end();
        return;
      }
      if (req.url === "/https-to-http") {
        res.writeHead(302, { Location: `http://${req.headers.host}/basic.jpg` }).end();
        return;
      }
      // Hikvision-style Digest (MD5, qop=auth).
      const c = parseDigestChallenge(auth);
      if (c?.response && c.username === "admin") {
        const ha1 = md5("admin:IP Camera(AB123):secret");
        const ha2 = md5(`GET:${req.url}`);
        if (c.uri === req.url && c.response === md5(`${ha1}:abc123:${c.nc}:${c.cnonce}:auth:${ha2}`)) {
          res.writeHead(200, { "Content-Type": "image/jpeg; charset=binary" }).end(JPEG);
          return;
        }
      }
      const digestChallenge = 'Digest qop="auth", realm="IP Camera(AB123)", nonce="abc123", stale="FALSE"';
      res.writeHead(401, { "WWW-Authenticate": req.url === "/both" ? [digestChallenge, 'Basic realm="Login"'] : digestChallenge }).end();
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });

  it("signs in with Digest like a Hikvision camera", async () => {
    const r = await fetchSnapshot({ url: `${base}/ISAPI/Streaming/channels/101/picture`, user: "admin", password: "secret" }, local);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.type).toBe("image/jpeg");
      expect(r.body.equals(JPEG)).toBe(true);
    }
  });

  it("signs in with Digest when the camera offers Basic too", async () => {
    const r = await fetchSnapshot({ url: `${base}/both`, user: "admin", password: "secret" }, local);
    expect(r.ok).toBe(true);
  });

  it("stops reading a picture that's far too big", async () => {
    const r = await fetchSnapshot({ url: `${base}/huge`, user: "", password: "" }, local);
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/too much/) });
  });

  it("checks where a redirect goes", async () => {
    // "cam.lan" is a camera on the home network; the test sends its requests to the fake camera.
    const seen: string[] = [];
    const r = await fetchSnapshot(
      { url: "http://cam.lan/to-metadata", user: "", password: "" },
      {
        lookupHost: async (h) => (h === "cam.lan" ? ["192.168.1.5"] : ["169.254.169.254"]),
        fetcher: (u, i) => {
          seen.push(u);
          return fetch(u.replace("http://cam.lan", base), i);
        },
      },
    );
    expect(seen).toEqual(["http://cam.lan/to-metadata"]); // the redirect was answered, then refused
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/can't be a camera/) });
  });

  it("signs the address that asked for the login after a redirect", async () => {
    const r = await fetchSnapshot({ url: `${base}/snapshot`, user: "admin", password: "secret" }, local);
    expect(r.ok).toBe(true);
  });

  it("never sends the login to plain http after starting on https", async () => {
    const auths: (string | undefined)[] = [];
    const r = await fetchSnapshot(
      { url: "https://cam.lan/https-to-http", user: "admin", password: "secret" },
      {
        lookupHost: async () => ["192.168.1.5"],
        fetcher: (u, i) => {
          auths.push((i.headers as Record<string, string>).Authorization);
          return fetch(u.replace(/^https?:\/\/cam\.lan/, base), { ...i, headers: { ...(i.headers as Record<string, string>), host: "cam.lan" } });
        },
      },
    );
    expect(r.ok).toBe(false);
    expect(auths.every((a) => a === undefined)).toBe(true);
  });

  it("won't pass on an error page that claims to be a picture", async () => {
    const r = await fetchSnapshot({ url: `${base}/not-a-picture`, user: "", password: "" }, local);
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/didn't give a picture/) });
  });

  it("signs in with Basic", async () => {
    const r = await fetchSnapshot({ url: `${base}/basic.jpg`, user: "admin", password: "secret" }, local);
    expect(r.ok).toBe(true);
  });

  it("says plainly when the login is wrong or missing", async () => {
    const wrong = await fetchSnapshot({ url: `${base}/ISAPI/Streaming/channels/101/picture`, user: "admin", password: "nope" }, local);
    expect(wrong).toEqual({ ok: false, login: true, error: "The camera turned down the username or password." });
    const none = await fetchSnapshot({ url: `${base}/basic.jpg`, user: "", password: "" }, local);
    expect(none).toEqual({ ok: false, login: true, error: "The camera needs a username and password." });
  });

  it("never passes on anything but a plain picture", async () => {
    const r = await fetchSnapshot({ url: `${base}/svg`, user: "", password: "" }, local);
    expect(r.ok).toBe(false);
  });

  it("gives up on a camera that doesn't answer", async () => {
    const r = await fetchSnapshot({ url: `${base}/slow`, user: "", password: "" }, local);
    expect(r).toMatchObject({ ok: false });
    if (!r.ok) expect(r.error).toMatch(/didn't answer in time/);
  }, 10_000);

  it("shares one picture between screens asking together", async () => {
    hits = 0;
    const src = { url: `${base}/basic.jpg`, user: "admin", password: "secret" };
    const now = Date.now();
    const [a, b] = await Promise.all([sharedSnapshot("h1", src, now, local), sharedSnapshot("h1", src, now + 500, local)]);
    expect(a.ok && b.ok).toBe(true);
    expect(hits).toBe(2); // one 401 challenge + one picture, not four
    await sharedSnapshot("h1", src, now + 2_000, local);
    expect(hits).toBe(4);
  });

  it("doesn't keep trying a wrong password (cameras lock the account)", async () => {
    hits = 0;
    const src = { url: `${base}/ISAPI/Streaming/channels/101/picture`, user: "admin", password: "nope" };
    const now = Date.now();
    const first = await sharedSnapshot("h2", src, now, local);
    expect(first).toMatchObject({ ok: false, login: true });
    await new Promise((r) => setTimeout(r, 10));
    await sharedSnapshot("h2", src, now + 60_000, local);
    expect(hits).toBe(2);
    // A new password is tried at once; after the wait, the old one is tried again.
    expect((await sharedSnapshot("h2", { ...src, password: "secret" }, now + 61_000, local)).ok).toBe(true);
    await sharedSnapshot("h2", src, now + 62_000, local);
    await new Promise((r) => setTimeout(r, 10));
    const before = hits;
    await sharedSnapshot("h2", src, now + 62_000 + LOGIN_FAIL_MS + 1, local);
    expect(hits).toBe(before + 2);
  });
});
