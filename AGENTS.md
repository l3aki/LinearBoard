# Design and Figma

LinearBoard is a Kiro Crew app. Its design lives in the [Kiro Crew Design System](https://www.figma.com/design/A5PtNx7iW2uPYLUNMMtOza) Figma file, page `Experiments`. The code is the source of truth; Kiro Crew's `/Users/l3aki/Desktop/Dev/kirocrew/KiroCrew/website/DESIGN.md` ("Design source (Figma)") is the full rule list.

## Before you change the UI

- Update the design in Figma first. Any change to a screen, component, state or UI text starts there: settle the content with Baki, draw it, and wait for his approval. Write no code before the design is approved.
- After approval, make the code match the approved design.

## Rules when you design in Figma

- Every design is the code, 1-1. Each size, padding, gap, radius, colour, font size, line height, icon and text string comes from the source (class names, tokens in `/Users/l3aki/Desktop/Dev/kirocrew/KiroCrew/src/styles/`, i18n strings). Read the component before you draw it and write its source file into the Figma component's description. Never measure a screenshot. If a value is not in the code, ask Baki.
- Every number comes from a Figma variable: padding, gap, radius, stroke, width, height, font size, line height, opacity. Colour comes from the `Color` collection, by alias. No raw values; if no variable fits, ask.
- No masks. No wrapper frames or groups that add nothing. A background is the container frame's own fill, stroke, radius and effects; never a separate layer behind content.
- Components first: look in `02 Components` and use the existing component (an icon-only button is `Icon button`). Build a missing one there, with states as variants.
- Icons are instances of the existing `Icon/<lucide-name>` components, coloured through their own vector paint with a variable. Never draw or type an icon by hand; brand marks come from the brand's own SVG.
- Use text styles and effect styles for type and shadow.
- Show a new state or variant at component level and on one example screen only.
- Draw runtime data with plausible example data and say in your report that it is invented.
- Check light and dark, the default theme first. UI text uses en-US spelling.
- After you change Figma, check it with a screenshot or node read and confirm it exists before you report it done.
