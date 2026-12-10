# Agent Feature Review

The reviewed Jira items are:

- Agent User Management
- Forgot and Reset Password
- Agent Profile Management
- Agent Login

The main finding is:

> Agent login and password reset are mostly implemented. Agent profile management is only partly implemented. The "Agent User Management" item, as described in Jira, is not fully implemented because it sounds like a field verification-agent workspace, not just normal real estate agent account management.

## 2. Quick Status Table


| Jira Feature              | Current Status        | Completion Estimate | Short Explanation                                                                                                         |
| ------------------------- | --------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Agent User Management     | Not fully implemented | 25%                 | Admin can verify agents, and agents can manage listings, but there is no full field-agent assignment workspace.           |
| Forgot and Reset Password | Mostly implemented    | 80%                 | Forgot password, OTP, reset password, and password-changed email flow exist. Needs QA and security review.                |
| Agent Profile Management  | Partly implemented    | 45%                 | General profile UI exists and onboarding can create agent records, but agent-specific profile editing is not fully wired. |
| Agent Login               | Mostly implemented    | 75%                 | Login works and redirects agents, but onboarding route is blank, and some dashboard queries look inconsistent.            |




## 3. Agent User Management



### Description

> It bridges the gap between field operations and legal registry records, acting as a first mobile-first workspace where field surveyors and verification agents receive assignments, cross-reference coordinates, and securely upload findings from the ground.



### My Understanding

This feature is not just "real estate agent account management."

Based on the description, this is closer to a **field verification-agent workspace**. It sounds like a tool for people who physically inspect properties.

The user should be able to:

- receive assigned verification jobs
- see property and legal registry details
- compare property coordinates
- visit the property location
- upload findings from the ground
- upload photos, documents, notes, and evidence
- submit a verification report
- allow admin to review the field report



### What Exists Now

The codebase has some related pieces:

- Admin agent verification page
- Admin verify-agent API route
- Agent dashboard
- Agent property listing routes
- Admin validation and vetting pages
- Property validation jobs
- Property coordinate fields
- Document/image validation routes
- Vetting report route

Related files:

- `app/(dashboard)/admin/agents/page.tsx`
- `app/api/admin/verify-agent/route.ts`
- `app/(dashboard)/agent/page.tsx`
- `app/(dashboard)/admin/validation/vetting/page.tsx`
- `app/(dashboard)/admin/validation/vetting/[id]/page.tsx`
- `app/api/admin/validation/vetting/route.ts`
- `app/api/admin/validation/vetting/[id]/route.ts`
- `app/api/admin/reports/vetting/route.ts`
- `prisma/schema.prisma`



### What Is Missing

The full Jira feature is not complete yet.

Missing pieces:

- No dedicated mobile-first field workspaceJiraJiraJira
- No clear field verification-agent role
- No assignment model for assigning vetting jobs to field agents
- No field-agent task list
- No "accept assignment" or "start inspection" flow
- No GPS check-in/check-out flow
- No secure ground report upload flow
- No field evidence upload flow connected to a vetting task
- No offline-first support
- No clear legal registry cross-reference workflow
- No end-to-end admin review of submitted field findings



### Important Code Concern

The current admin agent verification page queries fields like:

- `verification_status`
- `license_certificate_url`

But the current Prisma `agents` model mainly has:

- `verified`
- `verification_date`
- `license_number`
- `agency_name`
- `specialization`
- `phone`
- `bio`
- `photo_url`

This suggests the admin agent verification UI and the current schema may not fully agree. That should be checked before building more on top of it.

### What This Feature Will Require

Database work:

- Add a `field_agents` or `verification_agents` model, or extend the current users/agents model carefully.
- Add a `vetting_assignments` model.
- Add fields like assigned admin, assigned field agent, due date, status, check-in time, check-out time, GPS coordinates, notes, report files, and evidence media.
- Add audit logs for assignment changes and submitted findings.

Backend/API work:

