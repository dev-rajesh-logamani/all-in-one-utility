import { useEffect, useState } from 'react';
import { ArrowRight, Star, X } from 'lucide-react';
import type { AppSettings, ArtifactRef, ToolDef } from '../types/app';
import { TOOL_MAP } from '../registry/tools';
import { ToolIcon } from './ToolIcon';
import { AudioProcessorTool } from '../tools/AudioProcessorTool';
import { VoiceRecorderTool } from '../tools/VoiceRecorderTool';
import { AudioJoinerTool } from '../tools/AudioJoinerTool';
import { ImageConverterTool } from '../tools/ImageConverterTool';
import { ArchiveExtractorTool } from '../tools/ArchiveExtractorTool';
import { ArchiveConverterTool } from '../tools/ArchiveConverterTool';
import { PdfMergeTool } from '../tools/PdfMergeTool';
import { PdfToolsSuite } from '../tools/PdfToolsSuite';
import { ImagesToPdfTool } from '../tools/ImagesToPdfTool';
import { ScreenRecorderTool } from '../tools/ScreenRecorderTool';
import { VideoRecorderTool } from '../tools/VideoRecorderTool';
import { TextToSpeechTool } from '../tools/TextToSpeechTool';
import { VideoToolsSuite } from '../tools/VideoToolsSuite';
import { MergeVideosTool } from '../tools/MergeVideosTool';
import { AudioConverterTool } from '../tools/AudioConverterTool';
import { VideoConverterTool } from '../tools/VideoConverterTool';
import { VideoEditorTool } from '../tools/VideoEditorTool';
import { VideoRestoreTools } from '../tools/VideoRestoreTools';
import { PdfProtectTool } from '../tools/PdfProtectTool';
import { Phase4ConvertersTool } from '../tools/Phase4ConvertersTool';

interface ToolDrawerProps {
  tool: ToolDef | null;
  initialFiles: File[];
  settings: AppSettings;
  isFavorite: boolean;
  onToggleFavorite: (toolId: string) => void;
  onClose: () => void;
  onComplete: (artifact: ArtifactRef, tool: ToolDef) => void;
  onHandoff: (nextToolId: string, artifact: ArtifactRef) => void;
}

