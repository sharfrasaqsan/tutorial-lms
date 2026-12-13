# MODULE 11: RESPONSIVE DESIGN & ACCESSIBILITY

Follow the PARENT PROMPT rules (including the plain-language report at the end).

## RESPONSIVE (zero layout errors)
- Viewport matrix, portrait and landscape: 320x568, 360x640, 375x667, 390x844, 414x896, 768x1024, 820x1180, 1024x768, 1280x720, 1440x900, 1920x1080, 2560x1440.
- For EVERY page and state (modals, dropdowns, tables, forms, empty, error, long-content), assert automatically: no horizontal scroll (scrollWidth <= clientWidth), no overflow/clipping/overlap, tap targets at least 44x44px, input font at least 16px, readable line length, navigation (hamburger/drawer/tabs) works by touch and keyboard, tables usable on mobile, images scale without layout shift (CLS < 0.1), sticky/fixed elements do not cover content or inputs when the keyboard opens, safe-area insets respected, correct viewport meta, no zoom blocking.
- Also test: 200% zoom, increased text size, orientation change, dark mode, reduced motion, print stylesheet, long text/translations, and multi-script text (Unicode/Indic fonts render without missing glyphs).
- Do NOT use screenshots or visual-regression images. Prove layout correctness only with automated measurements (element sizes, positions, overflow checks, scroll width) and report the results as numbers and pass/fail.

## ACCESSIBILITY (WCAG 2.2 AA)
- Run axe on every page and state at mobile, tablet and desktop: zero critical, serious or moderate violations.
- Keyboard-only walkthrough of every flow: focus order, visible focus, no traps, Escape closes modals, focus restored.
- Landmarks, headings, labels, error association, live regions, colour contrast, touch targets, reduced motion. Make sure MFA and CAPTCHA flows are accessible.
- In the plain report, describe problems in terms of real people ("someone using a screen reader could not tell what this button does", "a phone user had to scroll sideways to read the table"). Also give me a 10-minute manual checklist to open the site on my own phone and laptop and look for anything that feels off.
