export const DEFAULT_KEYBINDS = {
  bold: 'ctrl+b',
  italic: 'ctrl+i',
  underline: 'ctrl+u',
  color: 'ctrl+shift+h',
  tagLine: 'ctrl+shift+t',
  clearTag: 'ctrl+shift+u',
  noteLine: 'ctrl+shift+n',
  clearNote: 'ctrl+shift+d',
  focusMode: 'ctrl+shift+f',
  toggleSidebar: 'ctrl+shift+q',
  toggleScratchpad: 'ctrl+alt+n',
  hideTags: 'ctrl+shift+g',
  hideNotes: 'ctrl+shift+j',
  newSection: 'ctrl+shift+s',
  strike: 'ctrl+shift+x',
  search: 'ctrl+/',
  tabBack: 'ctrl+shift+[',
  tabForward: 'ctrl+shift+]',
  checklistToggle: 'ctrl+shift+k',
  selectLine: 'ctrl+shift+l',
  newTake: 'ctrl+shift+r',
  bookmark: 'ctrl+shift+b',
  mapAddSection: 'ctrl+shift+m',
  mapHideBars: 'ctrl+shift+a',
  mapToggleSummaries: 'ctrl+shift+y',
  mapAddIdeaNode: 'ctrl+shift+i',
  duplicate: 'ctrl+d',
  mapLinkNodes: 'ctrl+shift+e',
  mapUnlinkNodes: 'ctrl+alt+e',
  mapSelectDownstream: 'ctrl+shift+.',
  mapSelectUpstream: 'ctrl+shift+,',
  mapSelectConnected: 'ctrl+shift+/',
  addComment: 'ctrl+alt+m',
  subsection: 'ctrl+alt+h',
  toggleMinimal: 'ctrl+alt+k',
  flowMode: 'ctrl+alt+f',
  mapGroupProblem: 'ctrl+g',
  mapWayOut: 'ctrl+alt+g',
  markResumePoint: 'ctrl+shift+p',
  jumpToResumePoint: 'ctrl+shift+o',
  findSynonyms: 'ctrl+shift+w'
}

