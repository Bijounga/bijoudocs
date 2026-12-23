// Hand-written release notes, shown once in a "What's new" popup the first
// time the app launches on a newer version than it last recorded. Add an
// entry here as part of shipping any version you want users to actually
// notice — silent bumps (an unlisted version) are simply skipped over.
export const CHANGELOG = {
  '0.5.17': [
    'Fixed idea nodes sometimes getting deleted while typing in a different node',
    'Fixed multi-node drags on the mind map accidentally selecting text instead of moving',
    'Idea node text boxes now grow with what you write, instead of a fixed size',
    'Idea node titles can be bolded, and their text can be hidden — good for marking beats',
    'Select multiple mind-map nodes and press Ctrl+Shift+E to link them in a chain',
    'Right-click multiple selected nodes to align, snap to grid, or space them evenly',
    'More contrast on mind-map nodes and their text',
    'Misspelled words now show real spelling suggestions on right-click'
  ],
  '0.5.18': ['Fixed the "what\'s new" popup not showing up on the update that introduced it'],
  '0.5.19': [
    'Fixed a real bug: the app could silently reset your storage folder back to the default on launch, breaking sync with other devices',
    'Save status is now always visible next to the title (like Google Docs), not just a brief flash — and it now shows for mind-map edits too',
    'New "Save now" button forces an immediate save and checkpoint',
    'New "History" panel lets you see and restore earlier saved versions of a script yourself',
    'Right-click a script in the library to reveal its file, or change where scripts are stored'
  ],
  '0.5.20': [
    'Fixed idea-node title bolding not being visible on some systems',
    'Fixed dragging on the mind-map canvas sometimes highlighting the whole page instead of just selecting nodes',
    'Fixed the save-status text jumping the toolbar around every time it updated',
    'Checklist, bookmarks, timestamps, and pinned panels now remember whether you left them open or closed',
    'Improved spellcheck suggestion setup — still tracking down one report that it doesn\'t show on right-click yet'
  ],
  '0.5.21': [
    'Actually fixed the save-status toolbar jumping this time — the previous fix only covered one of two things that were shifting it',
    'A small red debug box will appear in the corner after any right-click, temporarily, to help track down the spellcheck suggestions issue — safe to ignore or dismiss, nothing is sent anywhere'
  ],
  '0.5.22': [
    'Spelling suggestions now show up right at the top of the normal right-click menu on a misspelled word, instead of trying to pop a separate menu — removed the debug box now that this is in'
  ],
  '0.5.23': [
    'New "Outline" tab: a flattened, editable list of everything on the mind map, in one linear reading order — sections follow the main thread if you\'ve set one, then any other connected threads, then anything not yet connected'
  ],
  '0.5.24': [
    'Fixed a real bug: rebinding a keyboard shortcut never actually saved — it silently reset back to default on every relaunch, not just after an update',
    'Fixed backspacing at the start of a sentence with a blank line above it: it now just closes the gap, instead of welding the sentence onto the blank line and running them together'
  ],
  '0.5.25': [
    'Actually fixed the blank-line backspace bug this time — the previous fix targeted the wrong kind of blank line (between two separate lines, not a line break inside one)',
    'Still chasing why spellcheck suggestions aren\'t showing up on right-click — added a temporary debug line at the top of the right-click menu to help track it down, safe to ignore'
  ],
  '0.5.26': [
    'Possible fix for the spellcheck suggestions bug — Electron needed an explicit flag to actually report misspelled words, not just underline them. Kept the debug line for one more round in case there\'s more to it',
    'New: split view for the Outline tab too, same idea as the mind map — see the script and the flattened outline side by side',
    'Fixed Mac updates leaving behind a growing pile of old installer files in Downloads — each update now cleans up the previous one\'s leftover .dmg first'
  ],
  '0.5.27': [
    'The zoom controls now affect the Outline tab too, not just the script'
  ],
  '0.5.28': [
    'Mind-map node cards now grow to fit a long title instead of truncating it',
    'You can now delete a node right from the Outline tab — if it was connected to something before and after it, those two get auto-connected so the thread stays continuous'
  ],
  '0.5.29': [
    'Actually fixed the mind-map title cut-off this time — a real CSS bug (a flexbox default that quietly refuses to shrink text) was still overriding the last fix',
    'New "Recenter" button on the mind map — fits every node on screen at once if you\'ve panned or zoomed away and lost your place',
    'New search box on the Outline tab',
    'Outline text boxes now grow with what you write, instead of needing to be manually resized',
    'A closed/collapsed section no longer reads out its lines in the Teleprompter — its title still shows, greyed out, so it\'s clear it was skipped on purpose'
  ],
  '0.5.30': [
    'New chapter nodes for the mind map — a label + a number (e.g. "The Desert" #1) that group everything connected to them into their own named section in the Outline tab, without needing to connect to each other',
    'New right-click items and keybinds to select everything connected to a node — after it, before it, or both directions at once — handy for grabbing a whole thread to move or delete'
  ],
  '0.5.31': [
    'New "resume point" marker — right-click a line in the script (or use the bookmark icon on an Outline item) to mark where you left off. The script one shows up in the Teleprompter too, jumping straight to it on open instead of always starting at the top'
  ],
  '0.5.32': [
    'Chapter sections in the Outline now show a small marker between each numbered instance (#1, #2, #3…), and a closing marker once the whole chapter\'s content ends'
  ],
  '0.5.33': [
    'Fixed a real visibility bug on the mind map: connections not part of the highlighted main thread were nearly invisible — they were using the exact same color as the canvas\'s own background dots'
  ],
  '0.5.34': [
    'New "Resume" button in the toolbar, plus a keybind, that jumps straight to your resume point — the script\'s if you\'re in the script, the Outline\'s if you\'re in the Outline',
    'New keybind to mark a resume point too, so you don\'t need the right-click menu or the bookmark icon — works on the line your cursor is in, or whichever Outline item you\'re editing'
  ],
  '0.5.35': [
    'Fixed the Resume button/keybind in split view (script + Outline side by side) — it now jumps to whichever side you were actually working in, instead of always assuming the Outline'
  ],
  '0.5.36': [
    'New synonym lookup — select a word (or just put your cursor in one) and find synonyms via a new line button, a keybind, or "Find synonyms" in the right-click menu. Click a result to swap it in',
    'Needs an internet connection — it looks words up online, nothing is bundled offline'
  ],
  '0.5.37': [
    'Fixed "Find synonyms" in the right-click menu looking up the wrong word — it now correctly uses whatever you had selected, instead of sometimes falling back to the first word in the line'
  ],
  '0.5.38': [
    'Fixed spelling suggestions never showing up on right-click — they were relying on an Electron mechanism that turned out to never reliably deliver them. Now looked up the same way as synonyms, over the internet, so this actually works',
    'Also needs an internet connection now, same as synonym lookup — the red squiggly underlines themselves are unaffected and still work offline'
  ],
  '0.5.39': [
    'New Teleprompter "Notes" toggle — shows each line\'s note in small italics right underneath it, instead of having to leave the Teleprompter to check',
    'New Teleprompter width slider and left/center/right alignment buttons, so the reading column doesn\'t have to stay fixed and narrow',
    'New Teleprompter font picker — a preset list of common fonts, plus a "Load all fonts" button that (with your permission) lists every font installed on your PC'
  ],
  '0.5.40': [
    'New Theme tab (in the right-hand panel, next to Keys) — 6 color themes: Dark (the original), MacBook Light, Fable (aged parchment), Earthen (a dim medieval tavern look), High Contrast, and Monochrome',
    'New "Page contrast" toggle in the Theme tab — gives the script column (and the Outline) its own background instead of blending into the canvas, like a page sitting on a desk. On by default',
    'Zoom level (the % in the toolbar) is now remembered — and remembered per computer, so a Mac and a PC can each keep their own'
  ],
  '0.5.41': [
    'Fixed a real bug in the mind map: clicking empty canvas while editing a node\'s title or summary didn\'t actually finish editing it, which is why selecting, duplicating, or copy/pasting nodes right after could act on stale data',
    'Fixed a real bug in the mind map: two nodes placed close together could draw their connecting line backward, cutting through the card instead of reaching its edge — most noticeable in a mostly-horizontal layout',
    'Right-click empty space on the mind map to add a section, idea node (hover for your presets), or chapter node, right where you clicked',
    'New strikethrough for mind-map nodes and Outline items — right-click a node (or select several) or use the same Ctrl+Shift+X as line strikethrough. Purely visual, your section\'s real content is untouched. Now also toggleable directly from the Outline',
    'The mind map now remembers where you left off — pan and zoom position is saved per script',
    'New "Dictionary" section in the Keys tab — see every word you\'ve added to the dictionary, and forget any of them',
    'Right-clicking an already-remembered word now offers "Remove from dictionary" instead of "Add" — and fixed a real bug where "Add to dictionary" could silently fail to actually save the word'
  ],
  '0.5.43': [
    'Idea nodes can now take on real flowchart shapes — rectangle, diamond, parallelogram, or rounded pill — click the shape icon in a node\'s header to change it anytime',
    'Idea node presets now bundle a shape along with their label and color, so e.g. a "Decision" preset can always come out as a yellow diamond',
    'The mind map\'s right-click "Add idea node" menu now shows each preset\'s actual shape instead of a plain dot'
  ],
  '0.5.44': [
    'Fixed a real bug: a diamond or parallelogram idea node could clip its own title, and its shape-picker menu could open invisible/unclickable — shapes are now a purely decorative backdrop that never covers your actual text or controls',
    'Idea nodes get a second, independent color swatch for their fill (defaults to white) — separate from the existing accent color, which now just controls the title and border/outline',
    'Fixed a real bug: dragging inside the color picker could push hundreds of undo steps for one color change, so a single Ctrl+Z only undid a tiny sliver of it — one drag is now one undo step'
  ],
  '0.5.45': [
    'Fixed a real bug: a diamond or parallelogram idea node with more than a line or two of text showed a broken-looking fragment of its shape instead of a clean one (and the fill color looked wrong, blended from the accent color instead of your actual pick) — the shape is now a clean, fixed-size accent badge near the title, and the card\'s fill is always exactly the color you chose, no matter how much you write'
  ],
  '0.5.46': [
    'Fixed a real bug: the shape-picker menu could get hidden behind a diamond/parallelogram node\'s own accent badge again, unclickable — same underlying cause as a fix from earlier today, reintroduced by the very next fix\'s own CSS. Sorry about the back-and-forth on this one'
  ],
  '0.5.47': [
    'Rewrote how diamond/parallelogram idea nodes show their shape: it\'s now a plain colored strip that takes up real space above the title, instead of a layer sitting behind the header/text — which kept either getting covered by the text box below it or clipped along with the shape-picker menu. The strip can\'t be covered or clipped by anything now, since nothing else occupies its space',
    'A new idea node\'s fill color now defaults to match your current theme instead of always starting white'
  ],
  '0.5.48': [
    'Mind-map connections are now real right-angle wires instead of straight diagonal lines — select one and drag its grip to reroute it anywhere, like Figma/Lucidchart\'s connectors',
    'Removed the small "×" on a selected connection — delete it with Delete/Backspace instead, freeing up the spot for the new reroute grip',
    'Idea, section, and chapter nodes all get a subtle shadow now so they read as cards sitting on the canvas rather than flat rectangles, and the idea-node color swatches got a bit more definition',
    'Selection now has a soft glow to go with its existing outline'
  ],
  '0.5.49': [
    'Fixed a real bug: a new connection\'s default route could cut straight through an unrelated node sitting between its two ends — connections now automatically route around any node in the way',
    'Diamond idea nodes read as an actual diamond now, not a flat sliver, and pill nodes no longer balloon into a big blob on anything longer than a single short line'
  ],
  '0.5.50': [
    'Diamond and parallelogram idea nodes are redesigned: no title field anymore, just centered text that grows or shrinks to fit what you type',
    'Click a diamond or parallelogram node to reveal a resize handle if you want to make it bigger than its text alone needs'
  ],
  '0.5.51': [
    'Fixed the new diamond/parallelogram idea node text sitting off-center instead of centered in the shape'
  ],
  '0.5.52': [
    'Idea node color swatches: a small reset button appears next to a swatch once you\'ve picked a custom color, to clear it back to the default'
  ],
  '0.5.53': [
    'Teleprompter: click a line, note, or tag to edit it right there — no need to leave and go back to the regular editor',
    'Teleprompter: click a section heading to open or close it without leaving the teleprompter'
  ],
  '0.5.54': [
    'Mind map got a visual polish pass: sleeker rounded cards, a colored status dot next to each title, cleaner sans-serif type, idea-node body text now flows directly on the card instead of a separate boxed field, and a subtle graph-paper grid instead of dots on the canvas'
  ],
  '0.5.55': [
    'New "Hide outlines" button in the mind map toolbar turns off each idea node\'s colored border for a calmer look — the small status dot stays colored either way',
    'Every mind-map node (sections, idea nodes, chapters) can now be resized by dragging its edges when selected, not just the small corner handle diamond/parallelogram nodes had — dragging a side changes just that dimension, and it\'s separate from the connector dots so making a connection still works exactly the same'
  ],
  '0.5.56': [
    'Mind-map nodes can now be resized diagonally too — drag a corner (not just an edge) to change width and height together',
    'Fixed "Hide outlines" (and "Hide summaries") not actually being remembered — they only lived in memory before, so closing the app right after toggling one silently reverted it',
    'Toolbar toggle buttons (like "Hide outlines") read calmer when active — less of a bright cyan glow',
    'Mind-map canvas background is back to the original dot pattern — the graph-paper line grid from 0.5.54 is gone',
    'New "Midnight" theme — same accent colors as Dark, every surface just a notch darker'
  ],
  '0.5.57': [
    'Five new themes: MS-DOS (Windows 95 chrome), Frutiger Aero, Frutiger Aero Dark, Vaporwave, and Y2K Chrome — each with its own wallpaper, buttons, panels, mind-map look, and font',
    'The window title bar now matches your theme — BijouDocs draws its own, including themed minimize/maximize/close buttons',
    'Mind-map nodes snap into alignment with each other while you drag them, so connections line up straight — hold Alt to drag freely',
    'Fixed the teleprompter being unreadable (dark text on black) in light themes and light custom themes',
    'Fixed an empty gap between the Checklist and Bookmarks panels',
    'Keyboard focus is now visible, and scrollbars, buttons, and corners got a polish pass across the app'
  ],
  '0.5.58': [
    'Archive finished scripts — hover a script in the library (or right-click it) and hit the archive icon. Archived scripts move to a collapsible "Archived" group, stay fully editable, and come back with one click',
    'Leaner toolbars: the topbar, map toolbar, inspector tabs and side rails are now icon buttons, so the topbar fits on one row',
    'Hover any button for a description — tooltips now match your theme (including a classic yellow one in MS-DOS) and show keyboard shortcuts',
    'Focus, Teleprompter, Map, Outline and Resume moved down to the right end of the tab bar',
    'Long help paragraphs are gone — explanations live behind small "?" icons, and the built-in shortcuts are now a searchable list',
    'Mac: updates now download in the background and install with one click on "Restart to update" — no more dragging into Applications (starting with the update after this one)'
  ],
  '0.5.59': [
    'Five new themes: Minecraft (real dirt, buttons and fonts), Terraria (the Andy font and biome backdrops), Windows XP, Y2K Gunmetal (from Bijou Footage), and Doodle Club (from Bijou Doodle)',
    'Background variations — pick a theme, then choose its backdrop from the thumbnails underneath it. Every wallpaper theme has several: Windows 7 and Vista for Frutiger Aero, aurora for Aero Dark, game scenes for Minecraft and Terraria, sunset grids for Vaporwave, diamond plate and carbon for the Y2K themes, and doodles, notebook, graph, dot-grid and legal-pad paper for Doodle Club',
    'Each theme remembers which background you picked',
    'Fixed bundled fonts being blocked from loading'
  ],
  '0.5.60': [
    'New Tiki theme: a koa-wood title bar and topbar, a bamboo tab bar, woven lauhala side panels, cream pages trimmed in koa, and carved tiki-sign headings',
    '17 Tiki backgrounds to pick from — totem walls, beach and tiki-bar photos, hibiscus and monstera, two aloha-shirt prints, and cabin interiors and plank walls'
  ],
  '0.5.61': [
    'The mind map’s "Fit every node" button now really fits every node — it can zoom out as far as it needs to (down to 2%), so a long script no longer lands you in empty space',
    'Fixed map nodes that lost their position piling up in the top-left corner far from everything else — they now move to just below the rest of your map'
  ],
  '0.5.62': [
    'Fixed the mind map’s Add section and Add chapter buttons making a node you couldn’t see — it landed in the far top-left corner and threw off zooming and Fit every node. New nodes now appear in the middle of your view',
    'New button in the mind map toolbar (Ctrl+Shift+A) hides the topbar, tab bar and timeline, leaving just the map and its toolbar — press it again to bring them back'
  ],
  '0.5.63': [
    'New Footage tab in the right-hand panel (film-strip icon): your Bijou Footage notes and markers, read straight from Bijou Footage — filter by text and by colour, search, and resize the text',
    'Pick one of your Bijou Footage edit sections to see its notes timed in the cut, just like Footage’s Edit list',
    'Click any note to jump Bijou Footage right to it — the recording in Review, or the section in Edit (opens Bijou Footage if it isn’t running; needs Bijou Footage 0.9.3)',
    'Drag the right-hand panel’s left edge to make it wider or narrower (double-click to reset)',
    'Hide just the script library on the left with the new tab-bar button or Ctrl+Shift+Q',
    'Terraria theme: the bars and panels now step from light to dark instead of all being one blue'
  ],
  '0.5.64': [
    'The Add idea node shortcut now opens its menu right at your mouse on the mind map — pick with the arrow keys and Enter, a click, or a number, and the node appears where your cursor was',
    'Right-click 2+ selected mind-map nodes to connect them (in the order you selected them, or by position) or disconnect them',
    'New Unlink shortcut (Ctrl+Alt+E) removes the connections between the selected nodes',
    'Fixed mind-map shortcuts bound to a single letter firing while you typed that letter in a node, summary or search box'
  ],
  '0.5.65': [
    'New notepad: a floating pad of ruled paper for throwaway notes — open it from the tab bar or map toolbar, or with Ctrl+Alt+N. Drag it anywhere, resize it, and put it away with the × (your notes stay)',
    'Pages: add tabs to the notepad, double-click one to rename it, close the ones you don’t need. Every script has its own notepad and its own pages',
    'Bold and italic in the notepad (Ctrl+B / Ctrl+I, or the buttons), a zoom for its text, and a button to turn the ruled lines off'
  ],
  '0.5.66': [
    'Chain idea-node presets: in Manage presets, each preset has a “then add” choice — spawn a But and a Therefore comes along right below it, already linked. Chains can run several presets long, and one undo removes the whole set',
    'Works from every way of adding a preset: the toolbar menu, the keyboard menu at your cursor, and right-click on the map. Chained presets show what they bring along, like “But → Therefore”'
  ],
  '0.5.67': [
    'The mind map now remembers where you were — it reopens at the same position and zoom for each script, even after you quit and relaunch. (It used to lose its place every time the app closed.)',
    'A map with nothing remembered yet, or whose remembered spot no longer shows any nodes, opens fitted to show everything instead of empty canvas'
  ],
  '0.5.68': [
    'Works with the new BijouDocs Tags panel for Premiere Pro: tags, notes, done-ticks, checklist to-dos, marker links and presets changed from Premiere now appear here live, without reopening the script',
    'Links from Premiere: “show in BijouDocs” buttons open this app straight at a line or section (and start it if it isn’t running). Open BijouDocs once after updating so Windows registers the link',
    'Launching BijouDocs while it’s already open now brings the open window forward instead of starting a second copy'
  ],
  '0.5.69': [
    'To-dos added from the Premiere panel now go into the section’s Checkpoints list instead of being added to your script text. A tag put on one shows as a chip, and it still counts toward that tag',
    'Turning a checkpoint into a script line, or moving a line into the checklist, now keeps its tag'
  ],
  '0.5.70': [
    'New right-click option on a script line: “Move to this section’s checkpoints”. It does what dragging the line onto the section’s checklist icon does, without the dragging, and opens the checkpoints so you can see it',
    'Moving a line into the checklist now keeps its note and done tick too (it used to drop them)'
  ],
  '0.5.71': [
    'Your Bijou Footage notes and markers now follow you to your other computer: the computer that runs Bijou Footage saves a copy of them (and your edit sections) into your BijouDocs folder, and BijouDocs on a computer without Footage — like your Mac — shows that copy in its Footage tab, updating as the other computer saves. It is read-only there; opening a note in Footage needs the computer that has the footage',
    'Premiere panel: choose which sections belong to which sequence, and BijouDocs keeps that choice when it merges the panel’s changes'
  ],
  '0.5.72': [
    'Fixed the Footage tab not showing your other computer’s notes on a computer that has its own Bijou Footage (like your Mac): it now shows both together — this computer’s projects and everything synced from the other one — instead of only its own. Synced notes are marked read-only and show which computer they came from'
  ],
  '0.5.73': [
    'Footage tab: flag a note as “where I stopped” (the bookmark icon on its right) and a bar pinned at the top of the tab jumps you straight back to it — switching to the right project and view, and clearing any filter that was hiding it. One flag per script, kept between sessions on this computer'
  ],
  '0.5.74': [
    'Outline: idea titles look editable now, and a dot-and-arrow button beside each one switches it to another preset (But, Therefore, …) — title, colour and shape together',
    'Minecraft theme: selected text has a lighter highlight, so it stays readable'
  ],
  '0.5.75': [
    'Outline: chapter headings (like “Eater”) are editable — rename one and every chapter of that name follows — and a chevron folds a chapter’s items away under its heading',
    'Fixed the “this script changed elsewhere” popup coming back on every launch: a stray backup copy of a script left in the scripts folder was being loaded as a second copy of it'
  ],
  '0.5.76': [
    'Add a section anywhere: hover the gap between two sections (or above the first) and click “+ Add section here” — no more adding at the bottom and reordering'
  ],
  '0.5.77': [
    'Fixed pasting over selected text in a line: it now replaces the selection instead of adding a copied line underneath. Copied lines only paste as lines while they are still what you copied last'
  ],
  '0.5.78': [
    'Ctrl+Z while typing now steps back a word at a time instead of wiping the whole line, and Redo (Ctrl+Shift+Z or Ctrl+Y) brings your text back',
    'Footage tab: notes show in full, no more “…” — readable on the Mac without opening Bijou Footage',
    'Mind map: dragged nodes snap centre-to-centre, so a node under another lines up in the middle',
    'Mind map: arrow keys move the selected nodes (Shift = bigger steps) when you are not typing'
  ],
  '0.5.79': [
    'Footage tab: highlight part of a note and copy it (Ctrl+C / Cmd+C) — clicking a note still jumps to it, but dragging across the text just selects it'
  ],
  '0.5.80': [
    'Mind map: Tab moves to the next connected node (Shift+Tab to the one before). If you were typing you carry on typing in it; if it was only selected, it is just highlighted and Enter starts typing (Esc stops)',
    'Mind map: Tab at the end of a chain opens the add-idea menu beside the node — pick with arrows and Enter, a number, or the mouse — and the new node is connected to the one you were on',
    'Mind map: right-click a misspelled word inside a node to get spelling suggestions, like on a script line'
  ],
  '0.5.81': [
    'Six new themes in the Theme tab, each with several backgrounds to pick from: Ink Wash (misty pine screens, paper, vermilion stamps), Cyanotype (white ferns on Prussian blue), Card Catalog (library drawers, typewriter text), Riso Zine (two-colour print), Spellbound (a candlelit school of magic, plus forest backgrounds) and Ronin (black ink, brush lettering, woodblock prints)'
  ],
  '0.5.82': ['The paper themes (Ink Wash, Cyanotype, Card Catalog, Riso Zine, Spellbound, Ronin) now show their faint paper grain, which was missing in 0.5.81'],
  '0.5.83': [
    'New Liquid Glass themes (light and dark): frosted, see-through panes over a photo or abstract background, with a Frosted slider in Settings > Appearance',
    'The mind map pans, zooms and drags much more smoothly, especially with lots of nodes',
    'Themes that are the same look in a different light now share one card with Variation pills (Light, Dark...) instead of separate cards',
    'New dark and light variations: Ink Wash Night, Cyanotype Paper, Card Catalog Walnut, Riso Zine Black, Spellbound Parchment, Ronin Paper, Windows XP Noir, Minecraft Deepslate, Terraria Day and Underground, Frutiger Aero Black'
  ],
  '0.5.84': ['Liquid Glass: dropdown lists (Footage project picker, Teleprompter font, mind map) are readable again instead of white with pale text'],
  '0.5.85': ['Ctrl+Shift+A (hide the top bars) now works in the script editor and outline too, with a small Show bars button in the title bar to bring them back'],
  '0.5.86': [
    'Comments on the script, like Google Docs: select text (or put the cursor in a line) and press Ctrl+Alt+M, or use the speech-bubble button on a line. The text gets a faint highlight and the comment floats in the page margin beside it — or as a small dot in split view. Reply, resolve or delete from the card or the new Comments tab',
    'Mind map: problems. Select idea nodes and press Ctrl+G to draw a labelled frame around them; nodes inside keep its colour on their links, the frame stretches to hold them, and you can fold it into one card, focus on it (dims the rest) or mark the node that ends it as the way out (Ctrl+Alt+G). The Outline nests what is inside a problem, and can tell it as one line',
    'The notepad can move out of the app window onto any monitor (the new button in its header). It stays part of the app: no taskbar button, and it minimises, restores and closes with the app',
    'Ctrl+Z now undoes each node drag on the mind map one at a time',
    'Holding Space to pan the mind map no longer sends you back to the script if you had just clicked the Map button'
  ],
  '0.5.87': ["If your scripts folder can't be reached at start-up (a synced drive such as Google Drive that isn't connected), BijouDocs now says so and offers Try again / Choose another folder / Use the default folder, instead of staying on 'Loading BijouDocs…' forever"],
  '0.5.88': [
    "Subsections: small headings inside a section, to separate events. Type ## and a space at the start of an empty line, use the H button on a line, the right-click menu, '+ Subsection', or Ctrl+Alt+H. Click the arrow (or press Ctrl+Enter in it) to fold the lines under it, which shows how many are inside; Backspace at the start of a heading turns it back into a normal line; dragging a heading moves its lines with it. Headings are left out of word counts and the teleprompter, and export as ###"
  ],
  '0.5.89': [
    "Minimal look: press Ctrl+Alt+K (or the leaf button in the top bar). Tags and section chips become outlines with the text in their own colour, the coloured bars down the left disappear, and the lines get a little more air. Everything still works",
    "You can now widen the script's page: drag its left or right edge (double-click an edge to reset). The text size stays the same, so lines can run longer. It can only grow into free room, so close a side panel to widen it further",
    "Zoom fixed: it now enlarges only the text, so the column no longer gets narrower as you zoom in. Ctrl+ +, Ctrl+ -, Ctrl+0 and Ctrl+scroll over the script zoom the text (60 to 200%) and no longer zoom the whole window"
  ],
  '0.5.90': [
    "Fixed misspelled words looking like a different, thinner font in the XP and DOS themes"
  ],
  '0.5.91': [
    "Ctrl+R no longer reloads the app and resets what's on screen (easy to hit by accident next to Ctrl+E and Ctrl+T). Ctrl+Shift+R and F5 still reload"
  ],
  '0.5.92': [
    'Typing is about three times faster in long scripts, and zooming, undo and unfolding sections are smoother',
    'The mind map opens sooner: the cards in view come first, then the rest',
    'Fixed the last word being lost if you typed it and closed the app right away. If a save fails while closing, the app now asks before it closes',
    'Your writing is now also saved about a second after you stop typing',
    'If the scripts folder goes away while the app is open (a synced drive disconnecting), the app keeps running and picks it up again when it is back',
    'Text uses the full width of the page. The buttons for a line now float in when you point at its right end, and hide while you type',
    'Ctrl+Z no longer spends presses on steps where nothing changed',
    'Section names on the timeline no longer overlap, checkboxes and color swatches fit dark themes, and the list of tagged lines sits on the page instead of the wallpaper'
  ],
  '0.5.93': [
    'New Flow mode: while you write, the line you are on stays in the middle of the screen and the other lines fade back. Scroll or move the mouse and everything comes back. Ctrl+Alt+F, or the new button beside Focus mode',
    'How strong the fade is: the Flow mode fade slider at the top of the Theme tab'
  ],
  '0.5.94': [
    'New Background blur slider in the Theme tab, under the background pictures. Only the picture blurs, and each theme remembers its own amount',
    'The dark versions of Windows XP, Minecraft and Frutiger Aero now stretch their picture to fill the window like the other themes'
  ],
  '0.5.95': [
    'New: a theme\'s background picture can be drawn with your script\'s own letters. Theme tab, under the background pictures: Draw with my script\'s letters',
    'The picture fills in from the bottom as you write, and the part still to be written shows faintly. Untick Fill in as I write to cover the whole window right away'
  ],
  '0.5.96': [
    'New: Whole video, at the bottom of the Categories tab. Your script as a circle: the ring is your sections, the dots are your tagged lines (hollow until done), the bars are your lines, and the red hand is where you are. Point at anything to read it, click to go there',
    'New: the teleprompter counts 3-2-1 before the text starts moving. Space or Escape calls it off, and the 3-2-1 button turns it off for good',
    'The teleprompter remembers its text size, speed, width, alignment, font and notes after a restart',
    'Jumping to a long section lands on its heading instead of in the middle of it',
    'Jumping to a line folded under a subsection heading unfolds it'
  ]
}

function parseVersion(v) {
  return String(v || '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0)
}

// True if `a` is a strictly newer semver than `b`.
export function isNewerVersion(a, b) {
  const pa = parseVersion(a)
  const pb = parseVersion(b)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const da = pa[i] || 0
    const db = pb[i] || 0
    if (da !== db) return da > db
  }
  return false
}

// Every changelog entry newer than `fromVersion` (exclusive) and no newer
// than `toVersion` (inclusive) — covers the case where auto-update or a
// manual Mac download jumps across more than one released version at once.
export function changelogSince(fromVersion, toVersion) {
  return Object.keys(CHANGELOG)
    .filter((v) => isNewerVersion(v, fromVersion) && !isNewerVersion(v, toVersion))
    .sort((a, b) => (isNewerVersion(a, b) ? 1 : isNewerVersion(b, a) ? -1 : 0))
    .flatMap((v) => CHANGELOG[v])
}
