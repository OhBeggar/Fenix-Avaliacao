'use strict';

const path = require('node:path');
const nodemailer = require('nodemailer');
const { FIRST_ACCESS_CODE_MINUTES } = require('../constants');
const { publicBaseUrl } = require('../config');

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function emailLayout(body, footer, firstAccessHeader = '') {
  const header = firstAccessHeader || '<tr><td style="padding:20px;background:#8e2436;color:#fff;text-align:center;font-size:18px;font-weight:700">Fênix Dança de Salão</td></tr>';
  const cardColor = firstAccessHeader ? '#fffdf8' : '#fff';
  return `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:32px 16px;background:#fbf6f0;font-family:Segoe UI,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:${cardColor};border-radius:12px;overflow:hidden">
${header}
<tr><td style="padding:28px 24px;color:#2a1614;font-size:15px;line-height:1.55">${body}</td></tr>
<tr><td style="padding:16px;background:#f6ede5;text-align:center;color:#7b6a63;font-size:12px">${footer}</td></tr>
</table></td></tr></table></body></html>`;
}

const confirmationFooter = 'Sistema de Avaliação · Fênix Dança';
const firstAccessLogoId = 'marca@avali';

function buildFirstAccessEmail({ nome, codigo }) {
  const name = nome || 'Professor';
  const minutes = FIRST_ACCESS_CODE_MINUTES;
  const instructions = 'Digite o código na Área do Professor para concluir seu primeiro acesso.';
  const ignore = 'Se você não solicitou este código, ignore este e-mail.';
  const header = `
<tr><td bgcolor="#211618" style="padding:22px 24px 21px;background:#211618;color:#fff8ef;border-bottom:2px solid #bc9667">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td valign="middle" style="padding-right:12px"><img src="cid:${firstAccessLogoId}" alt="" width="42" height="42" style="display:block;border:0"></td>
<td valign="middle" style="padding-left:12px;border-left:1px solid #bc9667">
<p style="margin:0;font-family:Segoe UI,Arial,sans-serif;font-size:27px;line-height:1.1;font-weight:800;color:#fff8ef">avali<span style="color:#ff818b">.</span></p>
<p style="margin:4px 0 0;font-size:12px;line-height:1.3;color:#e5d0c4">Centro de Danças Fênix</p>
</td></tr></table>
<h1 style="margin:19px 0 0;font-family:Georgia,serif;font-size:29px;font-weight:400;line-height:1.15;color:#fff8ef">Confirme seu e-mail</h1>
</td></tr>`;
  return {
    subject: 'Avali · Confirme seu e-mail',
    text: `Olá, ${name}.\n\nSeu código de confirmação de e-mail é ${codigo}.\n${instructions}\n\nVálido por ${minutes} minutos e para um único uso.\n${ignore}\n\n${confirmationFooter}`,
    html: emailLayout(`
<p style="margin:0 0 10px">Olá, <strong>${escapeHtml(name)}</strong>.</p>
<p style="margin:0 0 14px">Seu código de confirmação de e-mail</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 14px"><tr>
<td align="center" bgcolor="#f8e7e9" style="padding:15px 10px;background:#f8e7e9;border-radius:8px;color:#a02242;font-family:Georgia,serif;font-size:34px;line-height:1.2;font-weight:700;font-variant-numeric:tabular-nums;letter-spacing:.14em">${escapeHtml(codigo)}</td>
</tr></table>
<p style="margin:0 0 8px">${instructions}</p>
<p style="margin:0 0 16px">Válido por <strong>${minutes} minutos</strong> e para <strong>um único uso</strong>.</p>
<p style="margin:0;padding-top:14px;border-top:1px solid #e9dcd2;color:#6c5650;font-size:13px">${ignore}</p>`, confirmationFooter, header),
    attachments: [{
      filename: 'fenix.png',
      path: path.join(__dirname, '../../static/assets/marca/fenix-app.png'),
      contentType: 'image/png',
      cid: firstAccessLogoId,
    }],
  };
}

function buildResetEmail({ nome, codigo, firstAccess = false }) {
  if (firstAccess) return buildFirstAccessEmail({ nome, codigo });
  const safeName = escapeHtml(nome || 'Administrador');
  const safeCode = escapeHtml(codigo);
  const purpose = 'segurança do Sistema de Avaliação Fênix';
  const minutes = 30;
  return {
    subject: 'Fênix Dança - Código de segurança',
    text: `Olá, ${nome || 'Administrador'}.\n\nSeu código de ${purpose} é ${codigo}.\n\nVálido por ${minutes} minutos e para um único uso. Se você não solicitou este código, ignore esta mensagem.\n\nFênix Dança de Salão`,
    html: emailLayout(`
<p>Olá, <strong>${safeName}</strong>.</p><p>Seu código de ${purpose}:</p>
<p style="text-align:center;padding:12px;background:#fbeaec;border-radius:10px;color:#c43e52;font-size:30px;font-weight:700;letter-spacing:0.2em">${safeCode}</p>
<p>Válido por <strong>${minutes} minutos</strong> e para <strong>um único uso</strong>.</p>
<p style="color:#7b6a63;font-size:13px">Se você não solicitou este código, ignore esta mensagem. Sua senha atual continua funcionando normalmente.</p>
`, 'Sistema de Avaliação · Fênix Dança'),
  };
}

