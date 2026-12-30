---
id: ui-state-accessibility
category: languages-and-frameworks
activation:
  kind: paths
  patterns:
    - '**/*.{tsx,jsx,html,css,scss,mdx}'
    - '**/*.component.ts'
---

# UI State and Accessibility

Keep UI state predictable and interactions accessible. Follow the repository's framework and component conventions.

- Give state a clear owner. Keep shareable navigation state in the URL where appropriate, server data in the existing data-fetching layer, and transient interaction state close to the component that owns it.
- Derive display values from existing state rather than storing redundant copies. Use separate state when values have independent lifetimes, such as a draft search term and its debounced query.
- Prefer semantic HTML and native controls. Ensure interactive elements have accessible names, keyboard operation, visible focus, sufficient contrast, appropriate media alternatives, and reduced-motion support.
- Associate form labels and validation errors with their inputs. Expose relevant expanded, selected, sorted, disabled, and loading states. Preserve or restore meaningful focus after dialogs, navigation, and dynamic content changes.
- Make loading, empty, error, and success states distinguishable. Use explicit boolean conditions where implicit rendering could produce unintended output, such as `0` from a JSX count expression.
- For conditional JSX rendering, use `condition && <Component />` when content is either shown or omitted. Use a ternary when both outcomes render meaningful UI. Avoid nested ternaries; extract complex conditions into named variables or explicit branches. Ensure conditions are boolean to prevent unintended rendering of values such as `0`.