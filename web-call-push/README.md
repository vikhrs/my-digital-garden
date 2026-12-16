# ArevChat browser call notifications

Browser components for the main ArevChat site. They are **not activated** in
the current production page. No Android bridge or service is changed.

* Call `connectWebCallPush` from the web opt-in button. The callback must bind
  the FCM registration token to a server-verified ArevChat account, not to an
  unverified username or browser-supplied recipient ID.
* Register the dedicated service worker with its own scope: do not replace the
  existing site worker. Keep the Firebase provisioning detail in browser code
  limited to the public configuration and public VAPID key.
* Server: add web-specific, expiring token registrations; remove them on
  logout/revocation. Use the existing Firebase project and send data-only FCM
  events to the verified recipient's web tokens. Do not mix them into Android's
  token table without filtering platforms. Incoming offers must exist before
  a visible push; missed calls are only cancellations/timeouts before answer.
* Page: connect onMessage and the worker click to the real, authenticated
  call/chat flow, re-checking the call and recipient after opening. A closed
  tab cannot itself accept a call; the user must open the site.
* Release: test real browser registration and a call between two test accounts,
  with the receiving tab open, backgrounded and closed. Verify incoming,
  missed, declined and answered states and that Android still works unchanged.

Run local contract checks: `node web-call-push/events.test.cjs`.
