# Google verification: Calendar access

Text and checklist for Google's app verification (Google Cloud → project practice-app-503d7 → Google Auth Platform →
Branding / Data access / Verification center). Until it's verified, teachers who sync with Google Calendar see "Google
hasn't verified this app", school accounts are often blocked, and there's a cap of 100 users.

## Before you submit

- [ ] **Search Console**: practime.app verified with the same Google account that owns the Cloud project (see
      `docs/todo-owner.md`, "Google Search Console").
- [ ] **Branding**: app name "Practime", support e-mail hello@practime.app, logo `app/img/icon-512.png` (resize to
      120 × 120), home page `https://practime.app/`, privacy policy `https://practime.app/privacy/`, authorized domain
      `practime.app`. Add a terms link once there are terms.
- [ ] **Data access**: only the scope `https://www.googleapis.com/auth/calendar.events` (plus the default
      `openid`, `email`, `profile` from Firebase sign-in). Remove anything else listed there.
- [ ] **Authorized JavaScript origins** on the web client include `https://practime.app`.
- [ ] **Demo video** (YouTube, unlisted is fine), 1–3 minutes, in English. See "Video" below.

## Scope justification (paste into "How will the scopes be used?")

Practime is a practice app for music students and their teachers. Teachers keep their lesson agenda in Practime
(which student, date, time, length). Syncing with Google Calendar is optional: when a teacher turns it on and chooses a
Google account, Practime uses the calendar.events scope to create an event in that account's primary calendar for each
lesson the teacher plans in Practime, and to update or delete that event when the teacher changes or cancels the lesson
in Practime. It also lists the teacher's events from about 8 weeks back to 10 weeks ahead, so the weekly lesson
overview shows the lessons that are already in their calendar and so a lesson the teacher moved or deleted in Google
Calendar is moved or deleted in Practime too.

A narrower scope doesn't cover this: calendar.events.readonly can't create or update lesson events, and
calendar.events.owned (if offered) would not show lessons the teacher had already entered in Google Calendar before
using Practime. We don't request access to calendar settings, other calendars' sharing, or any other Google data.

All calls go from the teacher's browser straight to the Google Calendar API with a short-lived access token (no
refresh token, no server-side access). Practime stores only the event ID of the events it created (to keep each lesson
linked to its event) and the e-mail address of the chosen account. Other calendar events are not stored, shared,
sold, used for advertising or used to train AI models.

## Video (what to show, in this order)

1. The browser address bar on `https://practime.app` and the consent screen's app name.
2. Signed in as a teacher: Students screen → the week agenda.
3. Tap "Sync with Google Calendar" → Google's account chooser → the consent screen with the Calendar permission
   (Google wants to see the client ID in the URL of that window: click the address bar so it's readable).
4. Back in the app: "Synced with Google Calendar · <account>".
5. "+ Lesson" → plan a lesson → open Google Calendar in another tab and show the event there.
6. Change the lesson's time in the app → show it moved in Google Calendar; delete it → show it gone.
7. Move a lesson in Google Calendar → reload Practime → show it moved there too.
8. "Stop" in the app, and `https://practime.app/privacy/` scrolled to the Google Calendar section.

## After submitting

Google usually answers by e-mail within a few days to a few weeks, sometimes with questions. Reply in that same
thread. Calendar is a "sensitive" scope, not a "restricted" one, so no paid security assessment is needed.

Meanwhile a school's Google Workspace admin can allow the app for their teachers: Admin console → Security → Access
and data control → API controls → Manage third-party app access → Configure new app → search the client ID
`692430198464-krj5tfrbv07al6slm6vbcbd6fjtvbjqm.apps.googleusercontent.com` → Trusted.
