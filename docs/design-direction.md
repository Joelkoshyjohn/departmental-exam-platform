# Design direction: study folio

Departmental Exam Preparation Platform uses a study folio as its visual model: a clear page, a strong left edge, and visible steps from examination to paper to result. The public site has a confident photographic opening; the student and administrator areas use the same type, controls and colors with quieter surfaces.

## Tokens

| Role | Value | Use |
| --- | --- | --- |
| Navy | `#102a5b` | Navigation, primary headings, focused workspaces |
| Blue | `#2058bd` | Actions and active states |
| Ink | `#10213c` | Reading text |
| Muted | `#526681` | Supporting text |
| Canvas | `#f6f9ff` | Application background |
| Line | `#dce5f4` | Group boundaries and tables |

Manrope carries English headings and interface text. Noto Sans Malayalam, with Nirmala UI fallback, carries Malayalam content at natural spacing and a more generous line height. Spacing uses 4, 8, 12, 16, 24 and 32 pixel increments. Layouts keep copy left aligned and give paper review a compact, scrollable table.

The opening layout pairs a single strong statement with the existing study photograph. A narrow route graphic names the actual learning sequence. The catalog explorer uses a category list and detail pane, because the relationship between a package and an examination is the information the student needs to understand. It shows backend data and explains an empty category without inventing content.

Motion follows user actions: a selected category changes the detail pane, buttons respond to a press, and dialogs enter briefly. Reduced motion disables these transitions. Timed mock examinations have no decorative animation. Review status and saving feedback must come from the server, not optimistic decoration.

The public hero receives the strongest styling; student and administrator pages prioritize scanning and action. This avoids repeating the same card treatment in every context.
