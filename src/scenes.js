// -----------------------------------------------------------------------------
// Scene action handlers (manifest `scene_actions`, Gladys 5.1+). Only one:
// reboot the router ("every Monday at 4:00"), and only when "Allow commands"
// is ticked in the configuration. Failures are thrown (shown in red).
// -----------------------------------------------------------------------------

export const SCENE_ACTIONS = {
  async reboot_router(hub) {
    await hub.reboot();
    return undefined;
  },
};
