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
2. **A smart TV, Fire TV Stick, tablet or laptop.** Open its web browser, go to `http://your-server:43123/tv`
   and the code appears.

SlipNote makes each screen's secret itself and hands it over once the code is typed, so nobody can plant a
link of their own on your TV. The Pi keeps it in `/etc/slipnote-hub-url`, a browser in its local storage,
and the server only keeps a fingerprint of it. **Remove** a screen to disconnect it: a TV browser then shows
a new code by itself, and a Pi needs its setup line run again (see below). **Advanced: make a screen link by hand** still makes a ready-made link, for screens where typing
a code isn't possible.

Changes to the layout, calendars and photos reach the TV within a minute. **Reload TVs** forces a fresh
start, and every TV also reloads itself when SlipNote is updated.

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

## Live cam and front door

Both are under TV hub, **Live cam and front door**. They sit in a bottom corner, on the side away from
the swapped panel, and move with it so they don't burn in.

- **Live cam.** Pick a bird feeder, wildlife, zoo, ocean or pet cam from the list, or choose
  "My own YouTube link…" and paste any YouTube live link (watch, youtu.be, /live or channel link).
  **Test** shows it right there. SlipNote only uses YouTube's own player (muted, no controls); the
  server looks up the cam's current live video (live streams get new IDs when they restart) and
  checks again every few hours. Pick a size (small, medium, large). On a Pi 2 or 3, small is
  smoothest.
- **Front door (Google Nest doorbell).** Click **Set up the doorbell** for a 9-step guide. It needs a
  free Google Cloud project, Google's one-time $5 Device Access fee, and about 20 minutes. When it's
  done, choose whether the door shows all the time (the "peephole", wired doorbells only) and which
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
