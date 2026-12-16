# VIDEYA — Local Supabase Hardening, Backup & Recovery Procedure

This document defines the sanitized, reproducible procedure for running local Supabase safely on developer workstations and performing full backup/restore verification without weakening PostgreSQL RPC privileges or exposing local ports to the LAN.

---

## 1. Localhost-Only Startup & Port Exposure Prevention

Standard `supabase start` recreates Docker containers with wildcard `0.0.0.0` (IPv4) and `[::]` (IPv6) port bindings on the local gateway (`54321`), Postgres (`54322`), and Mailpit (`54324`).

Use the hardened startup wrapper instead of invoking raw `supabase start` directly:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\supabase\start-local-hardened.ps1 -ProjectId videya-local
```

### Security Controls Enforced by `start-local-hardened.ps1` + `rebind-loopback.mjs`
1. **Zero-Exposure Warm Restarts:** Inspects existing `supabase_db_<project>`, `supabase_kong_<project>`, and `supabase_inbucket_<project>` containers first. When all three already have `HostIp: 127.0.0.1`, it starts existing containers via Docker without invoking `supabase start`, eliminating transient LAN binding windows across reboots or container restarts.
2. **Volume Preservation:** Never passes `--no-backup` and explicitly verifies that attached Postgres Docker volume mounts (`Name => Destination`) before and after container wrapper recreation match identically.
3. **Kong Declarative Config Preservation:** Archives `/home/kong` prior to wrapper recreation and restores it immediately so CLI-injected Kong routes and certificates remain intact.
4. **Strict IPv4 & IPv6 Verification:** Runs both Docker Engine inspection (`node scripts/supabase/rebind-loopback.mjs --mode verify ...`) and host socket inspection (`Get-NetTCPConnection`) confirming zero listeners on `0.0.0.0` or `[::]` / `::` and requiring every listener to bind strictly to `127.0.0.1`.
5. **Fail-Closed Error Handling:** If hardening, volume parity, health check, or IPv4/IPv6 socket verification fails, the `catch` guard immediately stops `supabase_db_<project>`, `supabase_kong_<project>`, and `supabase_inbucket_<project>` so exposed listeners never remain active.

### Persistence Behavior
- `docker restart`: Preserves existing `127.0.0.1` bindings.
- `supabase stop` + `supabase start`: CLI wrapper recreation resets bindings back to `0.0.0.0` and `[::]`; always invoke `start-local-hardened.ps1` after CLI updates or recreations.

---

## 2. Backup & Restoration (Including Mandatory `SECURITY DEFINER` ACL Parity)

Keep all database dumps and pre-hardening container inspection specs inside Git-ignored temporary storage (`tmp/videya/backups/`), protected with host user ACLs, and **never** commit them to Git.

### Logical Backup Commands (Example Against Running `supabase_db_<project>`)

1. **Custom-format database dump (`auth`, `public`, `storage`, migrations):**
   ```powershell
   docker exec supabase_db_<project> pg_dump -U postgres -d postgres -Fc --no-owner --no-privileges -f /tmp/videya-db.dump
   docker cp supabase_db_<project>:/tmp/videya-db.dump .\tmp\videya\backups\videya-db.dump
   docker exec supabase_db_<project> rm -f /tmp/videya-db.dump
   ```
2. **Cluster roles / globals:**
   ```powershell
   docker exec supabase_db_<project> pg_dumpall -U postgres --globals-only > .\tmp\videya\backups\videya-globals.sql
   ```
3. **Companion `SECURITY DEFINER` RPC Privilege Manifest (Mandatory):**
   ```sql
   SELECT format(
     'REVOKE ALL ON FUNCTION %I.%I(%s) FROM PUBLIC, anon, authenticated, service_role;%s%s%s',
     n.nspname, p.proname, pg_get_function_identity_arguments(p.oid),
     CASE WHEN has_function_privilege('anon', p.oid, 'EXECUTE')
       THEN format(' GRANT EXECUTE ON FUNCTION %I.%I(%s) TO anon;', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid))
       ELSE '' END,
     CASE WHEN has_function_privilege('authenticated', p.oid, 'EXECUTE')
       THEN format(' GRANT EXECUTE ON FUNCTION %I.%I(%s) TO authenticated;', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid))
       ELSE '' END,
     CASE WHEN has_function_privilege('service_role', p.oid, 'EXECUTE')
       THEN format(' GRANT EXECUTE ON FUNCTION %I.%I(%s) TO service_role;', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid))
       ELSE '' END
   )
   FROM pg_proc p
   JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.prosecdef
   ORDER BY p.proname;
   ```

### Why the Companion `SECURITY DEFINER` ACL Restoration Step Is Required
Restoring a `pg_dump` alone causes Supabase `pg_default_acl` rules on `public` functions to grant `EXECUTE` back to `PUBLIC` / `anon` / `authenticated` for `SECURITY DEFINER` RPCs unless the exported `REVOKE ALL ... / GRANT EXECUTE ...` ACL manifest is executed immediately after `pg_restore`.

### Restoration Sequence (Isolated Verification Environment Recommended)
1. Apply `videya-globals.sql` to restore roles/grants cleanly.
2. Restore `videya-db.dump` via `pg_restore --exit-on-error --no-owner -U postgres -d postgres`.
3. **Immediately run the exported `fn-acls.sql` script** in the target database.
4. Confirm post-restore invariants:
   - Applied migration count matches expected baseline (`10/10` migrations).
   - `rowsecurity = true` on all public tables (`52/52`).
   - Query `has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE')` across all `public` `prosecdef` functions returns **`0` unintended exposures** (keeping only verified helper/trigger exclusions if applicable).
