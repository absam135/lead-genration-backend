// Built-in email verifier. No API key and no paid service needed.
//
// Checks (in order):
//   1. Email syntax                          -> Invalid
//   2. Known disposable domain               -> Risky
//   3. Domain has a mail server (MX record)  -> Invalid when it has none
//   4. SMTP check: ask the mail server (port 25) if it accepts this mailbox
//        accepted                -> Valid
//        accepted, but the server accepts EVERY address (accept-all) -> Risky
//        rejected (mailbox does not exist)  -> Invalid
//        temporary refusal (greylisting)    -> Risky
//        blocked / unreachable / unclear    -> Unknown   (never "Valid" when we are not sure)
//
// Contract (same as before): verify({ email }) -> { status, provider, reference }
// status is one of "Valid" | "Invalid" | "Risky" | "Unknown".
//
// Note: many home/office networks block outgoing port 25. Then the SMTP step cannot run
// and results stay "Unknown" (domain has a mail server, mailbox not confirmed).
const dns = require("dns").promises;
const net = require("net");
const os = require("os");
const crypto = require("crypto");

const NAME = "Built-in verifier (DNS + SMTP)";

const SYNTAX =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

const DISPOSABLE = new Set([
  "mailinator.com", "guerrillamail.com", "guerrillamail.net", "10minutemail.com", "10minutemail.net",
  "temp-mail.org", "tempmail.com", "throwawaymail.com", "yopmail.com", "trashmail.com",
  "sharklasers.com", "getnada.com", "maildrop.cc", "dispostable.com", "fakeinbox.com",
]);

const SMTP_TIMEOUT_MS = 8000; // idle timeout per connection
const SMTP_TOTAL_MS = 15000; // whole conversation
const POLICY_BLOCK = /spam|block|blacklist|blocklist|denied|policy|reputation|rbl|banned|abuse|5\.7\.|relay/i;

const isPrivateIp = (ip) => {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) || a >= 224
    );
  }
  const v = ip.toLowerCase();
  return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("::ffff:");
};

/* ---------- SMTP conversation ---------- */
// rcpts: addresses to try with RCPT TO. The 2nd one is only asked if the 1st was accepted.
// Returns { connected, error?, rcpt: [{ code, text }] }
const smtpProbe = ({ address, port, helo, rcpts }) =>
  new Promise((resolve) => {
    const socket = net.createConnection({ host: address, port });
    socket.setTimeout(SMTP_TIMEOUT_MS);

    let buffer = "";
    let stage = "greeting";
    let rcptIndex = 0;
    let gotGreeting = false;
    let done = false;
    const rcptResults = [];

    const finish = (value) => {
      if (done) return;
      done = true;
      clearTimeout(total);
      socket.destroy();
      resolve(value);
    };
    const total = setTimeout(
      () => finish({ connected: gotGreeting, error: { stage, text: "timeout" }, rcpt: rcptResults }),
      SMTP_TOTAL_MS
    );
    const send = (line) => socket.write(`${line}\r\n`);

    const takeResponse = () => {
      const lines = buffer.split(/\r?\n/);
      for (let i = 0; i < lines.length - 1; i += 1) {
        if (/^\d{3}( |$)/.test(lines[i])) {
          const text = lines.slice(0, i + 1).join(" ");
          buffer = lines.slice(i + 1).join("\n");
          return { code: Number(lines[i].slice(0, 3)), text };
        }
      }
      return null;
    };

    const handle = ({ code, text }) => {
      if (stage === "greeting") {
        gotGreeting = true;
        if (code !== 220) return finish({ connected: true, error: { stage, code, text }, rcpt: [] });
        stage = "ehlo";
        return send(`EHLO ${helo}`);
      }
      if (stage === "ehlo") {
        if (code >= 400) {
          stage = "helo";
          return send(`HELO ${helo}`);
        }
        stage = "mail";
        return send("MAIL FROM:<>");
      }
      if (stage === "helo") {
        if (code >= 400) return finish({ connected: true, error: { stage, code, text }, rcpt: [] });
        stage = "mail";
        return send("MAIL FROM:<>");
      }
      if (stage === "mail") {
        if (code >= 400) return finish({ connected: true, error: { stage, code, text }, rcpt: [] });
        stage = "rcpt";
        return send(`RCPT TO:<${rcpts[rcptIndex]}>`);
      }
      if (stage === "rcpt") {
        rcptResults.push({ code, text });
        rcptIndex += 1;
        const accepted = code >= 200 && code < 300;
        if (accepted && rcptIndex < rcpts.length) return send(`RCPT TO:<${rcpts[rcptIndex]}>`);
        stage = "quit";
        send("QUIT");
        return finish({ connected: true, rcpt: rcptResults });
      }
      return undefined;
    };

    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      let response = takeResponse();
      while (response && !done) {
        handle(response);
        response = takeResponse();
      }
    });
    socket.on("timeout", () => finish({ connected: gotGreeting, error: { stage, text: "timeout" }, rcpt: rcptResults }));
    socket.on("error", (err) => finish({ connected: gotGreeting, error: { stage, text: err.code || err.message }, rcpt: rcptResults }));
    socket.on("close", () => finish({ connected: gotGreeting, error: { stage, text: "closed" }, rcpt: rcptResults }));
  });

