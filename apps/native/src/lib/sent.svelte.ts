// The last Update's result (12C.4), kept while the app runs so the banner and the Offline changes page agree.
import type { SendResult } from '@gp/offline';

export const lastSend = $state<{ result: SendResult | null; text: string | null }>({
	result: null,
	text: null,
});
