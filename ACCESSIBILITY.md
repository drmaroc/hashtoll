# Accessibility

hashtoll sits on forms people need to send: a sign-up, a contact form, a password reset. If the check gets in a
visitor's way, that visitor cannot send the form at all. So the check asks nothing of the person: no picture to read,
no sound to hear, no puzzle, no box to tick in the React and Angular components. The browser does the work while the
visitor fills in the form.

This document says what we aim for, what contributors are expected to do, how to tell us about a barrier, and what is
known not to work yet. It covers the browser packages (`@drmaroc/hashtoll`, `@drmaroc/hashtoll-react`,
`@drmaroc/hashtoll-angular`) and the documentation site. The Java packages have no user interface.

## Priorities

- **Nothing to solve.** The visitor never has to prove anything. The check runs on its own and takes a few seconds.
- **Status that people hear as well as see.** The React and Angular components show one line of status: working,
  ready, failed or expired. Screen readers announce it politely, without interrupting.
- **A way out when the check fails.** When the check fails, the components show a plain button to try again. It works
  with a keyboard like any other button.
- **No time pressure on the visitor.** When an answer expires before the form is sent, the components fetch a new one
  on their own. The visitor does not need to do anything.
- **The page's language and direction.** Every text comes from the application, in the page's language. Pages written
  right to left are supported (`dir`).
- **The page's own look.** The components bring no colors or fonts. The application styles them so that contrast and
  focus match the rest of the page.

Our goal is for the components to let a page meet WCAG 2.2 level AA. This is a goal, not a claim: no formal
evaluation has been done.

## Contributor expectations

A change that touches what a visitor sees, hears or does:

- uses native HTML elements (a `button` for an action, `role="status"` for status) before adding ARIA;
- keeps every text in labels the application can replace, and works right to left;
- adds no colors, animation or sound the application cannot turn off;
- keeps the browser tests (Playwright) finding elements by role and accessible name, as a person using assistive
  technology would;
- says in the pull request how it was checked: keyboard only, a screen reader (which one, and which browser), zoom to
  200 %.

## Reporting accessibility issues

Open an issue with the **Accessibility barrier** form:
[report a barrier](https://github.com/drmaroc/hashtoll/issues/new?template=accessibility.yml).

Tell us what you were trying to do and what happened. If you know them, add the browser, the operating system, and any
assistive technology you use, such as a screen reader, magnification, voice control or a switch. Screenshots and
recordings are welcome but not required. You never need to tell us about a disability.

If the form itself is in your way, start a conversation in
[Discussions](https://github.com/drmaroc/hashtoll/discussions) and describe the barrier in your own words.

### Severity

Maintainers set the severity when they look at the report. Reporters do not have to.

| Severity | What it means | Example |
| --- | --- | --- |
| Blocker | Someone cannot send the form at all | The retry button cannot be reached with a keyboard |
| Serious | Someone can send the form, but with a lot of effort or only with help | The status is never announced, so a screen reader user does not know when the form is ready |
| Moderate | Someone can send the form, but it is confusing or slow | The status is announced twice |
| Minor | A small inconvenience | An unclear default English text |

### How we respond

- We reply to every report within five working days.
- Blockers and serious barriers come before other work. When we cannot fix one quickly, we say so in the issue and
  suggest a workaround if there is one.
- We ask you to try the fix when it is ready, if you want to.
- The fix is listed in the release notes of the version that has it.

## Ownership and maintenance

The maintainers of this repository are responsible for accessibility. They triage barrier reports, review pull
requests against the expectations above, and review this document with each minor release.

## Supported environments

- **Browsers:** any current browser with Web Crypto and custom elements: Chrome, Edge, Firefox and Safari.
- **Tested automatically:** Chromium, in the browser tests run on every pull request.
- **Assistive technology:** the components use standard HTML and ARIA meant to work with screen readers such as NVDA,
  JAWS, VoiceOver and TalkBack. No combination of screen reader and browser has been tested regularly yet.
- **Input:** keyboard, pointer and touch. The components have nothing to drag or hover.

## Known limitations

- **JavaScript is required.** The check runs in the browser. A visitor who has JavaScript turned off cannot send a
  protected form. There is no other way through yet.
- **Slow devices wait longer.** Solving takes a few seconds, more on an older phone. The status says the check is
  running, but it does not show how far along it is.
- **The visible widget comes from another project.** With `@drmaroc/hashtoll` alone, the visitor sees the
  [ALTCHA](https://altcha.org) widget (version 3.9.0). Its accessibility is ALTCHA's: report barriers in it here too, so
  we can pass them on or work around them.
- **No automated accessibility checks.** The browser tests find elements by role, but no accessibility checker runs
  in CI.
- **The documentation site has not been evaluated.** It uses Docusaurus's standard theme.

## Feedback and improvements

Suggestions about this document or about how we work on accessibility are welcome in
[Discussions](https://github.com/drmaroc/hashtoll/discussions) or as a pull request. To report a barrier, use the
form above.
