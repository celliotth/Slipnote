# TV hub (wall screen)

A full-screen page for a TV, like DAKboard: a clock, the weather, your shared calendars, a photo
slideshow, today's to-dos and the kids' chores. Everything is set in SlipNote (**More, TV hub**), so
the TV itself never needs touching after the first setup.

## What it shows

- **Calendars:** every *shared* calendar marked **On TV** on the Today page, each in its own colour
  (tap the dot next to a calendar to change it). Private calendars never reach the TV.
  Each person connects their own Google account once, then uses **More calendars from this account**
  to add the family, school or work calendars that account can see. Secret iCal links work too.
- **Weather:** now, the next few hours and five days, from Open-Meteo (free, no key). Uses the address
  in Settings.
- **Photos:** a Google Drive folder shared as "Anyone with the link", photos uploaded from a phone,
  or both. Photos are resized on the server to 1920 pixels so an older Raspberry Pi fades them smoothly.
  For very large folders, setting `SLIPNOTE_GOOGLE_API_KEY` (a Google Cloud API key with the Drive API
  turned on) makes listing the folder more reliable; it is optional.
- **To-dos and chores:** today's and overdue tasks from shared lists (not the shopping list), and each
  child's chores for today.

## Burn-in protection

- **Nudge the layout:** everything moves a few pixels every 3 minutes.
- **Drift:** every 30 minutes the whole layout moves to a new spot (up to 0.7% of the screen each way), shrunk 3% so nothing leaves the screen.
- **Swap sides:** the photo and calendar sides trade places every few hours.
- **Photo break:** full-screen photos for a few minutes at the top of each hour.
- **Night mode:** between two times the screen shows a small dim clock that moves each minute, or goes black.
- The layout is dark, with no large bright areas.

## Adding a screen

**More, TV hub, Set up a new screen** walks through it one step at a time, in plain words, for both kinds
of screen. It is written so someone who has never used a Raspberry Pi can follow it.

Every new screen shows a big six-letter code. Type that code under **More, TV hub, Connect a screen** (or at
the last step of the guide) and the screen is connected within a few seconds. Codes last 30 minutes; the
screen shows a fresh one when a code runs out.

1. **A Raspberry Pi.** Put Raspberry Pi OS Lite on a memory card with Raspberry Pi Imager (the guide lists
   each setting), start the Pi, sign in, and type the one line the guide shows, such as
   `curl -fsSL http://your-server:43123/pi | sudo bash -s -- --rotate 90` (leave out `--rotate 90` for a TV
   that hangs wide). It installs a minimal full-screen browser, starts SlipNote on boot, restarts the
   browser at 3:30 every night, and locks the memory card read-only so power cuts can't damage it. The code
   shows on the screen right at the start of the setup; once it's typed, the install carries on by itself.
   Optional: fill in TV on and off times to have the Pi switch the TV over
   HDMI-CEC.

   The setup lines run the script as root (or, on Windows, as administrator) straight from your SlipNote
   server. On plain `http` that's only as safe as your home network. To read it before running it,
   download it first, look it over, then run the copy: `curl -fsSL http://your-server:43123/pi -o
   slipnote-tv.sh`, `less slipnote-tv.sh`, then `sudo bash slipnote-tv.sh --rotate 90`. If SlipNote has an
   `https` address, use that in the line instead.
2. **A smart TV, Fire TV Stick, tablet or laptop.** Open its web browser, go to `http://your-server:43123/tv`
   and the code appears.

SlipNote makes each screen's secret itself and hands it over once the code is typed, so nobody can plant a
link of their own on your TV. The Pi keeps it in `/etc/slipnote-hub-url`, a browser in its local storage,
and the server only keeps a fingerprint of it. **Remove** a screen to disconnect it: a TV browser then shows
a new code by itself, and a Pi needs its setup line run again (see below). **Advanced: make a screen link by hand** still makes a ready-made link, for screens where typing
a code isn't possible.

Changes to the layout, calendars and photos reach the TV within a minute. **Reload TVs** forces a fresh
start, and every TV also reloads itself when SlipNote is updated.

### An Intel NUC or other small PC

