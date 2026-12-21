import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEnvConfig } from '../src/server/config/env';
import {
  buildDecisionEmailContent,
  createSmtpTransport,
} from '../src/server/services/notification-service';

test('decision emails include the agent outcome and leave details', () => {
  const content = buildDecisionEmailContent({
    recipientEmail: 'agent@example.test',
    recipientMatricule: 'MAT-0102',
    agentName: 'Camille Laurent',
    leaveRequestId: 7,
    decision: 'reject',
    leaveTypeLabel: 'Congé payé',
    startDate: '2027-02-08',
    endDate: '2027-02-10',
    workingDays: 3,
    remainingBalance: 24,
    comment: 'Période déjà couverte.',
  });

  assert.equal(content.eventType, 'request_rejected');
  assert.match(content.subject, /refusé/);
  assert.match(content.bodyText, /Camille Laurent/);
  assert.match(content.bodyText, /Période déjà couverte/);
});

test('missing SMTP configuration fails delivery instead of reporting a false success', async () => {
  const config = loadEnvConfig({
    NODE_ENV: 'production',
    SESSION_SECRET: 'test-secret-with-more-than-thirty-two-characters',
    MYSQL_PASSWORD: 'test-only',
  });
  const send = createSmtpTransport(config);

  await assert.rejects(
    send({ to: 'agent@example.test', subject: 'Décision', bodyText: 'Votre demande a été traitée.' }),
    /SMTP/,
  );
});
