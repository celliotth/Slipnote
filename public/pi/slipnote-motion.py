#!/usr/bin/env python3
"""SlipNote motion helper: wakes the TV screen when someone walks up.

Runs on the TV computer (Linux, X11), outside the browser. It watches the USB webcam and, when
someone moves, sends the SlipNote screen a key press (Left Shift), which wakes it. Every 30 seconds
it also sends Right Shift twice ("my camera works"), or Right Ctrl twice when the camera is busy
(the page has it), so the page leaves the camera to this helper. Nothing is recorded or sent anywhere: each picture is
shrunk to 64 by 48 grey dots, compared with the last one, and thrown away.

Needs only Python 3 and the X11 libraries every Linux desktop has (no OpenCV, ffmpeg or xdotool).

  python3 slipnote-motion.py            # run (autostart does this at login)
  python3 slipnote-motion.py --check    # print the movement level twice a second, to tune

Settings (environment): SLIPNOTE_CAMERA=/dev/video0, SLIPNOTE_WAKE_SHARE=1.2 (percent of the
picture that must change). A status line goes to ~/.cache/slipnote-motion.log every minute.
"""

import ctypes
import ctypes.util
import errno
import fcntl
import mmap
import os
import select
import struct
import sys
import time

DEVICE = os.environ.get("SLIPNOTE_CAMERA", "/dev/video0")
WAKE_SHARE = float(os.environ.get("SLIPNOTE_WAKE_SHARE", "1.2")) / 100
CHECK = "--check" in sys.argv
LOG = os.path.expanduser("~/.cache/slipnote-motion.log")

W, H = 64, 48
SAMPLE_S = 0.4  # compare a picture every 0.4 s, like the page did
BEAT_S = 30  # "I'm here" every 30 s
PIXEL_CHANGE, PIXEL_CHANGE_DARK = 22, 9  # same bars as the page (src/lib/hub/screen-care.ts)


def log(msg):
    line = time.strftime("%Y-%m-%d %H:%M:%S ") + msg
    if CHECK:
        print(line, flush=True)
    try:
        os.makedirs(os.path.dirname(LOG), exist_ok=True)
        # Keep the log small: start again past 1 MB.
        mode = "w" if os.path.exists(LOG) and os.path.getsize(LOG) > 1_000_000 else "a"
        with open(LOG, mode) as f:
            f.write(line + "\n")
    except OSError:
        pass


# ---------- Key presses for the screen (X11 XTest) ----------

class Keys:
    def __init__(self):
        self.dpy = None
        self.x11 = ctypes.CDLL(ctypes.util.find_library("X11") or "libX11.so.6")
        self.xtst = ctypes.CDLL(ctypes.util.find_library("Xtst") or "libXtst.so.6")
        self.x11.XOpenDisplay.restype = ctypes.c_void_p
        self.x11.XOpenDisplay.argtypes = [ctypes.c_char_p]
        self.x11.XStringToKeysym.restype = ctypes.c_ulong
        self.x11.XStringToKeysym.argtypes = [ctypes.c_char_p]
        self.x11.XKeysymToKeycode.restype = ctypes.c_ubyte
        self.x11.XKeysymToKeycode.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
        self.x11.XFlush.argtypes = [ctypes.c_void_p]
        self.x11.XCloseDisplay.argtypes = [ctypes.c_void_p]
        self.xtst.XTestFakeKeyEvent.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_int, ctypes.c_ulong]

    def _display(self):
        if not self.dpy:
            self.dpy = self.x11.XOpenDisplay(None)
        return self.dpy

    def signal(self, name):
        """A status signal for the page: the key twice, 0.1 s apart (one press is just a person at a keyboard)."""
        self.press(name)
        time.sleep(0.1)
        self.press(name)

    def press(self, name):
        dpy = self._display()
        if not dpy:
            log("can't reach the screen (no X display; is DISPLAY set?)")
            return
        code = self.x11.XKeysymToKeycode(dpy, self.x11.XStringToKeysym(name.encode()))
        if not code:
            log(f"no key code for {name}")
            return
        self.xtst.XTestFakeKeyEvent(dpy, code, 1, 0)
        self.xtst.XTestFakeKeyEvent(dpy, code, 0, 0)
        self.x11.XFlush(dpy)


