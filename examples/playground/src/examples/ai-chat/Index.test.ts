/*
=== GENERATOR ===
Goal: Prove the index lists every message from the small index rows without a content page, filters by speaker, tool calls and text, seeks the chat on a click, and keeps a selection that is a set of ids with an anchor: click picks one, shift-click takes the range in the filtered order, ctrl-click toggles, a filter change loses nothing, and export leaves in thread order in the chosen form.
[Selection is a set of ids](./ai-chat.invariants.md#selection-is-a-set-of-ids)
// domain-invariant: $Index — If a filter changes, then every selected id stays selected
// domain-invariant: $Index — If the list is filtered or ordered, then it lands at its top in either order
// domain-invariant: $Index — If shift is held on a click, then every row between the anchor and the click in the filtered order joins the selection
// domain-invariant: $Index — If a range is armed, then the next pick takes every row between the anchor and it, becomes the anchor, and disarms; the head line reads the row under the pointer, else the last pick
Impossible if true: an export leaves in the order the rows were clicked

=== GENERATOR-DESCRIBED ===
$Index is the side panel: every message as one line, filters, a selection of ids with an anchor, export in thread order.
*/
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Chat } from './Chat';
import { ChatExport } from './ChatExport';
import { Index } from './Index';
import type { ChatApi } from './ChatApi';
import type { SessionLog } from './SessionLog';
import { hosted } from '../virtual-scroller/hosted';

const rows: ChatApi.IndexEntry[] = [
  { id: 'a', speaker: 'user', text: 'hello there', calls: 0, at: 1_700_000_000_000 },
  { id: 'b', speaker: 'assistant', text: 'running tools', calls: 3, at: 1_700_000_060_000 },
  { id: 'c', speaker: 'system', text: 'Turn took 4s', calls: 0, at: 0 },
  { id: 'd', speaker: 'user', text: 'next question', calls: 0, at: 1_700_000_120_000 },
  { id: 'e', speaker: 'assistant', text: 'plain answer', calls: 0, at: 1_700_000_180_000 },
  { id: 'f', speaker: 'assistant', text: 'more tools', calls: 1, at: 1_700_000_240_000 },
  { id: 'g', speaker: 'system', text: 'Context compacted', calls: 0, at: 1_700_000_300_000 }
];

function make() {
  // the hosted chat's own load must not reach the network
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
  const host = hosted(() => new Chat.Class());
  const chat = host.instance;
  chat.applyIndex(rows);
  // the index is hosted too: its constructor lands the list on mount and after every filtering
  const indexHost = hosted(() => new Index.Class({ chat }));
  const index = indexHost.instance;
  // the specs read the list in thread order; the default (newest first) has its own check
  index.setOrder('oldest');
  return {
    chat,
    index,
    unmount: () => {
      indexHost.unmount();
      host.unmount();
    }
  };
}

const click = (extra: Partial<MouseEvent> = {}) =>
  ({
    shiftKey: false,
    metaKey: false,
    ctrlKey: false,
    stopPropagation() {},
    ...extra
  }) as MouseEvent;

