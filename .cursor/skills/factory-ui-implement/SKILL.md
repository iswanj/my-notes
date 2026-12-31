---
name: factory-ui-implement
description: Implement factory UI work from a merged spec, including layout, interaction, and accessibility. Use when a factory issue is labeled factory:ui and the state is coding or qa-failed.
---

# Implement factory UI

1. Follow `factory-implement` first.
2. Match the existing App Router and Tailwind patterns.
3. Cover loading, empty, and error states named in the spec.
4. Keep interactive pieces in Client Components and data loading in Server Components.
5. Check keyboard access, labels, and contrast for new controls.
6. For focus moves after **New Note**, delete, or dialog close: focus from a mount effect on the target control once it is in the tree; do not assume `requestAnimationFrame` is enough if parent state updates are wrapped in `startTransition`.
7. For folder/note trees: dark Notion-like chrome under `src/components/notes/`; distinct **Add folder** / **Add note** with `aria-label`; chevron expand/collapse; active note row styling (`aria-current` or equivalent); mobile drawer below `md`.
8. Inline rename: `Pencil` edit icon right-aligned; `stopPropagation`/`preventDefault` so activating edit does not select the note; Enter/Escape/blur per spec.
9. Verify the changed screens in the browser before opening or updating the PR.
