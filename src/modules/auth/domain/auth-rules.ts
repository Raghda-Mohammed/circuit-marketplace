export const SIGNIN_LIMITS = { perIp: 30, pairFailures: 5, phoneFailures: 20, deviceFailures: 10, windowMinutes: 15, phoneWindowMinutes: 60 } as const;
export const OTP_LIMITS = { sendPerPhone: 3, sendPerPhoneDay: 10, sendPerIp: 10, failuresPerTarget: 10 } as const;
export const MFA_LIMITS = { failures: 5, windowMinutes: 15 } as const;
export const RESET_LINK_MINUTES = 60;

export const safeNext = (next: string) => /^\/(?:en|ar)(?:\/[\p{L}\d_-]+)*\/?$/u.test(next) && !/\/(auth|setup)(\/|$)/.test(next) ? next : "";
