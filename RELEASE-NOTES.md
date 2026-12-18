# Recipe Vault 2.0.9 production
Promoted working preview to root Pages URL. Duplicate published preview removed after production verification; pre-release snapshot retained on rollback branch. One-time local v1 data migration into v2 preserves preview copies on ID conflicts, images and shopping. Original database and cloud settings retained; cloud vaults not automatically migrated. Storage may differ between browser and installed PWA. Rollback branch: backup-before-v2-production-20261217. No new hosting costs.


## Shared-vault security update
Preserves the owner's existing Firebase rules, vault code, recipes and shopping sync without introducing email authentication. Adds validated Firebase requests, private share links, explicit connection confirmation, non-destructive bulk updates and session-only Gemini keys with header-based API requests. No paid service or automatic database rule deployment.
