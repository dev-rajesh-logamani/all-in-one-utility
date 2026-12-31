import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { PDFDocument } from '@cantoo/pdf-lib';
import type { ArtifactRef, ToolDef } from '../types/app';
import { buildOutputFileName, downloadBlob, formatBytes, uid } from '../engines/utils';
import { Dropzone } from '../components/Dropzone';

interface PdfProtectToolProps {
  tool: ToolDef;
  initialFiles: File[];
  onComplete: (artifact: ArtifactRef, tool: ToolDef) => void;
}

export function PdfProtectTool({ tool, initialFiles, onComplete }: PdfProtectToolProps) {
  const [file, setFile] = useState<File | null>(initialFiles[0] ?? null);
  const [password, setPassword] = useState('');
  const [allowPrint, setAllowPrint] = useState(true);
  const [allowCopy, setAllowCopy] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ArtifactRef | null>(null);

  useEffect(() => {
    if (initialFiles[0] && initialFiles[0] !== file) {
      setFile(initialFiles[0]);
      setResult(null);
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFiles]);

  const handleProtect = async () => {
    if (!file) return;
    if (!password.trim()) {
      setError('Enter a password to encrypt the PDF.');
      return;
    }
    setWorking(true);
    setError(null);
    setResult(null);

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (bytes.length === 0) {
        throw new Error('The selected PDF file is empty.');
      }
      let doc: PDFDocument;
      try {
        doc = await PDFDocument.load(bytes);
      } catch (loadErr) {
        try {
          const checkDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
          if (checkDoc.isEncrypted) {
            throw new Error('This PDF is already password-protected. Unlock it first before setting a new password.');
          }
        } catch (innerErr) {
          if (innerErr instanceof Error && innerErr.message.includes('already password-protected')) {
            throw innerErr;
          }
        }
        throw loadErr;
      }
      doc.encrypt({
        userPassword: password,
        ownerPassword: password,
        permissions: {
          printing: allowPrint ? 'highResolution' : undefined,
          modifying: false,
          copying: allowCopy,
          annotating: false,
          fillingForms: false,
          contentAccessibility: true,
          documentAssembly: false,
        },
      });
      const encryptedBytes = await doc.save();
      const blob = new Blob([new Uint8Array(encryptedBytes)], { type: 'application/pdf' });
      const name = buildOutputFileName(file.name, 'protected', 'pdf');
      const art: ArtifactRef = {
        id: uid('art'),
        name,
        mimeType: 'application/pdf',
        size: blob.size,
        blob,
        toolId: tool.id,
        createdAt: Date.now(),
      };
      setResult(art);
      onComplete(art, tool);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF encryption failed.');
    } finally {
      setWorking(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-accent">1 · Source</p>
        {!file ? (
          <Dropzone accept="application/pdf,.pdf" label="Drop a PDF to lock" sublabel="Encrypted locally — password never leaves your device" onFiles={(f) => setFile(f[0])} />
        ) : (
          <div className="flex items-center justify-between rounded-xl border border-line bg-bg/60 px-3.5 py-2.5 text-xs">
            <span className="truncate font-semibold text-ink">{file.name} ({formatBytes(file.size)})</span>
            <button type="button" onClick={() => { setFile(null); setResult(null); setError(null); }} className="rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] text-muted">Change</button>
          </div>
        )}
      </section>

      {error && <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-300">{error}</div>}

      <section className="space-y-3">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">2 · Adjust</p>
        <div className="space-y-3 rounded-2xl border border-line bg-bg/50 p-4 text-xs">
          <label className="block space-y-1">
            <span className="text-muted">Open Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter new password"
              className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-ink outline-none focus:border-accent"
            />
          </label>
          <label className="flex items-center gap-2 text-ink">
            <input type="checkbox" checked={allowPrint} onChange={(e) => setAllowPrint(e.target.checked)} className="h-4 w-4 accent-accent" />
            Allow printing
          </label>
          <label className="flex items-center gap-2 text-ink">
            <input type="checkbox" checked={allowCopy} onChange={(e) => setAllowCopy(e.target.checked)} className="h-4 w-4 accent-accent" />
            Allow copying text
          </label>
        </div>
      </section>

      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">3 · Export</p>
        <button type="button" disabled={!file || !password.trim() || working} onClick={handleProtect} className="flex h-12 w-full items-center justify-center rounded-xl bg-accent px-4 text-sm font-semibold text-on disabled:bg-raise disabled:text-muted">
          {working ? 'Encrypting offline...' : 'Encrypt PDF'}
        </button>

        {result && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-accent/40 bg-soft/60 px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-ink">{result.name}</p>
              <p className="text-[11px] text-muted">{formatBytes(result.size)} · Encrypted</p>
            </div>
            <button type="button" onClick={() => downloadBlob(result.blob, result.name)} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-on">
              <Download className="h-3.5 w-3.5" /> Save
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