function createTransport(options = {}) {
  const host = String(process.env.SMTP_HOST || 'smtp.gmail.com').trim();
  const port = Number.parseInt(process.env.SMTP_PORT || '587', 10);
  const user = String(process.env.SMTP_USER || '').trim();
  const pass = String(process.env.SMTP_PASS || '');
  if (!user || !pass || !Number.isInteger(port)) {
    throw new Error('Serviço de e-mail não está configurado.');
  }

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    auth: { user, pass },
    ...options,
  });
}

async function sendResetEmail({ to, nome, codigo, firstAccess }) {
  const recipient = String(to || '').trim();
  if (!recipient) throw new Error('Destinatário de e-mail ausente.');
  const content = buildResetEmail({ nome, codigo, firstAccess });
  const transporter = createTransport(firstAccess ? { connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 10000 } : undefined);
  return transporter.sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to: recipient,
    ...content,
  });
}

function buildRecruitmentReceipt({ name, protocol, edition, qr, resultKey }) {
  const { title, auditionAt, venue } = edition;
  // O cadastro guarda a hora local da escola sem deslocamento de fuso.
  const date = new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC',
  }).format(new Date(`${auditionAt}:00Z`));
  let resultsUrl = '';
  const base = URL.parse(publicBaseUrl);
  if (base?.protocol === 'https:' || base?.protocol === 'http:') {
    const url = new URL('/seja-bolsista', base.origin);
    url.searchParams.set('edicao', edition.id);
    resultsUrl = url.href;
  }
  const qrId = 'inscricao@fenix';

  return {
    subject: `Fênix Dança - Inscrição ${protocol}`,
    text: `Olá, ${name}!\n\nSua inscrição em ${title} foi confirmada.\nNúmero de inscrição: ${protocol}\n\nSeleção presencial: ${date} (horário de Rio Branco)\nLocal: ${venue}\n\nMostre o QR Code ou informe seu número de inscrição na recepção.${resultKey ? `\nGuarde sua chave privada para consultar o resultado: ${resultKey}` : ''}${resultsUrl ? `\n${resultsUrl}` : ''}\n\nCentro de Danças Fênix`,
    html: emailLayout(`
<p style="margin:0 0 4px;color:#8e2436;font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase">Seja um bolsista</p>
<h1 style="margin:0 0 12px;font-family:Georgia,serif;font-size:28px;line-height:1.2">Inscrição confirmada</h1>
<p style="margin:0 0 20px">Olá, <strong>${escapeHtml(name)}</strong>! Sua inscrição em <strong>${escapeHtml(title)}</strong> foi confirmada.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fbeaec;border-radius:10px">
<tr><td align="center" style="padding:16px 12px;color:#8e2436">
<p style="margin:0;font-size:13px;font-weight:700">Número de inscrição</p>
<p style="margin:2px 0 0;font-size:26px;font-weight:700;letter-spacing:.08em">${escapeHtml(protocol)}</p>
</td></tr></table>
<p style="margin:18px 0;text-align:center"><img src="cid:${qrId}" width="192" height="192" alt="QR Code da inscrição ${escapeHtml(protocol)}" style="display:block;margin:0 auto;max-width:100%;height:auto;background:#fff"></p>
<p style="margin:0 0 20px;text-align:center">Mostre o QR Code ou informe seu número de inscrição na recepção.</p>
<p style="margin:0;padding-top:16px;border-top:1px solid #e7d9ce"><strong>Seleção presencial</strong><br>${escapeHtml(date)} (horário de Rio Branco)<br>${escapeHtml(venue)}</p>
${resultKey ? `<p style="margin:16px 0 0">Guarde sua chave privada para consultar o resultado: <strong>${escapeHtml(resultKey)}</strong></p>` : ''}
${resultsUrl ? `<p style="margin:18px 0 0"><a href="${escapeHtml(resultsUrl)}" style="display:inline-block;padding:10px 16px;background:#8e2436;color:#fff;border-radius:8px;font-weight:700;text-decoration:none">Acompanhar resultado</a></p>` : ''}
`, 'Seleção de bolsistas · Fênix Dança'),
    attachments: [{ filename: `inscricao-${protocol}.png`, content: qr, contentType: 'image/png', cid: qrId }],
  };
}

function sendRecruitmentReceipt(registration, qr) {
  return createTransport({ connectionTimeout: 4500, greetingTimeout: 4500, socketTimeout: 4500 }).sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to: registration.email,
    ...buildRecruitmentReceipt({ ...registration, qr }),
  });
}

module.exports = { sendResetEmail, buildResetEmail, sendRecruitmentReceipt, buildRecruitmentReceipt };
