# Editing, Markdown & OT

Pure-Blood text editing utilities for browser DOM caret translation (UTF-16 <-> UTF-8), inline Markdown toggles/HTML, and Operational Transformation (`OtOp`) for real-time collaborative editing.

> **Why these live in `pkg/bite`:** Browser `<input>` and `<textarea>` selection offsets use UTF-16 code units, while Blood `str` uses UTF-8 bytes. Keeping UTF-16 splicing, inline Markdown formatting, and OT in `pkg/bite` lets both the WASM client and native server share one exact implementation with zero JS dependencies.

## UTF-16 / UTF-8 text editing

```blood
pub struct EditOp {
    pub at_u16: u32
    pub del_u16: u32
    pub ins: str
    pub prev_text: str
    pub sel_before: u32
    pub sel_after: u32
}

pub fn utf16_to_utf8(s: str, u16_off: u32) -> u64
pub fn utf8_to_utf16(s: str, byte_off: u64) -> u32
pub fn diff_utf16_edit(old_s: str, new_s: str, sel_before: u32, sel_after: u32) -> EditOp
pub fn apply_utf16_splice(s: str, at_u16: u32, del_u16: u32, ins: str) -> str
```

- `diff_utf16_edit` computes a minimal reversible `EditOp` for undo/redo stacks.
- `apply_utf16_splice` applies a UTF-16 splice directly to a UTF-8 `str` (handling multi-byte characters and surrogate-pair emoji safely).

## Inline Markdown editing & rendering

```blood
pub const STYLE_BOLD: u8 = 1u8
pub const STYLE_ITALIC: u8 = 2u8
pub const STYLE_STRIKE: u8 = 4u8
pub const STYLE_CODE: u8 = 8u8

pub struct InlineEditResult {
    pub text: str
    pub sel_start_u16: u32
    pub sel_end_u16: u32
}

pub fn toggle_inline_style(doc: str, raw_start_u16: u32, raw_end_u16: u32, bit: u8) -> InlineEditResult
pub fn toggle_slack_inline_style(doc: str, raw_start_u16: u32, raw_end_u16: u32, bit: u8) -> InlineEditResult
pub fn render_markdown_inline_html(line: str) -> str
pub fn render_slack_inline_html(line: str) -> str
```

- `toggle_inline_style` wraps or unwraps `**bold**`, `*italic*`, `~~strike~~`, or `` `code` `` around a UTF-16 selection and returns the remapped selection offsets.
- `toggle_slack_inline_style` / `render_slack_inline_html` use Slack-compatible mrkdwn (`*bold*`, `_italic_`, `~strike~`, `` `code` ``).
- For complete multi-block documents (headings, lists, fenced code, tables), see `bite.render_markdown_doc`.

## Operational Transformation (`OtOp`)

```blood
pub enum OtSeg { Retain(u32), Insert(str), Delete(u32) }
pub struct OtOp { pub segs: Vec<OtSeg> }

pub fn OtOp.empty() -> OtOp
pub fn OtOp.is_noop(op: OtOp) -> bool
pub fn ot_diff(old_doc: str, new_doc: str) -> OtOp
pub fn ot_apply(doc: str, op: OtOp) -> str
pub fn ot_transform(a: OtOp, b: OtOp) -> (OtOp, OtOp)
pub fn ot_transform_cursor(cursor_u16: u32, remote: OtOp) -> u32
pub fn ot_encode(op: OtOp) -> str
pub fn ot_decode(wire: str) -> Option<OtOp>
```

- `ot_diff` builds a compact `OtOp` from an edit.
- `ot_transform(local, remote)` returns `(local_prime, remote_prime)` so concurrent edits converge to identical documents on every peer (demonstrated in [Collaborative Editor](/collab) and [Sigma](/sigma/)).
- `ot_transform_cursor` shifts a local caret offset across an incoming remote edit so typing never jumps.
- `ot_encode` / `ot_decode` serialize `OtOp` cleanly for HTTP/SSE transport.

## Related

- `Cx`, `DomRef`, `bite.render_markdown_doc`, `bite.raw_html`
