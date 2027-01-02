export const HUD_COVER_SELECTORS: readonly string[] = [
  ".ui-side",
  ".ui-minimap",
  ".ui-help-toggle",
  ".ui-speed",
];

export const TIP_COVER_SELECTORS: readonly string[] = [
  ...HUD_COVER_SELECTORS,
  ".ui-hud-hint",
  ".ui-toast",
  ".ui-alert-banner",
];