export function ToolDrawer({
  tool,
  initialFiles,
  settings,
  isFavorite,
  onToggleFavorite,
  onClose,
  onComplete,
  onHandoff,
}: ToolDrawerProps) {
  const [lastArtifact, setLastArtifact] = useState<ArtifactRef | null>(null);

  useEffect(() => {
    setLastArtifact(null);
  }, [tool?.id]);

  useEffect(() => {
    if (!tool) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tool, onClose]);

  if (!tool) return null;

  const handleComplete = (artifact: ArtifactRef, sourceTool: ToolDef) => {
    setLastArtifact(artifact);
    onComplete(artifact, sourceTool);
  };

  const handoffTools = tool.handoffIds
    .map((id) => TOOL_MAP.get(id))
    .filter((t): t is ToolDef => Boolean(t));

  const renderToolBody = () => {
    if (!tool.implemented) {
      return (
        <div className="space-y-5">
          <div className="rounded-2xl border border-line bg-bg/60 p-5">
            <span className="inline-flex items-center rounded-full bg-soft px-2.5 py-0.5 font-mono text-[11px] font-semibold text-accent">
              Scheduled · Phase {tool.phase}
            </span>
            <h3 className="mt-3 text-base font-semibold text-ink">{tool.title}</h3>
            <p className="mt-1.5 text-sm text-muted">{tool.hint}</p>
          </div>
          <div className="space-y-2 rounded-2xl border border-line bg-surface p-4 text-xs text-muted">
            <p className="font-mono uppercase tracking-wider text-ink">Planned workflow</p>
            <p>1 · Source — Local file / device capture (zero uploads)</p>
            <p>2 · Adjust — Controls & live preview on-device</p>
            <p>3 · Export — {tool.outputLabel} saved directly to your device</p>
          </div>
        </div>
      );
    }

    switch (tool.id) {
      case 'audio-trim':
      case 'audio-volume':
      case 'audio-speed':
      case 'audio-pitch':
      case 'audio-eq':
      case 'audio-reverse':
        return (
          <AudioProcessorTool
            key={tool.id}
            tool={tool}
            initialFiles={initialFiles}
            onComplete={handleComplete}
          />
        );
      case 'voice-recorder':
        return (
          <VoiceRecorderTool
            key={tool.id}
            tool={tool}
            defaultSilenceTrim={settings.autoSilenceTrim}
            onComplete={handleComplete}
          />
        );
      case 'audio-join':
        return (
          <AudioJoinerTool
            key={tool.id}
            tool={tool}
            initialFiles={initialFiles}
            onComplete={handleComplete}
          />
        );
      case 'image-converter':
        return (
          <ImageConverterTool
            key={tool.id}
            tool={tool}
            initialFiles={initialFiles}
            defaultFormat={settings.defaultImageFormat}
            defaultQuality={settings.defaultImageQuality}
            onComplete={handleComplete}
          />
        );
      case 'archive-extractor':
        return (
          <ArchiveExtractorTool
            key={tool.id}
            tool={tool}
            initialFiles={initialFiles}
            onComplete={handleComplete}
          />
        );
      case 'archive-converter':
        return (
          <ArchiveConverterTool
            key={tool.id}
            tool={tool}
            initialFiles={initialFiles}
            onComplete={handleComplete}
          />
        );
      case 'pdf-merge':
        return (
          <PdfMergeTool
            key={tool.id}
            tool={tool}
            initialFiles={initialFiles}
            onComplete={handleComplete}
          />
        );
      case 'pdf-split':
      case 'pdf-compress':
      case 'pdf-rotate':
      case 'pdf-page-numbers':
      case 'pdf-unlock':
      case 'pdf-to-jpg':
      case 'pdf-to-png':
        return (
          <PdfToolsSuite
            key={tool.id}
            tool={tool}
            initialFiles={initialFiles}
            onComplete={handleComplete}
          />
        );
      case 'jpg-to-pdf':
        return (
          <ImagesToPdfTool
            key={tool.id}
            tool={tool}
            initialFiles={initialFiles}
            sourceFormat="jpg"
            onComplete={handleComplete}
          />
        );
      case 'png-to-pdf':
        return (
          <ImagesToPdfTool
            key={tool.id}
            tool={tool}
            initialFiles={initialFiles}
            sourceFormat="png"
            onComplete={handleComplete}
          />
        );
      case 'screen-recorder':
        return <ScreenRecorderTool key={tool.id} tool={tool} onComplete={handleComplete} />;
      case 'video-recorder':
        return <VideoRecorderTool key={tool.id} tool={tool} onComplete={handleComplete} />;
      case 'text-to-speech':
        return <TextToSpeechTool key={tool.id} />;
      case 'merge-videos':
        return (
          <MergeVideosTool
            key={tool.id}
            tool={tool}
            initialFiles={initialFiles}
            onComplete={handleComplete}
          />
        );
      case 'audio-converter':
        return (
          <AudioConverterTool
            key={tool.id}
            tool={tool}
            initialFiles={initialFiles}
            onComplete={handleComplete}
          />
        );
      case 'video-converter':
        return (
          <VideoConverterTool
            key={tool.id}
            tool={tool}
            initialFiles={initialFiles}
            onComplete={handleComplete}
          />
        );
      case 'video-trim':
      case 'crop-video':
      case 'rotate-video':
      case 'flip-video':
      case 'video-resize':
      case 'loop-video':
      case 'video-volume':
      case 'video-speed':
      case 'add-audio-video':
      case 'add-image-video':
      case 'add-text-video':
        return (
          <VideoToolsSuite
            key={tool.id}
            tool={tool}
            initialFiles={initialFiles}
            onComplete={handleComplete}
          />
        );
      case 'video-editor':
        return (
          <VideoEditorTool
            key={tool.id}
            tool={tool}
            initialFiles={initialFiles}
            onComplete={handleComplete}
          />
        );
      case 'remove-logo':
      case 'stabilize-video':
        return (
          <VideoRestoreTools
            key={tool.id}
            tool={tool}
            initialFiles={initialFiles}
            onComplete={handleComplete}
          />
        );
      case 'pdf-protect':
        return (
          <PdfProtectTool
            key={tool.id}
            tool={tool}
            initialFiles={initialFiles}
            onComplete={handleComplete}
          />
        );
      case 'pdf-to-word':
      case 'pdf-to-excel':
      case 'pdf-to-html':
      case 'word-to-pdf':
      case 'excel-to-pdf':
      case 'ppt-to-pdf':
      case 'document-converter':
      case 'font-converter':
      case 'ebook-converter':
        return (
          <Phase4ConvertersTool
            key={tool.id}
            tool={tool}
            initialFiles={initialFiles}
            onComplete={handleComplete}
          />
        );
      default:
        return null;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-end lg:items-stretch"
      role="dialog"
      aria-modal="true"
      aria-label={tool.title}
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close tool panel"
        onClick={onClose}
        className="absolute inset-0 bg-black/45 backdrop-blur-sm"
      />

      {/* Panel: Bottom sheet on mobile (< lg), Right slide-over on desktop (>= lg) */}
      <div className="animate-sheet-up lg:animate-drawer-in relative flex max-h-[92vh] w-full flex-col rounded-t-3xl border border-line bg-surface shadow-2xl lg:h-full lg:max-h-none lg:max-w-lg lg:rounded-l-2xl lg:rounded-tr-none lg:border-y-0 lg:border-r-0">
        {/* Mobile grab handle */}
        <div className="flex justify-center pt-2.5 lg:hidden">
          <span className="h-1.5 w-10 rounded-full bg-line" />
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-soft text-accent">
              <ToolIcon name={tool.icon} />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-base font-bold text-ink">{tool.title}</h2>
              <p className="truncate text-xs text-muted">{tool.shortDesc}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => onToggleFavorite(tool.id)}
              aria-label={isFavorite ? 'Unpin favorite' : 'Pin favorite'}
              className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${
                isFavorite
                  ? 'border-accent bg-soft text-accent'
                  : 'border-line bg-bg text-muted hover:text-ink'
              }`}
            >
              <Star className={`h-4 w-4 ${isFavorite ? 'fill-current' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-bg text-muted hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable tool workspace */}
        <div className="pb-safe flex-1 overflow-y-auto px-5 py-5">
          {renderToolBody()}

          {/* One-tap Handoff Next-Step Chips */}
          {lastArtifact && handoffTools.length > 0 && (
            <div className="mt-6 border-t border-line pt-4">
              <p className="mb-2 font-mono text-[11px] font-medium uppercase tracking-wider text-muted">
                Open result in next tool
              </p>
              <div className="flex flex-wrap gap-2">
                {handoffTools.map((next) => (
                  <button
                    key={next.id}
                    type="button"
                    onClick={() => onHandoff(next.id, lastArtifact)}
                    className="cell inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink"
                  >
                    <ToolIcon name={next.icon} className="h-3.5 w-3.5 text-accent" />
                    {next.title}
                    <ArrowRight className="h-3 w-3 text-muted" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
