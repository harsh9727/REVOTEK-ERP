import * as React from 'react';
import { isSafeGuidanceUrl, type GuidanceContentBlock } from '@revotek/shared';
import {
  AlertTriangle,
  ExternalLink,
  Image as ImageIcon,
  Info,
  Lightbulb,
  ShieldAlert,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { fetchMediaSignedUrl } from '@/lib/media/cloudinary-upload';

function MediaAttachmentBlock({
  mediaAssetId,
  title,
  caption,
  mimeType,
}: {
  mediaAssetId: string;
  title: string;
  caption?: string;
  mimeType?: string;
}) {
  const [signedUrl, setSignedUrl] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  const loadMedia = async () => {
    setLoading(true);
    try {
      const res = await fetchMediaSignedUrl(mediaAssetId);
      setSignedUrl(res.signedUrl);
    } catch {
      setSignedUrl(null);
    } finally {
      setLoading(false);
    }
  };

  const isImage = mimeType?.startsWith('image/');

  return (
    <div className="my-4 rounded-xl border bg-muted/30 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ImageIcon className="h-4 w-4 text-primary" />
          <span className="text-sm font-medium">{title}</span>
          {mimeType && <Badge variant="outline">{mimeType}</Badge>}
        </div>
        <Button type="button" size="sm" variant="outline" onClick={loadMedia} disabled={loading}>
          {loading ? 'Loading...' : signedUrl ? 'Refresh Preview' : 'Load Attachment'}
        </Button>
      </div>
      {caption && <p className="mt-1 text-xs text-muted-foreground">{caption}</p>}
      {signedUrl && isSafeGuidanceUrl(signedUrl) && (
        <div className="mt-3">
          {isImage ? (
            <img
              src={signedUrl}
              alt={title}
              className="max-h-96 rounded-lg border object-contain"
              loading="lazy"
            />
          ) : (
            <a
              href={signedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline"
            >
              Open Attachment <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      )}
    </div>
  );
}

export function GuidanceBlockRenderer({
  blocks,
  showGujarati = true,
}: {
  blocks: GuidanceContentBlock[];
  showGujarati?: boolean;
}) {
  const navigate = useNavigate();

  return (
    <div className="space-y-4 text-sm leading-relaxed text-foreground">
      {blocks.map((block, index) => {
        const key = `block-${index}-${block.type}`;
        if (block.type === 'heading') {
          const anchor = block.anchorId || `section-${index}`;
          if (block.level === 2) {
            return (
              <h2
                key={key}
                id={anchor}
                className="scroll-mt-20 border-b pb-2 pt-4 text-lg font-semibold tracking-tight text-foreground"
              >
                {block.text}
              </h2>
            );
          }
          if (block.level === 3) {
            return (
              <h3 key={key} id={anchor} className="scroll-mt-20 pt-2 text-base font-semibold">
                {block.text}
              </h3>
            );
          }
          return (
            <h4 key={key} id={anchor} className="scroll-mt-20 pt-1 text-sm font-semibold">
              {block.text}
            </h4>
          );
        }

        if (block.type === 'paragraph') {
          return (
            <p key={key} className="whitespace-pre-line text-sm leading-6 text-foreground/90">
              {block.text}
            </p>
          );
        }

        if (block.type === 'bullet_list') {
          return (
            <ul key={key} className="list-disc space-y-1.5 pl-6 text-sm text-foreground/90">
              {block.items.map((item, i) => (
                <li key={`${key}-li-${i}`}>{item}</li>
              ))}
            </ul>
          );
        }

        if (block.type === 'numbered_list') {
          return (
            <ol key={key} className="list-decimal space-y-1.5 pl-6 text-sm text-foreground/90">
              {block.items.map((item, i) => (
                <li key={`${key}-ol-${i}`}>{item}</li>
              ))}
            </ol>
          );
        }

        if (block.type === 'table') {
          return (
            <div key={key} className="my-3 overflow-x-auto rounded-lg border">
              {block.caption && (
                <div className="border-b bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground">
                  {block.caption}
                </div>
              )}
              <table className="w-full border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b bg-muted/50">
                    {block.headers.map((h, i) => (
                      <th key={`${key}-th-${i}`} className="px-3 py-2 font-semibold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, rIdx) => (
                    <tr key={`${key}-tr-${rIdx}`} className="border-b last:border-0">
                      {row.map((cell, cIdx) => (
                        <td key={`${key}-td-${rIdx}-${cIdx}`} className="px-3 py-2 align-top">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        if (block.type === 'callout') {
          const defaultStyle = {
            box: 'border-sky-500/30 bg-sky-500/5 text-sky-950 dark:text-sky-100',
            icon: <Info className="h-4 w-4 text-sky-600" />,
          };
          const palette: Record<string, { box: string; icon: React.ReactNode }> = {
            info: defaultStyle,
            tip: {
              box: 'border-emerald-500/30 bg-emerald-500/5 text-emerald-950 dark:text-emerald-100',
              icon: <Lightbulb className="h-4 w-4 text-emerald-600" />,
            },
            warning: {
              box: 'border-amber-500/40 bg-amber-500/10 text-amber-950 dark:text-amber-100',
              icon: <AlertTriangle className="h-4 w-4 text-amber-600" />,
            },
            important: {
              box: 'border-rose-500/35 bg-rose-500/10 text-rose-950 dark:text-rose-100',
              icon: <ShieldAlert className="h-4 w-4 text-rose-600" />,
            },
          };
          const style = palette[block.variant] ?? defaultStyle;
          return (
            <div key={key} className={`rounded-xl border p-4 ${style.box}`}>
              <div className="flex items-center gap-2 font-semibold">
                {style.icon}
                <span>{block.title}</span>
              </div>
              <p className="mt-1.5 whitespace-pre-line text-sm opacity-95">{block.text}</p>
              {showGujarati && block.gujaratiText && (
                <p className="mt-2 border-t border-current/15 pt-2 text-xs font-medium opacity-90">
                  ગુજરાતી સમજૂતી: {block.gujaratiText}
                </p>
              )}
            </div>
          );
        }

        if (block.type === 'code') {
          return (
            <div key={key} className="overflow-hidden rounded-lg border bg-slate-950 text-slate-100">
              {(block.caption || block.language) && (
                <div className="flex items-center justify-between border-b border-slate-800 px-3 py-1.5 text-[11px] text-slate-400">
                  <span>{block.caption ?? 'Reference'}</span>
                  {block.language && <span className="uppercase">{block.language}</span>}
                </div>
              )}
              <pre className="overflow-x-auto p-3 text-xs leading-relaxed">
                <code>{block.code}</code>
              </pre>
            </div>
          );
        }

        if (block.type === 'steps') {
          return (
            <div key={key} className="space-y-3 py-1">
              {block.steps.map((step, sIdx) => (
                <div
                  key={`${key}-step-${sIdx}`}
                  className="flex gap-3 rounded-xl border bg-card p-3.5 shadow-xs"
                >
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                    {sIdx + 1}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-foreground">{step.title}</span>
                      {step.roleHint && <Badge variant="secondary">{step.roleHint}</Badge>}
                    </div>
                    <p className="text-sm text-muted-foreground">{step.description}</p>
                    {step.warningNote && (
                      <p className="mt-1 rounded-md bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-800 dark:text-amber-300">
                        Note: {step.warningNote}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          );
        }

        if (block.type === 'link') {
          if (!isSafeGuidanceUrl(block.href)) return null;
          const isInternal = block.href.startsWith('/');
          return (
            <div
              key={key}
              className="flex items-center justify-between gap-3 rounded-xl border bg-accent/30 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">{block.label}</p>
                {block.description && (
                  <p className="text-xs text-muted-foreground">{block.description}</p>
                )}
              </div>
              {isInternal ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => navigate(block.href)}
                >
                  Open
                </Button>
              ) : (
                <a
                  href={block.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-accent"
                >
                  Visit <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          );
        }

        if (block.type === 'media') {
          return (
            <MediaAttachmentBlock
              key={key}
              mediaAssetId={block.mediaAssetId}
              title={block.title}
              caption={block.caption}
              mimeType={block.mimeType}
            />
          );
        }

        return null;
      })}
    </div>
  );
}