export const SHORTCUT_META = [
  { id: 'bold', label: 'Bold selected text', desc: 'Bolds the current selection inside a line.' },
  { id: 'italic', label: 'Italicize selected text', desc: 'Italicizes the current selection inside a line.' },
  { id: 'underline', label: 'Underline selected text', desc: 'Underlines the current selection inside a line.' },
  { id: 'color', label: 'Color selected text', desc: 'Cycles the selection through a small color palette.' },
  { id: 'strike', label: 'Strikethrough', desc: 'Strikes selected text, selected lines, a whole focused section, or selected mind-map nodes.' },
  { id: 'tagLine', label: 'Tag current line', desc: 'Opens the tag menu for the line your cursor is in. Arrows + Enter, or a number, picks a category.' },
  { id: 'clearTag', label: 'Clear tag', desc: 'Removes the category tag from the line your cursor is in.' },
  { id: 'noteLine', label: 'Note current line', desc: 'Opens (or closes) the note box for the line your cursor is in.' },
  { id: 'clearNote', label: 'Clear note', desc: 'Deletes the note (if any) from the line your cursor is in and closes it.' },
  { id: 'selectLine', label: 'Select current line', desc: 'Selects the line your cursor is in, as if you clicked its grip handle.' },
  { id: 'newTake', label: 'Record a new take', desc: 'Archives the current line text as a take and clears the line for a new version. Cycle takes from the layers icon.' },
  { id: 'bookmark', label: 'Bookmark current line', desc: 'Bookmarks (or unbookmarks) the line your cursor is in. Find them all in the Bookmarks panel in the right margin.' },
  { id: 'checklistToggle', label: 'Toggle checkpoints', desc: 'Opens or closes the checkpoints panel for the section you are currently in.' },
  { id: 'search', label: 'Search lines', desc: 'Opens the line-content search.' },
  { id: 'hideTags', label: 'Hide tags & categories', desc: 'Toggles whether tag pills and colored borders show.' },
  { id: 'hideNotes', label: 'Hide notes', desc: 'Toggles whether note boxes and the note icon show.' },
  { id: 'newSection', label: 'New section', desc: 'Inserts a section after the current one and focuses its title.' },
  { id: 'tabBack', label: 'Back a tab', desc: 'Returns to the tab you were viewing before.' },
  { id: 'tabForward', label: 'Forward a tab', desc: 'Goes forward again after going back.' },
  { id: 'focusMode', label: 'Toggle focus mode', desc: 'Hides the library and inspector panels.' },
  { id: 'toggleScratchpad', label: 'Show / hide the notepad', desc: 'Summons a floating notepad for throwaway notes on this script (one per script, saved automatically) — press again, or click its ×, to put it away. Your notes stay.' },
  { id: 'toggleSidebar', label: 'Hide the library', desc: 'Hides or shows just the script library on the left, keeping the inspector.' },
  { id: 'mapAddSection', label: 'Add section in mind map', desc: 'Adds a new section as a node, while the mind map is open.' },
  { id: 'mapHideBars', label: 'Hide top bars in mind map', desc: 'Hides the topbar, tab bar and section timeline while the mind map is open, leaving just the map toolbar. Press again to bring them back.' },
  {
    id: 'mapToggleSummaries',
    label: 'Toggle mind map summaries',
    desc: 'Hides or shows every beat summary in the mind map at once — or, if a node is selected, just that node’s summary.'
  },
  {
    id: 'mapAddIdeaNode',
    label: 'Add idea node in mind map',
    desc: 'Opens the idea-node menu while the mind map is open — press a number for a specific preset (or Blank), or Enter/click as usual.'
  },
  {
    id: 'duplicate',
    label: 'Duplicate selection',
    desc: 'Duplicates whatever is currently highlighted — selected lines, the line your cursor is in, a selected section, or (in the mind map) selected nodes.'
  },
  {
    id: 'mapLinkNodes',
    label: 'Link selected mind-map nodes',
    desc: 'With 2+ nodes selected on the mind map, connects them into one chain in selection order — one press instead of dragging each edge by hand.'
  },
  {
    id: 'mapUnlinkNodes',
    label: 'Unlink selected mind-map nodes',
    desc: 'With 2+ nodes selected on the mind map, removes every connection between them. Connections to nodes outside the selection stay.'
  },
  {
    id: 'mapSelectDownstream',
    label: 'Select everything after this node',
    desc: 'With a mind-map node selected, extends the selection to everything reachable by following its outgoing connections — handy before deleting or moving a whole downstream thread.'
  },
  {
    id: 'mapSelectUpstream',
    label: 'Select everything before this node',
    desc: 'With a mind-map node selected, extends the selection to everything reachable by following its incoming connections, upstream.'
  },
  {
    id: 'mapSelectConnected',
    label: 'Select everything connected to this node',
    desc: 'With a mind-map node selected, extends the selection to everything reachable in either direction — the whole connected thread it\'s part of.'
  },
  { id: 'flowMode', label: 'Flow mode', desc: 'While you write, the line you are on stays in the middle of the screen and the others fade back. Scroll or move the mouse to see everything again. How strong the fade is: Theme tab. Also a button beside Focus mode.' },
  { id: 'toggleMinimal', label: 'Minimal look', desc: 'Toggles a calmer look for the script: tags become outlines in their own colour, the coloured bars down the left disappear, and the chrome around the lines gets quieter. Everything still works. Also a button in the top bar.' },
  { id: 'subsection', label: 'Subsection heading', desc: 'Turns the line you are in into a small subsection heading inside its section (or back into a normal line). The lines after it, up to the next heading, belong to it: they sit a little to the right and fold away with the heading\'s arrow.' },
  { id: 'addComment', label: 'Comment on selected text', desc: 'With text selected in a line, opens a comment box for it, like in Google Docs. The text is highlighted; read, reply to and resolve comments in the Comments tab (the speech bubble).' },
  {
    id: 'mapGroupProblem',
    label: 'Group into a problem (mind map)',
    desc: 'With idea nodes selected, draws a problem frame around them (Enter on the frame dims everything else; Esc shows it all again). With nothing selected, adds an empty frame.'
  },
  {
    id: 'mapWayOut',
    label: 'Mark as the way out (mind map)',
    desc: 'With a node inside a problem frame selected, marks it as how that problem ends — the line that closes it. Press again to clear. A frame has one way out.'
  },
  {
    id: 'markResumePoint',
    label: 'Mark as resume point',
    desc: 'Marks the line your cursor is in (in the script) or the item you\'re editing (in the Outline) as where you left off — press again on the same one to clear it.'
  },
  {
    id: 'jumpToResumePoint',
    label: 'Jump to resume point',
    desc: 'Scrolls straight to your resume point — the script\'s if you\'re in the script, the Outline\'s if you\'re in the Outline.'
  },
  {
    id: 'findSynonyms',
    label: 'Find synonyms',
    desc: 'Looks up synonyms for the selected text, or the word your cursor is in — click one to swap it in.'
  }
]

export const COLOR_PALETTE = ['#4FD1C5', '#F2A65A', '#D46FB0', '#E2665B', '#7FA9F2', '#ECE9E2']

export function comboFromEvent(e) {
  const parts = []
  if (e.ctrlKey || e.metaKey) parts.push('ctrl')
  if (e.shiftKey) parts.push('shift')
  if (e.altKey) parts.push('alt')
  const key = e.key.toLowerCase()
  if (!['control', 'shift', 'alt', 'meta'].includes(key)) parts.push(key)
  return parts.join('+')
}
