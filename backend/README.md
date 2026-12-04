# HARI V2 backend contract

Install `hari-v2.sql` once in an approved, separate Supabase project. Do not apply it to the shared legacy backend. The migration is additive, transactional, contains no credentials, and does not migrate any current learner data. Keep the existing application serving its existing backend until the new portal has passed an isolated review. Expose `public` only; never add `hari_private` to Data API schemas. The browser uses its own authenticated Supabase session and the project's publishable key, never a secret key.

## Bootstrap

1. Configure Supabase Auth email confirmation, trusted redirect URLs and the application origin. Review an appropriate mail provider before sending real invitations. No magic links or other email delivery are automated by this SQL.
2. Via the authorized project administrator, create the first Auth user, insert the studio, then insert a `hari_members` row for that Auth user and studio with `role = 'trainer'`; do not derive roles from user-editable metadata. Studio slugs are unique. Neither a newly authenticated account nor an invitation may mint a trainer role.
3. For testing, use artificial users in two studios. Remove or disable the test accounts before accepting real people. Review project API grants, security advisors, backup/restore and retention before enabling the front end.
4. The invitation is a one-use bearer capability with a 48-hour expiry. Share it only with the intended recipient, preferably in a URL fragment, and do not save or log the token. The database stores only its SHA-256 digest. The recipient signs in to their own account and redeems the token. Their initial display name is «Alumno»; use `hari_set_display_name` to replace it.

## Contract

RPCs return a JSON object unless indicated. Business error identifiers are carried in the PostgREST error message; `P0002` means missing or unauthorized (intentionally identical), and `22023` means an operation is not valid in the current state.

| RPC | Scope | Output |
|---|---|---|
| `hari_book(p_session_id)` | Client in that session's studio | `{id,status}`: confirmed or waitlisted; an existing active booking remains unchanged |
| `hari_cancel(p_booking_id)` | Booking owner or trainer of that studio | `{id,status:"cancelled"}`; attended bookings cannot be cancelled |
| `hari_attend(p_booking_id)` | Trainer of that studio; confirmed booking | `{id,status:"attended",pass_consumed,remaining_sessions,already_applied}`; optional pass, no debit on retry |
| `hari_cancel_session(p_session_id)` | Trainer of that studio; upcoming, not attended | `{id,status:"cancelled",affected}`; soft-cancels and notifies without deleting |
| `hari_create_invite(p_studio_id)` | Trainer of that studio | `{token,expires_at}` |
| `hari_accept_invite(p_token)` | Any signed-in recipient with a valid token | `{studio_id,role}` |
| `hari_read_notice(p_notice_id)` | Notice owner | Boolean |
| `hari_set_display_name(p_studio_id,p_display_name)` | Own existing membership | Boolean |

- Members: `trainer` or `client`. Sessions: `individual` (exactly one place) or `group`. Bookings: `confirmed`, `waitlisted`, `cancelled`, `attended`.
- Trainers can read their studio roster, sessions, bookings, passes, templates, assignments and workout logs. They can write their studio brand (name, color, optional HTTPS logo URL), sessions, manual passes, templates and assignments; direct edits cannot change a record's owner or studio. Session capacity cannot go below filled places. Raising capacity or cancelling an occupied place moves the earliest eligible people out of the waitlist and creates in-app notices. No SMS, email, payments or external integrations are triggered.
- Attendance applies at most one manual credit from the earliest-expiring available pass, and can be marked without a pass if payment occurred elsewhere. Expiry is evaluated at the session's start. No automatic checkout exists.
- Clients see their own booking, passes, assignments, exercise logs and notifications, plus their studio's schedule and brand. They cannot see the other clients' bookings or roster. Their own workout writes are append-only. A weekly-only check-in has `assignment_id:null`, `sets:[]` and a short `week_note`; do not collect health, injuries, diagnoses or other sensitive information. A routine entry links their own assignment and can contain sets and repetitions. Both JSON array fields are bounded.
- Test data and SQL fixture accounts must never be published to production. Establish backup/retention/access deletion separately, after policy review. The schema deliberately blocks destructive deletes from browser sessions.

## Activación verificada del titular

`hari-owner-activation.sql` añade una activación de un solo titular y
comprueba el correo confirmado por Auth, no los datos de perfil.
El administrador registra la dirección del titular en la tabla privada
solo en el proyecto dedicado. Al titular se le indica
`/studio.html?activar=1`; él mismo crea la cuenta y confirma su correo.
No se conceden permisos a otros usuarios autenticados sin invitación.
El correo inicial y el proyecto no deben incorporarse a la migración.
