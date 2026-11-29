import { z } from 'zod';
import { getEnv } from '../config/env.js';
import {
  inspectSmtpConfiguration,
  sendMailMessage,
  verifySmtpConnection,
} from '../shared/mail/mailer.js';

function writeLine(stream: NodeJS.WriteStream, text: string): void {
  stream.write(`${text}\n`);
}

async function runEmailDiagnostic(): Promise<void> {
  const env = getEnv();
  const recipientArg = process.argv[2]?.trim() || process.env.SMTP_TEST_TO?.trim() || '';
  const status = inspectSmtpConfiguration();

  writeLine(process.stdout, '--- Revotek ERP SMTP Diagnostic ---');
  writeLine(process.stdout, `Host: ${status.host || '(not set)'}`);
  writeLine(process.stdout, `Port: ${status.port}`);
  writeLine(process.stdout, `Secure TLS: ${status.secure}`);
  writeLine(process.stdout, `Auth configured: ${status.hasAuth ? 'yes' : 'no'}`);
  writeLine(process.stdout, `Sender: ${status.fromAddress || '(not set)'}`);

  if (!status.valid) {
    writeLine(process.stderr, 'SMTP configuration issues:');
    for (const issue of status.issues) {
      writeLine(process.stderr, ` - ${issue}`);
    }
    process.exit(1);
  }

  const parsedRecipient = z.string().email().safeParse(recipientArg);
  if (!parsedRecipient.success) {
    writeLine(
      process.stderr,
      'Missing or invalid recipient email. Usage: pnpm --filter @revotek/api email:test <recipient@example.com>',
    );
    process.exit(1);
  }

  writeLine(process.stdout, 'Verifying SMTP TLS & authentication handshake...');
  await verifySmtpConnection();
  writeLine(process.stdout, 'SMTP handshake verified.');

  writeLine(process.stdout, `Sending diagnostic test email to ${parsedRecipient.data}...`);
  await sendMailMessage({
    to: parsedRecipient.data,
    subject: 'Revotek Elevators ERP — SMTP Diagnostic Test',
    text: `SMTP test succeeded from ${env.NODE_ENV} environment at ${new Date().toISOString()}.`,
    html: `<p><strong>Revotek Elevators ERP</strong> SMTP diagnostic email succeeded at ${new Date().toISOString()}.</p>`,
  });

  writeLine(process.stdout, 'Test email delivered successfully.');
}

runEmailDiagnostic().catch((err) => {
  const safeMessage = err instanceof Error ? err.message : 'SMTP diagnostic failed';
  writeLine(process.stderr, `Diagnostic failed: ${safeMessage}`);
  process.exit(1);
});
