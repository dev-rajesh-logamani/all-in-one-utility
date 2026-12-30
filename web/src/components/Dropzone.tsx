import { useRef, useState } from 'react';
import { UploadCloud } from 'lucide-react';

interface DropzoneProps {
  accept?: string;
  multiple?: boolean;
  label?: string;
  sublabel?: string;
  onFiles: (files: File[]) => void;
  compact?: boolean;
}

export function Dropzone({
  accept,
  multiple = false,
  label = 'Drop file here or tap to browse',
  sublabel = 'Processed 100% offline on your device',
  onFiles,
  compact = false,
}: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleList = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    const files = Array.from(list);
    onFiles(multiple ? files : [files[0]]);
    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        handleList(e.dataTransfer.files);
      }}
      onClick={() => inputRef.current?.click()}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      className={`cursor-pointer rounded-2xl border border-dashed transition-colors ${
        compact ? 'px-4 py-4' : 'px-4 py-8'
      } flex flex-col items-center justify-center text-center ${
        dragging
          ? 'border-accent bg-soft/70 text-accent'
          : 'border-line bg-bg/50 hover:border-accent/60 hover:bg-soft/30'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        className="sr-only"
        onChange={(e) => handleList(e.target.files)}
      />
      <span className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-soft text-accent">
        <UploadCloud className="h-5 w-5" />
      </span>
      <p className="text-sm font-semibold text-ink">{label}</p>
      <p className="mt-1 text-xs text-muted">{sublabel}</p>
    </div>
  );
}
