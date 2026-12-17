import { promptLabel, sameTitle } from './labels';
import { ResponseCard } from './ResponseCard';
import { Activity } from './Activity';
import { memo, useState, type ReactNode } from 'react';
import { Markdown } from './Markdown';

import { Check, CircleAlert, LoaderCircle, Terminal, Lightbulb } from 'lucide-react';
import type { ChatItem, Pending } from './state';

type LinkHandler = (href: string) => void;
type ImageValue = { data: string; mimeType: string };

type ToolItem = Extract<ChatItem, { kind: 'tool' }>;

function Image({ image }: { image?: ImageValue }) {
  if (
    !image ||
    !/^image\/(png|jpeg|webp|gif)$/i.test(image.mimeType) ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(image.data)
  )
    return null;
  return (
    <img className="acp-image" src={`data:${image.mimeType};base64,${image.data}`} alt="对话图片" />
  );
}

function LongOutput({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const limit = 4000,
    long = text.length > limit;
  return (
    <div className="acp-output">
      <pre>{long && !expanded ? text.slice(0, limit) + '\n…' : text}</pre>
      {long && (
        <button type="button" onClick={() => setExpanded(!expanded)}>
          {expanded ? '收起输出' : '展开完整输出'}
        </button>
      )}
    </div>
  );
}
function readable(input: unknown): string {
  if (typeof input === 'string') return input;
  if (input === undefined || input === null) return '';
  try {
    return JSON.stringify(input, null, 2);
  } catch {
    return '[无法显示]';
  }
}
const Tool = memo(function Tool({
  item,
  onToggle,
}: {
  item: ToolItem;
  onToggle?: (open: boolean) => void;
}) {
  const t = item.tool;
  const sections =
    t.content?.filter(
      (c) => c.type === 'diff' || (c.type === 'content' && c.content.type === 'text'),
    ) ?? [];
  return (
    <details className="acp-details acp-tool" onToggle={(e) => onToggle?.(e.currentTarget.open)}>
      <summary>
        <Terminal /> {promptLabel(t.title || '工具调用')}
        <span className="acp-tool-status">
          {item.interrupted ? (
            '已中断'
          ) : t.status === 'completed' ? (
            <Check aria-label="完成" />
          ) : t.status === 'failed' ? (
            <CircleAlert aria-label="失败" />
          ) : t.status === 'in_progress' ? (
            <LoaderCircle aria-label="执行中" className="acp-spin" />
          ) : (
            '等待中'
          )}
        </span>
      </summary>
      {sections.map((c, i) =>
        c.type === 'diff' ? (
          <div key={i} className="acp-diff">
            <strong>{c.path}</strong>
            {c.oldText != null && (
              <div className="acp-diff-old">
                <LongOutput
                  text={c.oldText
                    .split('\n')
                    .map((x) => '- ' + x)
                    .join('\n')}
                />
              </div>
            )}
            {c.newText != null && (
              <div className="acp-diff-new">
                <LongOutput
                  text={c.newText
                    .split('\n')
                    .map((x) => '+ ' + x)
                    .join('\n')}
                />
              </div>
            )}
          </div>
        ) : c.type === 'content' && c.content.type === 'text' ? (
          <LongOutput key={i} text={c.content.text} />
        ) : null,
      )}
      {!sections.length && t.rawInput != null && (
        <div className="acp-tool-section">
          <strong>输入</strong>
          <LongOutput text={readable(t.rawInput)} />
        </div>
      )}
      {!sections.length && t.rawOutput != null && (
        <div className="acp-tool-section">
          <strong>输出</strong>
          <LongOutput text={readable(t.rawOutput)} />
        </div>
      )}
    </details>
  );
});

// Some clients echo the question as a Markdown list immediately before the form.
// Only suppress a complete echo while its answer card is visible. Keep the raw event.
function echoesForm(text: string, request?: Pending) {
  if (request?.type !== 'question') return false;
  const [heading, ...lines] = text
    .trim()
    .split(/\r?\n/)
    .filter((x) => x.trim());
  if (!heading || !sameTitle(heading, request.message)) return false;
  const titles = new Set<string>();
  for (const field of Object.values(request.schema.properties ?? {})) {
    if (field.type !== 'string') continue;
    if (Array.isArray(field.oneOf)) for (const choice of field.oneOf) titles.add(choice.title);
    if (Array.isArray(field.enum)) for (const label of field.enum) titles.add(label);
  }
  return lines.every((line) => /^[-*]\s+/.test(line) && titles.has(line.slice(1).trim()));
}
export function Transcript({
  items,
  pending,
  onOpenLink,
}: {
  items: ChatItem[];
  pending: Pending[];
  onOpenLink?: LinkHandler;
}) {
  const rows: ReactNode[] = [];
  let agentHeader = false;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.kind === 'agent' && !item.image) {
      const next = items[i + 1];
      const request =
        next?.kind === 'response'
          ? next.request
          : !next && pending.length === 1
            ? pending[0]
            : undefined;
      if (echoesForm(item.text, request)) continue;
    }
    if (item.kind === 'user') {
      agentHeader = false;
      rows.push(
        <div key={i} className="acp-user">
          <Image image={item.image} />
          {item.text}
        </div>,
      );
      continue;
    }
    if (item.kind === 'response') {
      rows.push(<ResponseCard key={'response:' + i} item={item} />);
      continue;
    }
    if (item.kind === 'notice') {
      rows.push(
        <div className="acp-notice" key={i}>
          {item.text}
        </div>,
      );
      continue;
    }
    if (item.kind === 'child' || item.kind === 'compaction') {
      rows.push(
        <Activity
          key={item.kind === 'child' ? 'child:' + item.child.sessionId : 'compact:' + item.id}
          item={item}
        />,
      );
      continue;
    }
    if (!agentHeader) {
      rows.push(
        <div key={'header' + i} className="acp-mark">
          <span>‹/›</span>Agent
        </div>,
      );
      agentHeader = true;
    }
    if (item.kind === 'thought') {
      const start = i,
        thoughts = [item];
      while (items[i + 1]?.kind === 'thought') {
        i++;
        const next = items[i];
        if (next.kind === 'thought') thoughts.push(next);
      }
      rows.push(
        <details className="acp-details acp-thought" key={start}>
          <summary>
            <Lightbulb />
            <span>思考摘要{thoughts.length > 1 ? ' · ' + thoughts.length + ' 段' : ''}</span>
            <span className="acp-preview">
              {thoughts.findLast((t) => t.text.trim())?.text.slice(0, 100) || '暂无可显示的摘要'}
            </span>
          </summary>
          {thoughts.map((x, j) => (
            <div key={j}>
              <Image image={x.image} />
              <Markdown text={x.text} onOpenLink={onOpenLink} />
            </div>
          ))}
        </details>,
      );
    } else if (item.kind === 'tool') {
      const tools = [item];
      while (items[i + 1]?.kind === 'tool') {
        i++;
        const next = items[i];
        if (next.kind === 'tool') tools.push(next);
      }
      rows.push(<ToolGroup key={'tools:' + item.tool.toolCallId} tools={tools} />);
    } else if (item.kind === 'plan')
      rows.push(
        <div className="acp-details" key={i}>
          <strong>计划</strong>
          {item.entries.map((x, j) => (
            <div key={j}>
              {x.status === 'completed' ? '✓' : '○'} {x.content}
            </div>
          ))}
        </div>,
      );
    else if (item.kind === 'agent')
      rows.push(
        <div key={i}>
          <Image image={item.image} />
          <Markdown text={item.text} onOpenLink={onOpenLink} />
        </div>,
      );
  }
  return <>{rows}</>;
}

function ToolGroup({ tools }: { tools: ToolItem[] }) {
  const [expanded, expand] = useState(false);
  const single = tools.length === 1;
  return (
    <div className={single ? undefined : 'acp-details acp-tool-group'}>
      {!single && (
        <button type="button" aria-expanded={expanded} onClick={() => expand(!expanded)}>
          <Terminal />
          工具调用 · {tools.length} 次{' '}
          <span className="acp-tool-status">
            {tools.some((x) => x.tool.status === 'failed')
              ? '有失败'
              : tools.some((x) => x.interrupted)
                ? '有中断'
                : tools.some(
                      (x) =>
                        !x.tool.status ||
                        x.tool.status === 'pending' ||
                        x.tool.status === 'in_progress',
                    )
                  ? '执行中'
                  : '已完成'}
          </span>
        </button>
      )}
      <div hidden={!single && !expanded}>
        {tools.map((t) => (
          <Tool key={t.tool.toolCallId} item={t} onToggle={single ? expand : undefined} />
        ))}
      </div>
    </div>
  );
}