- Create APIs to assign vetting jobs.
- Create APIs for field agents to list assignments.
- Create APIs to upload inspection evidence.
- Create APIs to submit findings.
- Create APIs for admins to approve/reject/reopen field reports.

Frontend work:

- Build mobile-first field-agent dashboard.
- Build task detail page.
- Build map/coordinate comparison view.
- Build photo/document upload UI.
- Build field report form.
- Build submit/review flow.

Security work:

- Add role checks for field agents.
- Prevent field agents from seeing jobs not assigned to them.
- Protect uploaded evidence.
- Log important actions.
- Add file size/type validation.JiraJira

Testing work:

- Test assignment creation.
- Test field-agent access control.
- Test upload flow.
- Test report submission.
- Test admin review.



### Completion Estimate

25%

Why:

- The project has vetting/admin foundations.
- It has agents and validation concepts.
- But the actual mobile field-agent assignment workspace is not there yet.



### Recommended Jira Breakdown

This item is too broad as one ticket. It should be split into smaller tickets:

1. Define field verification-agent role and permissions.
2. Add vetting assignment database model.
3. Build admin assignment flow.
4. Build field-agent assignment list.
5. Build field-agent assignment detail page.
6. Add coordinate comparison view.
7. Add evidence upload flow.
8. Add field report submission.
9. Add admin review of field reports.
10. Add tests for assignment permissions and status transitions.



## 4. Forgot and Reset Password



### Jira Description

> Enable agents who have forgotten their password to securely request a password reset and create a new password through the approved recovery process.



### My Understanding

This means an agent should be able to:

- go to forgot password
- enter their email
- receive a reset code or reset link
- verify the reset request
- set a new password
- get redirected back to login
- log in with the new password



### What Exists Now

This feature is mostly implemented.

Implemented pages:

- `app/(auth)/forgot-password/page.tsx`
- `app/(auth)/forgot-password/ForgotPasswordClient.tsx`
- `app/(auth)/otp/page.tsx`
- `app/(auth)/otp/OtpClient.tsx`
- `app/(auth)/reset-password/page.tsx`
- `app/(auth)/reset-password/ResetPasswordClient.tsx`

Implemented API routes:

- `app/api/auth/forgot-password/route.ts`
- `app/api/auth/verify-reset-otp/route.ts`
- `app/api/auth/password-changed/route.ts`

Implemented behavior:

- User enters email on forgot password page.
- System sends a reset email.
- Reset email includes a recovery link and a 6-digit OTP-style code.
- OTP is verified through the reset OTP API.
- User creates a new password.
- Password strength rules are checked.
- User is signed out after password change.
- User is redirected back to login.
- A password-changed notification email is attempted.



### What Is Missing or Needs Review

This flow is strong, but still needs QA and security review.

Needs review:

- Confirm it works for agents specifically, not just all account types.
- Confirm it works with Supabase recovery sessions in staging/production.
- Confirm the email template works through Resend.
- Confirm the reset code expiry works correctly.
- Confirm invalid and expired links show friendly errors.
- Confirm the same flow works when opened from mobile email clients.
- Confirm rate limiting to stop abuse.
- Confirm logs do not leak reset tokens.



### What This Feature Will Require

Before marking complete:

- Test with an actual agent account.
- Test wrong email.
- Test wrong OTP.
- Test expired OTP.
- Test expired recovery link.
- Test password strength validation.
- Test successful reset and login.
- Confirm emails are delivered using Doppler env values.
- Add automated tests for the reset flow.



### Completion Estimate

80%

Why:

- The UI and backend flow exist.
- The security approach is thoughtful.
- The remaining work is mostly testing, production verification, rate limiting, and agent-specific QA.



### Recommended Jira Breakdown

If the Jira ticket needs implementation tasks:

1. QA forgot password flow with agent account.
2. QA OTP verification and expired code behavior.
3. QA reset password session handling.
4. Add rate limiting.
5. Add tests for forgot/reset password flow.
6. Confirm Resend email delivery in staging.