# ---------- The webcam (V4L2, memory-mapped, YUYV) ----------

def _ioc(direction, nr, size):
    return (direction << 30) | (size << 16) | (ord("V") << 8) | nr


FMT_SIZE = 208 if struct.calcsize("P") == 8 else 204
BUF_SIZE = 88 if struct.calcsize("P") == 8 else 68
VIDIOC_S_FMT = _ioc(3, 5, FMT_SIZE)
VIDIOC_REQBUFS = _ioc(3, 8, 20)
VIDIOC_QUERYBUF = _ioc(3, 9, BUF_SIZE)
VIDIOC_QBUF = _ioc(3, 15, BUF_SIZE)
VIDIOC_DQBUF = _ioc(3, 17, BUF_SIZE)
VIDIOC_STREAMON = _ioc(1, 18, 4)
VIDIOC_STREAMOFF = _ioc(1, 19, 4)
CAPTURE, MMAP = 1, 1
YUYV = struct.unpack("<I", b"YUYV")[0]
PIX_OFF = 8 if struct.calcsize("P") == 8 else 4  # the format union is 8-aligned on 64-bit
# v4l2_buffer: index, type, bytesused at 0/4/8; memory and m.offset after the timestamp and timecode.
MEM_OFF, M_OFF = (60, 64) if struct.calcsize("P") == 8 else (48, 52)
LEN_OFF = 72 if struct.calcsize("P") == 8 else 56


class Camera:
    def __init__(self, path):
        self.fd = os.open(path, os.O_RDWR | os.O_NONBLOCK)
        self.maps = []
        try:
            fmt = bytearray(FMT_SIZE)
            struct.pack_into("<I", fmt, 0, CAPTURE)
            # width, height, pixelformat, field (any)
            struct.pack_into("<IIII", fmt, PIX_OFF, 320, 240, YUYV, 0)
            fcntl.ioctl(self.fd, VIDIOC_S_FMT, fmt)
            self.w, self.h, pixfmt, _field, self.stride = struct.unpack_from("<IIIII", fmt, PIX_OFF)
            if pixfmt != YUYV:
                raise OSError(errno.EINVAL, "camera has no YUYV pictures")
            req = bytearray(20)
            struct.pack_into("<III", req, 0, 4, CAPTURE, MMAP)
            fcntl.ioctl(self.fd, VIDIOC_REQBUFS, req)
            count = struct.unpack_from("<I", req, 0)[0]
            for i in range(count):
                buf = self._buf(i)
                fcntl.ioctl(self.fd, VIDIOC_QUERYBUF, buf)
                length = struct.unpack_from("<I", buf, LEN_OFF)[0]
                offset = struct.unpack_from("<I", buf, M_OFF)[0]
                self.maps.append(mmap.mmap(self.fd, length, mmap.MAP_SHARED, mmap.PROT_READ | mmap.PROT_WRITE, offset=offset))
                fcntl.ioctl(self.fd, VIDIOC_QBUF, buf)
            fcntl.ioctl(self.fd, VIDIOC_STREAMON, struct.pack("<I", CAPTURE))
        except Exception:
            self.close()
            raise

    def _buf(self, index):
        buf = bytearray(BUF_SIZE)
        struct.pack_into("<II", buf, 0, index, CAPTURE)
        struct.pack_into("<I", buf, MEM_OFF, MMAP)
        return buf

    def frame(self, timeout=5.0):
        """The newest picture's brightness (Y) bytes, or None if the camera sent nothing in time."""
        r, _, _ = select.select([self.fd], [], [], timeout)
        if not r:
            return None
        buf = self._buf(0)
        fcntl.ioctl(self.fd, VIDIOC_DQBUF, buf)
        index, _t, used = struct.unpack_from("<III", buf, 0)
        data = bytes(self.maps[index][: used or len(self.maps[index])])
        fcntl.ioctl(self.fd, VIDIOC_QBUF, buf)
        return data

    def close(self):
        try:
            fcntl.ioctl(self.fd, VIDIOC_STREAMOFF, struct.pack("<I", CAPTURE))
        except OSError:
            pass
        for m in self.maps:
            try:
                m.close()
            except Exception:
                pass
        self.maps = []
        try:
            os.close(self.fd)
        except OSError:
            pass


