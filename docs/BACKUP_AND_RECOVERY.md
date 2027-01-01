# Backup and Recovery

No backup or restore status has been verified.

Before production:

- Enable Supabase point-in-time recovery or backups.
- Document retention and recovery objectives.
- Test a restore in a separate environment.
- Back up environment secrets in an approved secret manager.
- Keep migrations in version control.
- Document application deployment rollback.
- Do not reset or restore production destructively without authorization.