An old mini PC works well and is smoother than a Pi. The guide's **An Intel NUC or other small PC**
path walks through it with Linux Mint (Debian works too; Ubuntu doesn't, because its Chromium is a
snap): write the Mint image to a USB stick (Raspberry Pi Imager, "Use custom"), install it with
"Erase disk", set the PC's firmware to **Power On after power failure**, then in a Terminal type
`wget -nv -O- http://SERVER:43123/pi | sudo bash -s -- --rotate 90 --sleep 00:00 --wake 05:30`
(the guide builds the line from two checkboxes).

It is the same script as the Pi. It shows a code, installs cage and Chromium plus Intel/AMD video
drivers, switches the Mint desktop off so the PC starts straight into SlipNote, and keeps logs in
memory. A PC's disk isn't made read-only (an SSD with a journaled file system copes with power cuts far
better than a memory card). On a PC:

- `--sleep` and `--wake` put it to sleep at night and wake it with its built-in alarm clock
  (`rtcwake`). After a power cut in the night it goes back to sleep three minutes after starting.
  `sudo slipnote-tv sleep-test` checks it (dark for a minute, then back).
- `sudo slipnote-tv desktop` brings the Mint desktop back (then `sudo reboot`).
- Press Ctrl+Alt+F2 to get a sign-in prompt for these commands.

Plug the PC into an outlet that stays on, and put only the TV on the timer.

### A Windows laptop, PC or Surface

Pick **A Windows laptop, PC or Surface** in the setup guide. In PowerShell as administrator
(right-click Start, **Windows PowerShell (Admin)** or **Terminal (Admin)**), run:

```powershell
irm http://SERVER:43123/pi/windows | iex
```

It (from `public/pi/slipnote-tv-windows.ps1`, served at `/pi/windows` with the server address
filled in):

- adds a Startup shortcut that opens `SERVER/tv` in Microsoft Edge, full screen, in its own Edge
  profile (`%LOCALAPPDATA%\SlipNoteTV`), so the screen's link survives restarts;
- turns off screen and PC sleep while plugged in, and lets the PC keep running with the lid shut
  (it first notes how they were set on each power plan it changes, in
  `%ProgramData%\SlipNoteTV\before-setup.json`, and undo puts them back);
- lets SlipNote's address use the camera without asking (Edge policy `VideoCaptureAllowedUrls`),
  for wake on motion. Edge only gives the camera to an `https` address, so on a plain `http` address
  the screen works without wake on motion and nothing is added. Undo removes the entries SlipNote
  setup added (including one an older version added); any other entry stays.

The screen then shows a pairing code. Press Alt+F4 to leave the SlipNote screen. To undo it, run
`irm "http://SERVER:43123/pi/windows?undo=1" | iex`. To come back after a restart without a
password, turn off automatic sign-in prompts (`netplwiz`), as the guide explains.

### Keeping the screen fresh (every box)

- The page reloads itself every 15 minutes (only when SlipNote answers, and not during a doorbell alert).
- On a Pi or Linux PC, a watchdog checks every 5 minutes that the page is still talking to SlipNote
  (`/api/hub/alive`); after 15 quiet minutes it restarts the browser.
- On a Pi or Linux PC, the browser also restarts every night at 3:30. (On Windows, Edge opens at sign-in
  and isn't restarted on a schedule.)

### Older Pis

A Raspberry Pi 2 or 3 works but is slow to start; the hub is built to be light on it (no blur or
shadows, small photos). These Pis output 1080p at most, which is what the layout is designed for.
A Pi 4 or 5 is noticeably smoother.

### Changing the Pi later

You shouldn't need to: everything comes from the server. To rerun the setup (for example to change
the TV on and off times), on the Pi run `sudo slipnote-tv writable`, reboot, and type the setup line again.
The Pi keeps its link while SlipNote still knows it, so it stays connected (a removed Pi shows a new code).

`sudo slipnote-tv status` shows whether the screen is running and whether the card is locked.

## School, dinner and guest Wi-Fi

