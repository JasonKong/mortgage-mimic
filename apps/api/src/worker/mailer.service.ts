import { Injectable } from '@nestjs/common';
import { createTransport } from 'nodemailer';

@Injectable()
export class MailerService {
  private readonly transport = createTransport({
    host: process.env.SMTP_HOST ?? 'localhost',
    port: Number(process.env.SMTP_PORT ?? 1025),
    secure: false,
  });

  async send(to: string, subject: string, text: string) {
    await this.transport.sendMail({ from: process.env.MAIL_FROM ?? 'no-reply@mimic.test', to, subject, text });
  }
}
