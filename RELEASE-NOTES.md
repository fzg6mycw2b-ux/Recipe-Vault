# Recipe Vault 2.0.9 production
Promoted working preview to root Pages URL. Duplicate published preview removed after production verification; pre-release snapshot retained on rollback branch. One-time local v1 data migration into v2 preserves preview copies on ID conflicts, images and shopping. Original database and cloud settings retained; cloud vaults not automatically migrated. Storage may differ between browser and installed PWA. Rollback branch: backup-before-v2-production-20261217. No new hosting costs.

## Staged security update (not deployed)
Retains the production migration and single root application; adds Firebase account authorization, in-memory user API keys, public URL and response guards. See SECURITY-ROLLOUT.md. Existing cloud data and production rules are unchanged.