- **School menu.** Paste your school's MealViewer page link (`https://schools.mealviewer.com/school/YourSchool`) under TV hub, School, and pick Lunch and/or Breakfast (Lunch is the default). The menu shows on each day of the calendar. SlipNote asks MealViewer at most every six hours. If your school's menu is a calendar feed instead, connect it on the Today page and set it to "Lunch menu" under Calendar colours.
- **Early release and no school.** A calendar event like "Early Release", "Early Dismissal", "No School" or "Teacher Work Day" marks that day with a badge. Set the school's own calendar to "School calendar" (TV hub, Calendar colours) and looser phrases like "Winter Break" and "Half Day" count too; on other calendars they are ignored, so a work "holiday break" doesn't mark a school day.
- **Dinner.** Each day's dinner from the meal planner shows on that day (turn it off under What it shows).
- **Guest Wi-Fi.** Enter the network name and password under Guest Wi-Fi and turn it on. The TV shows a QR code that phone cameras can scan to join. It moves to a new spot every ten minutes (each look has its own spots, clear of the calendar text) so it can't burn in, and it's hidden during night mode. The password is stored encrypted and is never sent back to the settings page.

## School calendar from a PDF

TV hub > Calendars > **Add a school calendar (PDF)** (also on Today). Upload the year calendar the
school hands out. SlipNote reads it on the server, without AI: the list of dates (`8/17`,
`10/15 - 10/16`, `12/21-1/1`, `Mar 15 - 19`) with the words beside each, and the month grids, where
each day's fill colour or outline is matched to the legend swatches (No School, Early Release Day,
and so on). Days the list already explains don't get a second event. Letters some PDF fonts drop
("eacher", "Oces") are put back. Everything found is shown grouped by the list and by legend
colour, with a tick box for each; the kept events become a calendar of type UPLOAD marked as the
school calendar (so No School and Early Release days get their badge). It is never synced: to
replace it, remove it under Today and upload the new PDF. Scanned PDFs (pictures) have no text and
can't be read. Code: `src/lib/calendar/school-pdf.ts` (reading) and `school-pdf-extract.ts` (pdf.js).

## Live cam and front door

All are under TV hub, **Live cam and front door**. The cam, the security camera, the front door and the guest Wi-Fi QR
sit side by side in one row along the bottom, whichever are turned on, and the row moves between
left, middle and right every 5 minutes so it doesn't burn in. The month grid keeps clear of the row
(it shows fewer weeks instead of hiding under it). Each screen can turn any of them on or off
under **Screens > Customize** (for example all of them on the kitchen TV, just the QR on another).
The wide "panel" looks keep a single window in the panel's slot, where the door wins over the cam.

- **Live cam.** Pick a bird feeder, wildlife, zoo, ocean or pet cam from the list, or choose
  "My own YouTube link…" and paste any YouTube live link (watch, youtu.be, /live or channel link).
  **Test** shows it right there. SlipNote only uses YouTube's own player (muted, no controls); the
  server looks up the cam's current live video (live streams get new IDs when they restart) and
  checks again every few hours. Pick a size (small, medium, large). On a Pi 2 or 3, small is
  smoothest.
- **Security camera.** Any camera on your home network with a snapshot (still picture) address
  shows as a picture that refreshes every 2 seconds, next to the cam and the door. Fill in a name
  (say "Driveway"), the camera's address, and its username and password, then **Save camera** and
  **Test**. For Hikvision cameras (and brands built on them) paste the same `rtsp://` link you use
  in VLC, or just the camera's IP address: SlipNote turns it into
  `http://<camera>/ISAPI/Streaming/channels/<channel>/picture`. Other brands paste their own snapshot
  link (Dahua/Amcrest `/cgi-bin/snapshot.cgi`, Reolink `/cgi-bin/api.cgi?cmd=Snap&channel=0`, …).
  The SlipNote server fetches the picture, signing in with Basic or Digest as the camera asks, so the
  camera's login never reaches a TV; the password is stored encrypted. Screens asking at the same
  moment share one picture (the camera is asked at most every 1.5 seconds). Browsers can't play the
  RTSP video stream itself, which is why it's a fast-refreshing picture rather than video. In the
  one-window panel slot the door wins, then the security camera, then the live cam.
- **Front door (Google Nest doorbell).** Click **Set up the doorbell** for a 9-step guide. It needs a
  free Google Cloud project, Google's one-time $5 Device Access fee, and about 20 minutes. When it's
  done, choose whether the front door (the "peephole", wired doorbells only) is always on next to
  the cam or only pops up when someone's there, and which
  events pop it up big: **ring**, **person** and/or **motion**. An alert shows the door full size
  with a flashing border for 30 seconds; one visit flashes once (a ring after motion still gets
  the ring message).