/* ---------- MX lookup ---------- */
const lookupMx = async (domain, resolveMx) => {
  try {
    const records = await resolveMx(domain);
    const hosts = records.filter((r) => r.exchange && r.exchange !== ".").sort((a, b) => a.priority - b.priority);
    if (hosts.length === 0) return { hosts: [], reason: "null-mx" }; // domain says: no email here
    return { hosts: hosts.map((r) => r.exchange) };
  } catch (err) {
    if (err.code === "ENODATA" || err.code === "ENOTFOUND") {
      // No MX: mail can still go to the domain's own A/AAAA record
      try {
        const a = await dns.resolve4(domain);
        if (a.length) return { hosts: [domain] };
      } catch (_) { /* try AAAA */ }
      try {
        const aaaa = await dns.resolve6(domain);
        if (aaaa.length) return { hosts: [domain] };
      } catch (_) { /* nothing */ }
      return { hosts: [], reason: "no-mx" };
    }
    return { hosts: null, reason: err.code || err.message }; // lookup problem, not a verdict
  }
};

/* ---------- main ---------- */
// cache: shared object for one batch (domain MX results + port-25 health). Optional.
// options: only used by tests (port, resolveMx, allowPrivate)
const verify = async ({ email, cache = {}, options = {} }) => {
  const port = options.port || 25;
  const resolveMx = options.resolveMx || dns.resolveMx.bind(dns);
  const helo = process.env.VERIFY_HELO_DOMAIN || os.hostname() || "localhost";
  const result = (status, reference) => ({ status, provider: NAME, reference });

  const address = String(email || "").trim().toLowerCase();
  if (!address || address.length > 254 || !SYNTAX.test(address) || address.split("@")[0].length > 64) {
    return result("Invalid", "Not a valid email format");
  }
  const domain = address.split("@")[1];

  if (DISPOSABLE.has(domain)) return result("Risky", "Disposable email domain");

  cache.mx = cache.mx || new Map();
  if (!cache.mx.has(domain)) cache.mx.set(domain, lookupMx(domain, resolveMx));
  const mx = await cache.mx.get(domain);

  if (mx.hosts === null) return result("Unknown", `DNS lookup failed (${mx.reason})`);
  if (mx.hosts.length === 0) {
    return result("Invalid", mx.reason === "null-mx" ? "Domain does not accept email" : "Domain has no mail server");
  }

  // If port 25 clearly does not work from this network, don't waste time on every email
  cache.smtpFail = cache.smtpFail || 0;
  cache.smtpOk = cache.smtpOk || 0;
  if (cache.smtpFail >= 3 && cache.smtpOk === 0) {
    return result("Unknown", "Mail server exists; SMTP port 25 is blocked on this network");
  }

  const randomAddress = `zz${crypto.randomBytes(6).toString("hex")}@${domain}`;
  let lastError = "";

  for (const host of mx.hosts.slice(0, 2)) {
    let ip;
    try {
      ({ address: ip } = await dns.lookup(host));
    } catch {
      lastError = "mail server host not found";
      continue;
    }
    if (!options.allowPrivate && isPrivateIp(ip)) {
      lastError = "mail server points to a private address";
      continue;
    }
    // Kya ye network port 25 par bahar jaa sakta hai? Sirf connect karke dekhte hain.
const checkPort25 = (host, port) =>
  new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    socket.setTimeout(6000);
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("timeout", () => {
      socket.destroy();
      resolve(false);
    });
    socket.once("error", () => resolve(false));
  });

    const probe = await smtpProbe({ address: ip, port, helo, rcpts: [address, randomAddress] });
    if (!probe.connected) {
      lastError = `could not connect (${probe.error?.text || "unknown"})`;
      continue;
    }

    if (probe.error || probe.rcpt.length === 0) {
      lastError = `server did not complete the check (${probe.error?.code || probe.error?.text || "no reply"})`;
      continue;
    }

    const first = probe.rcpt[0];
    const second = probe.rcpt[1];

    if (first.code >= 200 && first.code < 300) {
      if (second && second.code >= 200 && second.code < 300) {
        return result("Risky", `Accept-all server (${host}), mailbox cannot be confirmed`);
      }
      return result("Valid", `Mailbox accepted (${host})`);
    }
    if (first.code >= 400 && first.code < 500) {
      return result("Risky", `Temporary refusal ${first.code} (${host}), may be greylisting`);
    }
     // Ek baar poore batch ke liye: kya port 25 khula hai? (Gmail ke server se test)
  if (cache.port25 === undefined) {
    cache.port25 = checkPort25(options.port25Host || "gmail-smtp-in.l.google.com", port);
  }
  if (!(await cache.port25)) {
    return result("Unknown", "Mail server exists; SMTP port 25 is blocked on this network");
  }

    return result("Invalid", `Mailbox rejected ${first.code} (${host})`);
  }

  return result("Unknown", `Mail server exists, mailbox not confirmed: ${lastError || "no answer"}`);
};

module.exports = { name: NAME, verify, smtpProbe, isPrivateIp };