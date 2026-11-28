import "dotenv/config";
import { and, count, eq } from "drizzle-orm";
import { db, pool } from "../src/db";
import { audit, recoveryCodes, sessions, settings, users } from "../src/db/schema";
import { hashPassword, normalizePhone } from "../src/modules/auth/infrastructure/session";

/**
 * Local owner recovery. Requires direct database credentials and is never reachable over HTTP.
 *  - Default mode resets the password of an existing, enabled administrator and revokes their sessions.
 *  - RECOVERY_CREATE_OWNER=1 creates a new administrator ONLY when the installed marketplace has no administrator
 *    left at all (every admin deleted or disabled). It can never add a second hidden administrator.
 * Both modes also reset administrator MFA (authenticator secret and recovery codes) so the owner re-enrolls on next sign-in;
 * this is how a lost authenticator phone is recovered. Every run writes an audit_log entry.
 */
async function main() {
  const phone = normalizePhone(process.env.RECOVERY_ADMIN_PHONE || ""), password = process.env.RECOVERY_NEW_PASSWORD;
  if (!phone || !password || password.length < 16 || password.length > 128) throw new Error("Set RECOVERY_ADMIN_PHONE (international format) and RECOVERY_NEW_PASSWORD (16 to 128 characters).");
  const passwordHash = await hashPassword(password);
  const mfaReset = { totpSecret: null, totpPending: null, totpLastStep: null, mfaEnabledAt: null };
  await db.transaction(async tx => {
    if (process.env.RECOVERY_CREATE_OWNER === "1") {
      const [installed] = await tx.select({ at: settings.installedAt }).from(settings).where(eq(settings.id, 1));
      if (!installed?.at) throw new Error("The marketplace is not installed; use the setup wizard instead of recovery.");
      const [admins] = await tx.select({ n: count() }).from(users).where(and(eq(users.role, "admin"), eq(users.enabled, true)));
      if (admins.n > 0) throw new Error("An enabled administrator already exists. Owner creation is only permitted when none remain.");
      const name = (process.env.RECOVERY_ADMIN_NAME || "").trim();
      if (name.length < 2 || name.length > 100) throw new Error("Set RECOVERY_ADMIN_NAME (2 to 100 characters).");
      const [owner] = await tx.insert(users).values({ name, phone, passwordHash, role: "admin" }).onConflictDoUpdate({ target: users.phone, set: { role: "admin", enabled: true, passwordHash, name, ...mfaReset } }).returning({ id: users.id });
      await tx.delete(sessions).where(eq(sessions.userId, owner.id));
      await tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, owner.id));
      await tx.insert(audit).values({ actorId: null, action: "owner.local-recovery.create", target: owner.id });
      console.log("Replacement owner account created because no enabled administrator remained. Prior sessions for that phone were revoked.");
      return;
    }
    const [owner] = await tx.update(users).set({ passwordHash, passwordChangedAt: new Date(), ...mfaReset }).where(and(eq(users.phone, phone), eq(users.role, "admin"), eq(users.enabled, true))).returning({ id: users.id });
    if (!owner) throw new Error("There is no enabled administrator with that phone number. If none remain, rerun with RECOVERY_CREATE_OWNER=1 and RECOVERY_ADMIN_NAME.");
    await tx.delete(sessions).where(eq(sessions.userId, owner.id));
    await tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, owner.id));
    await tx.insert(audit).values({ actorId: null, action: "owner.local-recovery", target: `${owner.id} password reset; MFA reset` });
  });
  console.log("Owner password reset and MFA cleared. All prior owner sessions were revoked; enroll a new authenticator at the next sign-in.");
}
main().catch((e) => { console.error(e instanceof Error ? e.message : "Recovery failed"); process.exitCode = 1; }).finally(() => pool.end());
