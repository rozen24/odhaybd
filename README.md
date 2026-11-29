
  # Online bookstore platform

  This is a code bundle for Online bookstore platform. The original project is available at https://www.figma.com/design/1SIBF3IO72XwX8nJbUdQk5/Online-bookstore-platform.

  ## Running the code

  Run `npm i` to install the dependencies.

  Run `npm run dev` to start the development server.

  ## Production checkout OTP

  Configure `OTP_SECRET` with a unique random value of at least 32 characters, set
  `SMS_PROVIDER` to `bulksmsbd` or `smsnetbd`, and provide that provider's
  credentials as shown in `.env.example`. `SMS_PROVIDER=dev` is local-only and
  is rejected in production. Apply database migrations during deployment with
  `npm run prisma:migrate:deploy`.
  