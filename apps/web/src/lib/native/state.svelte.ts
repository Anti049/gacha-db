// Shared state of the native extras (12B.6), read by the title bar and the update notice in the root layout.
export const native = $state({
	/** True inside the Tauri app on Windows, macOS or Linux (the title bar and tray exist only there). */
	desktop: false,
	/** A downloaded app update waiting for a restart. */
	update: null as null | { version: string; install: () => Promise<void> },
});