## 5. Agent Profile Management



### Jira Description

> User story: As a registered real estate agent, I want to review and update my profile information so that my account details remain accurate and up to date.



### My Understanding

An agent should be able to:

- view their profile
- update personal details
- update phone number
- update profile photo
- update agency name
- update license number, if allowed
- update specializations
- update bio
- update WhatsApp/contact details
- save changes
- see the updated data on their profile and dashboard



### What Exists Now

The codebase has some pieces for this.

Implemented:

- General profile page
- Edit profile page
- Shared profile settings form
- Profile image upload component
- Profile API for getting and updating general profile fields
- Agent onboarding component
- Onboarding hook that can create an `agents` record
- Agent model in Prisma

Related files:

- `app/(dashboard)/profile/page.tsx`
- `app/(dashboard)/profile/edit/page.tsx`
- `components/patterns/forms/ProfileSettingsForm.tsx`
- `components/onboarding/AgentOnboarding.tsx`
- `lib/hooks/useOnboarding.ts`
- `app/api/profile/route.ts`
- `prisma/schema.prisma`



### What Is Missing

This is not complete as an agent-specific profile management feature.

Main gaps:

- The edit profile page renders `ProfileSettingsForm` without passing `userType="agent"`.
- The form does not have a real save handler wired from the page.
- The general profile API only updates `profiles` fields like `full_name`, `phone`, and `bio`.
- There is no clear agent profile update API for agent-specific fields.
- There is no clear loading of current agent data into the form.
- There is no update flow for `agency_name`, `license_number`, `specialization`, `whatsapp`, `photo_url`, or `years_experience`.
- There is no clear rule for whether verified fields like license number can be edited after approval.
- There is no approval flow if an agent changes sensitive verification details.



### What This Feature Will Require

Database/business rules:

- Decide which fields agents can edit freely.
- Decide which fields require admin re-verification.
- Decide whether license number can be changed after verification.
- Decide whether agency name changes should trigger review.

Backend/API work:

- Add or extend an agent profile API.
- Load both `profiles` and `agents` data.
- Update general profile fields in `profiles`.
- Update agent-specific fields in `agents`.
- Add validation for Nigerian phone numbers and license/company data.
- Add audit logging for sensitive changes.

Frontend work:

- Make profile edit page role-aware.
- Pass `userType="agent"` into the form for agent users.
- Pre-fill the form with current agent data.
- Wire the save button to a real API call.
- Show success/error states.
- Show verification status.
- Show warning when changing sensitive fields.

Testing work:

- Test agent can update basic profile fields.
- Test agent can update professional fields.
- Test non-agent cannot update agent fields.
- Test changing sensitive fields triggers the correct status.
- Test profile image upload.



### Completion Estimate

45%

Why:

- The UI shell exists.
- Agent onboarding and agent model exist.
- But ongoing agent profile editing is not fully connected.



### Recommended Jira Breakdown

1. Create `GET /api/agent/profile`.
2. Create `PUT /api/agent/profile`.
3. Make profile edit page role-aware.
4. Pre-fill profile form with agent data.
5. Wire save action to API.
6. Add verification rules for sensitive fields.
7. Add tests for agent profile update.



## 6. Agent Login



### Jira Description

> Enable registered agents to securely authenticate and access their account and role-specific dashboard.



### My Understanding

An agent should be able to:

- open the login page
- enter email and password
- authenticate securely
- be recognized as an agent
- be redirected to the agent dashboard
- be blocked from admin-only pages
- be sent to onboarding if agent setup is incomplete
- log out safely



### What Exists Now

This is mostly implemented.

Implemented:

- Login page
- Login form
- Email/password sign-in
- Agent role detection
- Redirect to `/agent`
- Redirect to `/onboarding` when agent onboarding record is missing
- Agent dashboard route
- Agent dashboard loads profile and agent details
- Agent property pages exist

Related files:

- `app/(auth)/login/page.tsx`
- `app/(auth)/login/LoginClient.tsx`
- `app/(dashboard)/agent/page.tsx`
- `app/(dashboard)/agent/properties/page.tsx`
- `app/(dashboard)/agent/properties/new/page.tsx`
- `app/(dashboard)/agent/properties/[id]/edit/page.tsx`
- `lib/auth.ts`
- `lib/supabase/middleware.ts`
- `proxy.ts`



### What Is Missing or Needs Review

This feature is not fully clean yet.

Issues to review:

- The login page redirects incomplete agents to `/onboarding`, but `/onboarding` currently returns `null`.
- Agent dashboard role protection is commented out in the code.
- Agent dashboard uses `receiver_id` for inquiries, but the current Prisma inquiry model uses `owner_id` and `sender_id`. This may mean inquiry stats will not work correctly.
- The "List Property" button points to `/agent/list-property`, but the existing route appears to be `/agent/properties/new`.
- Agent login should be tested against real Supabase user metadata and the `users.role` table.
- Session middleware should be tested for protected routes.



### What This Feature Will Require

Before marking complete:

- Fix or wire `/onboarding`.
- Re-enable proper agent role protection.
- Confirm role source: Supabase metadata vs `users.role`.
- Fix dashboard route links.
- Fix or confirm inquiry query fields.
- Test login as agent, owner, admin, and normal user.
- Test direct access to `/agent` when not logged in.
- Test direct access to `/agent` as non-agent.
- Add automated tests for role redirects.



### Completion Estimate

75%

Why:

- Login exists and handles agents.
- Agent dashboard exists.
- But onboarding redirect and dashboard permission/query issues need fixing.



### Recommended Jira Breakdown

1. QA agent login with real agent account.
2. Fix `/onboarding` page for incomplete agents.
3. Re-enable agent-only dashboard protection.
4. Fix agent dashboard links.
5. Fix or confirm inquiry query fields.
6. Add route protection tests.



## 7. Recommended Priority

I would prioritize the tickets like this:

1. Agent Login
2. Forgot and Reset Password
3. Agent Profile Management
4. Agent User Management

Reason:

- Agent login must work before anything else.
- Password reset supports login recovery.
- Profile management improves account quality.
- Agent user management, as described, is a larger field-operations feature and should be broken down properly before implementation.



## 8. Best Way To Explain This To Product

Simple version:

> Login and password reset are mostly built. Agent profile management has some UI and data structure, but it still needs proper save/update wiring for agent-specific fields. The Agent User Management item is bigger than normal account management. It describes a mobile field-work system for verification agents, assignments, coordinates, and ground reports. That part is not fully built yet and should be split into smaller tickets.



## 9. Main Engineering Notes



### Do not treat all agent features as one feature

There are at least two different meanings of "agent" here:

- Real estate agent: lists and manages properties.
- Field verification agent: inspects properties and submits vetting reports.

These should be separated in product and engineering language.

### The onboarding route is important

Agent login already checks if the agent has completed onboarding. If not, it redirects to `/onboarding`.

But `/onboarding` currently returns nothing.

That means incomplete agents may get a blank page after login.

### Agent profile editing needs proper API support

The current profile API is mostly for general profile fields.

Agent profile management needs to update both:

- `profiles`
- `agents`



### Field assignment needs its own data model

The Jira "Agent User Management" description needs assignment tracking.

This should not be forced into the current `agents` table without thinking through the roles properly.

## 10. Final View

The agent area has a good base, but it is not finished.

What is strong:

- Login
- Password reset
- Agent dashboard foundation
- Agent listing routes
- Agent onboarding component
- Admin agent verification action

What needs work:

- Onboarding route
- Agent profile edit flow
- Agent-specific profile API
- Dashboard route protection
- Field verification-agent assignment system
- Vetting evidence upload and review flow

The biggest product decision needed is whether "agent" means only real estate agents, or also field verification agents. If both exist, they should be treated as separate roles with separate workflows.