export const INSTALLER_VERSION =
  typeof __AGENT_TOOLKIT_VERSION__ === "string"
    ? __AGENT_TOOLKIT_VERSION__
    : "0.0.0-dev";
