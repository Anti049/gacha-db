// The three-step HoYoLAB sign-in, driven from the web app's Accounts page (form actions on the server).
// The password goes to the sidecar once and is never stored or logged here.
import { call } from './client';

export type LoginStep =
	| { status: 'done'; cookies: Record<string, string> }
	| { status: 'captcha'; login_id: string; mmt: Record<string, unknown> }
	| { status: 'email_code' | 'pending'; login_id: string };

export const loginStart = (email: string, password: string) =>
	call<LoginStep>('/login/start', { email, password }, 120_000);
export const loginCaptcha = (loginId: string, result: Record<string, string>) =>
	call<LoginStep>('/login/captcha', { login_id: loginId, result }, 120_000);
export const loginEmailCode = (loginId: string, code: string) =>
	call<LoginStep>('/login/email-code', { login_id: loginId, code }, 120_000);
