import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { createPortal } from "react-dom";
import type { HistoryMap } from "./historyMigration";
import type { CompletedWorkout } from "./sessionModel";
import type { PeerSyncManager } from "./peerSyncManager";
import { FullBackup } from "./FullBackup";
import { CloudRecordsBackupPanel } from "./CloudRecordsBackupPanel";
import { createBackupFile, createBackupText, downloadBackup, JSON_AS_TEXT_KEY, prefersTextSharing, shareableBackup, type ExportFormat } from "./transfer";

type Notice = { kind: "success" | "error" | "info"; message: string } | null;
type DataPanel = "backup" | "workouts" | "restore";

export function DataMenu({ history, workouts, onImport, manager }: {
  history: HistoryMap;
  workouts: CompletedWorkout[];
  onImport: (text: string) => string;
  manager?: PeerSyncManager;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [panel, setPanel] = useState<DataPanel>(manager ? "backup" : "workouts");
  const [pasting, setPasting] = useState(false);
  const [format, setFormat] = useState<ExportFormat>("json");
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const [pasted, setPasted] = useState("");
  const [copyFallback, setCopyFallback] = useState("");
  const hasHistory = workouts.length > 0 || Object.values(history).some((sessions) => sessions.length > 0);
  const [canShareFiles] = useState(() => {
    try { return typeof navigator.share === "function" && typeof navigator.canShare === "function" && navigator.canShare({ files: [new File(["x"], "x.txt", { type: "text/plain" })] }); }
    catch { return false; }
  });

  const close = () => { setOpen(false); trigger.current?.focus(); };
  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); } };
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", escape);
    return () => { document.body.style.overflow = previousOverflow; document.removeEventListener("keydown", escape); };
  }, [open]);

  useEffect(() => {
    if (open && panel !== "backup") heading.current?.focus();
  }, [open, panel]);

  const selectPanel = (value: DataPanel) => {
    setPanel(value);
    setPasting(false);
    setNotice(null);
    setCopyFallback("");
  };
  const download = () => {
    try {
      const file = createBackupFile(history, workouts, format);
      downloadBackup(file);
      setNotice({ kind: "info", message: `Download started: ${file.name}` });
    } catch { setNotice({ kind: "error", message: "The download could not start. Try copying the backup instead." }); }
  };
  const share = async () => {
    setBusy(true);
    setCopyFallback("");
    let shareFile: File | null = null;
    try {
      const file = createBackupFile(history, workouts, format);
      const preferText = prefersTextSharing(navigator.userAgent, navigator.maxTouchPoints, localStorage.getItem(JSON_AS_TEXT_KEY) === "1");
      shareFile = shareableBackup(file, (data) => navigator.canShare(data), preferText);
      if (!shareFile) { setNotice({ kind: "info", message: "This browser cannot share this file. Use Download or Copy to clipboard instead." }); return; }
      await navigator.share({ files: [shareFile], title: "Rolling Strength workout history" });
      setNotice({ kind: "info", message: `Pick Drive, WhatsApp, email or another app in the share sheet.${shareFile.name.endsWith(".json.txt") ? " The .json.txt file restores the same way as .json." : ""}` });
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      // A refused file type cannot be retried in the same tap: remember to send JSON as text.
      if (name === "NotAllowedError" && shareFile?.type === "application/json") {
        try { localStorage.setItem(JSON_AS_TEXT_KEY, "1"); } catch { /* The next tap still offers Download. */ }
        setNotice({ kind: "info", message: "This device refused the JSON file type. Tap Share again to send it as a .json.txt file, which restores the same way." });
      } else setNotice({ kind: name === "AbortError" ? "info" : "error", message: name === "AbortError" ? "Sharing canceled." : `Sharing could not finish${name ? ` (${name})` : ""}. Use Download instead.` });
    } finally { setBusy(false); }
  };
  const copy = async () => {
    setBusy(true);
    setNotice(null);
    setCopyFallback("");
    let text = "";
    try {
      text = createBackupText(history, workouts, format);
      await navigator.clipboard.writeText(text);
      setNotice({ kind: "success", message: "Backup copied. Paste it into a message, note, or conversation." });
    } catch {
      setCopyFallback(text);
      setNotice(text ? { kind: "info", message: "Clipboard access is unavailable. Select and copy the backup below." }
        : { kind: "error", message: "The backup could not be prepared. Try downloading it instead." });
    } finally { setBusy(false); }
  };
  const restore = (text: string) => {
    try { setNotice({ kind: "success", message: onImport(text) }); setPasted(""); }
    catch (error) { setNotice({ kind: "error", message: error instanceof Error ? error.message : "This backup could not be imported." }); }
  };
  const readFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const element = event.currentTarget;
    const file = element.files?.[0];
    if (!file) return;
    setBusy(true);
    setNotice(null);
    try { restore(await file.text()); }
    catch { setNotice({ kind: "error", message: "The file could not be read. Download it to this device and try again." }); }
    finally { element.value = ""; setBusy(false); }
  };

  return <>
    <button ref={trigger} className="utility-button" type="button" aria-label="Back up, export, or restore data" aria-haspopup="dialog" onClick={(event) => { event.currentTarget.closest("details")?.removeAttribute("open"); setOpen(true); }}>Data</button>
    {open && createPortal(<div className="modal-backdrop"><button className="modal-scrim" type="button" tabIndex={-1} aria-label="Close data and backups" onClick={close} /><div className="autumn-dialog data-dialog" role="dialog" aria-modal="true" aria-labelledby="data-dialog-title"><button className="modal-close" type="button" onClick={close}>Close <span aria-hidden="true">×</span></button>
    <div className="data-dialog-heading"><span className="eyebrow">Your records</span><h2 id="data-dialog-title">Data &amp; backup</h2><p>Keep a copy of everything, export workouts, or restore from a file.</p></div>
    <div className="export-panel" aria-label="Data and backups">
      <div className="data-menu-tabs" role="group" aria-label="Data actions">
        {manager && <button id="data-tab-backup" type="button" aria-pressed={panel === "backup"} aria-controls="data-complete-backup" onClick={() => selectPanel("backup")}>Backup</button>}
        <button id="data-tab-workouts" type="button" aria-pressed={panel === "workouts"} aria-controls="data-panel-workouts" onClick={() => selectPanel("workouts")}>Workout export</button>
        <button id="data-tab-restore" type="button" aria-pressed={panel === "restore"} aria-controls="data-panel-restore" onClick={() => selectPanel("restore")}>Restore</button>
      </div>
        {manager && <div id="data-complete-backup" role="region" aria-label={panel === "restore" ? "Restore complete backup" : "Complete backup"} hidden={panel === "workouts"}><FullBackup manager={manager} embedded mode={panel === "restore" ? "restore" : "backup"} /><CloudRecordsBackupPanel mode={panel === "restore" ? "restore" : "backup"} /></div>}

      {panel === "workouts" && <section id="data-panel-workouts" aria-labelledby="data-tab-workouts" className="data-workout-panel">
        <h2 ref={heading} tabIndex={-1}>Workout export</h2>
        <p>Share workout history or download a spreadsheet. Workout exports do not include body records or photos.</p>
        <label className="transfer-format">File format<select value={format} disabled={busy} onChange={(event) => { setFormat(event.target.value as ExportFormat); setNotice(null); setCopyFallback(""); }}>
          <option value="json">JSON · workout history</option><option value="csv">CSV · spreadsheet</option>
        </select></label>
        {!hasHistory && <p>Save a workout to export your history.</p>}
        <button type="button" disabled={!hasHistory || busy} onClick={download}>Download <small>Save to device</small></button>
        {canShareFiles && <button type="button" disabled={!hasHistory || busy} onClick={() => void share()}>Share… <small>Drive, WhatsApp, email & more</small></button>}
        <button type="button" disabled={!hasHistory || busy} onClick={() => void copy()}>Copy to clipboard <small>Backup text</small></button>
        {copyFallback && <label className="transfer-paste">Backup to copy<textarea readOnly value={copyFallback} onFocus={(event) => event.currentTarget.select()} /></label>}
        {busy && <p role="status">Preparing export…</p>}
        {notice && panel === "workouts" && <p className={`import-result ${notice.kind}`} role={notice.kind === "error" ? "alert" : "status"}>{notice.message}</p>}
      </section>}

      {panel === "restore" && <section id="data-panel-restore" aria-labelledby="data-tab-restore" className="data-workout-panel">
        <h2 ref={heading} tabIndex={-1}>Workout history only</h2>
        <p>Import a workout export (JSON or CSV). Matching records are updated; other history is kept.</p>
        {pasting ? <>
          <label className="transfer-paste">Backup contents<textarea value={pasted} onChange={(event) => setPasted(event.target.value)} placeholder="Paste JSON or CSV here" spellCheck={false} /></label>
          <button type="button" disabled={!pasted.trim() || busy} onClick={() => restore(pasted)}>Import backup</button>
          <button className="transfer-back" type="button" disabled={busy} onClick={() => { setPasting(false); setNotice(null); }}>‹ Back</button>
        </> : <>
          <button type="button" disabled={busy} onClick={() => input.current?.click()}>Choose file <small>JSON or CSV</small></button>
          <button type="button" disabled={busy} onClick={() => { setPasting(true); setNotice(null); }}>Paste contents <small>From a chat or note</small></button>
          <p className="transfer-hint">Saved in Drive, OneDrive or a chat? Pick it from the file picker, or save it to this device first.</p>
        </>}
        <input ref={input} className="file-input" type="file" tabIndex={-1} aria-label="Choose workout backup" accept=".json,.csv,.txt,application/json,text/csv,text/plain" onChange={readFile} />
        {busy && <p role="status">Reading backup…</p>}
        {notice && <p className={`import-result ${notice.kind}`} role={notice.kind === "error" ? "alert" : "status"}>{notice.message}</p>}
      </section>}
    </div>
    </div></div>, document.body)}
  </>;
}