def shrink(data, w, h, stride):
    """YUYV picture -> 64x48 grey values (averaged blocks of the Y bytes, covering the whole picture)."""
    xs = [gx * w // W for gx in range(W + 1)]
    ys = [gy * h // H for gy in range(H + 1)]
    out = [0.0] * (W * H)
    for gy in range(H):
        y0, y1 = ys[gy], ys[gy + 1]
        for gx in range(W):
            x0, x1 = xs[gx], xs[gx + 1]
            total = 0
            for yy in range(y0, y1):
                row = yy * stride
                total += sum(data[row + x0 * 2 : row + x1 * 2 : 2])
            out[gy * W + gx] = total / max(1, (x1 - x0) * (y1 - y0))
    return out


# ---------- Watching ----------

def watch(keys):
    cam = Camera(DEVICE)
    log(f"camera open: {DEVICE} {cam.w}x{cam.h}")
    prev, prev_mean, streak, noise = None, 0.0, 0, 0.0
    last_sample = last_status = time.monotonic()
    last_beat = None  # "my camera works" is only said once real, changing pictures come in
    best, wakes, frames, same = 0.0, 0, 0, 0
    last_wake = 0.0
    try:
        while True:
            data = cam.frame()
            if data is None:
                raise OSError(errno.EIO, "no pictures from the camera for 5 seconds")
            now = time.monotonic()
            if now - last_status >= 60:
                log(f"ok: {frames} pictures, most movement {best:.1f}% (wakes at {WAKE_SHARE * 100:.1f}%), woke {wakes}x, noise {noise:.1f}")
                best, wakes, frames, last_status = 0.0, 0, 0, now
            if now - last_sample < SAMPLE_S:
                continue
            last_sample = now
            frames += 1
            grey = shrink(data, cam.w, cam.h, cam.stride)
            mean = sum(grey) / len(grey)
            bar = max(max(PIXEL_CHANGE_DARK, min(PIXEL_CHANGE, round(mean * 0.3))), round(noise * 4))
            if prev is None:
                prev, prev_mean = grey, mean
                continue
            changed = 0
            raw = 0.0  # plain change, for spotting a stuck camera
            flicker = 0.0  # change after taking out the room getting lighter or darker
            for a, b in zip(grey, prev):
                raw += abs(a - b)
                d = abs(a - mean - (b - prev_mean))
                flicker += d
                if d > bar:
                    changed += 1
            # The very same picture again and again: the camera is stuck. Open it again.
            # (A pitch-dark room can give a few identical black pictures, so dark gets longer: 3 minutes.)
            same = same + 1 if raw == 0 else 0
            if same > (75 if mean > 4 else 450):
                raise OSError(errno.EIO, "the picture is stuck")
            prev, prev_mean = grey, mean
            if same == 0 and (last_beat is None or now - last_beat >= BEAT_S):
                keys.signal("Shift_R")
                last_beat = now
            share = changed / len(grey)
            best = max(best, share * 100)
            streak = streak + 1 if share > WAKE_SHARE else 0
            if flicker > 0 and streak == 0:
                pix = flicker / len(grey)
                noise = noise * 0.95 + pix * 0.05 if noise else pix
            if CHECK:
                print(f"movement {share * 100:5.1f}%  {'MOVING' if share > WAKE_SHARE else 'still'}  light {mean:.0f}", flush=True)
            # At most one wake every 5 s (five quick Shift presses can turn on Sticky Keys).
            if streak >= 2 and now - last_wake >= 5:
                last_wake = now
                keys.press("Shift_L")
                wakes += 1
                streak = 0
    finally:
        cam.close()


def main():
    keys = Keys()
    log("SlipNote motion helper starting")
    last_complaint = 0.0
    while True:
        try:
            watch(keys)
        except OSError as e:
            # Busy: the browser still has the camera, so Right Ctrl (twice) asks the page to let go.
            # Any other problem: say nothing to the page, which goes back to its own camera after 3 minutes.
            if e.errno == errno.EBUSY:
                keys.signal("Control_R")
            if time.monotonic() - last_complaint > 300:
                log(f"camera not available ({e}); trying again")
                last_complaint = time.monotonic()
            time.sleep(3)
        except KeyboardInterrupt:
            return


if __name__ == "__main__":
    main()
