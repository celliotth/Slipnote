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

**More, TV hub, Add a screen.** SlipNote shows two things, once:

1. **A line for a Raspberry Pi.** Put Raspberry Pi OS Lite on a memory card with Raspberry Pi Imager
   (set the Wi-Fi and a user there), start the Pi, sign in, and paste the line. It installs a minimal
   full-screen browser, starts SlipNote on boot, restarts the browser at 3:30 every night, and locks the
   memory card read-only so power cuts can't damage it. Optional: fill in TV on and off times to have the
   Pi switch the TV over HDMI-CEC.
2. **A link** for any other screen: a tablet, a smart TV browser or a laptop.

The link holds the screen's secret, so treat it like a key. **Remove** a screen to cancel its link.

Changes to the layout, calendars and photos reach the TV within a minute. **Reload TVs** forces a fresh
start, and every TV also reloads itself when SlipNote is updated.

### Older Pis

A Raspberry Pi 2 or 3 works but is slow to start; the hub is built to be light on it (no blur or
shadows, small photos). These Pis output 1080p at most, which is what the layout is designed for.
A Pi 4 or 5 is noticeably smoother.

### Changing the Pi later

You shouldn't need to: everything comes from the server. To rerun the setup (for example to change
the TV on and off times), on the Pi run `sudo slipnote-tv writable`, reboot, paste the setup line again.

`sudo slipnote-tv status` shows whether the screen is running and whether the card is locked.

## School, dinner and guest Wi-Fi

- **School menu.** Paste your school's MealViewer page link (`https://schools.mealviewer.com/school/YourSchool`) under TV hub, School, and pick Lunch and/or Breakfast (Lunch is the default). The menu shows on each day of the calendar. SlipNote asks MealViewer at most every six hours. If your school's menu is a calendar feed instead, connect it on the Today page and set it to "Lunch menu" under Calendar colours.
- **Early release and no school.** A calendar event like "Early Release", "Early Dismissal", "No School" or "Teacher Work Day" marks that day with a badge. Set the school's own calendar to "School calendar" (TV hub, Calendar colours) and looser phrases like "Winter Break" and "Half Day" count too; on other calendars they are ignored, so a work "holiday break" doesn't mark a school day.
- **Dinner.** Each day's dinner from the meal planner shows on that day (turn it off under What it shows).
- **Guest Wi-Fi.** Enter the network name and password under Guest Wi-Fi and turn it on. The TV shows a QR code that phone cameras can scan to join. It moves to a new spot every ten minutes (each look has its own spots, clear of the calendar text) so it can't burn in, and it's hidden during night mode. The password is stored encrypted and is never sent back to the settings page.
