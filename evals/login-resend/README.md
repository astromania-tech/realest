# Login verification resend eval

Run `npm run eval:login-resend` to check that resend is offered only for the
unconfirmed-email response and that hosted, local, rate-limit, and delivery
outcomes are described accurately. The deterministic pass threshold is 1.0.

The user-visible outcome is that an unconfirmed account can proceed through the
correct environment-specific verification path, while other sign-in failures
do not suggest sending email.