- **How the door video works.** The TV makes a WebRTC offer; SlipNote's server asks Google for the
  answer (Google's Smart Device Management API), and the video then comes straight from Google to the TV.
  Google limits each view to 5 minutes; SlipNote renews it a minute early. Events come from a
  Pub/Sub subscription in your own Google Cloud project (Google stopped hosting topics on
  Nov 30 2026); the server waits on it in the background and the TVs check every 3 seconds.
- **Disconnect.** The guide's Disconnect button ends the Google sign-in, deletes the subscription and
  turns the door off on every TV. The project details stay, so connecting again is quick.
- The settings preview never opens the door view (each view is a Google session); only paired TVs do.

## Wake when someone is near (webcam)

Under TV hub, **Wake when someone is near**. With a USB webcam plugged into the TV box (or a
tablet's own camera in Fully Kiosk Browser), the calendar shows while people are around. After a
while with nobody seen (15 minutes by default; 1 to 60), the screen becomes a photo frame, and the
first movement brings the calendar back.

- **How it sees.** The page looks at a tiny grey picture (64 by 48) a couple of times a second and
  counts changed spots, after taking out the room getting lighter or darker (so the frame's own
  photos don't wake it). Nothing is recorded, saved or sent anywhere. If the camera isn't working,
  the screen just stays awake.
- **Photo frame styles.** *Photo pile*: family photos are dealt onto the screen one at a time from
  any side, into a growing pile; on waking they slide away left and right like curtains opening.
  *Family photos, full screen* and *Free HD scenery* (Lorem Picsum, free Unsplash photos, new each
  day) either cross-fade or slowly zoom and drift. With no family photos, scenery is used. A small
  clock moves each minute. Night mode still wins at night.
- **TV boxes.** Run the setup line again after turning this on (boxes set up before this was
  added): it lets the TV browser use the camera on the SlipNote page only, never the microphone.
- **Fire and other Android tablets.** Use Fully Kiosk Browser (Start URL = the screen's link, Keep
  Screen On, Enable Visual Motion Detection, Enable JavaScript Interface; motion detection and the
  JavaScript Interface need Fully's PLUS license). The screen sleeps only after Fully has reported
  motion once, so if motion detection is off it stays awake.
- **Motion helper (Linux desktop TV computers, X11).** When the browser's own camera use is
  unreliable (a kiosk browser can leave the camera request hanging with nobody to answer it),
  `public/pi/slipnote-motion.py` watches the webcam outside the browser and wakes the screen with a
  key press. It needs only Python 3 and the desktop's X11 libraries. Save it as
  `~/.local/bin/slipnote-motion.py` and start it at login (`~/.config/autostart`, Exec
  `python3 /home/USER/.local/bin/slipnote-motion.py`). Keys it sends: Right Shift twice every 30 s (its
  camera works), Right Ctrl twice (the camera is busy; the page lets go of it), Left Shift (someone
  moved; the screen shows a small random emoji at the bottom for 3 seconds, so you can see it works). A single Right Shift or Ctrl from a real keyboard is just a touch. If the helper
  can't open the camera for any reason but "busy", it stays quiet, so after 3 minutes the page
  uses its own camera again; until a camera works, the screen just stays awake. If the helper still says "busy" 20 s
  after the page let go (and never reported the camera working), the page takes its camera back and
  ignores "busy" for 30 minutes. It reports a working camera only while real pictures come in. While it's heard, the page leaves the camera alone; if it stops for 3 minutes, the page
  uses the camera again. While it runs, read `~/.cache/slipnote-motion.log` (a status line every
  minute: pictures seen, most movement, wakes). To watch the movement level live, stop it first
  (`pkill -f slipnote-motion.py`; only one program can have the camera), run
  `python3 ~/.local/bin/slipnote-motion.py --check`, then log out and in (or reboot) to start it again. Not for the Wayland (cage) boxes
  the setup line makes.

## Each screen its own way

Under TV hub, Screens, **Customize** on any screen. Anything left on "Same as main settings"
follows the rest of the page; the rest is just for that screen: what shows, weeks and days of
calendar, the look, photos, the cam, the doorbell, and wake on motion. Two ready-made choices:

- **Small tablet: two weeks, time and weather** (a two-week grid, no photos or lists).
- **Calendar and doorbell only** (needs the doorbell connected).

Disconnecting the doorbell turns it off on every screen, including ones set to show it.
