(function (root) {
  "use strict";
  const NAME = /^[-_a-zA-Z0-9]{1,64}$/;
  const CID = /^[-_.:a-zA-Z0-9]{1,100}$/;
  const STATES = new Set(["call", "missed", "cancel", "answered", "declined"]);
  function parse(data, now = Date.now()) {
    if (!data || !STATES.has(data.type) || !NAME.test(data.from || "") || !CID.test(data.cid || "")) return null;
    const at = Number(data.ts);
    if (!Number.isSafeInteger(at) || at > now + 30_000 || at < now - (data.type === "call" ? 45_000 : 3_600_000)) return null;
    return { type: data.type, from: data.from, cid: data.cid, at, video: data.video === "1", tag: "arev-call:" + data.from + ":" + data.cid };
  }
  function advance(last, next) {
    if (!next || last && (next.at < last.at || next.type === last.type || last.type !== "call")) return null;
    return next;
  }
  function notice(event, lang = "ru") {
    const ru = lang === "ru";
    if (event.type === "call") return {
      title: ru ? (event.video ? "Входящий видеозвонок" : "Входящий звонок") : (event.video ? "Incoming video call" : "Incoming call"),
      body: "@" + event.from,
      requireInteraction: true
    };
    if (event.type === "missed") return {
      title: ru ? (event.video ? "Пропущенный видеозвонок" : "Пропущенный звонок") : (event.video ? "Missed video call" : "Missed call"),
      body: "@" + event.from,
      requireInteraction: false
    };
    return null;
  }
  const api = Object.freeze({ parse, advance, notice });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ArevCallEvents = api;
})(globalThis);
