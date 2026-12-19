/* Settings → Claude → "With the app closed" (PLAN.md §7g): the jobs server's setup line (build-up sessions and grammar
   lessons are then written there, so they go on with the app closed), and notifications on this device for when
   one is ready (through push-worker). Both setup lines stay on this device; each can be copied to paste on another. */
import { useState } from "react";
import { connectServer, disconnectServer, useServer } from "../lib/jobServer";
import { connectPush, disconnectPush, permission, pushSupport, sendTest, setupLine, turnOff, turnOn, usePushConfig } from "../lib/push";
import { showToast } from "../lib/toast";
import { IconLock } from "./Icons";

function LineForm({ label, placeholder, onSave }: { label: string; placeholder: string; onSave: (line: string) => Promise<void> }) {
  const [line, setLine] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <>
      <form className="token-form" onSubmit={(e) => {
        e.preventDefault();
        if (!line.trim()) return;
        setBusy(true); setErr("");
        onSave(line.trim()).then(() => setLine("")).catch((x) => setErr((x as Error).message)).finally(() => setBusy(false));
      }}>
        <input type="password" autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder={placeholder} aria-label={label} value={line} onChange={(e) => setLine(e.target.value)} />
        <button className="btn primary" type="submit" disabled={!line.trim() || busy}>{busy ? "Checking…" : "Connect"}</button>
      </form>
      {err && <p className="form-error" role="alert">{err}</p>}
    </>
  );
}

const copy = (text: string) => {
  void navigator.clipboard?.writeText(text).then(() => showToast("Setup line copied: paste it on your other device"), () => showToast("Couldn't copy it"));
};

export function ServerSection() {
  const server = useServer();
  const push = usePushConfig();
  const support = pushSupport();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const run = (f: () => Promise<unknown>, ok?: string) => {
    setBusy(true); setNote("");
    f().then(() => { if (ok) setNote(ok); }).catch((e) => setNote((e as Error).message)).finally(() => setBusy(false));
  };

  return (
    <section className="dlg-section" aria-labelledby="server-title">
      <h3 id="server-title">With the app closed</h3>
      <p className="muted small">
        Build-up sessions and grammar lessons take Claude a few minutes. On your own jobs server (the claude-jobs
        Worker) they go on when you close the app or switch to another one, and they're here when you come back.
        Your Claude key goes with each job and is dropped when it ends; the answer is kept sealed with a key only your
        devices have, for three days at most.
      </p>
      {server ? (
        <>
          <div className="sync-state"><IconLock width={18} height={18} /><div><b>Jobs server connected</b><span className="muted small">{new URL(server.url).host} · sessions and lessons are written there</span></div></div>
          <div className="dlg-actions row">
            <button type="button" className="btn" onClick={() => copy(setupLine(server))}>Copy setup line</button>
            <button type="button" className="btn ghost danger" onClick={() => { disconnectServer(); setNote(""); }}>Disconnect</button>
          </div>
        </>
      ) : (
        <>
          <LineForm label="Jobs server setup line" placeholder="https://claude-jobs.…/language-path#…" onSave={connectServer} />
          <p className="muted small">Paste the setup line from the jobs server (or Copy setup line on a device that has it). Without it, keep the app open while Claude writes.</p>
        </>
      )}

      <h4>Tell me when it's ready</h4>
      {!support.ok ? (
        <p className="muted small">{support.why}</p>
      ) : !push ? (
        <>
          <LineForm label="Notifications setup line" placeholder="https://push-worker.…/language-path#…" onSave={connectPush} />
          <p className="muted small">A notification on this device when a session or lesson is ready, through your push-worker (the one Knowledge Hub's reminders use; its key for language-path). Neither server can read it: it's sealed on this device.</p>
        </>
      ) : (
        <>
          <div className="sync-state">
            <IconLock width={18} height={18} />
            <div>
              <b>{push.device && permission() === "granted" ? `Notifications on for this ${push.name ?? "device"}` : "Notifications server connected"}</b>
              <span className="muted small">{push.device && permission() === "granted" ? "You'll get one when a job you start here ends" : "Turn them on for this device to get them"}</span>
            </div>
          </div>
          <div className="dlg-actions row">
            {push.device && permission() === "granted" ? (
              <>
                <button type="button" className="btn" disabled={busy} onClick={() => run(async () => { const r = await sendTest(); if (r.error || (r.status && r.status >= 300)) throw new Error(`The push service answered ${r.status}${r.error ? `: ${r.error}` : ""}.`); }, "Sent: it should show in a moment.")}>Send a test</button>
                <button type="button" className="btn ghost" disabled={busy} onClick={() => run(turnOff)}>Turn off here</button>
              </>
            ) : (
              <button type="button" className="btn primary" disabled={busy} onClick={() => run(turnOn, "Notifications are on for this device.")}>Turn on for this device</button>
            )}
            <button type="button" className="btn ghost" onClick={() => copy(setupLine(push))}>Copy setup line</button>
            <button type="button" className="btn ghost danger" disabled={busy} onClick={() => run(disconnectPush)}>Disconnect</button>
          </div>
        </>
      )}
      {note && <p className="small" role="status">{note}</p>}
    </section>
  );
}