describe('Index', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // domain-invariant: $Index — If the list is filtered or ordered, then it lands at its top in either order
  it('lands at the top of the list in either order, and the Date button turns the order over', async () => {
    const { index, unmount } = make();
    const seeks: number[] = [];
    index.scroller.value = { scrollToIndex: (at: number) => seeks.push(at) } as never;
    index.landAfterFilter();
    expect(seeks).toEqual([0]); // the top
    // the newest is first by default; the pick turns it over
    const fresh = new Index.Class({ chat: index.chat });
    expect(fresh.isNewestFirst).toBe(true);
    expect(fresh.orderTitle).toBe('Newest first');
    fresh.toggleOrder();
    expect(fresh.isNewestFirst).toBe(false);
    expect(fresh.orderTitle).toBe('Oldest first');
    index.setOrder('newest');
    expect(index.rows.value.map((row) => row.id)).toEqual(['g', 'f', 'e', 'd', 'c', 'b', 'a']);
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(seeks.at(-1)).toBe(0); // the start: the newest is first now
    index.setSpeaker('user');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(index.rows.value.map((row) => row.id)).toEqual(['d', 'a']);
    expect(seeks.at(-1)).toBe(0);
    index.setOrder('oldest');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(index.rows.value.map((row) => row.id)).toEqual(['a', 'd']);
    expect(seeks.at(-1)).toBe(0);
    unmount();
  });

  it('lists every message from the index rows and filters by speaker, tool calls and text', () => {
    const { index, unmount } = make();
    expect(index.count).toBe(7);
    expect(index.countLabel).toBe('7 messages');
    index.setSpeaker('user');
    expect(index.rows.value.map((row) => row.id)).toEqual(['a', 'd']);
    expect(index.countLabel).toBe('2 of 7');
    index.setSpeaker('assistant');
    index.setTools('exclude');
    expect(index.rows.value.map((row) => row.id)).toEqual(['e']);
    index.setSpeaker('all');
    index.setTools('compaction');
    expect(index.rows.value.map((row) => row.id)).toEqual(['g']);
    index.setTools('include');
    index.query.value = 'TOOLS';
    expect(index.rows.value.map((row) => row.id)).toEqual(['b', 'f']);
    index.clearQuery();
    expect(index.count).toBe(7);
    expect(index.isSpeaker('all')).toBe(true);
    expect(index.isTools('include')).toBe(true);
    const row = index.rows.value[1];
    expect(index.speakerMark(row)).toBe('agent');
    expect(index.speakerClass(row)).toBe('ix-role-a');
    expect(index.toolsLabel(row)).toBe('3 tools');
    expect(index.toolsLabel(index.rows.value[5])).toBe('1 tool');
    expect(index.timeLabel(index.rows.value[2])).toBe('');
    expect(index.timeLabel(row)).toMatch(/^\d\d:\d\d$/);
    expect(index.rowText(row)).toBe('agent running tools');
    expect(index.previewText({ ...row, entry: { ...row.entry, text: '' } })).toBe('(no text)');
    unmount();
  });

  // domain-invariant: $Index — If shift is held on a click, then every row between the anchor and the click in the filtered order joins the selection
  // domain-invariant: $Index — If a filter changes, then every selected id stays selected
  // invariant: Selection is a set of ids (examples/playground/src/examples/ai-chat/ai-chat.invariants.md)
  // domain-invariant: $Index — If a range is armed, then the next pick takes every row between the anchor and it, becomes the anchor, and disarms; the head line reads the row under the pointer, else the last pick
  it('click picks one and anchors, shift-click takes the range in filtered order, ctrl-click toggles, and a filter keeps the picks', () => {
    const { index, unmount } = make();
    index.setSpeaker('assistant');
    const [b, e, f] = index.rows.value;
    // a plain click points at the row: anchor and focus, no tick
    index.onRowClick(b, click());
    expect(index.selectedCount).toBe(0);
    expect(index.anchorId.value).toBe('b');
    index.onRowCheck(b, click());
    expect([...index.selected.value]).toEqual(['b']);
    index.onRowClick(f, click({ shiftKey: true }));
    expect([...index.selected.value].sort()).toEqual(['b', 'e', 'f']);
    index.onRowClick(e, click({ ctrlKey: true }));
    expect([...index.selected.value].sort()).toEqual(['b', 'f']);
    expect(index.anchorId.value).toBe('b');
    index.setSpeaker('all');
    expect([...index.selected.value].sort()).toEqual(['b', 'f']);
    expect(index.selectedLabel).toBe('2 selected');
    expect(index.isSelected(index.rows.value[1])).toBe(true);
    expect(index.rowClass(index.rows.value[1])).toMatchObject({ 'ac-selected': true });
    index.toggleAllShown();
    expect(index.selectedCount).toBe(7);
    expect(index.allShownSelected).toBe(true);
    expect(index.selectAllLabel).toBe('Clear all');
    index.toggleAllShown();
    expect(index.selectedCount).toBe(0);
    index.onRowCheck(index.rows.value[2], click());
    expect([...index.selected.value]).toEqual(['c']);
    // shift on the checkbox takes the range from the anchor, like a file list
    index.onRowCheck(index.rows.value[5], click({ shiftKey: true }));
    expect([2, 3, 4, 5].every((at) => index.isSelected(index.rows.value[at]))).toBe(true);
    expect(index.selectedCount).toBe(4);
    expect(index.anchorId.value).toBe(index.rows.value[5].id);
    index.clearSelection();
    expect(index.hasSelection).toBe(false);
    expect(index.anchorId.value).toBeNull();
    // a shift-click with an unknown anchor selects nothing extra
    index.anchorId.value = 'ghost';
    index.onRowClick(index.rows.value[0], click({ shiftKey: true }));
    expect(index.selectedCount).toBe(0);
    // a phone's shift-click: arm a range, and the next pick takes every row from the anchor
    index.clearSelection();
    index.onRowCheck(index.rows.value[1], click());
    expect(index.canArmRange).toBe(true);
    expect(index.rangeLabel).toBe('Select range');
    index.armRange();
    expect(index.rangeArmed.value).toBe(true);
    expect(index.rangeLabel).toBe('Tap the end of the range');
    index.onRowCheck(index.rows.value[4], click());
    expect([1, 2, 3, 4].every((at) => index.isSelected(index.rows.value[at]))).toBe(true);
    expect(index.rangeArmed.value).toBe(false);
    expect(index.anchorId.value).toBe(index.rows.value[4].id);
    // the head line reads the last pick, and the row under the pointer over it
    expect(index.positionLabel).toBe(`#${index.rows.value[4].index + 1} of 7`);
    const mouse = { pointerType: 'mouse' } as PointerEvent;
    const finger = { pointerType: 'touch' } as PointerEvent;
    index.onRowEnter(index.rows.value[0]);
    expect(index.positionLabel).toBe(`#${index.rows.value[0].index + 1} of 7`);
    index.onListLeave(mouse);
    expect(index.positionLabel).toBe(`#${index.rows.value[4].index + 1} of 7`);
    // a finger landing on a row shows it at once, and lifting keeps it shown
    index.onRowEnter(index.rows.value[2]);
    expect(index.positionLabel).toBe(`#${index.rows.value[2].index + 1} of 7`);
    index.onListLeave(finger);
    expect(index.positionLabel).toBe(`#${index.rows.value[2].index + 1} of 7`);
    index.onRowPointerDown(index.rows.value[3]);
    expect(index.positionLabel).toBe(`#${index.rows.value[3].index + 1} of 7`);
    index.onListLeave(mouse);
    // with no pick the line still reads a row, never goes blank
    index.clearSelection();
    expect(index.positionLabel).not.toBe('');
    unmount();
  });

  it('keyboard: arrows move, shift extends, space picks, enter seeks, escape closes, and typing in the box is left alone', () => {
    const { chat, index, unmount } = make();
    const jump = vi.fn(chat.jumpTo);
    chat.jumpTo = jump;
    const key = (key: string, shiftKey = false) =>
      ({ key, shiftKey, preventDefault() {} }) as KeyboardEvent;
    index.onKeydown(key('ArrowDown'));
    index.onKeydown(key('ArrowDown', true));
    expect(index.focusedIndex.value).toBe(2);
    expect([...index.selected.value].sort()).toEqual(['b', 'c']);
    // a space typed in the search box is the box's
    const typed = {
      key: ' ',
      shiftKey: false,
      preventDefault: vi.fn(),
      target: { tagName: 'INPUT' }
    } as unknown as KeyboardEvent;
    const selectedBefore = index.selectedCount;
    index.onKeydown(typed);
    expect(typed.preventDefault).not.toHaveBeenCalled();
    expect(index.selectedCount).toBe(selectedBefore);
    index.onKeydown(key(' '));
    expect(index.isSelected(index.rows.value[2])).toBe(false);
    index.onKeydown(key('ArrowUp'));
    index.onKeydown(key('Enter'));
    expect(jump).toHaveBeenCalledWith(1);
    chat.openSidebar('Index');
    index.onKeydown(key('Escape'));
    expect(chat.indexOpen).toBe(false);
    expect(index.isFocusedRow(index.rows.value[1])).toBe(true);
    index.onRowDoubleClick(index.rows.value[4]);
    expect(jump).toHaveBeenLastCalledWith(4);
    expect(index.isCurrent(index.rows.value[4])).toBe(true);
    // the row's go button shows the message and closes the index over it
    chat.toggleSidebar('Index');
    expect(chat.sidebarTab.value).toBe('Index');
    index.go(index.rows.value[3]);
    expect(jump).toHaveBeenLastCalledWith(index.rows.value[3].index);
    expect(chat.sidebarTab.value).toBeNull();
    unmount();
  });

  // impossible-if-true: $Index — an export leaves in the order the rows were clicked
  it('export gathers the selection in thread order in each form, downloads, and copies markdown', async () => {
    const { chat, index, unmount } = make();
    const messages: SessionLog.Message[] = [
      {
        id: 'a',
        index: 0,
        speaker: 'user',
        timestamp: 1_700_000_000_000,
        parts: [{ kind: 'text', text: 'hello **there**' }],
        sidechain: false
      },
      {
        id: 'b',
        index: 1,
        speaker: 'assistant',
        timestamp: 1_700_000_060_000,
        parts: [
          { kind: 'thinking', text: 'plan\nmore', durationMs: 1 },
          {
            kind: 'tool_call',
            call: {
              id: 'c1',
              name: 'Bash',
              input: { command: 'ls' },
              state: 'done',
              result: { text: 'out', images: [], isError: false, structured: null },
              durationMs: 1,
              startedAt: 0,
              children: null
            }
          }
        ],
        sidechain: false
      },
      {
        id: 'c',
        index: 2,
        speaker: 'system',
        timestamp: 0,
        parts: [
          {
            kind: 'system',
            subtype: 'turn_duration',
            text: 'Turn took 4s',
            detail: '',
            durationMs: 4000
          }
        ],
        sidechain: false
      }
    ];
    vi.spyOn(chat, 'messagesFor').mockImplementation(async (ids) =>
      messages.filter((entry) => ids.has(entry.id))
    );
    index.onRowClick(index.rows.value[2], click({ ctrlKey: true }));
    index.onRowClick(index.rows.value[0], click({ ctrlKey: true }));
    index.onRowClick(index.rows.value[1], click({ ctrlKey: true }));
    const markdown = await index.exportText();
    expect(markdown.indexOf('## user')).toBeLessThan(markdown.indexOf('## assistant'));
    expect(markdown).toContain('> thinking: plan\n> more');
    expect(markdown).toContain(
      '**Bash**\n\n```json\n{\n  "command": "ls"\n}\n```\n\n```\nout\n```'
    );
    expect(markdown).toContain('## system');
    index.exportForm.value = 'plain';
    expect(await index.exportText()).toContain(
      '[user] 2023-11-14T22:13:20.000Z\n\nhello **there**'
    );
    index.exportForm.value = 'jsonl';
    const jsonl = await index.exportText();
    expect(jsonl.split('\n').map((line) => (JSON.parse(line) as SessionLog.Message).id)).toEqual([
      'a',
      'b',
      'c'
    ]);
    expect(ChatExport.Class.text(messages, 'plain')).toContain('thinking: plan\nmore');
    expect(ChatExport.Class.text(messages, 'plain')).toContain('Bash {\n  "command": "ls"\n}\nout');

    const save = vi.spyOn(Index.Class, 'saveFile').mockImplementation(() => {});
    await index.download();
    expect(save).toHaveBeenCalledWith(jsonl, 'chat-selection.jsonl');
    expect(index.exportLabel).toBe('Export');
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await index.copyMarkdown();
    expect(writeText).toHaveBeenCalledWith(markdown);
    expect(index.copyLabel).toBe('Copied');
    writeText.mockRejectedValueOnce(new Error('denied'));
    await index.copyMarkdown();
    expect(index.copied.value).toBe(false);
    unmount();
  });
});
